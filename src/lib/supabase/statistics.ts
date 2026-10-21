/**
 * Game-statistics data layer for the admin dashboard.
 *
 * Manages per-player statistics for individual games. All reads/writes use
 * the authenticated Supabase client and rely on existing Row Level Security
 * policies. No service-role key, secret, or Edge Function is used. Audit
 * entries are created by existing database triggers.
 *
 * Uses the existing production tables exactly:
 *   seasons, matches, games, season_teams, roster_memberships, players,
 *   player_game_statistics
 *
 * The displayed game score is authoritative. Player goals are NOT used to
 * calculate the game winner or team score (own goals can occur). The
 * database-generated shooting_percentage is read-only and never written.
 */
import { getSupabaseClient } from "./client";
import { isSupabaseConfigured } from "./config";
import type { PublicationState } from "./teams";
import { fetchSeasonsForSchedule } from "./schedule";
import type { AdminSeason } from "./schedule";

export type StatSource = "manual" | "screenshot" | "replay" | "import";

export const STAT_SOURCES: StatSource[] = [
  "manual",
  "screenshot",
  "replay",
  "import",
];

export interface AdminGameBrief {
  id: string;
  match_id: string;
  game_number: number;
  blue_season_team_id: string | null;
  orange_season_team_id: string | null;
  blue_score: number | null;
  orange_score: number | null;
  winner_season_team_id: string | null;
  status: string;
  played_at: string | null;
  publication_state: PublicationState;
}

export interface StatMatchBrief {
  id: string;
  match_code: string;
  phase: string;
  home_season_team_id: string | null;
  away_season_team_id: string | null;
  best_of: number;
  status: string;
}

export interface EligiblePlayer {
  player_id: string;
  season_team_id: string;
  display_name: string;
  membership_role: string;
  is_captain: boolean;
}

export interface PlayerGameStat {
  id: string;
  game_id: string;
  player_id: string;
  season_team_id: string | null;
  score: number;
  goals: number;
  assists: number;
  saves: number;
  shots: number;
  is_mvp: boolean;
  source: StatSource | string;
  /**
   * Stored demolitions (migration 004). null = unknown/unavailable; 0 = a real
   * zero. Absent before migration 004. Read for the saved-game demo editor.
   */
  demolitions_inflicted?: number | null;
  demolitions_taken?: number | null;
  /**
   * Per-field provenance (migration 20261021173607). Used by the saved-game
   * demo editor for expected_value/expected_source stale detection.
   */
  demolitions_inflicted_source?: string | null;
  demolitions_taken_source?: string | null;
  player?: { display_name: string } | null;
}

export interface StatFormValues {
  player_id: string;
  season_team_id: string;
  score: number;
  goals: number;
  assists: number;
  saves: number;
  shots: number;
  is_mvp: boolean;
  source: StatSource;
}

export { fetchSeasonsForSchedule };
export type { AdminSeason };

/* ── queries ── */

export async function fetchStatMatches(
  seasonId: string,
): Promise<{ matches: StatMatchBrief[]; error: string | null }> {
  if (!isSupabaseConfigured)
    return { matches: [], error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase) return { matches: [], error: "Database is not configured." };

  const { data, error } = await supabase
    .from("matches")
    .select(
      "id, match_code, phase, home_season_team_id, away_season_team_id, best_of, status",
    )
    .eq("season_id", seasonId)
    .order("scheduled_at", { ascending: true, nullsFirst: false });
  if (error) return { matches: [], error: error.message };
  return { matches: (data as StatMatchBrief[]) ?? [], error: null };
}

export async function fetchGamesForMatch(
  matchId: string,
): Promise<{ games: AdminGameBrief[]; error: string | null }> {
  if (!isSupabaseConfigured)
    return { games: [], error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase) return { games: [], error: "Database is not configured." };

  const { data, error } = await supabase
    .from("games")
    .select(
      "id, match_id, game_number, blue_season_team_id, orange_season_team_id, blue_score, orange_score, winner_season_team_id, status, played_at, publication_state",
    )
    .eq("match_id", matchId)
    .order("game_number", { ascending: true });
  if (error) return { games: [], error: error.message };
  return { games: (data as AdminGameBrief[]) ?? [], error: null };
}

