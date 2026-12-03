/**
 * Team offensive/defensive statistical rating calculation.
 *
 * Pure functions over the normalized public snapshot — no network requests.
 *
 * Scope:
 *  - Published, completed regular-season games only (collectEligibleGames:
 *    excludes playoffs, exhibitions, draft, spectator). Count each game once.
 *  - Goals scored/conceded come from authoritative game scores
 *    (games.blue_score/orange_score) mapped to the correct team side.
 *  - Team and opponent shots require COMPLETE participating-player rows for
 *    that team in that game (3 distinct players); a partial game is skipped for
 *    that metric (never shown as a complete total). Duplicate rows are deduped
 *    by player; spectators are excluded by construction.
 *  - Percentages are computed from matched totals (goals over the SAME
 *    shot-covered games), never from averaging per-game percentages and never
 *    by combining all-game goals with a subset of shot data.
 *
 * Eligibility & coverage (per rating kind, evaluated independently):
 *  - >= TEAM_RATING_MIN_GAMES completed regular-season games.
 *  - >= TEAM_RATING_MIN_SERIES distinct completed regular-season series.
 *  - Every weighted metric measured in >= TEAM_RATING_MIN_MEASURED_GAMES games
 *    with >= TEAM_RATING_MIN_COVERAGE_PCT of the team's eligible games.
 *  - A zero total (shots) makes the corresponding percentage unavailable
 *    (null) — never replaced with zero. Missing data never becomes zero.
 *  - Offensive and defensive availability are independent; missing opponent-
 *    shot data can make defense unavailable without affecting offense.
 *
 * Scoring: each rating is a weighted (0–100) sum of tie-aware percentiles
 * within that rating's QUALIFIED season population (league-wide, both
 * groups). Lower-is-better metrics invert the percentile. Identical-value
 * populations are neutral (50), not artificially exceptional. The viewed
 * team's profile reads the league-wide result — it never percentiles against
 * only itself.
 */
import type {
  PublicSnapshot,
  SnapshotIndexes,
  PubGame,
} from "@/lib/supabase/publicSnapshotTypes";
import {
  collectEligibleGames,
  isCompleteTeamAppearance,
} from "./awardRaceHelpers";
import { tieAwarePercentile } from "./awardRace";
import {
  OFFENSIVE_WEIGHTS,
  DEFENSIVE_WEIGHTS,
  TEAM_RATING_MIN_GAMES,
  TEAM_RATING_MIN_SERIES,
  TEAM_RATING_MIN_MEASURED_GAMES,
  TEAM_RATING_MIN_COVERAGE_PCT,
  METRIC_LABELS,
  WEIGHTS_BY_KIND,
  type TeamRatingMetric,
  type TeamRatingKind,
  type TeamRatingWeight,
} from "./teamRatingConfigLegacy";

export type TeamRatingStatus = "rated" | "developing";

/** Per-metric value (null = unavailable) plus sample/coverage counts. */
export interface TeamRatingKindResult {
  kind: TeamRatingKind;
  status: TeamRatingStatus;
  /** 0–100 weighted percentile rating, or null when developing. */
  rating: number | null;
  /** Shared rank within the qualified population (1, 2, 2, 4…), or null. */
  rank: number | null;
  /** Number of teams that qualified for this rating kind. */
  qualifiedPopulation: number;
  gamesPlayed: number;
  seriesPlayed: number;
  /** Per-metric values (full precision; null = unavailable). */
  values: Record<TeamRatingMetric, number | null>;
  /** Per-metric measured-game counts. */
  measuredGames: Record<TeamRatingMetric, number>;
  /** Per-metric coverage as a % of eligible games. */
  coveragePct: Record<TeamRatingMetric, number>;
  /** The weights actually used (read from the same config as the explanation). */
  weights: readonly TeamRatingWeight[];
  /** Specific reason the rating is developing, or null when rated. */
  reason: string | null;
}

export interface TeamRatingOutput {
  seasonTeamId: string;
  offensive: TeamRatingKindResult;
  defensive: TeamRatingKindResult;
}

/* ── per-game goal mapping from authoritative game scores ─────────────── */

function goalsFor(game: PubGame, seasonTeamId: string): number {
  if (game.blue_season_team_id === seasonTeamId) return game.blue_score ?? 0;
  if (game.orange_season_team_id === seasonTeamId)
    return game.orange_score ?? 0;
  return 0;
}

function goalsAgainst(game: PubGame, seasonTeamId: string): number {
  if (game.blue_season_team_id === seasonTeamId) return game.orange_score ?? 0;
  if (game.orange_season_team_id === seasonTeamId) return game.blue_score ?? 0;
  return 0;
}

