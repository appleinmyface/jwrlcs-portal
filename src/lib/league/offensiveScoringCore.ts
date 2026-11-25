/**
 * Offensive Engine scoring core (consolidated JWRLCS awards revision plan).
 *
 * QA-only: NOT connected to any live award scorer, player rating, Stats
 * leaderboard, winner selection, recognition tiers, or finalization. This is
 * a bounded, reusable primitive. Existing live scorers are unchanged.
 *
 * Contract
 * --------
 * Accept a supplied, already-qualified candidate population containing:
 *  - Stable player identities.
 *  - Required season-level statistical values (fractions, not percentages).
 *  - Prepared per-series metrics and appearance counts.
 *
 * Participation eligibility, source validation, and minimum race-population
 * gates belong to a later snapshot adapter. This core assumes its inputs are
 * already qualified and complete.
 *
 * Scoring components (weights sum to 100%):
 *   Goals/Game                          35%
 *   Share of Team Goals                 25%
 *   Assists/Game                        15%
 *   Shots/Game                          10%
 *   Performance Consistency             10%
 *   Adjusted Shooting Percentage         5%
 *
 * "Share of Team Goals" is player goals divided by official team goals during
 * the player's appearances. It is distinct from Team Impact Share and from
 * goals-plus-assists share. Inputs use fractions (0–1), not formatted
 * percentages.
 *
 * The five season metrics use the shared 25% percentile / 75% magnitude blend
 * (`computeHybridNormalization`) over the supplied qualified population.
 *
 * Consistency reuses the existing Offensive Engine consistency calculation
 * (`computeConsistency` with category "offensiveEngine"): Goals/Game 35/60,
 * Assists/Game 15/60, Shots/Game 10/60, series evaluated against the fixed
 * qualified season population, Q25 via the existing helper. Its 10%
 * contribution is applied exactly once and is NOT normalized again.
 *
 * Returns every candidate's score, component breakdown, series consistency
 * details, and shared statistical rank without display truncation. Rejects
 * incomplete or invalid prepared inputs explicitly — no silent candidate
 * removal, no missing-value-to-zero substitution, no weight redistribution.
 *
 * No team-win, demolition, playoff, or MVP-exclusivity adjustments are applied
 * inside this statistical core. Winner eligibility belongs to a separate
 * selection stage.
 */

import {
  computeHybridNormalization,
  type HybridDirection,
} from "./hybridNormalization";
import {
  computeConsistency,
  type ConsistencyCategory,
  type ConsistencyOutput,
  type MetricPopulation,
  type SeriesInput,
  type SeriesMetricKey,
} from "./seriesConsistency";

/* ── types ───────────────────────────────────────────────────────────────── */

export type OffensiveStatKey =
  | "goalsPerGame"
  | "teamGoalShare"
  | "assistsPerGame"
  | "shotsPerGame"
  | "adjustedShooting";

/** A prepared candidate with season-level stats and per-series metrics. */
export interface OffensiveCandidate {
  playerId: string;
  goalsPerGame: number;
  /** Player goals / official team goals during the player's appearances (0–1). */
  teamGoalShare: number;
  assistsPerGame: number;
  shotsPerGame: number;
  adjustedShooting: number;
  /** Per-series inputs for the consistency calculation. */
  series: SeriesInput[];
}

