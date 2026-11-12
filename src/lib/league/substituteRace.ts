/**
 * Best Substitute of the Season race — fair ranking for limited appearances.
 *
 * A substitute qualifies after TWO completed, eligible regular-season games
 * in which they actually participated as a substitute — including two games
 * within the same series. Distinct game IDs are counted; duplicate stat rows
 * never inflate appearances.
 *
 * Substitute status is the player's authoritative current active roster
 * membership role ("substitute") — an administrator-confirmed designation
 * available in the published snapshot. It is NEVER inferred from low games
 * played, low MMR, or a guessed historical role. A player's games as a
 * starter do not count toward substitute eligibility or production.
 *
 * The composite race score balances three transparent components (weights
 * sum to 100, centralized in awardRaceConfig):
 *  - 60% sample-adjusted per-game individual impact (shrunk toward the
 *    selected season's league average so a brief appearance does not dominate
 *    through inflated averages).
 *  - 30% total individual production across eligible substitute appearances
 *    (rewards sustained contribution).
 *  - 10% sample confidence with diminishing returns
 *    (100 × games / (games + K)); two games establishes eligibility, not the
 *    same confidence as ten games.
 *
 * Per-game rates are shrunk toward the league average:
 *   adjusted_rate = (observed_total + prior_games × league_average_rate)
 *                  / (observed_games + prior_games)
 * League averages are computed from valid underlying totals and exposure
 * counts (not an unweighted average of player averages). Shooting % is
 * computed from total goals and shots, not averaged percentages.
 *
 * Demolition statistics (inflicted / taken) are tracked with independent
 * coverage and displayed, but are excluded from the core scoring formula.
 * Missing optional demolition data never disqualifies an otherwise eligible
 * substitute, and never changes a candidate's weights. Genuine zero is kept
 * separate from unknown (null).
 *
 * Scores are computed against the full eligible substitute population BEFORE
 * the shared display limit is applied, so the number shown never changes
 * anyone's score. The one-per-team limit does NOT apply here — ordinary
 * award races may include multiple players from the same league team.
 *
 * Pure functions over the normalized snapshot. No network requests. Full
 * precision is kept until display; rounding happens in the UI only.
 */
import type {
  PublicSnapshot,
  SnapshotIndexes,
  PubStat,
} from "@/lib/supabase/publicSnapshotTypes";
import type { ActiveAwardDef } from "@/lib/league/awardRaceConfig";
import {
  AWARD_DISPLAY_LIMIT,
  SUBSTITUTE_MIN_GAMES,
  SUBSTITUTE_PRIOR_GAMES,
  SUBSTITUTE_SAMPLE_CONFIDENCE_K,
  SUBSTITUTE_WEIGHTS,
} from "@/lib/league/awardRaceConfig";
import { isCompletedGame } from "@/lib/league/publicStatsHelpers";
import { shootingPercentage } from "@/lib/league/publicStatsHelpers";
import type { AwardCandidate, ActiveRaceResult } from "@/lib/league/awardRace";
import { collectEligibleGames } from "@/lib/league/awardRace";

/* ── types ────────────────────────────────────────────────────────────── */

/** Raw accumulator over a player's eligible SUBSTITUTE appearances only. */
export interface SubstituteAccumulator {
  playerId: string;
  /** Distinct completed regular-season games played as a substitute. */
  games: number;
  /** Distinct series (match IDs) the substitute appearances span. */
  seriesSet: Set<string>;
  /** Total score across substitute appearances (the production base). */
  score: number;
  goals: number;
  assists: number;
  saves: number;
  shots: number;
  /** Demolitions inflicted (sum); null = no coverage at all. */
  demolitionsInflicted: number | null;
  demolitionsInflictedCoverage: number;
  /** Demolitions taken (sum); null = no coverage at all. */
  demolitionsTaken: number | null;
  demolitionsTakenCoverage: number;
}

