/**
 * Iron Wall scoring core (consolidated JWRLCS awards revision plan).
 *
 * QA-only: NOT connected to any live award scorer, player rating, Stats
 * leaderboard, winner selection, recognition tiers, or finalization. This is
 * a bounded, reusable primitive. Existing live scorers are unchanged.
 *
 * Contract
 * --------
 * Accept a supplied, already-qualified candidate population containing:
 *  - Stable player identities.
 *  - Required season-level statistical values (fractions/rates, not
 *    formatted percentages).
 *  - Prepared per-series metrics and appearance counts.
 *
 * Participation eligibility, source validation, and minimum race-population
 * gates belong to the later snapshot adapter. This core assumes its inputs
 * are already qualified and complete.
 *
 * Scoring components (weights sum to 100%):
 *   Saves/Game                    30%   (higher is better)
 *   Saves per 100 Opponent Shots  30%   (higher is better)
 *   Share of Team Saves           20%   (higher is better)
 *   Performance Consistency       10%   (higher is better)
 *   Team Goals Against/Game        5%   (lower is better)
 *   Adjusted Demolitions/Game     5%   (higher is better)
 *
 * The five season metrics use the shared 25% percentile / 75% magnitude blend
 * (`computeHybridNormalization`) over the supplied qualified population.
 *
 * Metric meanings:
 *  - "Saves per 100 Opponent Shots" is a team-opportunity rate, NOT a
 *    conventional goalkeeper save percentage.
 *  - "Share of Team Saves" is a fraction (player saves / team saves during
 *    the player's appearances).
 *  - "Team Goals Against/Game" refers to official opponent goals during the
 *    player's appearances (lower is better).
 *  - "Adjusted Demolitions/Game" is supplied by the existing verified-data
 *    helper (`computeAdjustedDemolitions`). Raw demolitions are NOT
 *    substituted, and the old coverage/fallback formula is NOT restored.
 *
 * Consistency reuses the existing Iron Wall consistency calculation
 * (`computeConsistency` with category "ironWall"): Saves/Game and Saves per
 * 100 Opponent Shots weighted equally (50/50), series evaluated against the
 * fixed qualified season population, Q25 via the existing helper. Its 10%
 * contribution is applied exactly once and is NOT normalized again.
 *
 * Returns every candidate's score, component breakdown, series consistency
 * details, and shared statistical rank without display truncation. Rejects
 * incomplete or invalid prepared inputs explicitly — no silent candidate
 * removal, no missing-value-to-zero substitution, no weight redistribution.
 *
 * No team-win, playoff, or MVP-exclusivity adjustments are applied inside
 * this statistical core. Winner eligibility belongs to a separate selection
 * stage.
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

export type IronWallStatKey =
  | "savesPerGame"
  | "savesPer100OpponentShots"
  | "teamSaveShare"
  | "teamGoalsAgainstPerGame"
  | "adjustedDemolitionsPerGame";

/** A prepared candidate with season-level stats and per-series metrics. */
export interface IronWallCandidate {
  playerId: string;
  savesPerGame: number;
  /** Saves per 100 opponent shots during the player's appearances (rate). */
  savesPer100OpponentShots: number;
  /** Player saves / team saves during the player's appearances (0–1). */
  teamSaveShare: number;
  /** Official opponent goals per game during the player's appearances. */
  teamGoalsAgainstPerGame: number;
  /** Adjusted demolitions per game from the verified-data helper. */
  adjustedDemolitionsPerGame: number;
  /** Per-series inputs for the consistency calculation. */
  series: SeriesInput[];
}

