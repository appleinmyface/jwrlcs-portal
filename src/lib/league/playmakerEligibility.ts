/**
 * Playmaker final eligibility assessment.
 *
 * The standard `assessAwardEligibility` gate validates participation and the
 * demolition baseline. Playmaker also requires two adapter-computed ratio
 * metrics — Team Goals Assisted Share (player assists / official team goals
 * during appearances) and Adjusted Demolitions/Game — which are not part of
 * the shared `AwardRequiredMetrics` contract. A player who passes the standard
 * gate but has an unavailable ratio metric receives a final assessment of
 * "unavailable" with the affected metric identified, and must be excluded from
 * the qualified population.
 *
 * This preserves the standard gate's participation diagnostics while layering
 * the Playmaker-specific ratio-metric availability on top. Other awards are
 * unaffected.
 */

import type { AwardEligibility, EligibilityState } from "./awardEligibility";

/** Playmaker adapter-computed ratio metrics that gate eligibility. */
export interface PlaymakerRatioAvailability {
  /** Team Goals Assisted Share (player assists / official team goals). */
  teamGoalsAssisted: number | null;
  /** Adjusted demolitions per game from the verified-data helper. */
  adjustedDemolitionsPerGame: number | null;
}

/** Final Playmaker eligibility result. */
export interface PlaymakerFinalEligibility {
  /** Final assessment state. */
  state: EligibilityState;
  /** Human-readable reason. */
  reason: string;
  /** Required ratio metrics that are unavailable. */
  missingRatioMetrics: string[];
}

/**
 * Produce the final Playmaker eligibility by layering ratio-metric
 * availability on top of the standard assessment.
 *
 * - If the standard gate already returned "unavailable", that state is
 *   preserved.
 * - If the standard gate returned "eligible" or a participation state,
 *   ratio-metric unavailability overrides the final state to "unavailable"
 *   while preserving the standard participation diagnostics.
 * - Genuine zeros (e.g. zero assists with positive official team goals) are
 *   valid numbers, not null, and do NOT trigger unavailability.
 */
export function finalizePlaymakerEligibility(
  standard: AwardEligibility,
  ratios: PlaymakerRatioAvailability,
): PlaymakerFinalEligibility {
  if (standard.state === "unavailable") {
    return {
      state: "unavailable",
      reason: standard.reason,
      missingRatioMetrics: [],
    };
  }

  const missing: string[] = [];
  if (ratios.teamGoalsAssisted === null) {
    missing.push("teamGoalsAssisted");
  }
  if (ratios.adjustedDemolitionsPerGame === null) {
    missing.push("adjustedDemolitionsPerGame");
  }

  if (missing.length > 0) {
    return {
      state: "unavailable",
      reason: `unavailable: missing Playmaker ratio metric(s) ${missing.join(", ")}`,
      missingRatioMetrics: missing,
    };
  }

  return {
    state: standard.state,
    reason: standard.reason,
    missingRatioMetrics: [],
  };
}
