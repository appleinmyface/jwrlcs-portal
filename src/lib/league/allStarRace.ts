/**
 * All-Star race — public barrel.
 *
 * The implementation is split into focused modules:
 *  - allStarRaceAccumulators.ts — accumulators, baselines, shrinkage, metrics.
 *  - allStarRaceScoring.ts      — the 40/30/20/10 scoring model + race result.
 *  - allStarRaceIdentity.ts     — group / league-team resolution.
 *
 * This barrel re-exports the public API the rest of the app and tests import
 * from "@/lib/league/allStarRace".
 */
export type {
  AllStarAccumulator,
  AllStarMetrics,
} from "./allStarRaceAccumulators";
export type { AllStarScored, AllStarRaceResult } from "./allStarRaceScoring";
export { playerGroupCode, playerLeagueTeamId } from "./allStarRaceIdentity";
export { computeAllStarRace, computeAllStarScores } from "./allStarRaceScoring";
export {
  buildAllStarAccumulators,
  computeAllStarLeagueBaselines,
  collectEligibleRegularGames,
  shrinkRate,
  shrinkShooting,
  shrinkRatio,
  consistencyScore,
} from "./allStarRaceAccumulators";
