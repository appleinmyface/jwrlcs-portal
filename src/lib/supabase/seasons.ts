/**
 * Season-management data layer for the admin dashboard.
 *
 * All reads/writes use the authenticated Supabase client and rely on existing
 * Row Level Security policies. No service-role key, secret, or Edge Function
 * is used. Audit entries are created by existing database triggers.
 *
 * Uses the existing `public.seasons` schema exactly. The `seasons` table does
 * NOT contain an `is_active` column — status/publication_state are the real
 * fields.
 */
import { getSupabaseClient } from "./client";
import { isSupabaseConfigured } from "./config";
import type { PublicationState } from "./teams";
export type { PublicationState } from "./teams";

export type SeasonStatus =
  | "draft"
  | "registration"
  | "offseason"
  | "active"
  | "playoffs"
  | "completed"
  | "archived";

export const SEASON_STATUSES: SeasonStatus[] = [
  "draft",
  "registration",
  "offseason",
  "active",
  "playoffs",
  "completed",
  "archived",
];

export const SEASON_PUBLICATION_STATES: PublicationState[] = [
  "draft",
  "published",
  "unpublished",
];

export interface AdminSeason {
  id: string;
  season_number: number | null;
  name: string;
  slug: string | null;
  status: SeasonStatus | null;
  publication_state: PublicationState;
  starts_at: string | null;
  ends_at: string | null;
  offseason_starts_at: string | null;
  offseason_ends_at: string | null;
  roster_lock_at: string | null;
  published_at: string | null;
  max_teams: number | null;
  group_count: number | null;
  regular_season_best_of: number | null;
  max_starters: number | null;
  max_substitutes: number | null;
  max_coaches: number | null;
  starter_mmr_cap: number | null;
  rules: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

export interface SeasonFormValues {
  season_number: number;
  name: string;
  slug: string;
  status: SeasonStatus;
  publication_state: PublicationState;
  starts_at: string;
  ends_at: string;
  offseason_starts_at: string;
  offseason_ends_at: string;
  roster_lock_at: string;
  max_teams: number;
  group_count: number;
  regular_season_best_of: number;
  max_starters: number;
  max_substitutes: number;
  max_coaches: number;
  starter_mmr_cap: number | null;
  rules: string;
}

/* ── validation ── */

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function slugify(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export function validateSeasonForm(values: SeasonFormValues): string | null {
  if (!Number.isInteger(values.season_number) || values.season_number <= 0)
    return "Season number must be a positive whole number.";

  const name = values.name.trim();
  if (!name) return "Season name is required.";
  if (name.length > 120) return "Season name must be 120 characters or fewer.";

  const slug = values.slug.trim();
  if (!slug) return "Slug is required.";
  if (!SLUG_RE.test(slug))
    return "Slug must be lowercase letters, numbers, and hyphens.";

  if (!SEASON_STATUSES.includes(values.status)) return "Invalid season status.";
  if (!SEASON_PUBLICATION_STATES.includes(values.publication_state))
    return "Invalid publication state.";

  if (values.starts_at && values.ends_at) {
    if (new Date(values.ends_at) < new Date(values.starts_at))
      return "End date cannot be before the start date.";
  }
  if (values.offseason_starts_at && values.offseason_ends_at) {
    if (
      new Date(values.offseason_ends_at) < new Date(values.offseason_starts_at)
    )
      return "Offseason end cannot be before the offseason start.";
  }

  if (
    !Number.isInteger(values.max_teams) ||
    values.max_teams < 2 ||
    values.max_teams > 64
  )
    return "Maximum teams must be a whole number from 2 through 64.";
  if (
    !Number.isInteger(values.group_count) ||
    values.group_count < 1 ||
    values.group_count > 16
  )
    return "Group count must be a whole number from 1 through 16.";
  if (
    !Number.isInteger(values.regular_season_best_of) ||
    values.regular_season_best_of < 1 ||
    values.regular_season_best_of > 15
  )
    return "Best-of must be a whole number from 1 through 15.";
  if (values.regular_season_best_of % 2 === 0)
    return "Best-of must be an odd number.";
  if (!Number.isInteger(values.max_starters) || values.max_starters < 1)
    return "There must be at least one starter.";
  if (!Number.isInteger(values.max_substitutes) || values.max_substitutes < 0)
    return "Substitute limit cannot be negative.";
  if (!Number.isInteger(values.max_coaches) || values.max_coaches < 0)
    return "Coach limit cannot be negative.";
  if (
    values.starter_mmr_cap !== null &&
    values.starter_mmr_cap !== undefined &&
    (!Number.isInteger(values.starter_mmr_cap) || values.starter_mmr_cap < 0)
  )
    return "Starter MMR Cap must be a nonnegative whole number or left blank.";

  return null;
}

/** Confirmed Season 8 defaults used by the guided-setup button. */
export const SEASON_8_DEFAULTS: SeasonFormValues = {
  season_number: 8,
  name: "JWRLCS Season 8",
  slug: "season-8",
  status: "registration",
  publication_state: "draft",
  starts_at: "2026-10-18",
  ends_at: "",
  offseason_starts_at: "",
  offseason_ends_at: "",
  roster_lock_at: "",
  max_teams: 12,
  group_count: 2,
  regular_season_best_of: 7,
  max_starters: 3,
  max_substitutes: 2,
  max_coaches: 1,
  starter_mmr_cap: null,
  rules: "{}",
};

/* ── queries ── */

const SEASON_COLUMNS =
  "id, season_number, name, slug, status, publication_state, starts_at, ends_at, offseason_starts_at, offseason_ends_at, roster_lock_at, published_at, max_teams, group_count, regular_season_best_of, max_starters, max_substitutes, max_coaches, starter_mmr_cap, rules, created_at, updated_at";

export async function fetchAllSeasons(): Promise<{
  seasons: AdminSeason[];
  error: string | null;
}> {
  if (!isSupabaseConfigured)
    return { seasons: [], error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase) return { seasons: [], error: "Database is not configured." };
  const { data, error } = await supabase
    .from("seasons")
    .select(SEASON_COLUMNS)
    .order("season_number", { ascending: false, nullsFirst: false });
  if (error) return { seasons: [], error: error.message };
  return { seasons: (data as AdminSeason[]) ?? [], error: null };
}

/**
 * Check for a duplicate season_number, excluding the season being edited.
 * Returns a human-readable conflict string or null.
 */
export async function checkSeasonNumberConflict(
  seasonNumber: number,
  excludeId?: string,
): Promise<string | null> {
  const supabase = getSupabaseClient();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("seasons")
    .select("id, season_number")
    .eq("season_number", seasonNumber);
  if (error || !data) return null;
  const conflict = (data as AdminSeason[]).find((s) => s.id !== excludeId);
  if (conflict)
    return `Season ${seasonNumber} already exists. Edit that record instead of creating a duplicate.`;
  return null;
}

/* ── mutations ── */

function buildSeasonRow(values: SeasonFormValues) {
  const now = new Date().toISOString();
  const isPublishing = values.publication_state === "published";
  let rules: Record<string, unknown> | null = null;
  const trimmedRules = values.rules.trim();
  if (trimmedRules) {
    try {
      rules = JSON.parse(trimmedRules);
    } catch {
      rules = null;
    }
  }
  return {
    season_number: values.season_number,
    name: values.name.trim(),
    slug: values.slug.trim().toLowerCase(),
    status: values.status,
    publication_state: values.publication_state,
    starts_at: values.starts_at
      ? new Date(values.starts_at).toISOString()
      : null,
    ends_at: values.ends_at ? new Date(values.ends_at).toISOString() : null,
    offseason_starts_at: values.offseason_starts_at
      ? new Date(values.offseason_starts_at).toISOString()
      : null,
    offseason_ends_at: values.offseason_ends_at
      ? new Date(values.offseason_ends_at).toISOString()
      : null,
    roster_lock_at: values.roster_lock_at
      ? new Date(values.roster_lock_at).toISOString()
      : null,
    published_at: isPublishing ? now : null,
    max_teams: values.max_teams,
    group_count: values.group_count,
    regular_season_best_of: values.regular_season_best_of,
    max_starters: values.max_starters,
    max_substitutes: values.max_substitutes,
    max_coaches: values.max_coaches,
    starter_mmr_cap:
      values.starter_mmr_cap === null || values.starter_mmr_cap === undefined
        ? null
        : values.starter_mmr_cap,
    rules,
  };
}

export async function createSeason(
  values: SeasonFormValues,
): Promise<{ error: string | null; season: AdminSeason | null }> {
  if (!isSupabaseConfigured)
    return { error: "Database is not configured.", season: null };
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured.", season: null };

  const conflict = await checkSeasonNumberConflict(values.season_number);
  if (conflict) return { error: conflict, season: null };

  const { data, error } = await supabase
    .from("seasons")
    .insert(buildSeasonRow(values))
    .select()
    .single();
  if (error) {
    if (/duplicate|unique/i.test(error.message))
      return {
        error: "A season with this number or slug already exists.",
        season: null,
      };
    return { error: error.message, season: null };
  }
  return { error: null, season: (data as AdminSeason) ?? null };
}

export async function updateSeason(
  id: string,
  values: SeasonFormValues,
  revision: string,
): Promise<{ error: string | null; season: AdminSeason | null }> {
  if (!isSupabaseConfigured)
    return { error: "Database is not configured.", season: null };
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured.", season: null };

  const conflict = await checkSeasonNumberConflict(values.season_number, id);
  if (conflict) return { error: conflict, season: null };

  const { data, error } = await supabase
    .from("seasons")
    .update(buildSeasonRow(values))
    .eq("updated_at", revision)
    .eq("id", id)
    .select()
    .single();
  if (error) return { error: error.message, season: null };
  return { error: null, season: (data as AdminSeason) ?? null };
}

export async function setSeasonPublication(
  id: string,
  state: PublicationState,
): Promise<{ error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { publication_state: state };
  patch.published_at = state === "published" ? now : null;
  const { error } = await supabase.from("seasons").update(patch).eq("id", id);
  return { error: error ? error.message : null };
}

export async function archiveSeason(
  id: string,
): Promise<{ error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };
  const { error } = await supabase
    .from("seasons")
    .update({ status: "archived" })
    .eq("id", id);
  return { error: error ? error.message : null };
}

export async function deleteSeason(
  id: string,
): Promise<{ error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };
  const { error } = await supabase.from("seasons").delete().eq("id", id);
  if (error) {
    if (/foreign key|violates/i.test(error.message))
      return {
        error:
          "This season is referenced by teams, rosters, matches, or other records and cannot be deleted. Archive it instead.",
      };
    return { error: error.message };
  }
  return { error: null };
}
