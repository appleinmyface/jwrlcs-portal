import type {
  AdminSeason,
  RosterMembership,
  SeasonTeam,
} from "@/lib/supabase/rosters";

export function swapWindowReason(
  season: AdminSeason,
): string | null {
  if (["draft", "completed", "archived"].includes(season.status))
    return "Role swaps are available during registration, the regular season, playoffs, and offseason.";
  return null;
}

export function currentLineupMember(
  m: RosterMembership,
  team: SeasonTeam,
  now = Date.now(),
): boolean {
  return (
    m.season_id === team.season_id &&
    m.season_team_id === team.id &&
    m.membership_status === "active" &&
    !m.ended_at &&
    !!m.joined_at &&
    Date.parse(m.joined_at) <= now &&
    !!m.updated_at
  );
}

/** The database counts proposed and active starters at their official JWRL rating. */
export function projectedStarterTotal(
  rows: RosterMembership[],
  teamId: string,
  outgoingId: string,
  incomingId: string,
): number | null {
  const lineup = rows.filter(
    (m) =>
      m.season_team_id === teamId &&
      !m.ended_at &&
      (m.membership_status === "active" ||
        m.membership_status === "proposed") &&
      (m.id === incomingId ||
        (m.membership_role === "starter" && m.id !== outgoingId)),
  );
  let sum = 0;
  for (const m of lineup) {
    const rating = m.player?.official_jwrl_rating;
    if (rating == null || !Number.isFinite(rating)) return null;
    sum += rating;
  }
  return sum;
}
