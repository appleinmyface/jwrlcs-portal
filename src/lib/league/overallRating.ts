/**
 * JWRL Overall rating — public entry point.
 *
 * Re-exports the league-context builder (./overallRatingContext) and the
 * per-player compute (./overallRatingCompute), plus the shared config types.
 * Kept slim so the category/league logic lives in focused modules.
 */
export {
  buildOverallLeagueContext,
  type OverallLeagueContext,
} from "./overallRatingContext";
export {
  computeOverallRating,
  overallFromComposite,
  mmrPercentile,
} from "./overallRatingCompute";
export type {
  OverallRating,
  OverallCategoryScore,
  OverallMetricComparison,
} from "./overallRatingConfig";