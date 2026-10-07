/**
 * Trade data loading — eligible players rostered to a season team.
 *
 * Eligible: active starters/substitutes (coaches, inactive, released, traded,
 * expired memberships excluded). Uses the authenticated Supabase client and
 * existing RLS. Stable player + membership UUIDs only — never names.
 */
import { getSupabaseClient } from "./client";
import { isSupabaseConfigured } from "./config";
import type { AdminSeason, SeasonTeam } from "./rosters";

export interface TradeEligiblePlayer {
  player_id: string;
  membership_id: string;
  display_name: string;
  official_jwrl_rating: number | null;
  membership_role: string;
  is_captain: boolean;
  season_team_id: string;
}

export async function fetchSeasonsForTrade(): Promise<{
  seasons: AdminSeason[];
  error: string | null;
}> {
  if (!isSupabaseConfigured)
    return { seasons: [], error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase) return { seasons: [], error: "Database is not configured." };
  const { data, error } = await supabase
    .from("seasons")
    .select("id, name, season_number, status")
    .order("season_number", { ascending: false, nullsFirst: false });
  if (error) return { seasons: [], error: error.message };
  return { seasons: (data as AdminSeason[]) ?? [], error: null };
}

export async function fetchSeasonTeamsForTrade(
  seasonId: string,
): Promise<{ seasonTeams: SeasonTeam[]; error: string | null }> {
  if (!isSupabaseConfigured)
    return { seasonTeams: [], error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase)
    return { seasonTeams: [], error: "Database is not configured." };
  const { data, error } = await supabase
    .from("season_teams")
    .select(
      "id, season_id, team_id, group_code, group_seed, playoff_seed, roster_locked_at, publication_state, published_at, team:teams(id, name, slug, abbreviation, logo_url, primary_color)",
    )
    .eq("season_id", seasonId)
    .order("group_seed", { ascending: true, nullsFirst: true });
  if (error) return { seasonTeams: [], error: error.message };
  const rows = (data ?? []) as unknown as Array<
    Omit<SeasonTeam, "team"> & {
      team: SeasonTeam["team"] | SeasonTeam["team"][];
    }
  >;
  const seasonTeams: SeasonTeam[] = rows.map((r) => ({
    ...r,
    team: Array.isArray(r.team) ? r.team[0] : r.team,
  }));
  return { seasonTeams, error: null };
}

export async function fetchEligiblePlayersForTeam(
  seasonTeamId: string,
): Promise<{
  players: TradeEligiblePlayer[];
  error: string | null;
}> {
  if (!isSupabaseConfigured)
    return { players: [], error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase) return { players: [], error: "Database is not configured." };
  const { data, error } = await supabase
    .from("roster_memberships")
    .select(
      "id, season_team_id, player_id, membership_role, membership_status, is_captain, player:players(id, display_name, official_jwrl_rating)",
    )
    .eq("season_team_id", seasonTeamId)
    .eq("membership_status", "active")
    .in("membership_role", ["starter", "substitute"]);
  if (error) return { players: [], error: error.message };

  const rows = (data ?? []) as unknown as Array<{
    id: string;
    season_team_id: string;
    player_id: string;
    membership_role: string;
    membership_status: string;
    is_captain: boolean;
    player:
      | {
          id: string;
          display_name: string;
          official_jwrl_rating: number | null;
        }
      | {
          id: string;
          display_name: string;
          official_jwrl_rating: number | null;
        }[];
  }>;
  const players: TradeEligiblePlayer[] = rows.map((r) => {
    const p = Array.isArray(r.player) ? r.player[0] : r.player;
    return {
      player_id: r.player_id,
      membership_id: r.id,
      display_name: p.display_name,
      official_jwrl_rating: p.official_jwrl_rating,
      membership_role: r.membership_role,
      is_captain: r.is_captain,
      season_team_id: r.season_team_id,
    };
  });
  players.sort((a, b) => a.display_name.localeCompare(b.display_name));
  return { players, error: null };
}
