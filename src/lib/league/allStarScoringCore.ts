/**
 * All-Star scoring core (consolidated JWRLCS awards revision plan).
 *
 * QA-only: NOT connected to any live award scorer, player rating, Stats
 * leaderboard, winner selection, recognition tiers, or finalization. This is
 * a bounded, reusable primitive. Existing live scorers are unchanged.
 *
 * Contract
 * --------
 * Accept a supplied, already-qualified candidate population containing:
 *  - Stable player identities.
 *  - Required season-level statistical values.
 *  - Prepared per-series metrics and appearance counts.
 *
 * Participation eligibility, source validation, and minimum race-population
 * gates belong to the later snapshot adapter. This core assumes its inputs
 * are already qualified and complete.
 *
 * Scoring components (weights sum to 100%):
 *   Goals/Game                 20%
 *   Assists/Game              17.5%
 *   Saves/Game                15%
 *   Score/Game                5%
 *   Shots/Game                5%
 *   Adjusted Shooting         2.5%
 *   Team Impact Share         15%
 *   Performance Consistency   10%
 *   Team Series-Win %         5%
 *   Team Game-Win %           5%
 *
 * The nine statistical components use the shared 25/75 hybrid normalization
 * (`computeHybridNormalization`) over the supplied qualified population.
 * Consistency is already a calculated 0–100 score: its 10% weight is applied
 * directly, without normalizing it again.
 *
 * Consistency is computed via the existing All-Star consistency calculator
 * (`computeConsistency`) against the fixed season populations, applying its
 * 10% contribution exactly once.
 *
 * Returns every candidate's score and component breakdown without display
 * truncation. Rejects incomplete or invalid prepared inputs explicitly — no
 * silent candidate removal, no missing-value-to-zero substitution, no weight
 * redistribution.
 */

import {
  computeHybridNormalization,
  type HybridDirection,
} from "./hybridNormalization";
import {
  computeConsistency,
  type ConsistencyCategory,
  type SeriesInput,
  type SeriesMetricKey,
  type MetricPopulation,
  type ConsistencyOutput,
} from "./seriesConsistency";

/* ── types ───────────────────────────────────────────────────────────────── */

export type AllStarStatKey =
  | "goalsPerGame"
  | "assistsPerGame"
  | "savesPerGame"
  | "scorePerGame"
  | "shotsPerGame"
  | "adjustedShooting"
  | "teamImpactShare"
  | "teamSeriesWinPct"
  | "teamGameWinPct";

/** A prepared candidate with season-level stats and per-series metrics. */
export interface AllStarCandidate {
  playerId: string;
  goalsPerGame: number;
  assistsPerGame: number;
  savesPerGame: number;
  scorePerGame: number;
  shotsPerGame: number;
  adjustedShooting: number;
  teamImpactShare: number;
  teamSeriesWinPct: number;
  teamGameWinPct: number;
  /** Per-series inputs for the consistency calculation. */
  series: SeriesInput[];
}

/** Per-component normalization result for a candidate. */
export interface AllStarComponentScore {
  key: AllStarStatKey | "consistency";
  rawValue: number;
  populationSize: number;
  populationMean: number;
  percentile: number;
  magnitude: number;
  hybridScore: number;
  weight: number;
  weightedContribution: number;
}

/** Full candidate result. */
export interface AllStarCandidateResult {
  consistency?: ConsistencyOutput;
  playerId: string;
  components: AllStarComponentScore[];
  /** Sum of weighted contributions (0–100). */
  allStarScore: number;
  /** Shared rank (1-based). */
  rank: number | null;
}

export interface AllStarScoringResult {
  candidates: AllStarCandidateResult[];
  /** Full ranking before any display limit. */
  ranking: AllStarCandidateResult[];
  limitations: string[];
}

export type AllStarScoringOutput =
  | AllStarScoringResult
  | { kind: "unavailable"; reason: string };

/* ── weights ─────────────────────────────────────────────────────────────── */

