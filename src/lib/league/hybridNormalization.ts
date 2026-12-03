/**
 * Standalone hybrid normalization utility.
 *
 * QA-only: NOT connected to any live award calculation, profile rating, Stats
 * leaderboard, winner selection, or finalization. This is a bounded,
 * reusable primitive intended for a later awards revision. Existing live
 * scorers continue to use `tieAwarePercentile` (in `awardRace.ts`) unchanged;
 * this module deliberately does not modify that helper or its consumers.
 *
 * Contract
 * --------
 * Accept the complete, already-qualified statistical population for ONE
 * metric, plus an explicit direction (`higher` or `lower`).
 *
 * For a population of size N:
 *  - Arithmetic mean of the candidate values (unweighted by games played; no
 *    playoff-eligibility filter; no restriction to displayed contenders).
 *  - Tie-aware percentile:
 *      100 × (countStrictlyBelow + (countEqual − 1) / 2) / (N − 1)
 *    For lower-is-better metrics, the percentile is inverted.
 *  - Higher-is-better magnitude:
 *      100 × value / (value + population mean)
 *  - Lower-is-better magnitude:
 *      100 × population mean / (value + population mean)
 *  - Hybrid score:
 *      0.25 × percentile + 0.75 × magnitude
 *
 * Full precision is preserved (no rounding).
 *
 * Boundary behavior
 * -----------------
 *  - Identical-value populations (including all-zero): both components and the
 *    hybrid score are 50.
 *  - A singleton receives neutral 50 for both components and the hybrid.
 *    Minimum award-population eligibility remains a separate caller
 *    responsibility.
 *  - An empty population returns an explicit unavailable result.
 *  - Null, undefined, nonfinite, or negative inputs produce an explicit
 *    invalid/unavailable result with a reason. Invalid members are NOT
 *    silently filtered or coerced to zero; genuine zeros remain valid.
 *  - Weights are never redistributed.
 *
 * Scope note
 * ----------
 * This pass covers candidates who belong to the normalization population.
 * Series-performance values evaluated against a separate season baseline
 * require a distinct percentile contract in the later consistency pass.
 */

export type HybridDirection = "higher" | "lower";

export interface HybridMemberResult {
  /** The raw input value (valid members only). */
  value: number;
  /** Population size N (valid members only). */
  populationSize: number;
  /** Unweighted arithmetic mean of the valid population. */
  populationMean: number;
  /** Tie-aware percentile (inverted for lower-is-better). 0–100. */
  percentile: number;
  /** Magnitude score. 0–100. */
  magnitude: number;
  /** 0.25 × percentile + 0.75 × magnitude. 0–100. */
  hybridScore: number;
}

export type HybridNormalizationResult =
  | {
      kind: "ok";
      members: HybridMemberResult[];
      populationSize: number;
      populationMean: number;
    }
  | { kind: "unavailable"; reason: string };

/** Sentinel for an unavailable (missing) member value. */
export const HYBRID_UNAVAILABLE = null as unknown as number;

/**
 * Validate a single member value. Returns `null` when valid, otherwise a
 * human-readable reason. A valid value is a finite, non-negative number.
 * Genuine zero is valid. `null`/`undefined`/`NaN`/`Infinity`/negative are
 * invalid and are NOT silently coerced.
 */
function validateMember(v: unknown, signed: boolean): string | null {
  if (v === null || v === undefined) return "missing value";
  if (typeof v !== "number" || !Number.isFinite(v)) return "non-finite value";
  if (!signed && v < 0) return "negative value";
  return null;
}

/**
 * Compute hybrid normalization for one metric population.
 *
 * @param values  Array of raw metric values for the qualified population.
 *               `null`/`undefined` entries are treated as invalid members and
 *               cause an unavailable result (no silent filtering).
 * @param direction `"higher"` (higher is better) or `"lower"` (lower is better).
 */
export function computeHybridNormalization(
  values: (number | null | undefined)[],
  direction: HybridDirection,
  signed = false,
): HybridNormalizationResult {
  if (!Array.isArray(values)) {
    return { kind: "unavailable", reason: "values is not an array" };
  }
  if (values.length === 0) {
    return { kind: "unavailable", reason: "empty population" };
  }

  // Validate every member. Any invalid member makes the whole result
  // unavailable — we never silently discard or coerce.
  for (let i = 0; i < values.length; i++) {
    const reason = validateMember(values[i], signed);
    if (reason !== null) {
      return {
        kind: "unavailable",
        reason: `invalid member at index ${i}: ${reason}`,
      };
    }
  }

  const n = values.length as number;
  const valid = values as number[];

  // Unweighted arithmetic mean of the population.
  const sum = valid.reduce((acc, x) => acc + x, 0);
  const mean = sum / n;

  const absoluteMean = signed ? valid.reduce((a, x) => a + Math.abs(x), 0) / n : 0;
  const members: HybridMemberResult[] = valid.map((value) => {
    // Tie-aware percentile (same formula as the existing helper, inlined to
    // avoid coupling to `awardRace.ts` and to keep this module standalone).
    let percentile: number;
    if (n <= 1) {
      percentile = 50;
    } else {
      let below = 0;
      let equal = 0;
      for (const x of valid) {
        if (x < value) below++;
        else if (x === value) equal++;
      }
      percentile = (100 * (below + (equal - 1) / 2)) / (n - 1);
    }

    // Invert for lower-is-better.
    if (direction === "lower") {
      percentile = 100 - percentile;
    }

    // Magnitude score.
    let magnitude: number;
    if (signed) {
      const positive = absoluteMean === 0 ? 50 : 50 + 50 * value / (Math.abs(value) + absoluteMean);
      magnitude = direction === "lower" ? 100 - positive : positive;
    } else if (direction === "higher") {
      magnitude = 100 * (value / (value + mean));
    } else {
      magnitude = 100 * (mean / (value + mean));
    }

    // Guard against NaN/Infinity from a zero-denominator edge (e.g. value 0
    // and mean 0). Identical-value populations are defined as neutral 50.
    if (!Number.isFinite(magnitude)) {
      magnitude = 50;
    }

    if (signed && valid.every((x) => x === value)) magnitude = 50;
    const hybridScore = 0.25 * percentile + 0.75 * magnitude;

    return {
      value,
      populationSize: n,
      populationMean: mean,
      percentile,
      magnitude,
      hybridScore,
    };
  });

  return {
    kind: "ok",
    members,
    populationSize: n,
    populationMean: mean,
  };
}