export async function fetchEligiblePlayers(
  game: AdminGameBrief,
): Promise<{ players: EligiblePlayer[]; error: string | null }> {
  if (!isSupabaseConfigured)
    return { players: [], error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase) return { players: [], error: "Database is not configured." };

  const teamIds = [game.blue_season_team_id, game.orange_season_team_id].filter(
    Boolean,
  ) as string[];
  return fetchEligiblePlayersForTeams(teamIds);
}

/**
 * Load active roster members for a set of season_team_ids — used by the replay
 * review's manual-game entry, where no saved game row exists yet. Mirrors
 * fetchEligiblePlayers exactly (active + proposed memberships).
 */
export async function fetchEligiblePlayersForTeams(
  seasonTeamIds: string[],
): Promise<{ players: EligiblePlayer[]; error: string | null }> {
  if (!isSupabaseConfigured)
    return { players: [], error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase) return { players: [], error: "Database is not configured." };
  const teamIds = seasonTeamIds.filter(Boolean);
  if (teamIds.length === 0) return { players: [], error: null };

  const { data, error } = await supabase
    .from("roster_memberships")
    .select(
      "player_id, season_team_id, membership_role, is_captain, player:players(display_name)",
    )
    .in("season_team_id", teamIds)
    .in("membership_status", ["active", "proposed"]);
  if (error) return { players: [], error: error.message };

  const rows = (data ?? []) as unknown as Array<{
    player_id: string;
    season_team_id: string;
    membership_role: string;
    is_captain: boolean;
    player: { display_name: string } | { display_name: string }[];
  }>;
  const players: EligiblePlayer[] = rows.map((r) => ({
    player_id: r.player_id,
    season_team_id: r.season_team_id,
    display_name: Array.isArray(r.player)
      ? r.player[0]?.display_name
      : (r.player?.display_name ?? ""),
    membership_role: r.membership_role,
    is_captain: r.is_captain,
  }));
  return { players, error: null };
}

export async function fetchGameStats(
  gameId: string,
): Promise<{ stats: PlayerGameStat[]; error: string | null }> {
  if (!isSupabaseConfigured)
    return { stats: [], error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase) return { stats: [], error: "Database is not configured." };

  const { data, error } = await supabase
    .from("player_game_statistics")
    .select(
      "id, game_id, player_id, season_team_id, score, goals, assists, saves, shots, is_mvp, source, demolitions_inflicted, demolitions_taken, demolitions_inflicted_source, demolitions_taken_source, player:players(display_name)",
    )
    .eq("game_id", gameId)
    .order("score", { ascending: false });
  if (error) {
    // Demolition/provenance columns (migrations 004 + 20261021173607) may be
    // absent on a not-yet-migrated project. Retry the five-stat select so the
    // editor still loads; demo editing is simply unavailable in that case.
    const msg = error.message ?? "";
    if (/demolitions_inflicted|demolitions_taken|42703/i.test(msg)) {
      const { data: data2, error: err2 } = await supabase
        .from("player_game_statistics")
        .select(
          "id, game_id, player_id, season_team_id, score, goals, assists, saves, shots, is_mvp, source, player:players(display_name)",
        )
        .eq("game_id", gameId)
        .order("score", { ascending: false });
      if (err2) return { stats: [], error: err2.message };
      const rows2 = (data2 ?? []) as unknown as Array<
        Omit<PlayerGameStat, "player"> & {
          player: { display_name: string } | { display_name: string }[];
        }
      >;
      return {
        stats: rows2.map((r) => ({
          ...r,
          player: Array.isArray(r.player) ? r.player[0] : r.player,
        })),
        error: null,
      };
    }
    return { stats: [], error: error.message };
  }

  const rows = (data ?? []) as unknown as Array<
    Omit<PlayerGameStat, "player"> & {
      player: { display_name: string } | { display_name: string }[];
    }
  >;
  const stats: PlayerGameStat[] = rows.map((r) => ({
    ...r,
    player: Array.isArray(r.player) ? r.player[0] : r.player,
  }));
  return { stats, error: null };
}

/* ── validation ── */

export function validateStatForm(values: StatFormValues): string | null {
  if (!values.player_id.trim()) return "Select a player.";
  if (!values.season_team_id.trim())
    return "Player must belong to one of the game's teams.";
  for (const [k, v] of [
    ["score", values.score],
    ["goals", values.goals],
    ["assists", values.assists],
    ["saves", values.saves],
    ["shots", values.shots],
  ] as const) {
    if (!Number.isInteger(v) || v < 0)
      return `${k} must be a nonnegative whole number.`;
  }
  if (values.shots < values.goals) return "Shots cannot be lower than goals.";
  if (!STAT_SOURCES.includes(values.source)) return "Invalid source.";
  return null;
}

