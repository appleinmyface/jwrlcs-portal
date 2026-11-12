/**
 * All-Star race — public barrel.
 *
 * The implementation is split into focused modules:
 *  - allStarRaceAccumulators.ts — accumulators, baselines, shrinkage, metrics.
 *  - allStarRaceScoring.ts      — the 40/30/20/10 scoring model + honor-team
 *                                 selection (First/Second Team All-star).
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
  computeHonorTeamRace,
  selectHonorTeam,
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
