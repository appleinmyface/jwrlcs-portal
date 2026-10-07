import type { Player, Team, PlayerWithCaptain } from "./types";

/**
 * Cross-reference confirmed teams with the player directory to determine
 * which players are confirmed captains.
 *
 * Captain matching is identity-agnostic across data sources:
 *   - CSV teams store the captain's `discord_tag` in `captain_tag`.
 *   - Supabase teams store the captain's `display_name` in `captain_tag`
 *     (resolved from published roster_memberships).
 *
 * We match a player when their `discord_tag` OR their display name
 * (`first_name`, which holds `display_name` for Supabase players) equals the
 * team's `captain_tag` (case-insensitive). Only confirmed (non-open-slot)
 * teams with a captain_tag produce a captain badge.
 */
export function getCaptainMap(
  teams: Team[],
): Map<string, { teamId: string; teamName: string }> {
  const map = new Map<string, { teamId: string; teamName: string }>();
  for (const team of teams) {
    if (team.is_open_slot || !team.captain_tag) continue;
    map.set(team.captain_tag.toLowerCase(), {
      teamId: team.team_id,
      teamName: team.team_name,
    });
  }
  return map;
}

/** Enrich players with confirmed-captain status and team name. */
export function enrichPlayers(
  players: Player[],
  teams: Team[],
): PlayerWithCaptain[] {
  const captainMap = getCaptainMap(teams);
  return players.map((p) => {
    // Match by discord_tag (CSV) or display name (Supabase, stored in first_name).
    const byTag = p.discord_tag
      ? captainMap.get(p.discord_tag.toLowerCase())
      : undefined;
    const byName = p.first_name
      ? captainMap.get(p.first_name.toLowerCase())
      : undefined;
    const cap = byTag ?? byName;
    return {
      ...p,
      isCaptain: !!cap,
      captainTeamName: cap?.teamName,
      captainTeamId: cap?.teamId,
    };
  });
}