/** Read-only shooting percentage preview (never written to the database). */
export function shootingPercentage(goals: number, shots: number): string {
  if (!shots || shots <= 0) return "—";
  return `${((goals / shots) * 100).toFixed(1)}%`;
}

/* ── mutations ── */

function buildStatRow(values: StatFormValues) {
  return {
    player_id: values.player_id,
    season_team_id: values.season_team_id,
    score: values.score,
    goals: values.goals,
    assists: values.assists,
    saves: values.saves,
    shots: values.shots,
    is_mvp: values.is_mvp,
    source: values.source,
  };
}

export async function upsertGameStat(
  gameId: string,
  values: StatFormValues,
  existingId?: string,
): Promise<{ error: string | null; stat: PlayerGameStat | null }> {
  if (!isSupabaseConfigured)
    return { error: "Database is not configured.", stat: null };
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured.", stat: null };

  if (existingId) {
    const { data, error } = await supabase
      .from("player_game_statistics")
      .update(buildStatRow(values))
      .eq("id", existingId)
      .select()
      .single();
    if (error) {
      if (/duplicate|unique/i.test(error.message))
        return {
          error: "This player already has statistics for this game.",
          stat: null,
        };
      return { error: error.message, stat: null };
    }
    return { error: null, stat: (data as PlayerGameStat) ?? null };
  }

  const { data, error } = await supabase
    .from("player_game_statistics")
    .insert({ ...buildStatRow(values), game_id: gameId })
    .select()
    .single();
  if (error) {
    if (/duplicate|unique/i.test(error.message))
      return {
        error: "This player already has statistics for this game.",
        stat: null,
      };
    return { error: error.message, stat: null };
  }
  return { error: null, stat: (data as PlayerGameStat) ?? null };
}

export async function deleteGameStat(
  statId: string,
): Promise<{ error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };
  const { error } = await supabase
    .from("player_game_statistics")
    .delete()
    .eq("id", statId);
  return { error: error ? error.message : null };
}

/* ── Saved-game demolition corrections (correct_game_demolitions) ── */

/**
 * One field correction for the saved-game demo editor. Mirrors the backend
 * `correct_game_demolitions` contract: `value` is present only for `set`;
 * `expected_value` and `expected_source` come from the latest stored row
 * (including explicit nulls) so the backend can detect stale values.
 */
export interface DemoCorrectionInput {
  player_id: string;
  field: "demolitions_inflicted" | "demolitions_taken";
  action: "set" | "clear" | "reset";
  reason: string;
  value?: number;
  expected_value: number | null;
  expected_source: string | null;
}

export interface CorrectGameDemolitionsResult {
  games_updated: number;
  statistics_updated: number;
}

/**
 * Submit related DEM/TAKEN edits on already-saved games through ONE
 * `correct_game_demolitions` RPC call. The caller passes a request_id (so
 * retries reuse the same id), the game_id, and the corrections array. The
 * backend resolves each action against the expected_value/expected_source
 * and refuses stale values. This never directly updates demo values or their
 * source columns — only the transactional function does.
 *
 * On a stale-value error, the caller should preserve the proposed edits,
 * reload current values, and require renewed review before resubmitting.
 */
export async function correctGameDemolitions(input: {
  request_id: string;
  game_id: string;
  corrections: DemoCorrectionInput[];
}): Promise<{
  data: CorrectGameDemolitionsResult | null;
  error: string | null;
  stale?: boolean;
}> {
  if (!isSupabaseConfigured)
    return { data: null, error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase) return { data: null, error: "Database is not configured." };
  const { data, error } = await supabase.rpc("correct_game_demolitions", {
    request_id: input.request_id,
    game_id: input.game_id,
    corrections: input.corrections,
  });
  if (error) {
    const msg = error.message ?? "";
    // The backend signals stale expected values with a specific code/message;
    // surface it as stale so the caller reloads and re-reviews.
    const stale =
      /stale|expected|concurr|42703|P0001|40001/i.test(msg) ||
      error.code === "40001";
    return { data: null, error: msg || "The correction failed.", stale };
  }
  return {
    data: (data as CorrectGameDemolitionsResult) ?? null,
    error: null,
    stale: false,
  };
}
