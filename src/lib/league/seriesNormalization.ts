/**
 * Series normalization against a fixed season population (consistency pass,
 * consolidated JWRLCS awards revision plan).
 *
 * QA-only: NOT connected to any live award scorer, player rating, Stats
 * leaderboard, winner selection, or finalization. This is a bounded,
 * reusable primitive. The existing population-member utility
 * (`computeHybridNormalization` in `hybridNormalization.ts`) and the existing
 * `tieAwarePercentile` (in `awardRace.ts`) are unchanged; this module
 * deliberately does not modify them or their consumers.
 *
 * Contract
 * --------
 * A series-performance value `x` is normalized against a FIXED reference
 * population of N qualified season values for the same metric. The series
 * value is treated as an INSERTED observation for percentile ranking only —
 * the reference population and its arithmetic mean are NOT modified.
 *
 * Midpoint-insertion percentile:
 *   percentile = 100 × (countStrictlyBelow + countEqual / 2) / N
 *
 * (Note: the divisor is N, the population size — NOT N−1 — because the
 * inserted observation does not enlarge the reference population; it ranks
 * within the existing N members.)
 *
 * For lower-is-better metrics, the percentile is inverted.
 *
 * Magnitude uses the established formulas against the UNMODIFIED population
 * mean:
 *  - higher-is-better: 100 × value / (value + populationMean)
 *  - lower-is-better: 100 × populationMean / (value + populationMean)
 *
 * Hybrid score = 0.25 × percentile + 0.75 × magnitude.
 *
 * Boundary behavior
 * -----------------
 *  - A constant reference population is neutral (50) when the evaluated value
 *    equals that constant; different series values still receive different
 *    scores (magnitude differs).
 *  - An empty reference population returns an explicit unavailable result.
 *  - Null, undefined, nonfinite, or negative inputs (either the value or any
 *    population member) produce an explicit invalid/unavailable result with
 *    a reason. Invalid members are NOT silently filtered or coerced to zero;
 *    genuine zeros remain valid.
 *  - Percentile outputs are clamped to [0, 100].
 *  - Weights are never redistributed.
 *
 * Scope note
 * ----------
 * This pass covers series values evaluated against a separate season
 * baseline. Population-member normalization (where the value is itself a
 * member of the population) is handled by `computeHybridNormalization`.
 */

import type { HybridDirection } from "./hybridNormalization";

export interface SeriesNormalizationResult {
  /** The series value being evaluated. */
  value: number;
  /** Reference population size N. */
  populationSize: number;
  /** Unweighted arithmetic mean of the reference population (unchanged by
   *  the series value). */
  populationMean: number;
  /** Midpoint-insertion percentile (inverted for lower-is-better). 0–100. */
  percentile: number;
  /** Magnitude score against the population mean. 0–100. */
  magnitude: number;
  /** 0.25 × percentile + 0.75 × magnitude. 0–100. */
  hybridScore: number;
}

export type SeriesNormalizationOutput =
  | { kind: "ok"; result: SeriesNormalizationResult }
  | { kind: "unavailable"; reason: string };

/** Validate a single numeric value. Returns `null` when valid, else a reason. */
function validateValue(v: unknown, label: string): string | null {
  if (v === null || v === undefined) return `${label} is missing`;
  if (typeof v !== "number" || !Number.isFinite(v))
    return `${label} is non-finite`;
  if (v < 0) return `${label} is negative`;
  return null;
}

/**
 * Normalize a single series value against a fixed reference population.
 *
 * @param value       The series value to evaluate.
 * @param population  The fixed qualified season population for this metric.
 * @param direction   `"higher"` (higher is better) or `"lower"` (lower is better).
 */
export function normalizeSeriesValue(
  value: number | null | undefined,
  population: (number | null | undefined)[],
  direction: HybridDirection,
): SeriesNormalizationOutput {
  const valueReason = validateValue(value, "value");
  if (valueReason !== null) {
    return { kind: "unavailable", reason: valueReason };
  }

  if (!Array.isArray(population)) {
    return { kind: "unavailable", reason: "population is not an array" };
  }
  if (population.length === 0) {
    return { kind: "unavailable", reason: "empty population" };
  }

  // Validate every population member. Any invalid member makes the whole
  // result unavailable — we never silently discard or coerce.
  for (let i = 0; i < population.length; i++) {
    const reason = validateValue(population[i], `population[${i}]`);
    if (reason !== null) {
      return { kind: "unavailable", reason };
    }
  }

  const n = population.length;
  const validValue = value as number;
  const validPop = population as number[];

  // Unweighted arithmetic mean of the reference population (unchanged).
  const sum = validPop.reduce((acc, x) => acc + x, 0);
  const mean = sum / n;

  // Midpoint-insertion percentile.
  let below = 0;
  let equal = 0;
  for (const x of validPop) {
    if (x < validValue) below++;
    else if (x === validValue) equal++;
  }
  let percentile = (100 * (below + equal / 2)) / n;

  // Invert for lower-is-better.
  if (direction === "lower") {
    percentile = 100 - percentile;
  }

  // Clamp to [0, 100].
  if (percentile < 0) percentile = 0;
  if (percentile > 100) percentile = 100;

  // Magnitude against the unmodified population mean.
  let magnitude: number;
  if (direction === "higher") {
    magnitude = 100 * (validValue / (validValue + mean));
  } else {
    magnitude = 100 * (mean / (validValue + mean));
  }

  // Guard against NaN/Infinity from a zero-denominator edge (e.g. value 0
  // and mean 0). A constant zero population with a zero value is neutral 50.
  if (!Number.isFinite(magnitude)) {
    magnitude = 50;
  }

  const hybridScore = 0.25 * percentile + 0.75 * magnitude;

  return {
    kind: "ok",
    result: {
      value: validValue,
      populationSize: n,
      populationMean: mean,
      percentile,
      magnitude,
      hybridScore,
    },
  };
}
