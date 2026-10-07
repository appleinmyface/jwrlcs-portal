/**
 * Schedule-management data layer for the admin dashboard.
 *
 * All reads/writes use the authenticated Supabase client and rely on existing
 * Row Level Security policies. No service-role key, secret, or Edge Function
 * is used. Audit entries are created by existing database triggers.
 *
 * Uses the existing production tables exactly:
 *   seasons, season_teams, teams, matches
 *
 * Schedule management may only set statuses: scheduled, in_progress,
 * postponed, cancelled. Match-result entry (completed) belongs to a later phase.
 */
import { getSupabaseClient } from "./client";
import { isSupabaseConfigured } from "./config";
import type { PublicationState } from "./teams";

export type MatchPhase =
  "group" | "play_in" | "playoff" | "championship" | "exhibition";

export type ScheduleStatus =
  "scheduled" | "in_progress" | "postponed" | "cancelled";

export const MATCH_PHASES: MatchPhase[] = [
  "group",
  "play_in",
  "playoff",
  "championship",
  "exhibition",
];

export const SCHEDULE_STATUSES: ScheduleStatus[] = [
  "scheduled",
  "in_progress",
  "postponed",
  "cancelled",
];

export interface AdminSeason {
  id: string;
  name: string;
  season_number: number | null;
  status: string | null;
}

export interface SeasonTeamOption {
  id: string;
  team_id: string;
  group_code: string | null;
  team: {
    id: string;
    name: string;
    abbreviation: string;
    logo_url: string | null;
    primary_color: string | null;
  };
}

export interface AdminMatch {
  id: string;
  season_id: string;
  match_code: string;
  phase: MatchPhase;
  group_code: string | null;
  round_number: number | null;
  round_name: string | null;
  home_season_team_id: string | null;
  away_season_team_id: string | null;
  best_of: number;
  scheduled_at: string | null;
  status: string;
  notes: string | null;
  publication_state: PublicationState;
  published_at: string | null;
  created_at: string;
  updated_at: string;
  home_team?: { team: { name: string; abbreviation: string } } | null;
  away_team?: { team: { name: string; abbreviation: string } } | null;
}

export interface MatchFormValues {
  season_id: string;
  match_code: string;
  phase: MatchPhase;
  group_code: string;
  round_number: number | null;
  round_name: string;
  home_season_team_id: string;
  away_season_team_id: string;
  best_of: number;
  scheduled_at: string;
  status: ScheduleStatus;
  notes: string;
  publication_state: PublicationState;
}

/* ── queries ── */

export async function fetchSeasonsForSchedule(): Promise<{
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

export async function fetchSeasonTeamsForSelect(
  seasonId: string,
): Promise<{ options: SeasonTeamOption[]; error: string | null }> {
  if (!isSupabaseConfigured)
    return { options: [], error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase) return { options: [], error: "Database is not configured." };
  const { data, error } = await supabase
    .from("season_teams")
    .select(
      "id, team_id, group_code, team:teams(id, name, abbreviation, logo_url, primary_color)",
    )
    .eq("season_id", seasonId)
    .order("group_seed", { ascending: true, nullsFirst: true });
  if (error) return { options: [], error: error.message };
  const rows = (data ?? []) as unknown as Array<
    Omit<SeasonTeamOption, "team"> & {
      team: SeasonTeamOption["team"] | SeasonTeamOption["team"][];
    }
  >;
  const options: SeasonTeamOption[] = rows.map((r) => ({
    ...r,
    team: Array.isArray(r.team) ? r.team[0] : r.team,
  }));
  return { options, error: null };
}

export async function fetchMatches(
  seasonId?: string,
): Promise<{ matches: AdminMatch[]; error: string | null }> {
  if (!isSupabaseConfigured)
    return { matches: [], error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase) return { matches: [], error: "Database is not configured." };
  let q = supabase
    .from("matches")
    .select(
      "id, season_id, match_code, phase, group_code, round_number, round_name, home_season_team_id, away_season_team_id, best_of, scheduled_at, status, notes, publication_state, published_at, created_at, updated_at",
    )
    .order("scheduled_at", { ascending: true, nullsFirst: false });
  if (seasonId) q = q.eq("season_id", seasonId);
  const { data, error } = await q;
  if (error) return { matches: [], error: error.message };

  const rows = (data ?? []) as unknown as AdminMatch[];

  // Resolve home/away team names from season_teams (robust against unknown FK
  // constraint names). Falls back to the season_team_id if names are unavailable.
  if (seasonId && rows.length > 0) {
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
        ? { team: { name: home.name, abbreviation: home.abbreviation } }
        : null;
      m.away_team = away
        ? { team: { name: away.name, abbreviation: away.abbreviation } }
        : null;
    }
  }

  return { matches: rows, error: null };
}

