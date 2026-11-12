/**
 * All-Star race — public barrel.
 *
 * The implementation is split into focused modules:
 *  - allStarRaceAccumulators.ts — accumulators, baselines, shrinkage, metrics.
 *  - allStarRaceScoring.ts      — the 40/30/20/10 scoring model + JWRLCS
 *                                 All-Star Class selection (First/Second Team
 *                                 tiers derived from one ranking).
 *  - allStarRaceIdentity.ts     — league-team resolution.
 *
 * This barrel re-exports the public API the rest of the app and tests import
 * from "@/lib/league/allStarRace".
 */
export type {
  AllStarAccumulator,
  AllStarMetrics,
} from "./allStarRaceAccumulators";
export type { AllStarScored, AllStarRaceResult } from "./allStarRaceScoring";
export { playerLeagueTeamId } from "./allStarRaceIdentity";
export {
  computeAllStarRace,
  computeAllStarScores,
  computeAllStarClassRace,
} from "./allStarRaceScoring";
export {
  buildAllStarAccumulators,
  computeAllStarLeagueBaselines,
  collectEligibleRegularGames,
  shrinkRate,
  shrinkShooting,
  shrinkRatio,
  consistencyScore,
} from "./allStarRaceAccumulators";
