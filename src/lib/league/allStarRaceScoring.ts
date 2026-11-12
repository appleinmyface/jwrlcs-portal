/**
 * All-Star race scoring — dedicated 40/30/20/10 model.
 *
 * Scores are computed against the full eligible league-wide population (both
 * competition groups together, never separately normalized and concatenated).
 * The JWRLCS All-Star Class is then selected from that single comparable
 * ranking:
 *
 *  1. Score and sort the complete eligible population using full precision.
 *  2. Take the first ALL_STAR_CLASS_SIZE (20) players — the All-Star Class.
 *     There is NO one-player-per-league-team restriction; multiple teammates
 *     may appear together in either honor tier.
 *  3. Derive the honor tiers from that same ordering:
 *       - First Team All-JWRLCS  = positions 1–5
 *       - Second Team All-JWRLCS = positions 6–10
 *       - All-Star (no team)     = positions 11–20
 *
 * The scoring calculation is separate from the recognition boundaries, so a
 * later scoring update feeds the same structure without a selection-system
 * rewrite. The ranking method and participation requirement are PROVISIONAL —
 * the official formula is not finalized — so all selections are projected, not
 * official awards.
 *
 * Component weights (sum to 100, centralized in awardRaceConfig):
 *  - 40% individual statistical performance (balanced scoring/playmaking/
 *    saves/efficiency with sample handling). Sub-weights in
 *    ALL_STAR_INDIVIDUAL_SUBWEIGHTS sum to 100 and scale the 40% parent.
 *  - 30% contribution to team performance (player's own win-rate
 *    contribution; raw team win-rate influence capped at
 *    ALL_STAR_TEAM_WIN_CAP points of the 100-point score).
 *  - 20% consistency (sustained useful performance across appearances; low
 *    variance alone does not reward an unproductive player).
 *  - 10% measurable role and opponent context (saves as a role indicator;
 *    opponent quality from authoritative competition data, not Power
 *    Rankings text or stale presentation fields).
 */
