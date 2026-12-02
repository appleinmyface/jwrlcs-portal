/**
 * Shared roster types, constants, and validation.
 *
 * No dependency on ./rosters or ./rosterMutations — breaks the circular import
 * that could prevent re-exported roster mutations from resolving. Both
 * ./rosters (queries) and ./rosterMutations (mutations) import from here.
 */
import type { PublicationState } from "./teams";

export type MembershipRole = "starter" | "substitute" | "coach";
export type MembershipStatus =
  "proposed" | "active" | "inactive" | "released" | "traded" | "expired";

/**
 * Breakout status for a roster membership.
 *
 * The database column `roster_memberships.breakout_status` is NOT NULL with a
 * default of 'not_evaluated'. It must never be sent as null or an empty
 * string. New memberships always use 'not_evaluated' until explicitly changed.
 */
export type BreakoutStatus =
  "not_evaluated" | "below_threshold" | "qualified" | "confirmed";

export const BREAKOUT_STATUSES: BreakoutStatus[] = [
  "not_evaluated",
  "below_threshold",
  "qualified",
  "confirmed",
];

/** Default breakout status for any newly created roster membership. */
export const DEFAULT_BREAKOUT_STATUS: BreakoutStatus = "not_evaluated";

/**
 * Resolve a loose/possibly-empty breakout-status value to a valid BreakoutStatus.
 * Empty/undefined/unknown values resolve to the database default 'not_evaluated'.
 * Used on every insert and update path so null/empty is never sent.
 */
export function normalizeBreakoutStatus(
  value: string | null | undefined,
): BreakoutStatus {
  if (value && BREAKOUT_STATUSES.includes(value as BreakoutStatus))
    return value as BreakoutStatus;
  return DEFAULT_BREAKOUT_STATUS;
}

export const MEMBERSHIP_ROLES: MembershipRole[] = [
  "starter",
  "substitute",
  "coach",
];

export const MEMBERSHIP_STATUSES: MembershipStatus[] = [
  "proposed",
  "active",
  "inactive",
  "released",
  "traded",
  "expired",
];

export const ROSTER_LIMITS = {
  starters: 3,
  substitutes: 2,
  coach: 1,
} as const;

export interface MembershipFormValues {
  playoff_emergency_approved?: boolean;
  player_id: string;
  membership_role: MembershipRole;
  membership_status: MembershipStatus;
  is_captain: boolean;
  joined_at: string;
  ended_at: string;
  official_rating_at_signing: number | null;
  contract_mmr: number | null;
  signing_baseline_mmr: number | null;
  contract_length_seasons: number | null;
  breakout_threshold_mmr: number | null;
  breakout_status: BreakoutStatus;
  notes: string;
  publication_state: PublicationState;
}

export interface SeasonTeamFormValues {
  team_id: string;
  group_code: string;
  group_seed: number | null;
  playoff_seed: number | null;
}

export function validateMembershipForm(
  values: MembershipFormValues,
): string | null {
  if (!values.player_id.trim()) return "Select a player.";
  if (!MEMBERSHIP_ROLES.includes(values.membership_role))
    return "Invalid role.";
  if (!MEMBERSHIP_STATUSES.includes(values.membership_status))
    return "Invalid status.";
  if (values.is_captain && values.membership_role !== "starter")
    return "A captain must be a starter.";
  if (
    values.official_rating_at_signing !== null &&
    values.official_rating_at_signing < 0
  )
    return "Official rating at signing cannot be negative.";
  if (values.contract_mmr !== null && values.contract_mmr < 0)
    return "Contract MMR cannot be negative.";
  if (values.signing_baseline_mmr !== null && values.signing_baseline_mmr < 0)
    return "Signing baseline MMR cannot be negative.";
  if (
    values.contract_length_seasons !== null &&
    values.contract_length_seasons < 0
  )
    return "Contract length cannot be negative.";
  if (
    values.breakout_threshold_mmr !== null &&
    values.breakout_threshold_mmr < 0
  )
    return "Breakout threshold MMR cannot be negative.";
  // ended_at is never set when adding a player; it is only set during a
  // confirmed "Remove from Roster" action. Do not validate it here.
  return null;
}

