/**
 * Star Player — per-team, per-season individual-impact selection.
 *
 * Selects ONE player for each team from their individual performance for the
 * selected team and season. The selection accounts for a balanced contribution
 * profile (scoring, playmaking, saves, score/game, shooting efficiency, goal
 * participation) evaluated against the team's own candidate population.
 *
 * Scope rules:
 *  - Only valid appearances for THIS specific team during the selected season
 *    count. A traded player's statistics from their previous team are excluded
 *    (a stat row's season_team_id must equal this team's season_team_id).
 *  - For the active season, a player who has left the team (ended_at != null)
 *    is not eligible. Historical seasons use the appropriate historical roster
 *    context (the snapshot is already scoped to the selected season).
 *  - Regular-season performance only (phase is not playoff/exhibition/draft/
 *    spectator). This scope is labeled in the UI.
 *  - Distinct game IDs are counted; duplicate stat rows never inflate
 *    appearances. Approved manual/corrected results arrive through the same
 *    normalized rows.
 *
 * Eligibility tiers:
 *  - Established: ≥ STAR_PLAYER_MIN_GAMES (4) distinct valid appearances.
 *  - Provisional: fewer than 4 appearances but ≥1 roster member has usable
 *    statistics — the leading candidate is shown as "Provisional — limited
 *    sample."
 *  - Empty: no eligible roster member has usable appearances.
 *
 * Scoring:
 *  - Composite of tie-aware percentile ranks across the team's candidate
 *    population. Weights are centralized in STAR_PLAYER_WEIGHTS and sum to 100.
 *  - Per-game rates are shrunk toward the team-candidate league baseline using
 *    a configurable prior so a brief appearance does not dominate via inflated
 *    averages. Shooting % is computed from total goals/shots (not averaged).
 *  - Goal participation = (player goals + player assists) / team goals in the
 *    games the player appeared in (opportunity-aware; a zero-team-goal game is
 *    a neutral prior, never an observed poor ratio).
 *  - Team wins, standings, captain designation, and MMR are NEVER used.
 *  - Demolition statistics are tracked with independent coverage and may be
 *    displayed for context, but incomplete demolition coverage never excludes
 *    an otherwise eligible player and never enters the score.
 *
 * Pure functions over the normalized snapshot. No network requests. Full
 * precision is kept until display; rounding happens in the UI only.
 */
import type {
  PublicSnapshot,
  SnapshotIndexes,
  PubStat,
} from "@/lib/supabase/publicSnapshotTypes";
import { isCompletedGame } from "./publicStatsHelpers";
import { shootingPercentage } from "./publicStatsHelpers";
import { tieAwarePercentile } from "./awardRace";

/* ── configuration (transparent, tunable) ─────────────────────────────── */

/**
 * Minimum distinct valid game appearances for an established Star Player
 * selection. Below this, a leading candidate may be shown as "Provisional —
 * limited sample" (if they have usable statistics).
 */
export const STAR_PLAYER_MIN_GAMES = 4;

/**
 * Composite component weights for the Star Player score. They sum to 100:
 *  - 22% goals/game (scoring production)
 *  - 16% assists/game (playmaking)
 *  - 15% saves/game (defensive contribution)
 *  - 12% score/game (overall per-game production)
 *  - 10% shooting % (efficiency, sample-handled)
 *  - 25% goal participation (contribution relative to teammates)
 *
 * Team wins, standings, captain status, and MMR are deliberately excluded.
 */
export const STAR_PLAYER_WEIGHTS = {
  goalsPerGame: 22,
  assistsPerGame: 16,
  savesPerGame: 15,
  scorePerGame: 12,
  shootingPct: 10,
  goalParticipation: 25,
} as const;

/** Shrinkage prior (player-games) for per-game rates. Tunable, kept here. */
export const STAR_PLAYER_PRIOR_GAMES = 6;

/** Neutral prior for goal participation when a team scored no goals. */
export const STAR_PLAYER_GOAL_PART_NEUTRAL = 50;

/* ── types ─────────────────────────────────────────────────────────────── */