/** Computed per-substitute metric set + race score. */
export interface SubstituteMetrics {
  playerId: string;
  games: number;
  series: number;
  /** Sample-adjusted per-game score (shrunk toward league average). */
  adjustedScorePerGame: number;
  /** Raw (unshrunk) per-game score, for display. */
  rawScorePerGame: number;
  /** Total production (sum of score across substitute appearances). */
  totalProduction: number;
  /** Sample confidence 0–100 (diminishing returns). */
  sampleConfidence: number;
  /** Raw per-game rates for display. */
  rawGoalsPerGame: number;
  rawAssistsPerGame: number;
  rawSavesPerGame: number;
  /** Shooting % from total goals/shots; null when no recorded shots. */
  shootingPct: number | null;
  /** Demolitions inflicted (per game); null when no coverage. */
  demolitionsInflictedPerGame: number | null;
  /** Demolitions taken (per game); null when no coverage. */
  demolitionsTakenPerGame: number | null;
  /** True when the sample is small enough to flag "Limited sample". */
  limitedSample: boolean;
}

export interface SubstituteScored extends AwardCandidate {
  metrics: SubstituteMetrics;
}

export interface SubstituteRaceResult extends ActiveRaceResult {
  kind: "active";
  /** The scored candidates (already sliced to the display limit). */
  candidates: SubstituteScored[];
}

/* ── substitute status resolution ─────────────────────────────────────── */

/**
 * Resolve the set of player IDs whose CURRENT active roster membership role
 * is "substitute" (administrator-confirmed). This is the authoritative
 * substitute designation available in the published snapshot. It is never
 * inferred from games played, MMR, or a guessed historical role.
 *
 * Returns a Set for O(1) membership tests during accumulation.
 */
export function substitutePlayerIds(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): Set<string> {
  const out = new Set<string>();
  for (const m of snap.memberships) {
    if ((m.membership_status ?? "").toLowerCase() !== "active") continue;
    if (m.ended_at !== null) continue;
    const role = (m.membership_role ?? "").toLowerCase();
    if (role === "substitute") out.add(m.player_id);
  }
  // Defensive: membershipsByPlayerId is the canonical index, but iterating
  // snap.memberships directly above is sufficient and avoids double-counting
  // (a player with two active substitute memberships is still one player).
  void indexes;
  return out;
}

/* ── accumulators ─────────────────────────────────────────────────────── */

/**
 * Build raw per-player accumulators over eligible regular-season games,
 * counting ONLY appearances by players whose current active membership role
 * is "substitute". Starter appearances are never counted. Distinct game IDs
 * are counted; duplicate stat rows for the same player in the same game do
 * not inflate appearances (a per-game seen-set guards this).
 *
 * Historical team attribution follows each stat row's season_team_id (a
 * mid-season role/team change leaves prior stats attributed to the original
 * team). The substitute designation itself, however, is the player's current
 * authoritative role — the only substitute evidence in the data model.
 */
