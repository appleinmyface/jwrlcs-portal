/**
 * Match-results data layer for the admin dashboard.
 *
 * Manages individual games within a series and finalizes the match result.
 * All reads/writes use the authenticated Supabase client and rely on existing
 * Row Level Security policies. No service-role key, secret, or Edge Function
 * is used. Audit entries are created by existing database triggers.
 *
 * Uses the existing production tables exactly:
 *   seasons, season_teams, teams, matches, games
 *
 * The displayed game score (blue_score/orange_score) is authoritative. The
 * game winner is derived from those scores, never from player goals.
 */
import { getSupabaseClient } from "./client";
import { isSupabaseConfigured } from "./config";
import type { PublicationState } from "./teams";
import type { AdminSeason, SeasonTeamOption } from "./schedule";
import { fetchSeasonsForSchedule, fetchSeasonTeamsForSelect } from "./schedule";

export type GameStatus = "scheduled" | "in_progress" | "completed" | "forfeit";

export const GAME_STATUSES: GameStatus[] = [
  "scheduled",
  "in_progress",
  "completed",
  "forfeit",
];

export interface AdminGame {
  id: string;
  match_id: string;
  game_number: number;
  blue_season_team_id: string | null;
  orange_season_team_id: string | null;
  blue_score: number | null;
  orange_score: number | null;
  winner_season_team_id: string | null;
  status: GameStatus | string;
  played_at: string | null;
  duration_seconds: number | null;
  overtime_seconds: number | null;
  publication_state: PublicationState;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface GameFormValues {
  game_number: number;
  blue_season_team_id: string;
  orange_season_team_id: string;
  blue_score: number;
  orange_score: number;
  overtime_seconds: number;
  duration_seconds: number | null;
  played_at: string;
  status: GameStatus;
  publication_state: PublicationState;
}

export interface SeriesSummary {
  homeWins: number;
  awayWins: number;
  winnerSeasonTeamId: string | null;
  canFinalize: boolean;
  reason: string | null;
}

export interface ResultMatch {
  id: string;
  season_id: string;
  match_code: string;
  phase: string;
  round_number: number | null;
  round_name: string | null;
  home_season_team_id: string | null;
  away_season_team_id: string | null;
  best_of: number;
  scheduled_at: string | null;
  status: string;
  publication_state: PublicationState;
  home_team?: { name: string; abbreviation: string } | null;
  away_team?: { name: string; abbreviation: string } | null;
}

/* ── queries ── */

export { fetchSeasonsForSchedule, fetchSeasonTeamsForSelect };
export type { AdminSeason, SeasonTeamOption };

export async function fetchResultMatches(
  seasonId: string,
): Promise<{ matches: ResultMatch[]; error: string | null }> {
  if (!isSupabaseConfigured)
    return { matches: [], error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase) return { matches: [], error: "Database is not configured." };

  const { data, error } = await supabase
    .from("matches")
    .select(
      "id, season_id, match_code, phase, round_number, round_name, home_season_team_id, away_season_team_id, best_of, scheduled_at, status, publication_state",
    )
    .eq("season_id", seasonId)
    .in("status", ["scheduled", "in_progress", "completed"])
    .order("scheduled_at", { ascending: true, nullsFirst: false });
  if (error) return { matches: [], error: error.message };

  const rows = (data ?? []) as ResultMatch[];

  // Resolve team names from season_teams.
  if (rows.length > 0) {
    const { options } = await fetchSeasonTeamsForSelect(seasonId);
    const byId = new Map(options.map((o) => [o.id, o.team]));
    for (const m of rows) {
      const home = m.home_season_team_id
        ? byId.get(m.home_season_team_id)
        : null;
      const away = m.away_season_team_id
        ? byId.get(m.away_season_team_id)
        : null;
      m.home_team = home
        ? { name: home.name, abbreviation: home.abbreviation }
        : null;
      m.away_team = away
        ? { name: away.name, abbreviation: away.abbreviation }
        : null;
    }
  }

  return { matches: rows, error: null };
}

export async function fetchGames(
  matchId: string,
): Promise<{ games: AdminGame[]; error: string | null }> {
  if (!isSupabaseConfigured)
    return { games: [], error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase) return { games: [], error: "Database is not configured." };

  const { data, error } = await supabase
    .from("games")
    .select(
      "id, match_id, game_number, blue_season_team_id, orange_season_team_id, blue_score, orange_score, winner_season_team_id, status, played_at, duration_seconds, overtime_seconds, publication_state, published_at, created_at, updated_at",
    )
    .eq("match_id", matchId)
    .order("game_number", { ascending: true });
  if (error) return { games: [], error: error.message };
  return { games: (data as AdminGame[]) ?? [], error: null };
}

/* ── validation ── */

export function validateGameForm(
  values: GameFormValues,
  existing: AdminGame[],
  editingId?: string,
): string | null {
  if (!Number.isInteger(values.game_number) || values.game_number < 1)
    return "Game number must be a positive whole number starting at 1.";
  const dup = existing.find(
    (g) => g.game_number === values.game_number && g.id !== editingId,
  );
  if (dup) return `Game ${values.game_number} already exists in this match.`;

  if (!values.blue_season_team_id || !values.orange_season_team_id)
    return "Both blue and orange teams are required.";
  if (values.blue_season_team_id === values.orange_season_team_id)
    return "Blue and orange teams must be different.";

  if (
    !Number.isInteger(values.blue_score) ||
    values.blue_score < 0 ||
    !Number.isInteger(values.orange_score) ||
    values.orange_score < 0
  )
    return "Scores must be nonnegative whole numbers.";

  if (
    values.status === "completed" &&
    values.blue_score === values.orange_score
  )
    return "A completed game cannot end tied.";

  if (!Number.isInteger(values.overtime_seconds) || values.overtime_seconds < 0)
    return "Overtime seconds cannot be negative.";
  if (
    values.duration_seconds !== null &&
    (!Number.isInteger(values.duration_seconds) || values.duration_seconds < 0)
  )
    return "Duration cannot be negative.";

  return null;
}

/** Determine the winner season-team id from the displayed scores. */
export function gameWinner(
  values: Pick<
    GameFormValues,
    | "blue_season_team_id"
    | "orange_season_team_id"
    | "blue_score"
    | "orange_score"
  >,
): string | null {
  if (values.blue_score > values.orange_score)
    return values.blue_season_team_id;
  if (values.orange_score > values.blue_score)
    return values.orange_season_team_id;
  return null;
}

/**
 * Validate the full series against the Best-of limit and win threshold.
 * Returns the reason the series cannot be finalized, or null when OK.
 */
export function validateSeries(
  games: AdminGame[],
  bestOf: number,
  homeSeasonTeamId: string | null,
  awaySeasonTeamId: string | null,
): string | null {
  if (!homeSeasonTeamId || !awaySeasonTeamId)
    return "The match must have both a home and away team assigned.";
  if (games.length > bestOf)
    return `This match is Best-of-${bestOf}; no more than ${bestOf} games are allowed.`;

  const threshold = Math.floor(bestOf / 2) + 1;
  let homeWins = 0;
  let awayWins = 0;
  for (const g of games) {
    if (g.status !== "completed") continue;
    if (g.winner_season_team_id === homeSeasonTeamId) homeWins++;
    else if (g.winner_season_team_id === awaySeasonTeamId) awayWins++;
  }
  if (homeWins > threshold)
    return `Home team exceeds the ${threshold}-win series threshold.`;
  if (awayWins > threshold)
    return `Away team exceeds the ${threshold}-win series threshold.`;
  return null;
}

/** Compute the running series summary from saved completed games. */
export function computeSeriesSummary(
  games: AdminGame[],
  bestOf: number,
  homeSeasonTeamId: string | null,
  awaySeasonTeamId: string | null,
): SeriesSummary {
  const threshold = Math.floor(bestOf / 2) + 1;
  let homeWins = 0;
  let awayWins = 0;
  for (const g of games) {
    if (g.status !== "completed") continue;
    if (g.winner_season_team_id === homeSeasonTeamId) homeWins++;
    else if (g.winner_season_team_id === awaySeasonTeamId) awayWins++;
  }
  const reason = validateSeries(
    games,
    bestOf,
    homeSeasonTeamId,
    awaySeasonTeamId,
  );
  const reachedThreshold = homeWins >= threshold || awayWins >= threshold;
  return {
    homeWins,
    awayWins,
    winnerSeasonTeamId:
      homeWins >= threshold
        ? homeSeasonTeamId
        : awayWins >= threshold
          ? awaySeasonTeamId
          : null,
    canFinalize: !reason && reachedThreshold,
    reason,
  };
}

/* ── mutations ── */

function buildGameRow(values: GameFormValues) {
  const now = new Date().toISOString();
  const isPublishing = values.publication_state === "published";
  return {
    game_number: values.game_number,
    blue_season_team_id: values.blue_season_team_id || null,
    orange_season_team_id: values.orange_season_team_id || null,
    blue_score: values.blue_score,
    orange_score: values.orange_score,
    winner_season_team_id: gameWinner(values),
    status: values.status,
    played_at: values.played_at
      ? new Date(values.played_at).toISOString()
      : now,
    duration_seconds: values.duration_seconds,
    overtime_seconds: values.overtime_seconds,
    publication_state: values.publication_state,
    published_at: isPublishing ? now : null,
  };
}

export async function saveGame(
  matchId: string,
  values: GameFormValues,
  editingId?: string,
): Promise<{ error: string | null; game: AdminGame | null }> {
  if (!isSupabaseConfigured)
    return { error: "Database is not configured.", game: null };
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured.", game: null };

  if (editingId) {
    const { data, error } = await supabase
      .from("games")
      .update(buildGameRow(values))
      .eq("id", editingId)
      .select()
      .single();
    if (error) {
      if (/duplicate|unique/i.test(error.message))
        return {
          error: `Game ${values.game_number} already exists in this match.`,
          game: null,
        };
      return { error: error.message, game: null };
    }
    return { error: null, game: (data as AdminGame) ?? null };
  }

  const { data, error } = await supabase
    .from("games")
    .insert({ ...buildGameRow(values), match_id: matchId })
    .select()
    .single();
  if (error) {
    if (/duplicate|unique/i.test(error.message))
      return {
        error: `Game ${values.game_number} already exists in this match.`,
        game: null,
      };
    return { error: error.message, game: null };
  }
  return { error: null, game: (data as AdminGame) ?? null };
}

export async function deleteGame(
  gameId: string,
): Promise<{ error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };
  const { error } = await supabase.from("games").delete().eq("id", gameId);
  if (error) {
    if (/foreign key|violates/i.test(error.message))
      return {
        error:
          "This game has player statistics and cannot be deleted. Remove the statistics first.",
      };
    return { error: error.message };
  }
  return { error: null };
}