/** Raw accumulator over a player's valid appearances for THIS team. */
export interface StarPlayerAccumulator {
  playerId: string;
  /** Distinct completed regular-season games played for this team. */
  games: number;
  /** Distinct series (match IDs) the appearances span. */
  seriesSet: Set<string>;
  goals: number;
  assists: number;
  saves: number;
  shots: number;
  score: number;
  /** Sum of (player goals + player assists) over appearances. */
  goalPartNumerator: number;
  /** Sum of team goals (summed player goals for this team) over appearances. */
  goalPartDenominator: number;
  /** Demolitions inflicted (sum); null = no coverage at all. */
  demolitionsInflicted: number | null;
  demolitionsInflictedCoverage: number;
  /** Demolitions taken (sum); null = no coverage at all. */
  demolitionsTaken: number | null;
  demolitionsTakenCoverage: number;
}

/** Computed per-candidate metric set + score. */
export interface StarPlayerMetrics {
  playerId: string;
  games: number;
  series: number;
  /** Adjusted (shrunk) per-game rates used in scoring — full precision. */
  goalsPerGame: number;
  assistsPerGame: number;
  savesPerGame: number;
  scorePerGame: number;
  /** Shooting % from total goals/shots, shrunk toward team baseline. */
  shootingPct: number;
  /** Goal participation (0–100), opportunity-aware. */
  goalParticipation: number;
  /** Raw (unshrunk) values for display. */
  rawGoalsPerGame: number;
  rawAssistsPerGame: number;
  rawSavesPerGame: number;
  rawScorePerGame: number;
  /** Raw shooting %; null when no recorded shots. */
  rawShootingPct: number | null;
  /** Raw goal participation; null when no team goals in appearances. */
  rawGoalParticipation: number | null;
  /** Demolitions inflicted (per game); null when no coverage. */
  demolitionsInflictedPerGame: number | null;
  /** Demolitions taken (per game); null when no coverage. */
  demolitionsTakenPerGame: number | null;
}

export interface StarPlayerScored {
  playerId: string;
  /** Star Player impact score (0–100). Distinct from Overall & Race score. */
  starScore: number;
  metrics: StarPlayerMetrics;
  /** Strongest weighted components for the explanation. */
  topComponents: { label: string; weight: number; pct: number }[];
}

export type StarPlayerStatus = "established" | "provisional" | "empty";

export interface StarPlayerResult {
  status: StarPlayerStatus;
  /** The selected player, or null when no eligible candidate has appearances. */
  player: StarPlayerScored | null;
  /** Full ranked candidate list (established + provisional, best first). */
  ranked: StarPlayerScored[];
  /** Number of roster members with usable appearances. */
  candidateCount: number;
  /** Number of established (≥ min games) candidates. */
  establishedCount: number;
  /** Explanatory note for the empty/provisional states. */
  note: string | null;
}

/* ── roster resolution ─────────────────────────────────────────────────── */

/**
 * True when the selected season is the league's current in-progress season.
 * The snapshot is loaded for one `selectedSeasonId`; a season whose `status`
 * is "active" is the live season. Season filtering alone does NOT resolve
 * starter eligibility, because a historical season may still carry
 * memberships whose `ended_at` is set (a player who left mid-season was still
 * part of that historical roster), so the active-season `ended_at` exclusion
 * must only apply to the active season — historical seasons use the full
 * historical roster context.
 */
function isSelectedSeasonActive(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): boolean {
  const s = snap.selectedSeasonId
    ? indexes.seasonsById.get(snap.selectedSeasonId)
    : null;
  // No season metadata (or a non-string status) is treated as active so the
  // safe, current-roster exclusion applies by default.
  return s ? (s.status ?? "").trim().toLowerCase() === "active" : true;
}

/**
 * Resolve the set of player IDs occupying an authoritative STARTING roster
 * spot for this season team — i.e. active memberships with
 * `membership_role === "starter"`.
 *
 * Starter status is taken ONLY from the roster role field, never inferred from
 * MMR, statistics, games played, or display names. A captain is eligible only
 * because (and when) they occupy a starting roster spot — `is_captain` alone
 * never establishes eligibility, and the admin rules require a captain to be a
 * starter. Substitutes, coaches, and non-active / ended memberships are
 * excluded BEFORE candidate scoring and selection, so a substitute can never
 * become the fallback Star Player.
 *
 * For the active season, a player who has left the team (`ended_at` set) is
 * excluded. For historical seasons, the full historical roster context is
 * used — present-day active/ended membership filters do not incorrectly
 * exclude a historical starter who left mid-season.
 */