export const ALL_STAR_WEIGHTS = {
  goalsPerGame: 20,
  assistsPerGame: 17.5,
  savesPerGame: 15,
  scorePerGame: 5,
  shotsPerGame: 5,
  adjustedShooting: 2.5,
  teamImpactShare: 15,
  consistency: 10,
  teamSeriesWinPct: 5,
  teamGameWinPct: 5,
} as const;

const STAT_DIRECTIONS: Record<AllStarStatKey, HybridDirection> = {
  goalsPerGame: "higher",
  assistsPerGame: "higher",
  savesPerGame: "higher",
  scorePerGame: "higher",
  shotsPerGame: "higher",
  adjustedShooting: "higher",
  teamImpactShare: "higher",
  teamSeriesWinPct: "higher",
  teamGameWinPct: "higher",
};

const STAT_KEYS: AllStarStatKey[] = [
  "goalsPerGame",
  "assistsPerGame",
  "savesPerGame",
  "scorePerGame",
  "shotsPerGame",
  "adjustedShooting",
  "teamImpactShare",
  "teamSeriesWinPct",
  "teamGameWinPct",
];

/* ── validation ──────────────────────────────────────────────────────────── */

function isFiniteNonNeg(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v) && v >= 0;
}

/**
 * Validate a candidate's season-level statistical inputs. Missing or invalid
 * values are rejected explicitly — never coerced to zero.
 */
function validateCandidate(c: AllStarCandidate): string | null {
  if (!c || typeof c !== "object") return "candidate is not an object";
  if (!c.playerId || typeof c.playerId !== "string")
    return "candidate missing playerId";
  for (const key of STAT_KEYS) {
    const v = c[key];
    if (!isFiniteNonNeg(v)) {
      return `candidate ${c.playerId}: ${key} is invalid (${String(v)})`;
    }
  }
  if (!Array.isArray(c.series) || c.series.length === 0) {
    return `candidate ${c.playerId}: series array is empty or missing`;
  }
  return null;
}

/* ── consistency population assembly ─────────────────────────────────────── */

/**
 * Build the fixed qualified season populations for the All-Star consistency
 * calculator. The consistency calculator normalizes per-series metric values
 * against these season-level populations.
 *
 * The All-Star consistency category uses: Goals 20, Assists 17.5, Saves 15,
 * Score 5, Shots 5, Adjusted Shooting 2.5 (divide by 65).
 */
function buildConsistencyPopulations(
  candidates: AllStarCandidate[],
): Map<SeriesMetricKey, MetricPopulation> {
  const populations = new Map<SeriesMetricKey, MetricPopulation>();

  // Only the six statistical metrics that appear in series have a
  // corresponding SeriesMetricKey. The team/win percentage keys are not
  // part of the consistency calculation.
  const seasonToSeriesKey: Partial<Record<AllStarStatKey, SeriesMetricKey>> = {
    goalsPerGame: "goalsPerGame",
    assistsPerGame: "assistsPerGame",
    savesPerGame: "savesPerGame",
    scorePerGame: "scorePerGame",
    shotsPerGame: "shotsPerGame",
    adjustedShooting: "adjustedShooting",
  };

  for (const [seasonKey, seriesKey] of Object.entries(seasonToSeriesKey) as [
    AllStarStatKey,
    SeriesMetricKey,
  ][]) {
    populations.set(seriesKey, {
      key: seriesKey,
      direction: "higher",
      values: candidates.map((c) => c[seasonKey]),
    });
  }

  return populations;
}

/* ── implementation ───────────────────────────────────────────────────────── */

/**
 * Compute the All-Star statistical scores for a supplied qualified population.
 *
 * @param candidates  The already-qualified candidate population.
 */
