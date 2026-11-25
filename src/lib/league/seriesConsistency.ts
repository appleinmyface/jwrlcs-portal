/**
 * Shared consistency calculator for Offensive Engine, Iron Wall, Playmaker,
 * and All-Star (consistency pass, consolidated JWRLCS awards revision plan).
 *
 * QA-only: NOT connected to any live award scorer, player rating, Stats
 * leaderboard, winner selection, or finalization. This is a bounded,
 * reusable primitive. Existing live scorers are unchanged; this module
 * deliberately does not modify them or their consumers.
 *
 * Contract
 * --------
 * Accept explicit series-level metrics and supplied qualified season
 * populations. Snapshot collection and eligibility wiring remain separate.
 *
 * For each series, normalize each required metric against its corresponding
 * fixed qualified season population using `normalizeSeriesValue` (midpoint
 * insertion, 25% percentile / 75% magnitude blend). Combine the normalized
 * components per the category's relative weights to produce a series
 * performance score (0–100).
 *
 * Consistency = the 25th percentile of the player's series-performance
 * scores, using linear interpolation:
 *   position = 0.25 × (seriesCount − 1)
 *
 * The consistency score is NOT normalized again. Its contribution at the
 * configured 10% award weight is returned.
 *
 * Category relative component weights (all counting metrics are per-game
 * rates):
 *
 *  Offensive Engine: Goals/Game 35, Assists/Game 15, Shots/Game 10;
 *                   divide the weighted sum by 60.
 *  Iron Wall:       Saves/Game 50%, Saves per 100 Opponent Shots 50%.
 *  Playmaker:        Assists/Game 100%.
 *  All-Star:         Goals 20, Assists 17.5, Saves 15, Score 5, Shots 5,
 *                   Adjusted Shooting 2.5; divide the weighted sum by 65.
 *
 * For All-Star, the supplied adjusted series shooting rate must use the
 * fixed season shooting baseline and established 20-shot prior. This module
 * does NOT calculate a separate league baseline inside each series.
 *
 * Team impact, team success, demolitions, and consistency itself are NOT
 * included within these series-performance scores.
 *
 * Boundary behavior
 * -----------------
 *  - Each represented series is treated equally in the percentile calc.
 *  - Per-game rates represent the player's actual appearances, not every
 *    game played by their team.
 *  - Missing required metrics do NOT become zero or cause a series/component
 *    to disappear. An explicit unavailable result identifies the affected
 *    input.
 *  - No minimum per-series appearance requirement or award participation gate
 *    is applied here.
 */

import {
  normalizeSeriesValue,
  type SeriesNormalizationOutput,
} from "./seriesNormalization";
import type { HybridDirection } from "./hybridNormalization";

/** Award categories with a consistency component. */
export type ConsistencyCategory =
  "offensiveEngine" | "ironWall" | "playmaker" | "allStar";

/** The configured consistency weight (10%) within the full award score. */
export const CONSISTENCY_WEIGHT = 10;

/** Metric keys used across the four categories. */
export type SeriesMetricKey =
  | "goalsPerGame"
  | "assistsPerGame"
  | "shotsPerGame"
  | "savesPerGame"
  | "savesPer100OpponentShots"
  | "scorePerGame"
  | "adjustedShooting";

/** A per-series metric value (per-game rate) or null when unavailable. */
export interface SeriesMetricInput {
  key: SeriesMetricKey;
  value: number | null;
  /** Appearances contributing to this series metric (for reporting). */
  appearances: number;
}

/** A single series with its metrics. */
export interface SeriesInput {
  /** Stable series identifier. */
  seriesId: string;
  metrics: SeriesMetricInput[];
}

/** A fixed qualified season population for one metric. */
export interface MetricPopulation {
  key: SeriesMetricKey;
  direction: HybridDirection;
  values: number[];
}

/** Component definition for a category. */
interface ComponentDef {
  key: SeriesMetricKey;
  weight: number;
}

/** Per-category component configurations (relative weights). */
const CATEGORY_COMPONENTS: Record<ConsistencyCategory, ComponentDef[]> = {
  // Goals/Game 35, Assists/Game 15, Shots/Game 10; divide by 60.
  offensiveEngine: [
    { key: "goalsPerGame", weight: 35 },
    { key: "assistsPerGame", weight: 15 },
    { key: "shotsPerGame", weight: 10 },
  ],
  // Saves/Game 50%, Saves per 100 Opponent Shots 50%.
  ironWall: [
    { key: "savesPerGame", weight: 50 },
    { key: "savesPer100OpponentShots", weight: 50 },
  ],
  // Assists/Game 100%.
  playmaker: [{ key: "assistsPerGame", weight: 100 }],
  // Goals 20, Assists 17.5, Saves 15, Score 5, Shots 5, Adjusted Shooting 2.5;
  // divide by 65.
  allStar: [
    { key: "goalsPerGame", weight: 20 },
    { key: "assistsPerGame", weight: 17.5 },
    { key: "savesPerGame", weight: 15 },
    { key: "scorePerGame", weight: 5 },
    { key: "shotsPerGame", weight: 5 },
    { key: "adjustedShooting", weight: 2.5 },
  ],
};

