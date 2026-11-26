/**
 * Shared Playmaker scoring core (consolidated JWRLCS awards revision plan).
 *
 * QA-only: NOT connected to any live award scorer, player rating, Stats
 * leaderboard, winner selection, or finalization. This is a bounded,
 * reusable primitive. Existing live scorers are unchanged; this module
 * deliberately does not modify them or their consumers.
 *
 * Contract
 * --------
 * Accept the complete, already-qualified statistical population with
 * prepared per-series metrics. Participation eligibility, source validation,
 * and minimum race-population gates belong to the later snapshot adapter.
 *
 * Weights:
 *   Assists/Game                      50%
 *   Team Goals Assisted Percentage    30%
 *   Performance Consistency           10%
 *   Adjusted Demolitions/Game         10%
 *
 * Team Goals Assisted Percentage = player assists / official team goals
 * during the player's appearances. Inputs use fractions. This is NOT share
 * of teammate assists, goals-plus-assists share, or a separate team
 * goals/game component.
 *
 * Reuse `computeHybridNormalization` (25% percentile / 75% magnitude) for
 * the three season metrics. Reuse the existing Playmaker consistency
 * category (Assists/Game 100%) via `computeConsistency`. The consistency
 * result is applied at its 10% weight exactly once — it is NOT normalized
 * again.
 *
 * Adjusted demolitions are prepared inputs. Do not substitute raw demolition
 * rates or restore the old fallback formula.
 *
 * Missing or invalid required inputs produce an explicit unavailable result.
 * Weights are never redistributed. Full precision is preserved.
 */

import {
  computeHybridNormalization,
  type HybridNormalizationResult,
  type HybridMemberResult,
} from "./hybridNormalization";
import {
  computeConsistency,
  CONSISTENCY_WEIGHT,
  type ConsistencyOutput,
  type ConsistencyCategory,
  type SeriesInput,
  type MetricPopulation,
  type SeriesMetricKey,
} from "./seriesConsistency";

/* ── weights ──────────────────────────────────────────────────────────── */

export const PLAYMAKER_WEIGHTS = {
  assistsPerGame: 50,
  teamGoalsAssisted: 30,
  consistency: 10,
  adjustedDemolitionsPerGame: 10,
} as const;

/* ── candidate input ─────────────────────────────────────────────────────── */

export interface PlaymakerCandidate {
  /** Stable player identifier. */
  playerId: string;
  /** Assists per game (season rate). */
  assistsPerGame: number;
  /** Team Goals Assisted fraction (player assists / official team goals
   *  during appearances). */
  teamGoalsAssisted: number;
  /** Adjusted demolitions per game from the verified-data helper. */
  adjustedDemolitionsPerGame: number;
  /** Per-series metrics for consistency calculation. */
  series: SeriesInput[];
}

/* ── component breakdown ─────────────────────────────────────────────────── */

export interface PlaymakerComponentBreakdown {
  key: string;
  /** Weight (out of 100). */
  weight: number;
  /** Raw input value. */
  value: number;
  /** Hybrid normalization score (0–100). */
  hybridScore: number;
  /** hybridScore × weight / 100. */
  weightedContribution: number;
  /** Normalization member detail (when applicable). */
  member?: HybridMemberResult;
}

/* ── candidate result ────────────────────────────────────────────────────── */

export interface PlaymakerCandidateResult {
  playerId: string;
  /** Final Playmaker score (sum of weighted contributions). */
  playmakerScore: number;
  /** Shared statistical rank (1 = best). */
  rank: number;
  /** Component breakdowns. */
  components: PlaymakerComponentBreakdown[];
  /** Consistency calculation output. */
  consistency: ConsistencyOutput;
  /** Raw season inputs. */
  raw: {
    assistsPerGame: number;
    teamGoalsAssisted: number;
    adjustedDemolitionsPerGame: number;
  };
}

/* ── output ─────────────────────────────────────────────────────────────── */

export interface PlaymakerScoringSuccess {
  kind: "ok";
  candidates: PlaymakerCandidateResult[];
  /** Candidates sorted by score descending, with shared ranks. */
  ranking: PlaymakerCandidateResult[];
  /** Qualified population size. */
  populationSize: number;
}