export function computeAllStarScores(
  candidates: AllStarCandidate[],
): AllStarScoringOutput {
  if (!Array.isArray(candidates)) {
    return { kind: "unavailable", reason: "candidates is not an array" };
  }
  if (candidates.length === 0) {
    return { kind: "unavailable", reason: "empty candidate population" };
  }

  const limitations: string[] = [];

  // Validate every candidate.
  for (let i = 0; i < candidates.length; i++) {
    const reason = validateCandidate(candidates[i]);
    if (reason !== null) {
      return { kind: "unavailable", reason: `candidate ${i}: ${reason}` };
    }
  }

  // Build season normalization populations for the nine statistical components.
  const statPopulations = new Map<AllStarStatKey, number[]>();
  for (const key of STAT_KEYS) {
    statPopulations.set(
      key,
      candidates.map((c) => c[key]),
    );
  }

  // Build consistency populations and compute consistency for each candidate.
  const consistencyPopulations = buildConsistencyPopulations(candidates);
  const consistencyResults = new Map<string, ConsistencyOutput>();
  for (const c of candidates) {
    const consistency = computeConsistency(
      "allStar" as ConsistencyCategory,
      c.series,
      consistencyPopulations,
    );
    consistencyResults.set(c.playerId, consistency);
    if (consistency.kind !== "ok") {
      return {
        kind: "unavailable",
        reason: `consistency unavailable for ${c.playerId}: ${consistency.reason}`,
      };
    }
  }

  // Normalize each statistical component across the qualified population.
  const normalized = new Map<
    AllStarStatKey,
    {
      hybridScore: number;
      populationSize: number;
      populationMean: number;
      percentile: number;
      magnitude: number;
    }[]
  >();

  for (const key of STAT_KEYS) {
    const values = statPopulations.get(key)!;
    const norm = computeHybridNormalization(values, STAT_DIRECTIONS[key]);
    if (norm.kind !== "ok") {
      return {
        kind: "unavailable",
        reason: `normalization unavailable for ${key}: ${norm.reason}`,
      };
    }
    normalized.set(
      key,
      norm.members.map((m) => ({
        hybridScore: m.hybridScore,
        populationSize: m.populationSize,
        populationMean: m.populationMean,
        percentile: m.percentile,
        magnitude: m.magnitude,
      })),
    );
  }

  // Assemble per-candidate results.
  const results: AllStarCandidateResult[] = candidates.map((c, idx) => {
    const components: AllStarComponentScore[] = [];

    // Nine statistical components.
    for (const key of STAT_KEYS) {
      const member = normalized.get(key)![idx];
      const weight = ALL_STAR_WEIGHTS[key] / 100;
      components.push({
        key,
        rawValue: c[key],
        populationSize: member.populationSize,
        populationMean: member.populationMean,
        percentile: member.percentile,
        magnitude: member.magnitude,
        hybridScore: member.hybridScore,
        weight: ALL_STAR_WEIGHTS[key],
        weightedContribution: weight * member.hybridScore,
      });
    }

    // Consistency component (already a 0–100 score; apply weight directly).
    // The earlier loop already returned if any consistency was unavailable,
    // so this is guaranteed to be the "ok" variant. Narrow for TS.
    const consistency = consistencyResults.get(c.playerId)!;
    if (consistency.kind !== "ok") {
      throw new Error(
        `consistency unavailable for ${c.playerId}: ${consistency.reason}`,
      );
    }
    const consistencyScore = consistency.consistencyScore;
    components.push({
      key: "consistency",
      rawValue: consistencyScore,
      populationSize: 0,
      populationMean: 0,
      percentile: 0,
      magnitude: 0,
      hybridScore: consistencyScore,
      weight: ALL_STAR_WEIGHTS.consistency,
      weightedContribution:
        (ALL_STAR_WEIGHTS.consistency / 100) * consistencyScore,
    });

    const allStarScore = components.reduce(
      (sum, comp) => sum + comp.weightedContribution,
      0,
    );

    return {
      playerId: c.playerId,
      components,
      consistency,
      allStarScore,
      rank: null,
    };
  });

  // Rank with shared ranks for ties (full precision).
  const sorted = [...results].sort((a, b) => b.allStarScore - a.allStarScore);
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && sorted[i].allStarScore === sorted[i - 1].allStarScore) {
      sorted[i].rank = sorted[i - 1].rank;
    } else {
      sorted[i].rank = i + 1;
    }
  }

  return {
    candidates: results,
    ranking: sorted,
    limitations,
  };
}
