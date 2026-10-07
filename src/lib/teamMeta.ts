import type { Player, Team, Standing, TeamWithMeta } from "./types";

/**
 * Resolve rosters + MMR aggregates + standings for each team.
 *
 * Captain matching is identity-agnostic across data sources:
 *   - CSV teams store the captain's `discord_tag` in `captain_tag`.
 *   - Supabase teams store the captain's `display_name` in `captain_tag`
 *     (resolved from published roster_memberships).
 *
 * We match a player when their `discord_tag` OR their display name
 * (`first_name`, which holds `display_name` for Supabase players) equals the
 * team's `captain_tag` (case-insensitive).
 */
export function buildTeamsWithMeta(
  teams: Team[],
  players: Player[],
  standings: Standing[],
): TeamWithMeta[] {
  const standingsByTeam = new Map(standings.map((s) => [s.team_id, s]));

  return teams.map((team) => {
    const captain = team.captain_tag
      ? players.find(
          (p) =>
            (p.discord_tag &&
              p.discord_tag.toLowerCase() === team.captain_tag.toLowerCase()) ||
            (p.first_name &&
              p.first_name.toLowerCase() === team.captain_tag.toLowerCase()),
        )
      : undefined;

    // Roster = captain only (preseason — no other players assigned)
    const roster = captain ? [captain] : [];
    const mmrs = roster.map((p) => p.mmr ?? 0);
    const totalMMR = mmrs.reduce((a, b) => a + b, 0);
    const averageMMR = roster.length ? Math.round(totalMMR / roster.length) : 0;
    const standing = standingsByTeam.get(team.team_id);
    const seriesRecord = standing
      ? `${standing.series_wins}-${standing.series_losses}`
      : "—";

    return {
      ...team,
      roster,
      captain,
      totalMMR,
      averageMMR,
      rosterCount: roster.length,
      standing,
      seriesRecord,
    };
  });
}

export function teamById(teams: Team[], id: string): Team | undefined {
  if (!id) return undefined;
  return teams.find((t) => t.team_id === id);
}