/* ── validation ── */

export function validateMatchForm(values: MatchFormValues): string | null {
  if (!values.season_id.trim()) return "Season is required.";
  if (!values.match_code.trim()) return "Match code is required.";
  if (!MATCH_PHASES.includes(values.phase)) return "Invalid phase.";
  if (!SCHEDULE_STATUSES.includes(values.status))
    return "Invalid status for schedule management.";
  if (!values.home_season_team_id)
    return "Select a home team assigned to this season.";
  if (!values.away_season_team_id)
    return "Select an away team assigned to this season.";
  if (values.home_season_team_id === values.away_season_team_id)
    return "A team cannot play itself.";
  if (
    !Number.isInteger(values.best_of) ||
    values.best_of < 1 ||
    values.best_of > 15
  )
    return "Best-of must be a whole number from 1 through 15.";
  if (values.best_of % 2 === 0) return "Best-of must be an odd number.";
  if (values.round_number !== null && values.round_number < 0)
    return "Round number cannot be negative.";
  return null;
}

/* ── mutations ── */

function buildMatchRow(values: MatchFormValues) {
  const now = new Date().toISOString();
  const isPublishing = values.publication_state === "published";
  return {
    season_id: values.season_id,
    match_code: values.match_code.trim(),
    phase: values.phase,
    group_code: values.group_code.trim() || null,
    round_number: values.round_number,
    round_name: values.round_name.trim() || null,
    home_season_team_id: values.home_season_team_id || null,
    away_season_team_id: values.away_season_team_id || null,
    best_of: values.best_of,
    scheduled_at: values.scheduled_at
      ? new Date(values.scheduled_at).toISOString()
      : null,
    status: values.status,
    notes: values.notes.trim() || null,
    publication_state: values.publication_state,
    published_at: isPublishing ? now : null,
  };
}

export async function createMatch(
  values: MatchFormValues,
): Promise<{ error: string | null; match: AdminMatch | null }> {
  if (!isSupabaseConfigured)
    return { error: "Database is not configured.", match: null };
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured.", match: null };

  const { data, error } = await supabase
    .from("matches")
    .insert(buildMatchRow(values))
    .select()
    .single();
  if (error) {
    if (/duplicate|unique/i.test(error.message))
      return {
        error: "A match with this code already exists in this season.",
        match: null,
      };
    return { error: error.message, match: null };
  }
  return { error: null, match: (data as AdminMatch) ?? null };
}

export async function updateMatch(
  id: string,
  values: MatchFormValues,
): Promise<{ error: string | null; match: AdminMatch | null }> {
  if (!isSupabaseConfigured)
    return { error: "Database is not configured.", match: null };
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured.", match: null };

  const { data, error } = await supabase
    .from("matches")
    .update(buildMatchRow(values))
    .eq("id", id)
    .select()
    .single();
  if (error) return { error: error.message, match: null };
  return { error: null, match: (data as AdminMatch) ?? null };
}

export async function setMatchStatus(
  id: string,
  status: ScheduleStatus,
): Promise<{ error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };
  const { error } = await supabase
    .from("matches")
    .update({ status })
    .eq("id", id);
  return { error: error ? error.message : null };
}

export async function setMatchPublication(
  id: string,
  state: PublicationState,
): Promise<{ error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { publication_state: state };
  patch.published_at = state === "published" ? now : null;
  const { error } = await supabase.from("matches").update(patch).eq("id", id);
  return { error: error ? error.message : null };
}

export async function deleteMatch(
  id: string,
): Promise<{ error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };
  const { error } = await supabase.from("matches").delete().eq("id", id);
  if (error) {
    if (/foreign key|violates/i.test(error.message))
      return {
        error:
          "This match has games or results and cannot be deleted. Postpone or cancel it instead.",
      };
    return { error: error.message };
  }
  return { error: null };
}