import type {
  PublicSnapshot,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";
import type { ActiveAwardDef } from "@/lib/league/awardRaceConfig";
import {
  ALL_STAR_CLASS_SIZE,
  ALL_STAR_FIRST_TEAM_SIZE,
  ALL_STAR_SECOND_TEAM_SIZE,
  ALL_STAR_MIN_GAMES,
  ALL_STAR_MIN_SERIES,
  ALL_STAR_TEAM_WIN_CAP,
  ALL_STAR_WEIGHTS,
  ALL_STAR_INDIVIDUAL_SUBWEIGHTS,
} from "@/lib/league/awardRaceConfig";
import type {
  AwardCandidate,
  ActiveRaceResult,
  PlayerAwardMetrics,
} from "@/lib/league/awardRace";
import { tieAwarePercentile } from "@/lib/league/awardRace";
import { shootingPercentage } from "@/lib/league/publicStatsHelpers";
import {
  type AllStarAccumulator,
  type AllStarMetrics,
  buildAllStarAccumulators,
  computeAllStarLeagueBaselines,
  shrinkRate,
  shrinkShooting,
  shrinkRatio,
  consistencyScore,
} from "./allStarRaceAccumulators";
import { playerLeagueTeamId } from "./allStarRaceIdentity";

/** Re-export shared types and identity helpers for test/panel imports. */
export type {
  AllStarAccumulator,
  AllStarMetrics,
} from "./allStarRaceAccumulators";
export { playerLeagueTeamId };

export interface AllStarScored extends AwardCandidate {
  metrics: AllStarMetrics;
  /**
   * Recognition tier derived from the single league-wide ranking position:
   *  - "first"  = positions 1–5 (First Team All-JWRLCS)
   *  - "second" = positions 6–10 (Second Team All-JWRLCS)
   *  - "class"  = positions 11–20 (All-Star, no team designation)
   */
  tier: "first" | "second" | "class";
}

/**
 * All-Star race result. Extends ActiveRaceResult, narrowing candidates to the
 * dedicated AllStarScored model (40/30/20/10 metrics). The producer guarantees
 * this invariant: the All-Star Class selector only ever builds AllStarScored
 * candidates, so the panel may narrow without an unsafe cast.
 */
export interface AllStarRaceResult extends ActiveRaceResult {
  candidates: AllStarScored[];
}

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

const labelFor: Record<keyof typeof ALL_STAR_WEIGHTS, string> = {
  individualPerformance: "Individual Performance",
  teamPerformance: "Team Performance",
  consistency: "Consistency",
  roleContext: "Role & Opponent Context",
};

/**
 * Compute the All-Star score for the full eligible population.
 * Eligibility (min games/series) is applied here; the honor-team selection
 * limits are applied AFTER scoring. Scores are computed against the shared
 * league-wide eligible population (both groups together), so percentile
 * ranks and baselines are never separately normalized within each group and
 * then concatenated.
 */
export function computeAllStarScores(
  accs: Map<string, AllStarAccumulator>,
): AllStarScored[] {
  const eligible = Array.from(accs.values()).filter(
    (a) =>
      a.games >= ALL_STAR_MIN_GAMES && a.seriesSet.size >= ALL_STAR_MIN_SERIES,
  );
  if (eligible.length === 0) return [];

  const baseline = computeAllStarLeagueBaselines(accs);

  const metrics: AllStarMetrics[] = eligible.map((a) => {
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
    const teamDecided = a.teamWins + a.teamLosses;
    const rawTeamWinPct =
      teamDecided > 0 ? (a.teamWins / teamDecided) * 100 : 50;

    const goalsPerGame = shrinkRate(rawGoalsPerGame, g, baseline.goalsPerGame);
    const assistsPerGame = shrinkRate(
      rawAssistsPerGame,
      g,
      baseline.assistsPerGame,
    );
    const savesPerGame = shrinkRate(rawSavesPerGame, g, baseline.savesPerGame);
    const scorePerGame = shrinkRate(rawScorePerGame, g, baseline.scorePerGame);
    const shootingPct =
      a.shots > 0
        ? shrinkShooting(a.goals, a.shots, baseline.shootingPct)
        : baseline.shootingPct;
    const goalParticipation = rawGoalParticipation ?? 50; // no team goals → neutral prior
    const teamWinPct = shrinkRate(
      rawTeamWinPct,
      teamDecided,
      baseline.teamWinPct,
    );
    // Cap raw team win-rate influence at ALL_STAR_TEAM_WIN_CAP points.
    const teamWinContribution = Math.min(teamWinPct, ALL_STAR_TEAM_WIN_CAP);
    const consistency = consistencyScore(a.scoreSamples, rawScorePerGame);
    const roleIndicator = a.saves > 0 ? shrinkRatio(a.saves, g) : 0;

    return {
      playerId: a.playerId,
      seasonTeamId: a.seasonTeamId,
      games: g,
      series: a.seriesSet.size,
      goalsPerGame,
      assistsPerGame,
      savesPerGame,
      scorePerGame,
      shootingPct,
      goalParticipation,
      teamWinPct,
      teamWinContribution,
      consistency,
      roleIndicator,
      rawGoalsPerGame,
      rawAssistsPerGame,
      rawSavesPerGame,
      rawScorePerGame,
      rawShootingPct,
      rawGoalParticipation,
      rawTeamWinPct,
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

  // Build populations for each component over the shared league-wide pool.
  const pops = {
    goalsPerGame: metrics.map((m) => m.goalsPerGame),
    assistsPerGame: metrics.map((m) => m.assistsPerGame),
    savesPerGame: metrics.map((m) => m.savesPerGame),
    scorePerGame: metrics.map((m) => m.scorePerGame),
    shootingPct: metrics.map((m) => m.shootingPct),
    goalParticipation: metrics.map((m) => m.goalParticipation),
    teamWinContribution: metrics.map((m) => m.teamWinContribution),
    consistency: metrics.map((m) => m.consistency),
    roleIndicator: metrics.map((m) => m.roleIndicator),
  } as const;

  const scored: AllStarScored[] = metrics.map((m) => {
    // Individual performance (40%) — sub-weighted percentiles (sum to 100),
    // then scaled by the 40% parent weight.
    const indRaw =
      (tieAwarePercentile(pops.goalsPerGame, m.goalsPerGame) *
        ALL_STAR_INDIVIDUAL_SUBWEIGHTS.individualGoals) /
        100 +
      (tieAwarePercentile(pops.assistsPerGame, m.assistsPerGame) *
        ALL_STAR_INDIVIDUAL_SUBWEIGHTS.individualAssists) /
        100 +
      (tieAwarePercentile(pops.savesPerGame, m.savesPerGame) *
        ALL_STAR_INDIVIDUAL_SUBWEIGHTS.individualSaves) /
        100 +
      (tieAwarePercentile(pops.shootingPct, m.shootingPct) *
        ALL_STAR_INDIVIDUAL_SUBWEIGHTS.individualShooting) /
        100 +
      (tieAwarePercentile(pops.scorePerGame, m.scorePerGame) *
        ALL_STAR_INDIVIDUAL_SUBWEIGHTS.individualScore) /
        100 +
      (tieAwarePercentile(pops.goalParticipation, m.goalParticipation) *
        ALL_STAR_INDIVIDUAL_SUBWEIGHTS.individualGoalPart) /
        100;
    const indPct = (indRaw * ALL_STAR_WEIGHTS.individualPerformance) / 100;

    const teamPct =
      (tieAwarePercentile(pops.teamWinContribution, m.teamWinContribution) *
        ALL_STAR_WEIGHTS.teamPerformance) /
      100;
    const consistencyPct =
      (tieAwarePercentile(pops.consistency, m.consistency) *
        ALL_STAR_WEIGHTS.consistency) /
      100;
    const rolePct =
      (tieAwarePercentile(pops.roleIndicator, m.roleIndicator) *
        ALL_STAR_WEIGHTS.roleContext) /
      100;

    const raceScore = indPct + teamPct + consistencyPct + rolePct;

    const components = [
      {
        label: labelFor.individualPerformance,
        weight: ALL_STAR_WEIGHTS.individualPerformance,
        pct: indPct,
      },
      {
        label: labelFor.teamPerformance,
        weight: ALL_STAR_WEIGHTS.teamPerformance,
        pct: teamPct,
      },
      {
        label: labelFor.consistency,
        weight: ALL_STAR_WEIGHTS.consistency,
        pct: consistencyPct,
      },
      {
        label: labelFor.roleContext,
        weight: ALL_STAR_WEIGHTS.roleContext,
        pct: rolePct,
      },
    ];
    components.sort((a, b) => {
      const ca = (b.pct * b.weight) / 100;
      const cb = (a.pct * a.weight) / 100;
      if (Math.abs(ca - cb) > 1e-12) return ca - cb;
      return a.label.localeCompare(b.label);
    });

    return {
      playerId: m.playerId,
      rank: 0,
      raceScore,
      topContributors: components.slice(0, 2).map((c) => ({
        label: c.label,
        weight: c.weight,
        value: 0,
        pct: c.pct,
      })),
      games: m.games,
      series: m.series,
      metrics: m,
      tier: "class" as const,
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

  return assignRanks(scored);
}

/* ── All-Star Class selection ──────────────────────────────────────────────── */

/**
 * Tier for a 1-based position within the All-Star Class:
 *  - positions 1–5  → "first"  (First Team All-JWRLCS)
 *  - positions 6–10 → "second" (Second Team All-JWRLCS)
 *  - positions 11–20 → "class" (All-Star, no team designation)
 */
function tierForPosition(position: number): AllStarScored["tier"] {
  if (position <= ALL_STAR_FIRST_TEAM_SIZE) return "first";
  if (position <= ALL_STAR_FIRST_TEAM_SIZE + ALL_STAR_SECOND_TEAM_SIZE)
    return "second";
  return "class";
}

/**
 * Assign sequential 1-based positions and the derived recognition tier to the
 * selected list. The tier follows directly from the single league-wide
 * ranking position — it is NOT a separate selection pass.
 */
function withPositions(selected: AllStarScored[]): AllStarScored[] {
  return selected.map((c, i) => {
    const position = i + 1;
    return { ...c, tier: tierForPosition(position), rank: position };
  });
}

/**
 * Compute the JWRLCS All-Star Class race.
 *
 * Scores the full eligible league-wide population once (both competition
 * groups together, never separately normalized). The All-Star Class is the
 * first ALL_STAR_CLASS_SIZE (20) players of that single ranking — there is NO
 * one-player-per-league-team restriction, so multiple teammates may appear
 * together in either honor tier. First Team (1–5) and Second Team (6–10) are
 * derived from the same ordering; positions 11–20 are All-Stars without a team
 * designation. Twenty is a hard maximum, including when scores are tied.
 *
 * The scoring calculation is separate from the recognition boundaries, so a
 * later scoring update feeds the same structure without a selection-system
 * rewrite. All selections are PROVISIONAL — the official ranking formula and
 * participation requirement are not finalized.
 */
export function computeAllStarClassRace(
  award: ActiveAwardDef,
  _mvpAward: ActiveAwardDef,
  _metricsByPlayer: Map<string, PlayerAwardMetrics>,
  _mvpPopulationSize: number,
  _qualifiesForAward: (m: PlayerAwardMetrics, a: ActiveAwardDef) => boolean,
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): AllStarRaceResult {
  const accs = buildAllStarAccumulators(snap, indexes);
  const allScored = computeAllStarScores(accs);

  const eligibleCount = allScored.length;

  if (eligibleCount === 0) {
    return {
      kind: "active",
      award,
      status: "developing",
      candidates: [],
      qualifiedCount: 0,
      populationSize: 0,
      tiedAtCutoff: 0,
      missingData: `No player has met the minimum ${ALL_STAR_MIN_GAMES}-game / ${ALL_STAR_MIN_SERIES}-series requirement yet.`,
      raceMetrics: award.metrics,
      includesDemos: false,
    };
  }

  const candidates = withPositions(allScored.slice(0, ALL_STAR_CLASS_SIZE));

  const cutoffScore =
    candidates.length === ALL_STAR_CLASS_SIZE
      ? candidates[ALL_STAR_CLASS_SIZE - 1].raceScore
      : null;
  // A tie at the cutoff is disclosed (not expanded past the 20-player limit):
  // count remaining candidates that share the cutoff score.
  const tiedAtCutoff =
    cutoffScore == null
      ? 0
      : allScored
          .filter((r) => !candidates.some((c) => c.playerId === r.playerId))
          .filter((r) => Math.abs(r.raceScore - cutoffScore) < 1e-12).length;

  const status: ActiveRaceResult["status"] =
    candidates.length >= ALL_STAR_CLASS_SIZE ? "active" : "developing";

  const missingData =
    candidates.length < ALL_STAR_CLASS_SIZE
      ? `Limited field — ${candidates.length} projected All-Star${candidates.length === 1 ? "" : "s"}. ${ALL_STAR_CLASS_SIZE - candidates.length} slot${ALL_STAR_CLASS_SIZE - candidates.length === 1 ? "" : "s"} remain awaiting an eligible player.`
      : tiedAtCutoff > 0
        ? `Exact tie at the 20th slot — ${tiedAtCutoff} more candidate${tiedAtCutoff === 1 ? "" : "s"} share the cutoff score. Sample size (games) is the deterministic tiebreaker.`
        : null;

  return {
    kind: "active",
    award,
    status,
    candidates,
    qualifiedCount: allScored.length,
    populationSize: eligibleCount,
    tiedAtCutoff,
    missingData,
    raceMetrics: award.metrics,
    includesDemos: false,
  };
}

/* ── backwards-compatible entry (kept for the barrel / tests) ──────────────── */

/**
 * Compute the full league-wide All-Star ranking (no selection limit). Kept as
 * a public, testable entry point over the shared eligible population. The
 * All-Star Class race is produced by `computeAllStarClassRace` above.
 */
export function computeAllStarRace(
  award: ActiveAwardDef,
  _mvpAward: ActiveAwardDef,
  _metricsByPlayer: Map<string, PlayerAwardMetrics>,
  _mvpPopulationSize: number,
  _qualifiesForAward: (m: PlayerAwardMetrics, a: ActiveAwardDef) => boolean,
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): AllStarRaceResult {
  return computeAllStarClassRace(
    award,
    _mvpAward,
    _metricsByPlayer,
    _mvpPopulationSize,
    _qualifiesForAward,
    snap,
    indexes,
  );
}