export function teamStarterPlayerIds(
  seasonTeamId: string,
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): Set<string> {
  const out = new Set<string>();
  const mems = indexes.membershipsBySeasonTeamId.get(seasonTeamId) ?? [];
  const isActiveSeason = isSelectedSeasonActive(snap, indexes);
  for (const m of mems) {
    if ((m.membership_role ?? "").trim().toLowerCase() !== "starter") continue;
    if ((m.membership_status ?? "").toLowerCase() !== "active") continue;
    if (isActiveSeason && m.ended_at !== null) continue;
    out.add(m.player_id);
  }
  return out;
}

/* ── accumulators ──────────────────────────────────────────────────────── */

/**
 * Build raw per-player accumulators over eligible regular-season games,
 * counting ONLY appearances where the stat row's season_team_id equals this
 * team's season_team_id AND the player is an authoritative starter on the
 * current/historical roster for this season team. A traded player's
 * previous-team rows (different season_team_id) never count here, and a
 * substitute never counts as a Star Player candidate even on a fallback
 * selection. Distinct game IDs are counted; duplicate stat rows do not
 * inflate games. Substitute goals/assists remain in legitimate team totals
 * (the per-game team-goals sum uses every stat row for this team, not only
 * starters), so filtering candidates never removes substitute production
 * from the contextual team statistics.
 */
export function buildStarPlayerAccumulators(
  seasonTeamId: string,
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): Map<string, StarPlayerAccumulator> {
  const starters = teamStarterPlayerIds(seasonTeamId, snap, indexes);
  const eligibleGames = collectEligibleRegularGames(snap, indexes);
  const statsByGame = indexes.statisticsByGameId;

  const byPlayer = new Map<string, StarPlayerAccumulator>();
  const ensure = (playerId: string): StarPlayerAccumulator => {
    let acc = byPlayer.get(playerId);
    if (!acc) {
      acc = {
        playerId,
        games: 0,
        seriesSet: new Set<string>(),
        goals: 0,
        assists: 0,
        saves: 0,
        shots: 0,
        score: 0,
        goalPartNumerator: 0,
        goalPartDenominator: 0,
        demolitionsInflicted: null,
        demolitionsInflictedCoverage: 0,
        demolitionsTaken: null,
        demolitionsTakenCoverage: 0,
      };
      byPlayer.set(playerId, acc);
    }
    return acc;
  };

  for (const [, game] of eligibleGames) {
    if (!isCompletedGame(game)) continue;
    // Only games involving this team.
    const isBlue = game.blue_season_team_id === seasonTeamId;
    const isOrange = game.orange_season_team_id === seasonTeamId;
    if (!isBlue && !isOrange) continue;
    const rows = statsByGame.get(game.id) ?? [];

    // Team goals (summed player goals) for this team in this game — the
    // goal-participation denominator proxy. Every stat row for this team
    // counts, INCLUDING substitutes, so filtering candidates never removes
    // substitute production from the contextual team statistic.
    let teamGoals = 0;
    for (const r of rows) {
      if (r.season_team_id === seasonTeamId) teamGoals += r.goals;
    }

    // Per-game dedupe: a player appears once per game even if duplicate rows.
    const seenPlayer = new Set<string>();
    for (const r of rows) {
      if (seenPlayer.has(r.player_id)) continue;
      // Only this team's rows count (excludes traded-player previous-team rows).
      if (r.season_team_id !== seasonTeamId) continue;
      // Only authoritative starters count as Star Player candidates.
      // Substitutes are excluded before scoring and selection.
      if (!starters.has(r.player_id)) continue;
      seenPlayer.add(r.player_id);

      const acc = ensure(r.player_id);
      acc.games++;
      acc.seriesSet.add(game.match_id);
      acc.goals += r.goals;
      acc.assists += r.assists;
      acc.saves += r.saves;
      acc.shots += r.shots;
      acc.score += r.score;
      acc.goalPartNumerator += r.goals + r.assists;
      acc.goalPartDenominator += teamGoals;

      trackDemolitions(acc, r, "inflicted");
      trackDemolitions(acc, r, "taken");
    }
  }

  return byPlayer;
}

/** Track one demolition dimension with independent coverage. */
function trackDemolitions(
  acc: StarPlayerAccumulator,
  r: PubStat,
  dim: "inflicted" | "taken",
): void {
  const value =
    dim === "inflicted" ? r.demolitions_inflicted : r.demolitions_taken;
  // undefined (column absent / not selected) is treated as null (unknown).
  if (value === undefined || value === null) return; // unknown → no coverage
  const sumKey =
    dim === "inflicted" ? "demolitionsInflicted" : "demolitionsTaken";
  const covKey =
    dim === "inflicted"
      ? "demolitionsInflictedCoverage"
      : "demolitionsTakenCoverage";
  if (acc[sumKey] === null) acc[sumKey] = 0;
  (acc[sumKey] as number) += value;
  (acc[covKey] as number) += 1;
}

