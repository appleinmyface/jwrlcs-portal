/**
 * Iron Wall final eligibility assessment.
 *
 * The standard `assessAwardEligibility` gate only validates the standard
 * required-metric set (demolition baseline for Iron Wall). Iron Wall also
 * requires three adapter-computed ratio metrics — Saves per 100 Opponent
 * Shots, Team Save Share, and Team Goals Against/Game — which are not part of
 * the shared `AwardRequiredMetrics` contract. A player who passes the standard
 * gate but has an unavailable ratio metric must receive a final assessment of
 * "unavailable" with the affected metric identified, and must be excluded from
 * the qualified population.
 *
 * This preserves the standard gate's participation diagnostics (games, series,
 * participation fraction, denominator) while layering the Iron Wall-specific
 * ratio-metric availability on top. Other awards are unaffected.
 */

import type { AwardEligibility, EligibilityState } from "./awardEligibility";

/** Iron Wall adapter-computed ratio metrics that gate eligibility. */
export interface IronWallRatioAvailability {
  /** Saves per 100 opponent shots (number when available, null when unavailable). */
  savesPer100OpponentShots: number | null;
  /** Team save share (number when available, null when unavailable). */
  teamSaveShare: number | null;
  /** Team goals against per game (number when available, null when unavailable). */
  teamGoalsAgainstPerGame: number | null;
  /** Adjusted demolitions per game (number when available, null when unavailable). */
  adjustedDemolitionsPerGame: number | null;
}

/** Final Iron Wall eligibility result. */
export interface IronWallFinalEligibility {
  /** Final assessment state. */
  state: EligibilityState;
  /** Human-readable reason. */
  reason: string;
  /** Required ratio metrics that are unavailable. */
  missingRatioMetrics: string[];
}

/**
 * Produce the final Iron Wall eligibility by layering ratio-metric
 * availability on top of the standard assessment.
 *
 * - If the standard gate already returned "unavailable" (denominator or
 *   demolition baseline), that state is preserved.
 * - If the standard gate returned "eligible" or a participation state
 *   ("notYetMet" / "failed"), ratio-metric unavailability overrides the final
 *   state to "unavailable" while preserving the standard participation
 *   diagnostics.
 * - Genuine zeros (e.g. zero saves with positive denominators) are valid
 *   numbers, not null, and do NOT trigger unavailability.
 */
export function finalizeIronWallEligibility(
  standard: AwardEligibility,
  ratios: IronWallRatioAvailability,
): IronWallFinalEligibility {
  // If the standard gate already found the player unavailable, preserve that.
  if (standard.state === "unavailable") {
    return {
      state: "unavailable",
      reason: standard.reason,
      missingRatioMetrics: [],
    };
  }

  const missing: string[] = [];
  if (ratios.savesPer100OpponentShots === null) {
    missing.push("savesPer100OpponentShots");
  }
  if (ratios.teamSaveShare === null) {
    missing.push("teamSaveShare");
  }
  if (ratios.teamGoalsAgainstPerGame === null) {
    missing.push("teamGoalsAgainstPerGame");
  }
  if (ratios.adjustedDemolitionsPerGame === null) {
    missing.push("adjustedDemolitionsPerGame");
  }

  if (missing.length > 0) {
    return {
      state: "unavailable",
      reason: `unavailable: missing Iron Wall ratio metric(s) ${missing.join(", ")}`,
      missingRatioMetrics: missing,
    };
  }

  // All ratio metrics available — the standard assessment stands.
  return {
    state: standard.state,
    reason: standard.reason,
    missingRatioMetrics: [],
  };
}
