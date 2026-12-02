/**
 * Roster-management data layer — types, validation, and queries.
 *
 * Shared membership types/constants/validation live in ./rosterShared (no
 * circular dependency). Mutations live in ./rosterMutations and are re-exported
 * here. All reads use the authenticated Supabase client and rely on existing
 * Row Level Security policies. Uses the existing production tables exactly:
 *   seasons, teams, season_teams, players, roster_memberships
 *
 * Roster limits (enforced here and by the database):
 *   3 starters, 2 substitutes maximum, 1 coach maximum, 1 active captain.
 */
import { getSupabaseClient } from "./client";
import { isSupabaseConfigured } from "./config";
import type { PublicationState } from "./teams";
import {
  normalizeBreakoutStatus,
  type BreakoutStatus,
  type EditMembershipValues,
  type MembershipFormValues,
  type MembershipRole,
  type MembershipStatus,
  type SeasonTeamFormValues,
} from "./rosterShared";

// Re-export shared membership types/constants/validation for existing callers.
export {
  type BreakoutStatus,
  type EditMembershipValues,
  type MembershipRole,
  type MembershipStatus,
  BREAKOUT_STATUSES,
  DEFAULT_BREAKOUT_STATUS,
  MEMBERSHIP_ROLES,
  MEMBERSHIP_STATUSES,
  ROSTER_LIMITS,
  type MembershipFormValues,
  type SeasonTeamFormValues,
  editableStatusesFor,
  normalizeBreakoutStatus,
  validateEditMembershipForm,
  validateMembershipForm,
} from "./rosterShared";

export interface AdminSeason {
  id: string;
  name: string;
  season_number: number | null;
  status: string | null;
  starter_mmr_cap: number | null;
  max_starters: number | null;
  roster_lock_at?: string | null;
  ends_at?: string | null;
  offseason_starts_at?: string | null;
  offseason_ends_at?: string | null;
}

export interface AdminTeamRef {
  id: string;
  name: string;
  slug: string;
  abbreviation: string;
  logo_url: string | null;
  primary_color: string | null;
}

export interface SeasonTeam {
  id: string;
  season_id: string;
  team_id: string;
  group_code: string | null;
  group_seed: number | null;
  playoff_seed: number | null;
  roster_locked_at: string | null;
  publication_state: PublicationState;
  published_at: string | null;
  team: AdminTeamRef;
}

export interface AdminPlayerRef {
  id: string;
  display_name: string;
  slug: string;
  official_jwrl_rating: number | null;
}

export interface RosterMembership {
  id: string;
  season_id: string;
  season_team_id: string;
  player_id: string;
  membership_role: MembershipRole;
  membership_status: MembershipStatus;
  is_captain: boolean;
  joined_at: string | null;
  ended_at: string | null;
  official_rating_at_signing: number | null;
  contract_mmr: number | null;
  signing_baseline_mmr: number | null;
  contract_length_seasons: number | null;
  contract_expires_after_season_id: string | null;
  breakout_threshold_mmr: number | null;
  breakout_status: BreakoutStatus;
  notes: string | null;
  publication_state: PublicationState;
  published_at: string | null;
  player: AdminPlayerRef;
  updated_at?: string | null;
}

/* ── validation (season-team form only — membership validation is shared) ── */

export function validateSeasonTeamForm(
  values: SeasonTeamFormValues,
): string | null {
  if (!values.team_id.trim()) return "Select a team to assign.";
  if (values.group_seed !== null && values.group_seed < 0)
    return "Group seed cannot be negative.";
  if (values.playoff_seed !== null && values.playoff_seed < 0)
    return "Playoff seed cannot be negative.";
  return null;
}

/* ── queries ── */

export async function fetchSeasons(): Promise<{
  seasons: AdminSeason[];
  error: string | null;
}> {
  if (!isSupabaseConfigured)
    return { seasons: [], error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase) return { seasons: [], error: "Database is not configured." };

  const { data, error } = await supabase
    .from("seasons")
    .select("id, name, season_number, status, starter_mmr_cap, max_starters, roster_lock_at, ends_at, offseason_starts_at, offseason_ends_at")
    .order("season_number", { ascending: false, nullsFirst: false });
  if (error) return { seasons: [], error: error.message };
  return { seasons: (data as AdminSeason[]) ?? [], error: null };
}

export async function fetchSeasonTeams(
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
    Omit<SeasonTeam, "team"> & { team: AdminTeamRef | AdminTeamRef[] }
  >;
  const seasonTeams: SeasonTeam[] = rows.map((r) => ({
    ...r,
    team: Array.isArray(r.team) ? r.team[0] : r.team,
  }));
  return { seasonTeams, error: null };
}

export async function fetchAllTeamsForRoster(): Promise<{
  teams: AdminTeamRef[];
  error: string | null;
}> {
  if (!isSupabaseConfigured)
    return { teams: [], error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase) return { teams: [], error: "Database is not configured." };
  const { data, error } = await supabase
    .from("teams")
    .select("id, name, slug, abbreviation, logo_url, primary_color")
    .order("name", { ascending: true });
  if (error) return { teams: [], error: error.message };
  return { teams: (data as AdminTeamRef[]) ?? [], error: null };
}

