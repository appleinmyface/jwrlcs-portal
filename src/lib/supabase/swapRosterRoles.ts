import { getSupabaseClient } from "./client";
import type { RosterMembership, SeasonTeam } from "./rosters";

export async function swapRosterRoles(
  team: SeasonTeam,
  starter: RosterMembership,
  substitute: RosterMembership,
  transferCaptain: boolean,
) {
  const db = getSupabaseClient();
  if (!db) throw new Error("Database is unavailable.");
  const { data, error } = await db.rpc("swap_roster_roles", {
    p_season_id: team.season_id,
    p_season_team_id: team.id,
    p_starter_id: starter.id,
    p_substitute_id: substitute.id,
    p_starter_revision: starter.updated_at,
    p_substitute_revision: substitute.updated_at,
    p_transfer_captain: transferCaptain,
  });
  if (error) {
    if (error.code === "PGRST202")
      throw new Error(
        "The roster swap database update must be installed before swaps can be saved.",
      );
    if (error.code === "55P03" || error.code === "40P01")
      throw new Error(
        "The lineup is being updated. Refresh the roster and try again.",
      );
    throw new Error(error.message);
  }
  if (
    typeof data?.effective_at !== "string" ||
    !Number.isFinite(Date.parse(data.effective_at)) ||
    typeof data.already_applied !== "boolean" ||
    typeof data.batch_id !== "string"
  )
    throw new Error(
      "The server did not confirm the swap. Refresh the roster before retrying.",
    );
  return {
    effectiveAt: data.effective_at as string,
    alreadyApplied: data.already_applied as boolean,
  };
}