export type PlaymakerScoringOutput =
  PlaymakerScoringSuccess | { kind: "unavailable"; reason: string };

/* ── internal helpers ─────────────────────────────────────────────────────── */

/** Metric keys for Playmaker season normalization. */
type PlaymakerSeasonMetricKey =
  "assistsPerGame" | "teamGoalsAssisted" | "adjustedDemolitionsPerGame";

/** Build a normalization population for one metric across all candidates. */
function buildPopulation(
  candidates: PlaymakerCandidate[],
  key: PlaymakerSeasonMetricKey,
  direction: "higher" | "lower",
): { values: number[]; direction: "higher" | "lower" } {
  const values = candidates.map((c) => c[key] as number);
  return { values, direction };
}

/** Compute a single metric's hybrid normalization for all candidates. */
function normalizeMetric(
  candidates: PlaymakerCandidate[],
  key: PlaymakerSeasonMetricKey,
  direction: "higher" | "lower",
): HybridNormalizationResult {
  const { values } = buildPopulation(candidates, key, direction);
  return computeHybridNormalization(values, direction);
}

/**
 * Assign shared ranks. Candidates with identical scores share the same
 * rank; the next distinct score skips ranks (e.g. [50, 50, 48] → 1, 1, 3).
 */
function assignSharedRanks(
  sorted: PlaymakerCandidateResult[],
): PlaymakerCandidateResult[] {
  let rank = 1;
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && sorted[i].playmakerScore !== sorted[i - 1].playmakerScore) {
      rank = i + 1;
    }
    sorted[i].rank = rank;
  }
  return sorted;
}

/* ── main entry point ────────────────────────────────────────────────────── */

/**
 * Compute Playmaker scores for the complete qualified population.
 *
 * @param candidates  The full statistically qualified candidate population
 *                    with prepared season metrics and per-series inputs.
 */