/* ── eligible regular-season games (local, mirrors awardRaceScoring) ───── */

import type { PubGame } from "@/lib/supabase/publicSnapshotTypes";

const EXCLUDED_PHASES = new Set([
  "playoff",
  "playoffs",
  "exhibition",
  "exhibitions",
  "draft",
  "spectator",
  "spectators",
]);

function collectEligibleRegularGames(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): Map<string, PubGame> {
  const out = new Map<string, PubGame>();
  for (const g of snap.games) {
    if (!isCompletedGame(g)) continue;
    const m = indexes.matchesById.get(g.match_id);
    if (!m) continue;
    const phase = (m.phase ?? "").trim().toLowerCase();
    if (EXCLUDED_PHASES.has(phase)) continue;
    out.set(g.id, g);
  }
  return out;
}

/* ── team-candidate baselines (totals / exposure) ──────────────────────── */

export interface StarPlayerBaselines {
  goalsPerGame: number;
  assistsPerGame: number;
  savesPerGame: number;
  scorePerGame: number;
  shootingPct: number;
}

/**
 * Compute pooled baselines from the team's candidate accumulators. Averages
 * come from valid underlying totals divided by exposure counts, never an
 * unweighted average of player averages. Shooting % from total goals/shots.
 */
export function computeStarPlayerBaselines(
  accs: Map<string, StarPlayerAccumulator>,
): StarPlayerBaselines {
  let games = 0;
  let goals = 0;
  let assists = 0;
  let saves = 0;
  let score = 0;
  let totalShots = 0;
  let totalGoals = 0;
  for (const a of accs.values()) {
    if (a.games <= 0) continue;
    games += a.games;
    goals += a.goals;
    assists += a.assists;
    saves += a.saves;
    score += a.score;
    totalShots += a.shots;
    totalGoals += a.goals;
  }
  return {
    goalsPerGame: games > 0 ? goals / games : 0,
    assistsPerGame: games > 0 ? assists / games : 0,
    savesPerGame: games > 0 ? saves / games : 0,
    scorePerGame: games > 0 ? score / games : 0,
    shootingPct: totalShots > 0 ? (totalGoals / totalShots) * 100 : 0,
  };
}

/* ── shrinkage ─────────────────────────────────────────────────────────── */

/**
 * Shrink a per-game rate toward the team baseline using a prior-games prior:
 *   adjusted_rate = (observed_total + prior_games × baseline) / (games + prior)
 * Zero denominators fall back to the baseline (never NaN/Infinity).
 */
export function shrinkStarRate(
  observedTotal: number,
  observedGames: number,
  baseline: number,
  priorGames = STAR_PLAYER_PRIOR_GAMES,
): number {
  if (observedGames + priorGames <= 0) return baseline;
  return (observedTotal + priorGames * baseline) / (observedGames + priorGames);
}

/**
 * Shrink a shooting percentage (0–100) toward the team pooled shooting %.
 */
export function shrinkStarShooting(
  goals: number,
  shots: number,
  baselinePct: number,
  priorShots = STAR_PLAYER_PRIOR_GAMES * 4,
): number {
  if (shots + priorShots <= 0) return baselinePct;
  const observed = shootingPercentage(goals, shots);
  return (observed * shots + baselinePct * priorShots) / (shots + priorShots);
}

/* ── scoring ───────────────────────────────────────────────────────────── */

/**
 * Compute the Star Player score for the team's candidate population.
 * Returns a ranked list (best first) with full-precision scores. The caller
 * selects the top candidate and applies the established/provisional tier.
 */
