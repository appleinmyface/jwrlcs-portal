/**
 * Starter MMR Cap calculations — pure helpers.
 *
 * The cap is a per-season `seasons.starter_mmr_cap` value. Only active
 * starters count toward the cap. Substitutes and coaches are excluded.
 *
 * The backend RPCs (execute_player_trade, execute_free_agent_pickup) remain
 * authoritative; these helpers only provide projected frontend display.
 */
import type { RosterMembership } from "@/lib/supabase/rosters";

export interface CapBreakdown {
  /** Combined MMR of all active starters. */
  starterTotal: number;
  /** The season's configured cap, or null when not configured. */
  cap: number | null;
  /** cap - starterTotal when cap is set; null when no cap. */
  remaining: number | null;
  /** Number of active starters counted. */
  starterCount: number;
  /** Max starters allowed by the season config. */
  maxStarters: number;
  /** Whether every starter has a usable MMR value. */
  mmrComplete: boolean;
  /** Number of starters missing MMR. */
  missingMmrCount: number;
}

export type CapStatus =
  "no-cap" | "incomplete" | "safe" | "near" | "at-cap" | "over-cap";

export interface CapStatusResult {
  status: CapStatus;
  label: string;
  /** Tailwind text color class for the status. */
  tone: "neutral" | "safe" | "warning" | "danger";
}

/** A membership counts as an active starter for cap purposes. */
export function isCapStarter(m: RosterMembership): boolean {
  return (
    m.membership_role === "starter" &&
    m.membership_status === "active" &&
    (m.ended_at === null || m.ended_at === undefined)
  );
}

/**
 * Calculate the starter MMR breakdown for a single season team.
 *
 * Uses `contract_mmr` when available, falling back to
 * `official_rating_at_signing` / `player.official_jwrl_rating`.
 */
export function calculateStarterMmr(
  memberships: RosterMembership[],
  seasonTeamId: string,
  cap: number | null,
  maxStarters: number,
): CapBreakdown {
  const starters = memberships.filter(
    (m) => m.season_team_id === seasonTeamId && isCapStarter(m),
  );

  let starterTotal = 0;
  let missingMmrCount = 0;

  for (const m of starters) {
    const mmr = getMembershipMmr(m);
    if (mmr === null) {
      missingMmrCount++;
    } else {
      starterTotal += mmr;
    }
  }

  const mmrComplete = missingMmrCount === 0;
  const remaining = cap !== null && mmrComplete ? cap - starterTotal : null;

  return {
    starterTotal,
    cap,
    remaining,
    starterCount: starters.length,
    maxStarters,
    mmrComplete,
    missingMmrCount,
  };
}

/** Resolve the best available MMR for a membership. */
export function getMembershipMmr(m: RosterMembership): number | null {
  if (m.contract_mmr !== null && m.contract_mmr !== undefined)
    return m.contract_mmr;
  if (
    m.official_rating_at_signing !== null &&
    m.official_rating_at_signing !== undefined
  )
    return m.official_rating_at_signing;
  if (
    m.player.official_jwrl_rating !== null &&
    m.player.official_jwrl_rating !== undefined
  )
    return m.player.official_jwrl_rating;
  return null;
}

/** Near-cap threshold in MMR points. */
export const NEAR_CAP_THRESHOLD = 100;

export function capStatus(breakdown: CapBreakdown): CapStatusResult {
  if (breakdown.cap === null)
    return { status: "no-cap", label: "No Cap Configured", tone: "neutral" };
  if (!breakdown.mmrComplete)
    return { status: "incomplete", label: "MMR Incomplete", tone: "neutral" };

  const { starterTotal, cap, remaining } = breakdown;
  if (starterTotal > cap)
    return { status: "over-cap", label: "Over Cap", tone: "danger" };
  if (starterTotal === cap)
    return { status: "at-cap", label: "At Cap", tone: "warning" };
  if (remaining !== null && remaining <= NEAR_CAP_THRESHOLD)
    return { status: "near", label: "Near Cap", tone: "warning" };
  return { status: "safe", label: "Under Cap", tone: "safe" };
}

/**
 * Project a starter total after adding a player with a given MMR.
 * Returns null when the player's MMR is unknown.
 */
export function projectAddStarter(
  currentTotal: number,
  playerMmr: number | null,
): number | null {
  if (playerMmr === null) return null;
  return currentTotal + playerMmr;
}

/**
 * Project a starter total after removing a starter.
 */
export function projectRemoveStarter(
  currentTotal: number,
  membershipMmr: number | null,
): number {
  if (membershipMmr === null) return currentTotal;
  return Math.max(0, currentTotal - membershipMmr);
}

/**
 * Translate a backend cap-validation error into a readable message.
 * Never hides the original detail — appends it when useful.
 */
export function friendlyCapError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes("starter mmr cap") || lower.includes("over cap"))
    return `This roster move would exceed the Starter MMR Cap. ${message}`.trim();
  if (lower.includes("starter") && lower.includes("cap"))
    return `Starter MMR Cap violation. ${message}`.trim();
  return message;
}

/** Format an integer with commas. */
export function formatMmr(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return Math.round(value).toLocaleString("en-US");
}