/* ── raw per-team accumulation over eligible regular-season games ──────── */

interface TeamRaw {
  seasonTeamId: string;
  gamesPlayed: number;
  seriesSet: Set<string>;
  goalsScored: number;
  goalsConceded: number;
  /** Sum of team shots over complete-coverage (3-row) team games. */
  teamShots: number;
  /** Sum of opponent shots over complete-coverage (3-row) opponent games. */
  opponentShots: number;
  /** Games where the team had complete (3 distinct) participating rows. */
  teamShotsMeasuredGames: number;
  /** Games where the opponent had complete (3 distinct) participating rows. */
  opponentShotsMeasuredGames: number;
  /** Team goals in team-shot-measured games (shooting-% numerator). */
  goalsScoredInShotMeasured: number;
  /** Goals conceded in opponent-shot-measured games (opponent-shooting-% numerator). */
  goalsConcededInOppMeasured: number;
}

function computeTeamRaws(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): Map<string, TeamRaw> {
  const eligibleGames = collectEligibleGames(snap, indexes);
  const statsByGame = indexes.statisticsByGameId;
  const byTeam = new Map<string, TeamRaw>();
  const ensure = (stId: string): TeamRaw => {
    let r = byTeam.get(stId);
    if (!r) {
      r = {
        seasonTeamId: stId,
        gamesPlayed: 0,
        seriesSet: new Set<string>(),
        goalsScored: 0,
        goalsConceded: 0,
        teamShots: 0,
        opponentShots: 0,
        teamShotsMeasuredGames: 0,
        opponentShotsMeasuredGames: 0,
        goalsScoredInShotMeasured: 0,
        goalsConcededInOppMeasured: 0,
      };
      byTeam.set(stId, r);
    }
    return r;
  };

  for (const [, game] of eligibleGames) {
    const blue = game.blue_season_team_id;
    const orange = game.orange_season_team_id;
    if (!blue || !orange) continue;

    // Dedupe stat rows by player for this game (resolves duplicates; spectators
    // have no row and are excluded by construction).
    const rows = statsByGame.get(game.id) ?? [];
    const seenPlayer = new Set<string>();
    const dedup = rows.filter((r) => {
      if (seenPlayer.has(r.player_id)) return false;
      seenPlayer.add(r.player_id);
      return true;
    });

    for (const stId of [blue, orange]) {
      const raw = ensure(stId);
      raw.gamesPlayed++;
      raw.seriesSet.add(game.match_id);
      raw.goalsScored += goalsFor(game, stId);
      raw.goalsConceded += goalsAgainst(game, stId);

      // Team shots: require a complete (3 distinct) team appearance.
      if (isCompleteTeamAppearance(dedup, stId)) {
        raw.teamShotsMeasuredGames++;
        let sum = 0;
        for (const r of dedup) {
          if (r.season_team_id === stId) sum += r.shots;
        }
        raw.teamShots += sum;
        raw.goalsScoredInShotMeasured += goalsFor(game, stId);
      }

      // Opponent shots: require a complete (3 distinct) opponent appearance.
      const oppId = stId === blue ? orange : blue;
      if (isCompleteTeamAppearance(dedup, oppId)) {
        raw.opponentShotsMeasuredGames++;
        let sum = 0;
        for (const r of dedup) {
          if (r.season_team_id === oppId) sum += r.shots;
        }
        raw.opponentShots += sum;
        raw.goalsConcededInOppMeasured += goalsAgainst(game, stId);
      }
    }
  }

  return byTeam;
}

/* ── derived values + sample/coverage ──────────────────────────────────── */

interface Derived {
  values: Record<TeamRatingMetric, number | null>;
  measuredGames: Record<TeamRatingMetric, number>;
  coveragePct: Record<TeamRatingMetric, number>;
}

function pctOf(measured: number, eligible: number): number {
  return eligible > 0 ? (measured / eligible) * 100 : 0;
}