export async function fetchRosterMemberships(
  seasonId: string,
): Promise<{ memberships: RosterMembership[]; error: string | null }> {
  if (!isSupabaseConfigured)
    return { memberships: [], error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase)
    return { memberships: [], error: "Database is not configured." };

  const { data, error } = await supabase
    .from("roster_memberships")
    .select(
      "id, season_id, season_team_id, player_id, membership_role, membership_status, is_captain, joined_at, ended_at, official_rating_at_signing, contract_mmr, signing_baseline_mmr, contract_length_seasons, contract_expires_after_season_id, breakout_threshold_mmr, breakout_status, notes, publication_state, published_at, updated_at, player:players(id, display_name, slug, official_jwrl_rating)",
    )
    .eq("season_id", seasonId)
    .order("membership_role", { ascending: true });
  if (error) return { memberships: [], error: error.message };

  const rows = (data ?? []) as unknown as Array<
    Omit<RosterMembership, "player" | "breakout_status"> & {
      player: AdminPlayerRef | AdminPlayerRef[];
      breakout_status: string | null;
    }
  >;
  const memberships: RosterMembership[] = rows.map((r) => ({
    ...r,
    breakout_status: normalizeBreakoutStatus(r.breakout_status),
    player: Array.isArray(r.player) ? r.player[0] : r.player,
  }));
  return { memberships, error: null };
}

export async function fetchPlayersForSelect(): Promise<{
  players: AdminPlayerRef[];
  error: string | null;
}> {
  if (!isSupabaseConfigured)
    return { players: [], error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase) return { players: [], error: "Database is not configured." };
  const { data, error } = await supabase
    .from("players")
    .select("id, display_name, slug, official_jwrl_rating, publication_state")
    .order("display_name", { ascending: true });
  if (error) return { players: [], error: error.message };
  return { players: (data as AdminPlayerRef[]) ?? [], error: null };
}

/**
 * Verify the full parent publication chain required for a roster membership or
 * season-team assignment to be publicly visible. Before claiming public
 * visibility, the parent season, the franchise team, and (for memberships) the
 * season-team assignment must all be published. Returns the first blocker, or
 * null when the chain is fully published. Fail-closed: a query error is
 * reported as a blocker rather than treated as published.
 */
export async function checkPublicationChain(opts: {
  seasonId?: string;
  teamId?: string;
  seasonTeamId?: string;
  playerId?: string;
}): Promise<{ ok: boolean; blocker: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, blocker: "Database is not configured." };

  if (opts.seasonId) {
    const { data, error } = await supabase
      .from("seasons")
      .select("publication_state")
      .eq("id", opts.seasonId)
      .maybeSingle();
    if (error) return { ok: false, blocker: mapSeasonTeamError(error) };
    const st = (data as { publication_state?: string } | null)
      ?.publication_state;
    if (st !== "published")
      return {
        ok: false,
        blocker: "The parent season is not published.",
      };
  }
  if (opts.teamId) {
    const { data, error } = await supabase
      .from("teams")
      .select("publication_state")
      .eq("id", opts.teamId)
      .maybeSingle();
    if (error) return { ok: false, blocker: mapSeasonTeamError(error) };
    const st = (data as { publication_state?: string } | null)
      ?.publication_state;
    if (st !== "published")
      return {
        ok: false,
        blocker: "The franchise team is not published.",
      };
  }
  if (opts.seasonTeamId) {
    const { data, error } = await supabase
      .from("season_teams")
      .select("publication_state")
      .eq("id", opts.seasonTeamId)
      .maybeSingle();
    if (error) return { ok: false, blocker: mapSeasonTeamError(error) };
    const st = (data as { publication_state?: string } | null)
      ?.publication_state;
    if (st !== "published")
      return {
        ok: false,
        blocker: "The season-team assignment is not published.",
      };
  }
  if (opts.playerId) {
    const { data, error } = await supabase
      .from("players")
      .select("publication_state")
      .eq("id", opts.playerId)
      .maybeSingle();
    if (error) return { ok: false, blocker: mapSeasonTeamError(error) };
    const st = (data as { publication_state?: string } | null)
      ?.publication_state;
    if (st !== "published")
      return {
        ok: false,
        blocker: "The player profile is not published.",
      };
  }
  return { ok: true, blocker: null };
}

function mapSeasonTeamError(error: unknown): string {
  const e = error as { code?: string; message?: string };
  if (e?.code === "42501")
    return "Your administrator session is not authorized to perform this action.";
  return e?.message ?? "A database error occurred.";
}

// Re-export mutations so callers can import everything from this module.
export {
  assignSeasonTeam,
  removeSeasonTeam,
  setSeasonTeamPublication,
  createMembership,
  updateMembership,
  editMembership,
  clearTeamCaptain,
  assignCaptain,
  removeCaptain,
  setMembershipStatus,
  setMembershipPublication,
  setActiveRosterPublication,
  deleteMembership,
} from "./rosterMutations";

// Re-export membership removal mutations (distinct from generic helpers).
export {
  removePlayerFromRoster,
  countMembershipDependencies,
  permanentlyDeleteMembership,
  deleteDraftMembership,
  clearTestRoster,
  type MembershipDeps,
  type ClearTestRosterResult,
} from "./rosterRemovals";

// Re-export season-team removal mutations from their own module.
export {
  countSeasonTeamDependencies,
  deleteSeasonTeam,
  permanentlyDeleteSeasonTeam,
  unpublishSeasonTeam,
  publishSeasonTeam,
  editSeasonTeam,
  forceDeleteDraftSeasonTeam,
  type SeasonTeamDeps,
  type ForceDeleteResult,
  type SeasonTeamEditValues,
} from "./seasonTeamRemovals";