export function computePlaymakerScores(
  candidates: PlaymakerCandidate[],
): PlaymakerScoringOutput {
  if (!Array.isArray(candidates) || candidates.length === 0) {
    return { kind: "unavailable", reason: "empty candidate population" };
  }

  // Validate every candidate has finite, non-negative required inputs.
  for (const c of candidates) {
    const fields: [string, number][] = [
      ["assistsPerGame", c.assistsPerGame],
      ["teamGoalsAssisted", c.teamGoalsAssisted],
      ["adjustedDemolitionsPerGame", c.adjustedDemolitionsPerGame],
    ];
    for (const [name, val] of fields) {
      if (
        val === null ||
        val === undefined ||
        !Number.isFinite(val) ||
        val < 0
      ) {
        return {
          kind: "unavailable",
          reason: `invalid ${name} for player ${c.playerId}`,
        };
      }
    }
    if (!Array.isArray(c.series) || c.series.length === 0) {
      return {
        kind: "unavailable",
        reason: `missing series inputs for player ${c.playerId}`,
      };
    }
  }

  // Normalize the three season metrics across the full population.
  const assistsNorm = normalizeMetric(candidates, "assistsPerGame", "higher");
  if (assistsNorm.kind !== "ok") {
    return {
      kind: "unavailable",
      reason: `assistsPerGame normalization unavailable: ${"reason" in assistsNorm ? assistsNorm.reason : "unknown"}`,
    };
  }

  const tgaNorm = normalizeMetric(candidates, "teamGoalsAssisted", "higher");
  if (tgaNorm.kind !== "ok") {
    return {
      kind: "unavailable",
      reason: `teamGoalsAssisted normalization unavailable: ${"reason" in tgaNorm ? tgaNorm.reason : "unknown"}`,
    };
  }

  const demoNorm = normalizeMetric(
    candidates,
    "adjustedDemolitionsPerGame",
    "higher",
  );
  if (demoNorm.kind !== "ok") {
    return {
      kind: "unavailable",
      reason: `adjustedDemolitionsPerGame normalization unavailable: ${"reason" in demoNorm ? demoNorm.reason : "unknown"}`,
    };
  }

  // Build the qualified season population for consistency (Assists/Game).
  const consistencyPopulation: MetricPopulation = {
    key: "assistsPerGame" as SeriesMetricKey,
    direction: "higher",
    values: candidates.map((c) => c.assistsPerGame),
  };
  const consistencyPopulations = new Map<SeriesMetricKey, MetricPopulation>([
    ["assistsPerGame", consistencyPopulation],
  ]);

  // Compute each candidate's score.
  const results: PlaymakerCandidateResult[] = candidates.map((c, i) => {
    const assistsMember = assistsNorm.members[i];
    const tgaMember = tgaNorm.members[i];
    const demoMember = demoNorm.members[i];

    // Consistency for this candidate's series.
    const consistency: ConsistencyOutput = computeConsistency(
      "playmaker" as ConsistencyCategory,
      c.series,
      consistencyPopulations,
    );

    const components: PlaymakerComponentBreakdown[] = [
      {
        key: "assistsPerGame",
        weight: PLAYMAKER_WEIGHTS.assistsPerGame,
        value: c.assistsPerGame,
        hybridScore: assistsMember.hybridScore,
        weightedContribution:
          (assistsMember.hybridScore * PLAYMAKER_WEIGHTS.assistsPerGame) / 100,
        member: assistsMember,
      },
      {
        key: "teamGoalsAssisted",
        weight: PLAYMAKER_WEIGHTS.teamGoalsAssisted,
        value: c.teamGoalsAssisted,
        hybridScore: tgaMember.hybridScore,
        weightedContribution:
          (tgaMember.hybridScore * PLAYMAKER_WEIGHTS.teamGoalsAssisted) / 100,
        member: tgaMember,
      },
      {
        key: "adjustedDemolitionsPerGame",
        weight: PLAYMAKER_WEIGHTS.adjustedDemolitionsPerGame,
        value: c.adjustedDemolitionsPerGame,
        hybridScore: demoMember.hybridScore,
        weightedContribution:
          (demoMember.hybridScore *
            PLAYMAKER_WEIGHTS.adjustedDemolitionsPerGame) /
          100,
        member: demoMember,
      },
    ];

    // Consistency component.
    let consistencyContribution = 0;
    if (consistency.kind === "ok") {
      consistencyContribution =
        (consistency.consistencyScore * PLAYMAKER_WEIGHTS.consistency) / 100;
    }
    components.push({
      key: "consistency",
      weight: PLAYMAKER_WEIGHTS.consistency,
      value: consistency.kind === "ok" ? consistency.consistencyScore : 0,
      hybridScore: consistency.kind === "ok" ? consistency.consistencyScore : 0,
      weightedContribution: consistencyContribution,
    });

    const playmakerScore = components.reduce(
      (sum, comp) => sum + comp.weightedContribution,
      0,
    );

    return {
      playerId: c.playerId,
      playmakerScore,
      rank: 0, // assigned after sorting
      components,
      consistency,
      raw: {
        assistsPerGame: c.assistsPerGame,
        teamGoalsAssisted: c.teamGoalsAssisted,
        adjustedDemolitionsPerGame: c.adjustedDemolitionsPerGame,
      },
    };
  });

  // Sort by score descending for ranking; deterministic by playerId tiebreak.
  const ranking = [...results].sort((a, b) => {
    if (b.playmakerScore !== a.playmakerScore) {
      return b.playmakerScore - a.playmakerScore;
    }
    return a.playerId < b.playerId ? -1 : a.playerId > b.playerId ? 1 : 0;
  });

  const ranked = assignSharedRanks(ranking);

  // Sync ranks back onto the unsorted candidates array so both expose ranks.
  const rankByPlayer = new Map<string, number>();
  for (const r of ranked) rankByPlayer.set(r.playerId, r.rank);
  for (const c of results) c.rank = rankByPlayer.get(c.playerId) ?? 0;

  return {
    kind: "ok",
    candidates: results,
    ranking: ranked,
    populationSize: candidates.length,
  };
}