function derive(raw: TeamRaw): Derived {
  const gp = raw.gamesPlayed;
  const teamMeasured = raw.teamShotsMeasuredGames;
  const oppMeasured = raw.opponentShotsMeasuredGames;

  const values: Record<TeamRatingMetric, number | null> = {
    goalsScoredPerGame: gp > 0 ? raw.goalsScored / gp : null,
    shotsPerGame: teamMeasured > 0 ? raw.teamShots / teamMeasured : null,
    // Zero total shots → unavailable (null), never 0%.
    shootingPct:
      raw.teamShots > 0
        ? (raw.goalsScoredInShotMeasured / raw.teamShots) * 100
        : null,
    goalsConcededPerGame: gp > 0 ? raw.goalsConceded / gp : null,
    opponentShotsPerGame:
      oppMeasured > 0 ? raw.opponentShots / oppMeasured : null,
    opponentShootingPct:
      raw.opponentShots > 0
        ? (raw.goalsConcededInOppMeasured / raw.opponentShots) * 100
        : null,
  };

  // Goals are measured in every eligible game (authoritative game scores);
  // shots / shooting % only in complete-coverage games.
  const measuredGames: Record<TeamRatingMetric, number> = {
    goalsScoredPerGame: gp,
    goalsConcededPerGame: gp,
    shotsPerGame: teamMeasured,
    shootingPct: teamMeasured,
    opponentShotsPerGame: oppMeasured,
    opponentShootingPct: oppMeasured,
  };
  const coveragePct: Record<TeamRatingMetric, number> = {
    goalsScoredPerGame: pctOf(gp, gp),
    goalsConcededPerGame: pctOf(gp, gp),
    shotsPerGame: pctOf(teamMeasured, gp),
    shootingPct: pctOf(teamMeasured, gp),
    opponentShotsPerGame: pctOf(oppMeasured, gp),
    opponentShootingPct: pctOf(oppMeasured, gp),
  };

  return { values, measuredGames, coveragePct };
}

/* ── eligibility / coverage gate (per kind, independent) ──────────────── */

function kindAvailability(
  raw: TeamRaw,
  derived: Derived,
  weights: readonly TeamRatingWeight[],
): { available: boolean; reason: string | null } {
  if (raw.gamesPlayed < TEAM_RATING_MIN_GAMES) {
    return {
      available: false,
      reason: `Fewer than ${TEAM_RATING_MIN_GAMES} eligible games`,
    };
  }
  if (raw.seriesSet.size < TEAM_RATING_MIN_SERIES) {
    return {
      available: false,
      reason: `Fewer than ${TEAM_RATING_MIN_SERIES} distinct series`,
    };
  }
  for (const w of weights) {
    const measured = derived.measuredGames[w.metric];
    const cov = derived.coveragePct[w.metric];
    if (measured < TEAM_RATING_MIN_MEASURED_GAMES) {
      return {
        available: false,
        reason: `${METRIC_LABELS[w.metric]} measured in fewer than ${TEAM_RATING_MIN_MEASURED_GAMES} games`,
      };
    }
    if (cov < TEAM_RATING_MIN_COVERAGE_PCT) {
      return {
        available: false,
        reason: `${METRIC_LABELS[w.metric]} coverage below ${TEAM_RATING_MIN_COVERAGE_PCT}% of eligible games`,
      };
    }
    // A zero total (shots) makes the percentage unavailable — never zero.
    if (derived.values[w.metric] == null) {
      return {
        available: false,
        reason: `${METRIC_LABELS[w.metric]} unavailable (insufficient shot data)`,
      };
    }
  }
  return { available: true, reason: null };
}

/* ── rating computation within the qualified population ───────────────── */

interface Qualified {
  seasonTeamId: string;
  raw: TeamRaw;
  derived: Derived;
}

function assignSharedRanks<T extends { rating: number; seasonTeamId: string }>(
  sorted: T[],
): (T & { rank: number })[] {
  let prevScore: number | null = null;
  let prevRank = 0;
  return sorted.map((row, i) => {
    if (prevScore === null || Math.abs(row.rating - prevScore) > 1e-12) {
      prevRank = i + 1;
      prevScore = row.rating;
    }
    return { ...row, rank: prevRank };
  });
}