/** Divisor for categories whose weights do not sum to 100. */
const CATEGORY_DIVISOR: Record<ConsistencyCategory, number> = {
  offensiveEngine: 60,
  ironWall: 100,
  playmaker: 100,
  allStar: 65,
};

/** Per-series breakdown of one metric's normalization. */
export interface SeriesMetricBreakdown {
  key: SeriesMetricKey;
  value: number | null;
  appearances: number;
  normalization: SeriesNormalizationOutput;
  /** Weight used within this series score. */
  weight: number;
}

/** Per-series result. */
export interface SeriesResult {
  seriesId: string;
  /** Normalized component breakdowns. */
  breakdown: SeriesMetricBreakdown[];
  /** Weighted series performance score (0–100). */
  performanceScore: number;
  /** Appearances per metric (for reporting). */
  appearances: Record<SeriesMetricKey, number>;
}

/** Final consistency result. */
export interface ConsistencyResult {
  kind: "ok";
  category: ConsistencyCategory;
  /** Per-series results, in input order. */
  series: SeriesResult[];
  /** Series-performance scores sorted ascending (for percentile calc). */
  sortedScores: number[];
  /** 25th percentile of series-performance scores (linear interpolation). */
  consistencyScore: number;
  /** Consistency contribution at the 10% award weight. */
  consistencyContribution: number;
  /** The configured consistency weight. */
  weight: number;
  /** Number of series evaluated. */
  seriesCount: number;
}

export type ConsistencyOutput =
  ConsistencyResult | { kind: "unavailable"; reason: string };

/**
 * Compute the 25th percentile using linear interpolation.
 * position = 0.25 × (n − 1); interpolate between surrounding sorted scores.
 */
export function percentileQ25(sortedScores: number[]): number {
  const n = sortedScores.length;
  if (n === 0) return 0;
  if (n === 1) return sortedScores[0];
  const pos = 0.25 * (n - 1);
  const lower = Math.floor(pos);
  const upper = Math.ceil(pos);
  if (lower === upper) return sortedScores[lower];
  const frac = pos - lower;
  return (
    sortedScores[lower] + (sortedScores[upper] - sortedScores[lower]) * frac
  );
}

/**
 * Compute the consistency score for a player's series performances.
 *
 * @param category    The award category.
 * @param series      The player's series with per-game metric rates.
 * @param populations Fixed qualified season populations for each required
 *                    metric, keyed by metric key.
 */
export function computeConsistency(
  category: ConsistencyCategory,
  series: SeriesInput[],
  populations: Map<SeriesMetricKey, MetricPopulation>,
): ConsistencyOutput {
  if (series.length === 0) {
    return { kind: "unavailable", reason: "no series provided" };
  }

  const components = CATEGORY_COMPONENTS[category];
  const divisor = CATEGORY_DIVISOR[category];

  // Validate that every required population is present and non-empty.
  for (const comp of components) {
    const pop = populations.get(comp.key);
    if (!pop) {
      return {
        kind: "unavailable",
        reason: `missing population for metric ${comp.key}`,
      };
    }
    if (pop.values.length === 0) {
      return {
        kind: "unavailable",
        reason: `empty population for metric ${comp.key}`,
      };
    }
  }

  const seriesResults: SeriesResult[] = [];
  const performanceScores: number[] = [];

  for (const s of series) {
    const metricByKey = new Map<SeriesMetricKey, SeriesMetricInput>();
    for (const m of s.metrics) {
      metricByKey.set(m.key, m);
    }

    const breakdown: SeriesMetricBreakdown[] = [];
    let weightedSum = 0;
    let allAvailable = true;
    let missingKey: string | null = null;
    const appearances: Record<SeriesMetricKey, number> = {} as Record<
      SeriesMetricKey,
      number
    >;

    for (const comp of components) {
      const input = metricByKey.get(comp.key);
      if (!input) {
        allAvailable = false;
        missingKey = comp.key;
        break;
      }
      appearances[comp.key] = input.appearances;

      const pop = populations.get(comp.key)!;
      const norm = normalizeSeriesValue(input.value, pop.values, pop.direction);
      breakdown.push({
        key: comp.key,
        value: input.value,
        appearances: input.appearances,
        normalization: norm,
        weight: comp.weight,
      });

      if (norm.kind !== "ok") {
        allAvailable = false;
        missingKey = comp.key;
        break;
      }
      weightedSum += norm.result.hybridScore * comp.weight;
    }

    if (!allAvailable) {
      return {
        kind: "unavailable",
        reason: `missing required metric ${missingKey} in series ${s.seriesId}`,
      };
    }

    const performanceScore = weightedSum / divisor;
    seriesResults.push({
      seriesId: s.seriesId,
      breakdown,
      performanceScore,
      appearances,
    });
    performanceScores.push(performanceScore);
  }

  // Sort ascending for percentile calculation.
  const sortedScores = [...performanceScores].sort((a, b) => a - b);
  const consistencyScore = percentileQ25(sortedScores);
  const consistencyContribution = (consistencyScore * CONSISTENCY_WEIGHT) / 100;

  return {
    kind: "ok",
    category,
    series: seriesResults,
    sortedScores,
    consistencyScore,
    consistencyContribution,
    weight: CONSISTENCY_WEIGHT,
    seriesCount: series.length,
  };
}