export function computeStarPlayerScores(
  accs: Map<string, StarPlayerAccumulator>,
): StarPlayerScored[] {
  // Candidates: roster members with ≥1 valid appearance for this team.
  const candidates = Array.from(accs.values()).filter((a) => a.games > 0);
  if (candidates.length === 0) return [];

  const baseline = computeStarPlayerBaselines(accs);

  const metrics: StarPlayerMetrics[] = candidates.map((a) => {
    const g = a.games;
    const rawGoalsPerGame = g > 0 ? a.goals / g : 0;
    const rawAssistsPerGame = g > 0 ? a.assists / g : 0;
    const rawSavesPerGame = g > 0 ? a.saves / g : 0;
    const rawScorePerGame = g > 0 ? a.score / g : 0;
    const rawShootingPct =
      a.shots > 0 ? shootingPercentage(a.goals, a.shots) : null;
    const rawGoalParticipation =
      a.goalPartDenominator > 0
        ? (a.goalPartNumerator / a.goalPartDenominator) * 100
        : null;
    return {
      playerId: a.playerId,
      games: g,
      series: a.seriesSet.size,
      goalsPerGame: shrinkStarRate(a.goals, g, baseline.goalsPerGame),
      assistsPerGame: shrinkStarRate(a.assists, g, baseline.assistsPerGame),
      savesPerGame: shrinkStarRate(a.saves, g, baseline.savesPerGame),
      scorePerGame: shrinkStarRate(a.score, g, baseline.scorePerGame),
      shootingPct:
        a.shots > 0
          ? shrinkStarShooting(a.goals, a.shots, baseline.shootingPct)
          : baseline.shootingPct,
      goalParticipation: rawGoalParticipation ?? STAR_PLAYER_GOAL_PART_NEUTRAL, // no team goals → neutral prior
      rawGoalsPerGame,
      rawAssistsPerGame,
      rawSavesPerGame,
      rawScorePerGame,
      rawShootingPct,
      rawGoalParticipation,
      demolitionsInflictedPerGame:
        a.demolitionsInflicted !== null && a.demolitionsInflictedCoverage > 0
          ? a.demolitionsInflicted / a.demolitionsInflictedCoverage
          : null,
      demolitionsTakenPerGame:
        a.demolitionsTaken !== null && a.demolitionsTakenCoverage > 0
          ? a.demolitionsTaken / a.demolitionsTakenCoverage
          : null,
    };
  });

  // Build populations for each component.
  const pops = {
    goalsPerGame: metrics.map((m) => m.goalsPerGame),
    assistsPerGame: metrics.map((m) => m.assistsPerGame),
    savesPerGame: metrics.map((m) => m.savesPerGame),
    scorePerGame: metrics.map((m) => m.scorePerGame),
    shootingPct: metrics.map((m) => m.shootingPct),
    goalParticipation: metrics.map((m) => m.goalParticipation),
  };

  const labelFor: Record<keyof typeof STAR_PLAYER_WEIGHTS, string> = {
    goalsPerGame: "Goals / Game",
    assistsPerGame: "Assists / Game",
    savesPerGame: "Saves / Game",
    scorePerGame: "Score / Game",
    shootingPct: "Shooting %",
    goalParticipation: "Goal Participation",
  };

  const scored: StarPlayerScored[] = metrics.map((m) => {
    let starScore = 0;
    const components: { label: string; weight: number; pct: number }[] = [];
    (
      Object.keys(STAR_PLAYER_WEIGHTS) as (keyof typeof STAR_PLAYER_WEIGHTS)[]
    ).forEach((key) => {
      const w = STAR_PLAYER_WEIGHTS[key];
      const pct = tieAwarePercentile(pops[key], m[key]);
      starScore += (pct * w) / 100;
      components.push({ label: labelFor[key], weight: w, pct });
    });
    components.sort((a, b) => {
      const ca = (b.pct * b.weight) / 100;
      const cb = (a.pct * a.weight) / 100;
      if (Math.abs(ca - cb) > 1e-12) return ca - cb;
      return a.label.localeCompare(b.label);
    });
    return {
      playerId: m.playerId,
      starScore,
      metrics: m,
      topComponents: components.slice(0, 3),
    };
  });

  // Deterministic full-precision ordering: score desc, then games desc
  // (sample size), then stable id asc. Games is the documented sample-size
  // tiebreaker; an exact statistical tie is disclosed, not invented away.
  scored.sort((a, b) => {
    if (Math.abs(b.starScore - a.starScore) > 1e-12)
      return b.starScore - a.starScore;
    if (b.metrics.games !== a.metrics.games)
      return b.metrics.games - a.metrics.games;
    return a.playerId.localeCompare(b.playerId);
  });

  return scored;
}

/* ── top-level selection ───────────────────────────────────────────────── */

