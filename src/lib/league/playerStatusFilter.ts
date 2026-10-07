/**
 * Player status filter selectors (pure, no network requests).
 *
 * Classifies a player's roster status within the *selected* season using the
 * normalized public snapshot. All relationships are by stable UUID and scoped
 * to the snapshot's selectedSeasonId — historical memberships and memberships
 * from other seasons never misclassify a player.
 *
 * Status definitions:
 *  - captain:   has an active, unended membership with is_captain=true this season
 *  - starter:   active unended membership_role "starter" this season
 *  - substitute: active unended membership_role "substitute" this season
 *  - active:    any active unended starter OR substitute this season (captains
 *               are starters by convention but are included); coach-only and
 *               former (ended / non-active) memberships are excluded
 *  - free_agent: a published player with NO active unended team membership in
 *               the selected season (eligible but unrostered)
 *
 * The snapshot loader already filters roster_memberships by season_id and
 * publication_state="published", so every membership here belongs to the
 * selected season. We still guard on season_id defensively.
 */
import type {
  PubMembership,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";

export type PlayerStatus = "all" | "captains" | "freeAgents" | "active";

export const PLAYER_STATUS_OPTIONS: {
  value: PlayerStatus;
  label: string;
}[] = [
  { value: "all", label: "All Players" },
  { value: "captains", label: "Captains Only" },
  { value: "freeAgents", label: "Free Agents Only" },
  { value: "active", label: "Active Players Only" },
];

export const DEFAULT_PLAYER_STATUS: PlayerStatus = "all";

/** True when a membership is active and unended (current). */
export function isCurrentMembership(m: PubMembership): boolean {
  return (
    (m.membership_status ?? "").toLowerCase() === "active" &&
    m.ended_at === null
  );
}

export interface PlayerRosterStatus {
  /** Has an active unended captain membership this season. */
  isCaptain: boolean;
  /** Has an active unended starter membership this season. */
  isStarter: boolean;
  /** Has an active unended substitute membership this season. */
  isSubstitute: boolean;
  /** Active starter or substitute (captains included). Coach-only excluded. */
  isActiveRoster: boolean;
  /** No active unended team membership this season. */
  isFreeAgent: boolean;
}

/**
 * Resolve a player's roster status for the selected season from the snapshot
 * indexes. Returns a stable classification; never makes a network request.
 */
export function resolvePlayerRosterStatus(
  playerId: string,
  indexes: SnapshotIndexes,
  seasonId: string | null,
): PlayerRosterStatus {
  const mems = indexes.membershipsByPlayerId.get(playerId) ?? [];
  let isCaptain = false;
  let isStarter = false;
  let isSubstitute = false;
  let hasActiveMembership = false;
  for (const m of mems) {
    // Defensive season scoping (the loader already filters by season).
    if (seasonId && m.season_id !== seasonId) continue;
    if (!isCurrentMembership(m)) continue;
    hasActiveMembership = true;
    if (m.is_captain) isCaptain = true;
    const role = (m.membership_role ?? "").toLowerCase();
    if (role === "starter") isStarter = true;
    else if (role === "substitute") isSubstitute = true;
  }
  // Captains are conventionally starters; treat a captain as active roster
  // even if their role row is not literally "starter".
  const isActiveRoster = isStarter || isSubstitute || isCaptain;
  return {
    isCaptain,
    isStarter,
    isSubstitute,
    isActiveRoster,
    isFreeAgent: !hasActiveMembership,
  };
}

/**
 * Predicate matching a player against the selected status filter.
 * Deduplication by player ID is the caller's responsibility (the leaderboard
 * is already one row per player).
 */
export function matchesPlayerStatus(
  status: PlayerRosterStatus,
  filter: PlayerStatus,
): boolean {
  switch (filter) {
    case "all":
      return true;
    case "captains":
      return status.isCaptain;
    case "freeAgents":
      return status.isFreeAgent;
    case "active":
      return status.isActiveRoster;
    default:
      return true;
  }
}