export async function setGamePublication(
  gameId: string,
  state: PublicationState,
): Promise<{ error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { publication_state: state };
  patch.published_at = state === "published" ? now : null;
  const { error } = await supabase.from("games").update(patch).eq("id", gameId);
  return { error: error ? error.message : null };
}

/**
 * Finalize the match: set status=completed, completed_at, and the series
 * winner derived from the saved completed games. Requires confirmation by
 * the caller before invoking.
 */
export async function finalizeMatch(
  matchId: string,
  summary: SeriesSummary,
): Promise<{ error: string | null }> {
  if (!isSupabaseConfigured) return { error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };
  if (!summary.canFinalize)
    return { error: summary.reason ?? "Series cannot be finalized." };

  const { error } = await supabase
    .from("matches")
    .update({
      status: "completed",
      completed_at: new Date().toISOString(),
      winner_season_team_id: summary.winnerSeasonTeamId,
    })
    .eq("id", matchId);
  return { error: error ? error.message : null };
}

/** Reopen a completed match for correction (back to in_progress). */
export async function reopenMatch(
  matchId: string,
): Promise<{ error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };
  const { error } = await supabase
    .from("matches")
    .update({ status: "in_progress", completed_at: null })
    .eq("id", matchId);
  return { error: error ? error.message : null };
}