/**
 * Select the Star Player for one team and season.
 *
 * Builds the eligible STARTER population first, then applies the
 * established/provisional/empty tier BEFORE final normalization and ranking:
 *  - If at least one eligible starter has ≥ STAR_PLAYER_MIN_GAMES distinct
 *    valid appearances, the selection is made only among those established
 *    candidates. A two-game provisional candidate (or a substitute) can never
 *    displace an established eligible starter.
 *  - Only when NO eligible starter meets four appearances is a provisional
 *    selection made — the leading starter with usable statistics (≥1 game).
 *  - If no eligible starter has usable appearances, an honest empty state is
 *    shown. A substitute is never the fallback selection.
 *
 * Eligibility is decided before ranking so the selection tier reflects the
 * candidate population, not just the top of an unfiltered list.
 */
export function selectStarPlayer(
  seasonTeamId: string,
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): StarPlayerResult {
  const accs = buildStarPlayerAccumulators(seasonTeamId, snap, indexes);
  const ranked = computeStarPlayerScores(accs);
  const candidateCount = ranked.length;
  const established = ranked.filter(
    (r) => r.metrics.games >= STAR_PLAYER_MIN_GAMES,
  );
  const establishedCount = established.length;

  if (candidateCount === 0) {
    return {
      status: "empty",
      player: null,
      ranked: [],
      candidateCount: 0,
      establishedCount: 0,
      note: "No eligible starter has valid regular-season appearances for this team yet.",
    };
  }

  // Prefer an established starter. Only fall back to provisional when no
  // eligible starter reaches the established threshold.
  if (establishedCount > 0) {
    return {
      status: "established",
      player: established[0],
      ranked,
      candidateCount,
      establishedCount,
      note: null,
    };
  }

  // No established starter; show the leading provisional candidate (still a
  // starter with usable appearances — substitutes were excluded upstream).
  const top = ranked[0];
  return {
    status: "provisional",
    player: top,
    ranked,
    candidateCount,
    establishedCount,
    note: `Provisional — limited sample. The leading starter has ${top.metrics.games} game${top.metrics.games === 1 ? "" : "s"} played; ${STAR_PLAYER_MIN_GAMES} establish an established selection.`,
  };
}

/* ── explanation generation ────────────────────────────────────────────── */

/**
 * Generate a data-backed explanation from the selected player's actual metrics.
 * Only says "leads" when the comparison supports it (the player is the top
 * contributor on the roster for that metric). Uses verified statistics only.
 */
export function starPlayerExplanation(
  result: StarPlayerResult,
  indexes: SnapshotIndexes,
): string {
  if (!result.player) return "";
  const m = result.player.metrics;
  const name =
    indexes.playersById.get(result.player.playerId)?.display_name ??
    "This player";
  const games = m.games;

  // Determine what the player leads in, against the full ranked list.
  const leads: string[] = [];
  const pop = result.ranked;
  const leadsGoals = pop.every(
    (r) => r.metrics.rawGoalsPerGame <= m.rawGoalsPerGame,
  );
  const leadsAssists = pop.every(
    (r) => r.metrics.rawAssistsPerGame <= m.rawAssistsPerGame,
  );
  const leadsSaves = pop.every(
    (r) => r.metrics.rawSavesPerGame <= m.rawSavesPerGame,
  );
  const leadsScore = pop.every(
    (r) => r.metrics.rawScorePerGame <= m.rawScorePerGame,
  );

  if (leadsGoals)
    leads.push(
      `leads this roster in goals (${m.rawGoalsPerGame.toFixed(1)}/game)`,
    );
  if (leadsAssists)
    leads.push(
      `in playmaking (${m.rawAssistsPerGame.toFixed(1)} assists/game)`,
    );
  if (leadsSaves)
    leads.push(`defensive saves (${m.rawSavesPerGame.toFixed(1)}/game)`);
  if (leadsScore && !leadsGoals)
    leads.push(`in per-game score (${m.rawScorePerGame.toFixed(1)}/game)`);

  // Build a strength phrase from the top weighted component.
  const top = result.player.topComponents[0];
  const strength = top?.label.toLowerCase() ?? "balanced contribution";

  const leadPhrase =
    leads.length > 0 ? leads.slice(0, 2).join(", ") : `provides ${strength}`;
  const contribution = `contributes ${m.rawScorePerGame.toFixed(1)} score/game`;
  const provides = `provides ${strength} across ${games} game${games === 1 ? "" : "s"}`;

  return `${name} ${leadPhrase}, ${contribution}, and ${provides}.`;
}