/** Per-component normalization result for a candidate. */
export interface IronWallComponentScore {
  key: IronWallStatKey | "consistency";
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
export interface IronWallCandidateResult {
  playerId: string;
  components: IronWallComponentScore[];
  /** Sum of weighted contributions (0–100). */
  ironWallScore: number;
  /** Shared rank (1-based). */
  rank: number | null;
  /** Series consistency details (per-series performance scores). */
  consistency: ConsistencyOutput;
}

export interface IronWallScoringResult {
  candidates: IronWallCandidateResult[];
  /** Full ranking before any display limit. */
  ranking: IronWallCandidateResult[];
  limitations: string[];
}

export type IronWallScoringOutput =
  IronWallScoringResult | { kind: "unavailable"; reason: string };

/* ── weights ─────────────────────────────────────────────────────────────── */

export const IRON_WALL_WEIGHTS = {
  savesPerGame: 30,
  savesPer100OpponentShots: 30,
  teamSaveShare: 20,
  teamGoalsAgainstPerGame: 5,
  adjustedDemolitionsPerGame: 5,
  consistency: 10,
} as const;

const STAT_DIRECTIONS: Record<IronWallStatKey, HybridDirection> = {
  savesPerGame: "higher",
  savesPer100OpponentShots: "higher",
  teamSaveShare: "higher",
  teamGoalsAgainstPerGame: "lower",
  adjustedDemolitionsPerGame: "higher",
};

const STAT_KEYS: IronWallStatKey[] = [
  "savesPerGame",
  "savesPer100OpponentShots",
  "teamSaveShare",
  "teamGoalsAgainstPerGame",
  "adjustedDemolitionsPerGame",
];

/* ── validation ──────────────────────────────────────────────────────────── */

function isFiniteNonNeg(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v) && v >= 0;
}

/**
 * Validate a candidate's season-level statistical inputs. Missing or invalid
 * values are rejected explicitly — never coerced to zero.
 */
function validateCandidate(c: IronWallCandidate): string | null {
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
 * Build the fixed qualified season populations for the Iron Wall consistency
 * calculator. The consistency calculator normalizes per-series metric values
 * against these season-level populations.
 *
 * The Iron Wall consistency category uses: Saves/Game 50%, Saves per 100
 * Opponent Shots 50%. Team Save Share, Team Goals Against/Game, and Adjusted
 * Demolitions/Game do not appear in series, so they have no consistency
 * population.
 */
function buildConsistencyPopulations(
  candidates: IronWallCandidate[],
): Map<SeriesMetricKey, MetricPopulation> {
  const populations = new Map<SeriesMetricKey, MetricPopulation>();
  const seasonToSeriesKey: Partial<Record<IronWallStatKey, SeriesMetricKey>> = {
    savesPerGame: "savesPerGame",
    savesPer100OpponentShots: "savesPer100OpponentShots",
  };

  for (const [seasonKey, seriesKey] of Object.entries(seasonToSeriesKey) as [
    IronWallStatKey,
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
 * Compute the Iron Wall statistical scores for a supplied qualified
 * population.
 *
 * @param candidates  The already-qualified candidate population.
 */
export function computeIronWallScores(
  candidates: IronWallCandidate[],
): IronWallScoringOutput {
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
  const statPopulations = new Map<IronWallStatKey, number[]>();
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
      "ironWall" as ConsistencyCategory,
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
    IronWallStatKey,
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
  const results: IronWallCandidateResult[] = candidates.map((c, idx) => {
    const components: IronWallComponentScore[] = [];

    // Five statistical components.
    for (const key of STAT_KEYS) {
      const member = normalized.get(key)![idx];
      const weight = IRON_WALL_WEIGHTS[key] / 100;
      components.push({
        key,
        rawValue: c[key],
        populationSize: member.populationSize,
        populationMean: member.populationMean,
        percentile: member.percentile,
        magnitude: member.magnitude,
        hybridScore: member.hybridScore,
        weight: IRON_WALL_WEIGHTS[key],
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
      weight: IRON_WALL_WEIGHTS.consistency,
      weightedContribution:
        (IRON_WALL_WEIGHTS.consistency / 100) * consistencyScore,
    });

    const ironWallScore = components.reduce(
      (sum, comp) => sum + comp.weightedContribution,
      0,
    );

    return {
      playerId: c.playerId,
      components,
      ironWallScore,
      rank: null,
      consistency,
    };
  });

  // Rank with shared ranks for ties (full precision).
  const sorted = [...results].sort((a, b) => b.ironWallScore - a.ironWallScore);
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && sorted[i].ironWallScore === sorted[i - 1].ironWallScore) {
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
