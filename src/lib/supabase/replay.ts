/**
 * Replay-import Supabase data layer — reads only.
 *
 * Loads the scheduled-match selector and the searchable player list used by the
 * replay review screen for player mapping. All reads use the authenticated
 * Supabase client and rely on existing Row Level Security policies. No
 * service-role key, secret, or Edge Function is used. The atomic import write
 * lives in replayImport.ts (a single import_replay_series rpc() call).
 */
import { getSupabaseClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import {
  fetchSeasonsForSchedule,
  fetchSeasonTeamsForSelect,
} from "@/lib/supabase/schedule";
import type { AdminSeason, SeasonTeamOption } from "@/lib/supabase/schedule";
import type { ResultMatch } from "@/lib/supabase/results";
import { fetchResultMatches } from "@/lib/supabase/results";
import type { AdminPlayer } from "@/lib/supabase/playerShared";

export type { AdminSeason, SeasonTeamOption };
export type { ResultMatch };
export type { AdminPlayer };

export interface ReplayMatchOption {
  id: string;
  season_id: string;
  match_code: string;
  phase: string;
  round_name: string | null;
  round_number: number | null;
  best_of: number;
  status: string;
  scheduled_at: string | null;
  home_season_team_id: string | null;
  away_season_team_id: string | null;
  home_team_name: string | null;
  away_team_name: string | null;
  publication_state: string;
}

/**
 * Load every season's scheduled / in-progress / completed matches into one
 * searchable list. Resolves team names so the selector can show home vs away.
 */
export async function fetchReplayMatches(): Promise<{
  matches: ReplayMatchOption[];
  error: string | null;
}> {
  if (!isSupabaseConfigured)
    return { matches: [], error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase) return { matches: [], error: "Database is not configured." };

  const { seasons, error: sErr } = await fetchSeasonsForSchedule();
  if (sErr) return { matches: [], error: sErr };

  const all: ReplayMatchOption[] = [];
  for (const season of seasons) {
    const { matches, error: mErr } = await fetchResultMatches(season.id);
    if (mErr) return { matches: [], error: mErr };
    for (const m of matches) {
      all.push({
        id: m.id,
        season_id: m.season_id,
        match_code: m.match_code,
        phase: m.phase,
        round_name: m.round_name,
        round_number: m.round_number,
        best_of: m.best_of,
        status: m.status,
        scheduled_at: m.scheduled_at,
        home_season_team_id: m.home_season_team_id,
        away_season_team_id: m.away_season_team_id,
        home_team_name: m.home_team?.name ?? m.home_team?.abbreviation ?? null,
        away_team_name: m.away_team?.name ?? m.away_team?.abbreviation ?? null,
        publication_state: m.publication_state,
      });
    }
  }
  all.sort((a, b) => {
    const at = a.scheduled_at ? Date.parse(a.scheduled_at) : 0;
    const bt = b.scheduled_at ? Date.parse(b.scheduled_at) : 0;
    return bt - at;
  });
  return { matches: all, error: null };
}

/**
 * Load the two season-team options for a specific match (home + away), used to
 * build the Blue/Orange team-mapping selectors for the review screen.
 */
export async function fetchMatchTeamOptions(
  match: Pick<ReplayMatchOption, "season_id">,
): Promise<{ options: SeasonTeamOption[]; error: string | null }> {
  if (!match.season_id)
    return { options: [], error: "Match is missing a season." };
  return fetchSeasonTeamsForSelect(match.season_id);
}

/** Load all players (display name + primary account) for replay player mapping. */
export async function fetchReplayPlayers(): Promise<{
  players: AdminPlayer[];
  error: string | null;
}> {
  if (!isSupabaseConfigured)
    return { players: [], error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase) return { players: [], error: "Database is not configured." };
  const { data, error } = await supabase
    .from("players")
    .select(
      "id, display_name, slug, discord_username, is_active, publication_state, country_code, official_jwrl_rating",
    )
    .order("display_name", { ascending: true });
  if (error) return { players: [], error: error.message };
  return { players: (data as AdminPlayer[]) ?? [], error: null };
}

/**
 * Load all active game accounts (platform + platform_user_id + current_username)
 * across all players, used for exact platform+ID and active platform+username
 * match suggestions. Never uses fuzzy matching.
 */
export interface ReplayAccountHint {
  player_id: string;
  platform: string;
  platform_user_id: string;
  current_username: string;
  is_active: boolean;
}

export async function fetchReplayAccountHints(): Promise<{
  accounts: ReplayAccountHint[];
  error: string | null;
}> {
  if (!isSupabaseConfigured)
    return { accounts: [], error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase) return { accounts: [], error: "Database is not configured." };
  const { data, error } = await supabase
    .from("player_game_accounts")
    .select(
      "player_id, platform, platform_user_id, current_username, is_active",
    )
    .order("created_at", { ascending: true });
  if (error) return { accounts: [], error: error.message };
  return {
    accounts: (data as ReplayAccountHint[]) ?? [],
    error: null,
  };
}