/**
 * Editable membership values for the Edit Membership dialog.
 *
 * Identity fields (player_id, season_id, season_team_id, id, created_at) are
 * intentionally absent — they can never be changed through this form. An
 * incorrect never-published membership must be permanently deleted and
 * recreated rather than having its identity rewritten.
 */
export interface EditMembershipValues {
  membership_role: MembershipRole;
  membership_status: MembershipStatus;
  joined_at: string;
  /** Empty string when not applicable (active/proposed memberships). */
  ended_at: string;
  official_rating_at_signing: number | null;
  contract_mmr: number | null;
  signing_baseline_mmr: number | null;
  contract_length_seasons: number | null;
  contract_expires_after_season_id: string | null;
  breakout_threshold_mmr: number | null;
  breakout_status: BreakoutStatus;
  notes: string;
}

const ACTIVE_EDIT_STATUSES: MembershipStatus[] = ["proposed", "active"];
const FORMER_EDIT_STATUSES: MembershipStatus[] = [
  "released",
  "traded",
  "inactive",
  "expired",
];

/** Statuses a membership may be corrected to, based on its current status. */
export function editableStatusesFor(
  current: MembershipStatus,
): MembershipStatus[] {
  return ACTIVE_EDIT_STATUSES.includes(current)
    ? ACTIVE_EDIT_STATUSES
    : FORMER_EDIT_STATUSES;
}

function isInt(v: number): boolean {
  return Number.isInteger(v);
}

/**
 * Validate an edit payload. `currentIsCaptain` is needed because a captain
 * must remain an active starter — demoting a captain's role clears captain
 * status, but a captain cannot be moved to a non-active status while keeping
 * the captain designation.
 */
export function validateEditMembershipForm(
  values: EditMembershipValues,
  currentIsCaptain: boolean,
): string | null {
  if (!MEMBERSHIP_ROLES.includes(values.membership_role))
    return "Invalid role.";
  if (!MEMBERSHIP_STATUSES.includes(values.membership_status))
    return "Invalid status.";
  if (!values.joined_at.trim()) return "Joined date is required.";

  const isActiveStatus = ACTIVE_EDIT_STATUSES.includes(
    values.membership_status,
  );
  const isFormerStatus = FORMER_EDIT_STATUSES.includes(
    values.membership_status,
  );

  if (isActiveStatus && values.ended_at.trim())
    return "Active and proposed memberships cannot have a departure date.";
  if (isFormerStatus && !values.ended_at.trim())
    return "A former membership requires an effective departure date.";

  if (values.ended_at.trim()) {
    const joined = new Date(values.joined_at + "T00:00:00").getTime();
    const ended = new Date(values.ended_at + "T00:00:00").getTime();
    if (Number.isNaN(joined)) return "Joined date is not valid.";
    if (Number.isNaN(ended)) return "Departure date is not valid.";
    if (ended < joined)
      return "Departure date cannot be earlier than joined date.";
  }

  // Numeric validation — optional fields may be null, never empty strings or
  // decimals where the database expects integers.
  const num = (
    v: number | null,
    name: string,
    min = 0,
    max?: number,
  ): string | null => {
    if (v === null) return null;
    if (!isInt(v)) return `${name} must be a whole number.`;
    if (v < min) return `${name} cannot be less than ${min}.`;
    if (max !== undefined && v > max) return `${name} cannot exceed ${max}.`;
    return null;
  };
  let nErr = num(
    values.official_rating_at_signing,
    "Official rating at signing",
  );
  if (nErr) return nErr;
  nErr = num(values.contract_mmr, "Contract MMR");
  if (nErr) return nErr;
  nErr = num(values.signing_baseline_mmr, "Signing baseline MMR");
  if (nErr) return nErr;
  nErr = num(values.contract_length_seasons, "Contract length", 1, 10);
  if (nErr) return nErr;
  nErr = num(values.breakout_threshold_mmr, "Breakout threshold MMR");
  if (nErr) return nErr;

  // A captain must remain an active starter. Demoting the role clears
  // captain status (handled by the mutation), but keeping captain while
  // changing status away from active is invalid.
  const keepingCaptain =
    currentIsCaptain &&
    values.membership_role === "starter" &&
    values.membership_status === "active";
  if (
    currentIsCaptain &&
    values.membership_role === "starter" &&
    !keepingCaptain
  )
    return "A captain must remain an active starter.";

  return null;
}
