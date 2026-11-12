/**
 * All-Star race scoring — dedicated 40/30/20/10 model.
 *
 * Scores are computed against the full eligible league-wide population. The
 * two honor teams — First Team All-star and Second Team All-star — are then
 * selected from that single comparable ranking:
 *
 *  1. Score and sort the complete eligible population using full precision.
 *  2. Walk that ranking to select First Team, skipping candidates whose league
 *     team is already represented there, until five players are selected or
 *     the pool is exhausted.
 *  3. Remove only the selected First Team players.
 *  4. Walk the remaining ranking to select Second Team, using a fresh set of
 *     represented league teams.
 *
 * A player skipped for First Team because a teammate was selected remains
 * eligible for Second Team. Each honor team may contain at most one player
 * from each league team; a league team can have one player on First Team and a
 * different player on Second Team. An individual player cannot appear on both.
 * Players from both competition groups compete in the same selection pool —
 * there are no group quotas and no team is guaranteed a representative.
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
  ALL_STAR_SLOTS,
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
   * Selection position within the honor team (1–5). First Team and Second
   * Team each number from 1; this is a display position, not a Starter/
   * Reserve designation.
   */
  selectionRole: "starter" | "reserve";
}

/**
 * All-Star race result. Extends ActiveRaceResult, narrowing candidates to the
 * dedicated AllStarScored model (40/30/20/10 metrics). The producer guarantees
 * this invariant: the honor-team selectors only ever build AllStarScored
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
      selectionRole: "starter" as const,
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

/* ── honor-team selection ─────────────────────────────────────────────────── */

/**
 * Walk a full-precision ranking and select up to `limit` players, skipping any
 * candidate whose league team is already represented in `representedTeams`.
 * `excludePlayers` removes candidates already selected to another honor team
 * (so a First-Team selection cannot also be selected to Second Team).
 *
 * Returns the selected candidates (in selection order) and the set of league
 * team ids that ended up represented. Selection searches beyond the initial
 * top `limit` to fill eligible places — a player skipped because a teammate
 * was already selected remains in the walk.
 */
export function selectHonorTeam(
  ranked: AllStarScored[],
  indexes: SnapshotIndexes,
  limit: number,
  representedTeams: Set<string>,
  excludePlayers: Set<string>,
): { selected: AllStarScored[]; represented: Set<string> } {
  const represented = new Set(representedTeams);
  const selected: AllStarScored[] = [];
  for (const candidate of ranked) {
    if (selected.length >= limit) break;
    if (excludePlayers.has(candidate.playerId)) continue;
    const teamId = playerLeagueTeamId(candidate.playerId, indexes);
    // A player whose league team cannot be resolved cannot bypass the
    // representation limit; treat an unresolved affiliation as its own
    // singleton bucket so at most one such player is selected.
    const bucket = teamId ?? `__unresolved__:${candidate.playerId}`;
    if (represented.has(bucket)) continue;
    represented.add(bucket);
    selected.push({ ...candidate, selectionRole: "starter" });
  }
  return { selected, represented };
}

/** Assign sequential selection positions (1-based) to the selected list. */
function withPositions(selected: AllStarScored[]): AllStarScored[] {
  return selected.map((c, i) => ({
    ...c,
    selectionRole: i < 3 ? "starter" : "reserve",
    rank: i + 1,
  }));
}

/**
 * Compute one All-Star honor-team race (First or Second Team).
 *
 * Scores the full eligible league-wide population once. First Team walks the
 * ranking with a one-player-per-team cap. Second Team removes the First Team
 * selections and walks the remaining ranking with a fresh represented-teams
 * set. Five is a hard maximum per honor team, including when scores are tied.
 *
 * `firstTeamPlayerIds` must be empty for the First Team award and the set of
 * First Team selected player ids for the Second Team award.
 */
export function computeHonorTeamRace(
  award: ActiveAwardDef,
  _mvpAward: ActiveAwardDef,
  _metricsByPlayer: Map<string, PlayerAwardMetrics>,
  _mvpPopulationSize: number,
  _qualifiesForAward: (m: PlayerAwardMetrics, a: ActiveAwardDef) => boolean,
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
  firstTeamPlayerIds: Set<string>,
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
    };
  }

  const { selected } = selectHonorTeam(
    allScored,
    indexes,
    ALL_STAR_SLOTS,
    new Set<string>(),
    firstTeamPlayerIds,
  );

  const candidates = withPositions(selected);

  const cutoffScore =
    candidates.length === ALL_STAR_SLOTS
      ? candidates[ALL_STAR_SLOTS - 1].raceScore
      : null;
  // A tie at the cutoff is disclosed: count remaining candidates (excluding
  // those already selected to First Team) that share the cutoff score.
  const tiedAtCutoff =
    cutoffScore == null
      ? 0
      : allScored
          .filter(
            (r) =>
              !firstTeamPlayerIds.has(r.playerId) &&
              !candidates.some((c) => c.playerId === r.playerId),
          )
          .filter((r) => Math.abs(r.raceScore - cutoffScore) < 1e-12).length;

  const status: ActiveRaceResult["status"] =
    candidates.length >= ALL_STAR_SLOTS ? "active" : "developing";

  const honorLabel =
    award.honorTeam === "second" ? "Second Team" : "First Team";

  const missingData =
    candidates.length < ALL_STAR_SLOTS
      ? `Limited field — ${candidates.length} selection${candidates.length === 1 ? "" : "s"} on ${honorLabel}. ${ALL_STAR_SLOTS - candidates.length} slot${ALL_STAR_SLOTS - candidates.length === 1 ? "" : "s"} remain awaiting an eligible player from an unrepresented league team.`
      : tiedAtCutoff > 0
        ? `Exact tie at the fifth slot — ${tiedAtCutoff} more candidate${tiedAtCutoff === 1 ? "" : "s"} share the cutoff score. Sample size (games) is the deterministic tiebreaker.`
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
  };
}

/* ── backwards-compatible entry (kept for the barrel / tests) ──────────────── */

/**
 * Compute the full league-wide All-Star ranking (no selection limit, no
 * one-per-team cap). Kept as a public, testable entry point over the shared
 * eligible population. The honor-team races are produced by
 * `computeHonorTeamRace` above.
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
    };
  }
  const candidates = withPositions(allScored.slice(0, ALL_STAR_SLOTS));
  return {
    kind: "active",
    award,
    status: candidates.length >= ALL_STAR_SLOTS ? "active" : "developing",
    candidates,
    qualifiedCount: allScored.length,
    populationSize: eligibleCount,
    tiedAtCutoff: 0,
    missingData: null,
  };
}