export interface ManualSeriesValues {
  home_season_team_id: string;
  away_season_team_id: string;
  best_of: number;
  home_series_wins: number;
  away_series_wins: number;
  completed_at: string;
  publication_state: PublicationState;
  notes: string;
}

/**
 * Validate a manual series score for a best-of-N match.
 *   - Winner must have exactly floor(best_of/2)+1 wins.
 *   - Loser may have 0..(threshold-1) wins.
 *   - Scores cannot tie and cannot exceed the threshold.
 */
export function validateManualSeries(
  values: ManualSeriesValues,
): string | null {
  const threshold = Math.floor(values.best_of / 2) + 1;
  const { home_series_wins: h, away_series_wins: a } = values;
  if (!Number.isInteger(h) || h < 0 || !Number.isInteger(a) || a < 0)
    return "Series wins must be nonnegative whole numbers.";
  if (h === a) return "Series scores cannot be tied.";
  const winner = h > a ? h : a;
  const loser = h > a ? a : h;
  if (winner !== threshold)
    return `The winner must have exactly ${threshold} wins in a best-of-${values.best_of}.`;
  if (loser >= threshold)
    return `The loser cannot reach ${threshold} wins in a best-of-${values.best_of}.`;
  if (!values.home_season_team_id || !values.away_season_team_id)
    return "Both a home and away team are required.";
  if (values.home_season_team_id === values.away_season_team_id)
    return "Home and away teams must be different.";
  if (!values.completed_at) return "Completed date is required.";
  return null;
}

/**
 * Complete a match from a manual series score WITHOUT creating individual
 * `games` or player-statistic rows. Updates the existing `matches` row:
 * home_series_wins, away_series_wins, winner_season_team_id, status=completed,
 * completed_at, publication_state, published_at (when published), notes.
 *
 * Uses the authenticated Supabase client and existing administrator RLS
 * policies. No service-role key, secret, or Edge Function is used.
 */
export async function saveManualSeries(
  matchId: string,
  values: ManualSeriesValues,
): Promise<{ error: string | null }> {
  if (!isSupabaseConfigured) return { error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };

  const vErr = validateManualSeries(values);
  if (vErr) return { error: vErr };

  const winnerSeasonTeamId =
    values.home_series_wins > values.away_series_wins
      ? values.home_season_team_id
      : values.away_season_team_id;
  const now = new Date().toISOString();
  const isPublishing = values.publication_state === "published";
  const completedAt = values.completed_at
    ? new Date(values.completed_at).toISOString()
    : now;

  const { error } = await supabase
    .from("matches")
    .update({
      home_series_wins: values.home_series_wins,
      away_series_wins: values.away_series_wins,
      winner_season_team_id: winnerSeasonTeamId,
      status: "completed",
      completed_at: completedAt,
      publication_state: values.publication_state,
      published_at: isPublishing ? now : null,
      notes: values.notes.trim() || null,
    })
    .eq("id", matchId);
  return { error: error ? error.message : null };
}