/** Per-component normalization result for a candidate. */
export interface OffensiveComponentScore {
  key: OffensiveStatKey | "consistency";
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
export interface OffensiveCandidateResult {
  playerId: string;
  components: OffensiveComponentScore[];
  /** Sum of weighted contributions (0–100). */
  offensiveScore: number;
  /** Shared rank (1-based). */
  rank: number | null;
  /** Series consistency details (per-series performance scores). */
  consistency: ConsistencyOutput;
}

export interface OffensiveScoringResult {
  candidates: OffensiveCandidateResult[];
  /** Full ranking before any display limit. */
  ranking: OffensiveCandidateResult[];
  limitations: string[];
}

export type OffensiveScoringOutput =
  OffensiveScoringResult | { kind: "unavailable"; reason: string };

/* ── weights ─────────────────────────────────────────────────────────────── */

export const OFFENSIVE_WEIGHTS = {
  goalsPerGame: 35,
  teamGoalShare: 25,
  assistsPerGame: 15,
  shotsPerGame: 10,
  adjustedShooting: 5,
  consistency: 10,
} as const;

const STAT_DIRECTIONS: Record<OffensiveStatKey, HybridDirection> = {
  goalsPerGame: "higher",
  teamGoalShare: "higher",
  assistsPerGame: "higher",
  shotsPerGame: "higher",
  adjustedShooting: "higher",
};

const STAT_KEYS: OffensiveStatKey[] = [
  "goalsPerGame",
  "teamGoalShare",
  "assistsPerGame",
  "shotsPerGame",
  "adjustedShooting",
];

/* ── validation ──────────────────────────────────────────────────────────── */

function isFiniteNonNeg(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v) && v >= 0;
}

/**
 * Validate a candidate's season-level statistical inputs. Missing or invalid
 * values are rejected explicitly — never coerced to zero.
 */
function validateCandidate(c: OffensiveCandidate): string | null {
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
 * Build the fixed qualified season populations for the Offensive Engine
 * consistency calculator. The consistency calculator normalizes per-series
 * metric values against these season-level populations.
 *
 * The Offensive Engine consistency category uses: Goals/Game 35, Assists/Game
 * 15, Shots/Game 10 (divide by 60). Team Goal Share and Adjusted Shooting do
 * not appear in series, so they have no consistency population.
 */
function buildConsistencyPopulations(
  candidates: OffensiveCandidate[],
): Map<SeriesMetricKey, MetricPopulation> {
  const populations = new Map<SeriesMetricKey, MetricPopulation>();
  const seasonToSeriesKey: Partial<Record<OffensiveStatKey, SeriesMetricKey>> =
    {
      goalsPerGame: "goalsPerGame",
      assistsPerGame: "assistsPerGame",
      shotsPerGame: "shotsPerGame",
    };

  for (const [seasonKey, seriesKey] of Object.entries(seasonToSeriesKey) as [
    OffensiveStatKey,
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
 * Compute the Offensive Engine statistical scores for a supplied qualified
 * population.
 *
 * @param candidates  The already-qualified candidate population.
 */
export function computeOffensiveScores(
  candidates: OffensiveCandidate[],
): OffensiveScoringOutput {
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

  // Build season normalization populations for the five statistical components.
  const statPopulations = new Map<OffensiveStatKey, number[]>();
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
      "offensiveEngine" as ConsistencyCategory,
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
    OffensiveStatKey,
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
  const results: OffensiveCandidateResult[] = candidates.map((c, idx) => {
    const components: OffensiveComponentScore[] = [];

    // Five statistical components.
    for (const key of STAT_KEYS) {
      const member = normalized.get(key)![idx];
      const weight = OFFENSIVE_WEIGHTS[key] / 100;
      components.push({
        key,
        rawValue: c[key],
        populationSize: member.populationSize,
        populationMean: member.populationMean,
        percentile: member.percentile,
        magnitude: member.magnitude,
        hybridScore: member.hybridScore,
        weight: OFFENSIVE_WEIGHTS[key],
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
      weight: OFFENSIVE_WEIGHTS.consistency,
      weightedContribution:
        (OFFENSIVE_WEIGHTS.consistency / 100) * consistencyScore,
    });

    const offensiveScore = components.reduce(
      (sum, comp) => sum + comp.weightedContribution,
      0,
    );

    return {
      playerId: c.playerId,
      components,
      offensiveScore,
      rank: null,
      consistency,
    };
  });

  // Rank with shared ranks for ties (full precision).
  const sorted = [...results].sort(
    (a, b) => b.offensiveScore - a.offensiveScore,
  );
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && sorted[i].offensiveScore === sorted[i - 1].offensiveScore) {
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
