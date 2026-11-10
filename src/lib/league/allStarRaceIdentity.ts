/**
 * All-Star group / league-team identity resolution.
 *
 * Pure functions over the snapshot indexes. No network requests.
 */
import type { SnapshotIndexes } from "@/lib/supabase/publicSnapshotTypes";

/** Resolve a player's authoritative group code ("A" | "B" | null). */
export function playerGroupCode(
  playerId: string,
  indexes: SnapshotIndexes,
): string | null {
  const mems = indexes.membershipsByPlayerId.get(playerId) ?? [];
  const active = mems
    .filter((m) => (m.membership_status ?? "").toLowerCase() === "active")
    .filter((m) => m.ended_at === null)
    .sort((a, b) => (b.joined_at ?? "").localeCompare(a.joined_at ?? ""));
  const seasonTeamId = active[0]?.season_team_id ?? null;
  if (!seasonTeamId) return null;
  const st = indexes.seasonTeamsById.get(seasonTeamId);
  const code = (st?.group_code ?? "").trim().toUpperCase();
  return code === "A" || code === "B" ? code : null;
}

/**
 * Resolve a player's authoritative league team id (the global `teams.id`
 * behind their current active season team). Used for group attribution and
 * the "no double-selection across groups" guarantee. Returns null when the
 * player has no active roster membership or the season team's underlying
 * team cannot be resolved.
 */
export function playerLeagueTeamId(
  playerId: string,
  indexes: SnapshotIndexes,
): string | null {
  const mems = indexes.membershipsByPlayerId.get(playerId) ?? [];
  const active = mems
    .filter((m) => (m.membership_status ?? "").toLowerCase() === "active")
    .filter((m) => m.ended_at === null)
    .sort((a, b) => (b.joined_at ?? "").localeCompare(a.joined_at ?? ""));
  const seasonTeamId = active[0]?.season_team_id ?? null;
  if (!seasonTeamId) return null;
  const st = indexes.seasonTeamsById.get(seasonTeamId);
  return st?.team_id ?? null;
}