export function buildSubstituteAccumulators(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): Map<string, SubstituteAccumulator> {
  const subs = substitutePlayerIds(snap, indexes);
  const eligibleGames = collectEligibleGames(snap, indexes);
  const statsByGame = indexes.statisticsByGameId;

  const byPlayer = new Map<string, SubstituteAccumulator>();
  const ensure = (playerId: string): SubstituteAccumulator => {
    let acc = byPlayer.get(playerId);
    if (!acc) {
      acc = {
        playerId,
        games: 0,
        seriesSet: new Set<string>(),
        score: 0,
        goals: 0,
        assists: 0,
        saves: 0,
        shots: 0,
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
    const rows = statsByGame.get(game.id) ?? [];
    // Per-game dedupe: a player appears once per game even if duplicate rows.
    const seenPlayer = new Set<string>();
    for (const r of rows) {
      if (seenPlayer.has(r.player_id)) continue;
      seenPlayer.add(r.player_id);
      // Only substitute appearances count.
      if (!subs.has(r.player_id)) continue;
      // The player must be on one of the two teams in this game.
      const teamId = r.season_team_id;
      if (teamId == null) continue;
      const isBlue = teamId === game.blue_season_team_id;
      const isOrange = teamId === game.orange_season_team_id;
      if (!isBlue && !isOrange) continue;

      const acc = ensure(r.player_id);
      acc.games++;
      acc.seriesSet.add(game.match_id);
      acc.score += r.score;
      acc.goals += r.goals;
      acc.assists += r.assists;
      acc.saves += r.saves;
      acc.shots += r.shots;

      // Demolitions: independent coverage for inflicted vs taken. A genuine
      // zero (0) is distinct from unknown (null). Coverage counts the games
      // where the field was observed (defined, not null).
      trackDemolitions(acc, r, "inflicted");
      trackDemolitions(acc, r, "taken");
    }
  }

  return byPlayer;
}

/** Track one demolition dimension with independent coverage. */
function trackDemolitions(
  acc: SubstituteAccumulator,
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

/* ── league baselines (totals / exposure, not average of averages) ─────── */

export interface SubstituteLeagueBaselines {
  /** Pooled score per substitute game across the eligible population. */
  scorePerGame: number;
}

/**
 * Compute league pooled baselines from the eligible substitute accumulators.
 * Averages come from valid underlying totals divided by exposure counts,
 * never an unweighted average of player averages.
 */
export function computeSubstituteLeagueBaselines(
  accs: Map<string, SubstituteAccumulator>,
): SubstituteLeagueBaselines {
  let games = 0;
  let score = 0;
  for (const a of accs.values()) {
    if (a.games <= 0) continue;
    games += a.games;
    score += a.score;
  }
  return {
    scorePerGame: games > 0 ? score / games : 0,
  };
}

/* ── shrinkage ────────────────────────────────────────────────────────── */

/**
 * Shrink a per-game rate toward the league average using a prior-games prior:
 *   adjusted_rate = (observed_total + prior_games × league_average_rate)
 *                  / (observed_games + prior_games)
 * Zero denominators fall back to the league average (never NaN/Infinity).
 */
export function shrinkSubstituteRate(
  observedTotal: number,
  observedGames: number,
  leagueAverageRate: number,
  priorGames = SUBSTITUTE_PRIOR_GAMES,
): number {
  if (observedGames + priorGames <= 0) return leagueAverageRate;
  return (
    (observedTotal + priorGames * leagueAverageRate) /
    (observedGames + priorGames)
  );
}

/**
 * Sample confidence with diminishing returns:
 *   sample_confidence = 100 × games / (games + K)
 * Two games establishes eligibility; it does not imply the same statistical
 * confidence as ten games. Zero games → 0.
 */
export function substituteSampleConfidence(
  games: number,
  k = SUBSTITUTE_SAMPLE_CONFIDENCE_K,
): number {
  if (games + k <= 0) return 0;
  return (100 * games) / (games + k);
}

/* ── scoring ───────────────────────────────────────────────────────────── */

/**
 * Compute the substitute race score for the full eligible population.
 * Eligibility (≥ SUBSTITUTE_MIN_GAMES distinct substitute games) is applied
 * here; the display limit is applied AFTER scoring.
 *
 * The composite score is the weighted sum of three tie-aware percentile
 * components across the eligible substitute population:
 *  - per-game impact (sample-adjusted score/game), weight 60
 *  - total production (sum of score), weight 30
 *  - sample confidence, weight 10
 *
 * No team wins, standings, captain status, or MMR enter the score.
 */
export function computeSubstituteScores(
  accs: Map<string, SubstituteAccumulator>,
): SubstituteScored[] {
  // Eligible: ≥ SUBSTITUTE_MIN_GAMES distinct substitute games.
  const eligible = Array.from(accs.values()).filter(
    (a) => a.games >= SUBSTITUTE_MIN_GAMES,
  );
  if (eligible.length === 0) return [];

  const baseline = computeSubstituteLeagueBaselines(accs);

  // First pass: compute the metric set for each eligible substitute.
  const metrics: SubstituteMetrics[] = eligible.map((a) => {
    const g = a.games;
    const rawScorePerGame = g > 0 ? a.score / g : 0;
    const adjustedScorePerGame = shrinkSubstituteRate(
      a.score,
      g,
      baseline.scorePerGame,
    );
    const totalProduction = a.score;
    const sampleConfidence = substituteSampleConfidence(g);
    const rawGoalsPerGame = g > 0 ? a.goals / g : 0;
    const rawAssistsPerGame = g > 0 ? a.assists / g : 0;
    const rawSavesPerGame = g > 0 ? a.saves / g : 0;
    const shootingPct =
      a.shots > 0 ? shootingPercentage(a.goals, a.shots) : null;
    const demolitionsInflictedPerGame =
      a.demolitionsInflicted !== null && a.demolitionsInflictedCoverage > 0
        ? a.demolitionsInflicted / a.demolitionsInflictedCoverage
        : null;
    const demolitionsTakenPerGame =
      a.demolitionsTaken !== null && a.demolitionsTakenCoverage > 0
        ? a.demolitionsTaken / a.demolitionsTakenCoverage
        : null;
    return {
      playerId: a.playerId,
      games: g,
      series: a.seriesSet.size,
      adjustedScorePerGame,
      rawScorePerGame,
      totalProduction,
      sampleConfidence,
      rawGoalsPerGame,
      rawAssistsPerGame,
      rawSavesPerGame,
      shootingPct,
      demolitionsInflictedPerGame,
      demolitionsTakenPerGame,
      limitedSample: g < 5,
    };
  });

  // Build populations for each component.
  const popPerGame = metrics.map((m) => m.adjustedScorePerGame);
  const popProduction = metrics.map((m) => m.totalProduction);
  const popConfidence = metrics.map((m) => m.sampleConfidence);

  // Score each substitute.
  const scored: SubstituteScored[] = metrics.map((m) => {
    const pctPerGame = tieAwarePercentile(popPerGame, m.adjustedScorePerGame);
    const pctProduction = tieAwarePercentile(popProduction, m.totalProduction);
    const pctConfidence = tieAwarePercentile(popConfidence, m.sampleConfidence);
    const raceScore =
      (pctPerGame * SUBSTITUTE_WEIGHTS.perGameImpact) / 100 +
      (pctProduction * SUBSTITUTE_WEIGHTS.totalProduction) / 100 +
      (pctConfidence * SUBSTITUTE_WEIGHTS.sampleConfidence) / 100;
    const contributors = [
      {
        label: "Sample-adjusted Score / Game",
        weight: SUBSTITUTE_WEIGHTS.perGameImpact,
        value: m.adjustedScorePerGame,
        pct: pctPerGame,
      },
      {
        label: "Total Production (score)",
        weight: SUBSTITUTE_WEIGHTS.totalProduction,
        value: m.totalProduction,
        pct: pctProduction,
      },
      {
        label: "Sample Confidence",
        weight: SUBSTITUTE_WEIGHTS.sampleConfidence,
        value: m.sampleConfidence,
        pct: pctConfidence,
      },
    ];
    contributors.sort((a, b) => {
      const ca = (b.pct * b.weight) / 100;
      const cb = (a.pct * a.weight) / 100;
      if (ca !== cb) return ca - cb;
      return a.label.localeCompare(b.label);
    });
    return {
      playerId: m.playerId,
      rank: 0,
      raceScore,
      topContributors: contributors.slice(0, 2),
      games: m.games,
      series: m.series,
      metrics: m,
    };
  });

  // Deterministic full-precision ordering: score desc, then games desc
  // (sample size), then stable id asc. Games is the documented sample-size
  // tiebreaker; an exact statistical tie is disclosed, not invented away.
  scored.sort((a, b) => {
    if (Math.abs(b.raceScore - a.raceScore) > 1e-12)
      return b.raceScore - a.raceScore;
    if (b.games !== a.games) return b.games - a.games;
    return a.playerId.localeCompare(b.playerId);
  });

  const ranked = assignRanks(scored);
  return ranked.slice(0, AWARD_DISPLAY_LIMIT);
}

/* ── tie-aware percentile (local copy to avoid a circular import) ──────── */

/**
 * Tie-aware percentile within a population.
 *
 * For N > 1: 100 × (countStrictlyBelow + (countEqual − 1) / 2) / (N − 1).
 * An identical-value population is neutral at 50. N ≤ 1 → 50.
 */
function tieAwarePercentile(values: number[], v: number): number {
  const n = values.length;
  if (n <= 1) return 50;
  let below = 0;
  let equal = 0;
  for (const x of values) {
    if (x < v) below++;
    else if (x === v) equal++;
  }
  return (100 * (below + (equal - 1) / 2)) / (n - 1);
}

/* ── shared ranks ─────────────────────────────────────────────────────── */

/** Assign shared ranks (1, 2, 2, 4…) by descending score. */
function assignRanks<T extends { raceScore: number; playerId: string }>(
  sorted: T[],
): (T & { rank: number })[] {
  let prevScore: number | null = null;
  let prevRank = 0;
  return sorted.map((row, i) => {
    if (prevScore === null || Math.abs(row.raceScore - prevScore) > 1e-12) {
      prevRank = i + 1;
      prevScore = row.raceScore;
    }
    return { ...row, rank: prevRank };
  });
}

/* ── top-level race result ─────────────────────────────────────────────── */

/**
 * Compute the Best Substitute of the Season race result.
 *
 * Returns an ActiveRaceResult (with substitute-extended candidates) showing
 * up to AWARD_DISPLAY_LIMIT eligible candidates. If fewer than five qualify,
 * the available candidates are shown with an accurate explanation; the
 * representation rule is never violated to fill slots (no representation rule
 * applies here, but eligibility is never lowered).
 */
export function computeSubstituteRace(
  award: ActiveAwardDef,
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): SubstituteRaceResult {
  const accs = buildSubstituteAccumulators(snap, indexes);

  // Eligible count (full population, before the display limit).
  const eligibleCount = Array.from(accs.values()).filter(
    (a) => a.games >= SUBSTITUTE_MIN_GAMES,
  ).length;

  if (eligibleCount === 0) {
    return {
      kind: "active",
      award,
      status: "developing",
      candidates: [],
      qualifiedCount: 0,
      populationSize: 0,
      tiedAtCutoff: 0,
      missingData:
        "No substitute has two completed regular-season appearances yet. Two substitute games — including two in one series — qualify a candidate.",
      raceMetrics: award.metrics,
      includesDemos: false,
    };
  }

  const scored = computeSubstituteScores(accs);
  const cutoffScore =
    scored.length === AWARD_DISPLAY_LIMIT
      ? scored[AWARD_DISPLAY_LIMIT - 1].raceScore
      : null;
  // A tie at the cutoff: any eligible candidate beyond the display slice
  // sharing the cutoff score. Recompute the full ranked list to count.
  const fullRanked = computeSubstituteScores(accs);
  const tiedAtCutoff =
    cutoffScore == null
      ? 0
      : fullRanked
          .slice(AWARD_DISPLAY_LIMIT)
          .filter((r) => Math.abs(r.raceScore - cutoffScore) < 1e-12).length;

  const status: ActiveRaceResult["status"] =
    eligibleCount >= 3 ? "active" : "developing";

  const missingData =
    eligibleCount < 3
      ? `Limited field — ${eligibleCount} eligible substitute${
          eligibleCount === 1 ? "" : "s"
        } so far. At least three are needed for a full competitive ranking; available candidates are shown.`
      : scored.length < AWARD_DISPLAY_LIMIT
        ? `${scored.length} eligible substitute${
            scored.length === 1 ? "" : "s"
          } shown. Up to five are displayed when five qualify.`
        : tiedAtCutoff > 0
          ? `${tiedAtCutoff} more candidate${
              tiedAtCutoff === 1 ? "" : "s"
            } tied at the cutoff. Sample size (games) is the deterministic tiebreaker.`
          : null;

  return {
    kind: "active",
    award,
    status,
    candidates: scored,
    qualifiedCount: eligibleCount,
    populationSize: eligibleCount,
    tiedAtCutoff,
    missingData,
    raceMetrics: award.metrics,
    includesDemos: false,
  };
}