function computeKind(
  raws: Map<string, TeamRaw>,
  kind: TeamRatingKind,
): Map<string, TeamRatingKindResult> {
  const weights = WEIGHTS_BY_KIND[kind];
  const qualified: Qualified[] = [];
  const availabilityByTeam = new Map<
    string,
    { available: boolean; reason: string | null }
  >();

  for (const raw of raws.values()) {
    const derived = derive(raw);
    const av = kindAvailability(raw, derived, weights);
    availabilityByTeam.set(raw.seasonTeamId, av);
    if (av.available)
      qualified.push({ seasonTeamId: raw.seasonTeamId, raw, derived });
  }

  const populationSize = qualified.length;

  // Population arrays for each metric within the qualified population.
  const pops = new Map<TeamRatingMetric, number[]>();
  for (const w of weights) {
    pops.set(
      w.metric,
      qualified.map((q) => q.derived.values[w.metric] ?? 0),
    );
  }

  const scored = qualified.map((q) => {
    let rating = 0;
    for (const w of weights) {
      const v = q.derived.values[w.metric] ?? 0;
      let p = tieAwarePercentile(pops.get(w.metric)!, v);
      if (w.direction === "low") p = 100 - p;
      rating += (p * w.weight) / 100;
    }
    return { seasonTeamId: q.seasonTeamId, rating, q };
  });

  scored.sort((a, b) => {
    if (Math.abs(b.rating - a.rating) > 1e-12) return b.rating - a.rating;
    return a.seasonTeamId.localeCompare(b.seasonTeamId);
  });
  const ranked = assignSharedRanks(scored);
  const rankByTeam = new Map<string, number>();
  for (const r of ranked) rankByTeam.set(r.seasonTeamId, r.rank);

  const out = new Map<string, TeamRatingKindResult>();
  const hasComparison = populationSize >= 2;
  for (const raw of raws.values()) {
    const derived = derive(raw);
    const av = availabilityByTeam.get(raw.seasonTeamId)!;
    // Metric availability = this team satisfies its own sample/coverage
    // requirements. A comparative rating additionally requires a league-wide
    // comparison population of at least two qualified teams. With only one
    // qualified team, supporting metrics remain available but the rating and
    // rank stay "developing — awaiting another qualified team" rather than
    // presenting a neutral 50/100 as an established comparative rating.
    const metricsAvailable = av.available;
    const isRated = metricsAvailable && hasComparison;
    const ratingEntry = isRated
      ? ranked.find((r) => r.seasonTeamId === raw.seasonTeamId)
      : undefined;
    out.set(raw.seasonTeamId, {
      kind,
      status: isRated ? "rated" : "developing",
      rating: ratingEntry ? ratingEntry.rating : null,
      rank: isRated ? (rankByTeam.get(raw.seasonTeamId) ?? null) : null,
      qualifiedPopulation: populationSize,
      gamesPlayed: raw.gamesPlayed,
      seriesPlayed: raw.seriesSet.size,
      values: derived.values,
      measuredGames: derived.measuredGames,
      coveragePct: derived.coveragePct,
      weights,
      reason: !metricsAvailable
        ? (av.reason ?? "Rating developing")
        : !hasComparison
          ? "Rating developing — awaiting another qualified team"
          : null,
    });
  }
  return out;
}

/**
 * Compute offensive + defensive team ratings for every season_team in the
 * snapshot (league-wide, both groups). Keyed by season_team id so a profile
 * reads its own result and the upcoming team award cards consume the same
 * ratings without recalculating a different score.
 */
export function computeTeamRatings(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): Map<string, TeamRatingOutput> {
  const raws = computeTeamRaws(snap, indexes);
  const offensive = computeKind(raws, "offensive");
  const defensive = computeKind(raws, "defensive");
  const out = new Map<string, TeamRatingOutput>();
  // Include every season_team that appears in either map (covers teams with no
  // eligible games — they show a developing state).
  const allIds = new Set<string>([...offensive.keys(), ...defensive.keys()]);
  for (const stId of allIds) {
    out.set(stId, {
      seasonTeamId: stId,
      offensive: offensive.get(stId) ?? developKind("offensive", stId),
      defensive: defensive.get(stId) ?? developKind("defensive", stId),
    });
  }
  return out;
}

/** A developing placeholder for a season_team with no eligible games at all. */
function developKind(kind: TeamRatingKind, stId: string): TeamRatingKindResult {
  return {
    kind,
    status: "developing",
    rating: null,
    rank: null,
    qualifiedPopulation: 0,
    gamesPlayed: 0,
    seriesPlayed: 0,
    values: {
      goalsScoredPerGame: null,
      shotsPerGame: null,
      shootingPct: null,
      goalsConcededPerGame: null,
      opponentShotsPerGame: null,
      opponentShootingPct: null,
    },
    measuredGames: {
      goalsScoredPerGame: 0,
      shotsPerGame: 0,
      shootingPct: 0,
      goalsConcededPerGame: 0,
      opponentShotsPerGame: 0,
      opponentShootingPct: 0,
    },
    coveragePct: {
      goalsScoredPerGame: 0,
      shotsPerGame: 0,
      shootingPct: 0,
      goalsConcededPerGame: 0,
      opponentShotsPerGame: 0,
      opponentShootingPct: 0,
    },
    weights: WEIGHTS_BY_KIND[kind],
    reason: "Fewer than 6 eligible games",
  };
}

// Re-export the config constants consumers need for explanation text.
export {
  OFFENSIVE_WEIGHTS,
  DEFENSIVE_WEIGHTS,
  TEAM_RATING_MIN_GAMES,
  TEAM_RATING_MIN_SERIES,
  TEAM_RATING_MIN_MEASURED_GAMES,
  TEAM_RATING_MIN_COVERAGE_PCT,
  METRIC_LABELS,
  WEIGHTS_BY_KIND,
};
export type { TeamRatingMetric, TeamRatingKind, TeamRatingWeight };
