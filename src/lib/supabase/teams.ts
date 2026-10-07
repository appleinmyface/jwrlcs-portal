/**
 * Team-management data layer for the admin dashboard.
 *
 * All reads/writes use the authenticated Supabase client and rely on existing
 * Row Level Security policies. No service-role key, secret, or Edge Function
 * is used for ordinary team CRUD. Audit entries are created by existing
 * database triggers — we do not manually insert into audit_log.
 *
 * Uses the existing `public.teams` schema exactly:
 *   name, slug, abbreviation, logo_url, primary_color, secondary_color,
 *   franchise_points, is_active, publication_state, published_at
 */
import { getSupabaseClient } from "./client";
import { isSupabaseConfigured } from "./config";

export type PublicationState = "draft" | "published" | "unpublished";

export interface AdminTeam {
  id: string;
  name: string;
  slug: string;
  abbreviation: string;
  logo_url: string | null;
  primary_color: string | null;
  secondary_color: string | null;
  franchise_points: number | null;
  is_active: boolean;
  publication_state: PublicationState;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface TeamFormValues {
  name: string;
  slug: string;
  abbreviation: string;
  logo_url: string;
  primary_color: string;
  secondary_color: string;
  franchise_points: number;
  is_active: boolean;
  publication_state: PublicationState;
}

export const PUBLICATION_STATES: PublicationState[] = [
  "draft",
  "published",
  "unpublished",
];

/* ── validation ── */

const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ABBREV_RE = /^[A-Za-z0-9]{2,8}$/;

export function validateTeamForm(
  values: TeamFormValues,
  opts: { excludeId?: string } = {},
): string | null {
  const name = values.name.trim();
  if (!name) return "Team name is required.";
  if (name.length > 100) return "Team name must be 100 characters or fewer.";

  const slug = values.slug.trim();
  if (!slug) return "Slug is required.";
  if (!SLUG_RE.test(slug))
    return "Slug must be lowercase words separated by hyphens (e.g. banana-mancakes).";

  const abbrev = values.abbreviation.trim();
  if (!abbrev) return "Abbreviation is required.";
  if (!ABBREV_RE.test(abbrev))
    return "Abbreviation must be 2–8 letters or numbers.";

  if (values.primary_color && !HEX_RE.test(values.primary_color))
    return "Primary color must be a six-digit hex (e.g. #1E90FF).";
  if (values.secondary_color && !HEX_RE.test(values.secondary_color))
    return "Secondary color must be a six-digit hex (e.g. #1E90FF).";

  if (!Number.isFinite(values.franchise_points) || values.franchise_points < 0)
    return "Franchise points must be zero or greater.";

  if (values.logo_url) {
    try {
      const u = new URL(values.logo_url);
      if (u.protocol !== "https:" && u.protocol !== "http:")
        return "Logo URL must be a valid http(s) URL.";
    } catch {
      return "Logo URL must be a valid URL.";
    }
  }

  if (!PUBLICATION_STATES.includes(values.publication_state))
    return "Invalid publication state.";

  return null;
}

export function slugify(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

/* ── queries ── */

export async function fetchAllTeams(): Promise<{
  teams: AdminTeam[] | null;
  error: string | null;
}> {
  if (!isSupabaseConfigured)
    return { teams: null, error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase) return { teams: null, error: "Database is not configured." };

  const { data, error } = await supabase
    .from("teams")
    .select("*")
    .order("name", { ascending: true });
  if (error) return { teams: null, error: error.message };
  return { teams: (data as AdminTeam[]) ?? [], error: null };
}

/**
 * Check for duplicate normalized name/slug/abbreviation across the table,
 * excluding the team being edited. Returns a human-readable conflict string or
 * null. We never silently overwrite an existing team.
 */
export async function checkTeamConflicts(
  values: TeamFormValues,
  excludeId?: string,
): Promise<string | null> {
  const supabase = getSupabaseClient();
  if (!supabase) return null;

  const nameLower = values.name.trim().toLowerCase();
  const slug = values.slug.trim().toLowerCase();
  const abbrev = values.abbreviation.trim().toLowerCase();

  const { data, error } = await supabase
    .from("teams")
    .select("id, name, slug, abbreviation")
    .or(
      `name.ilike.${nameLower},slug.ilike.${slug},abbreviation.ilike.${abbrev}`,
    );

  if (error) return null; // don't block on a failed check; RLS still guards
  if (!data) return null;

  const conflict = (data as AdminTeam[]).find((t) => t.id !== excludeId);
  if (!conflict) return null;

  if (conflict.name?.toLowerCase() === nameLower)
    return `A team named "${conflict.name}" already exists.`;
  if (conflict.slug?.toLowerCase() === slug)
    return `Slug "${values.slug}" is already in use.`;
  if (conflict.abbreviation?.toLowerCase() === abbrev)
    return `Abbreviation "${values.abbreviation}" is already in use.`;
  return null;
}

/* ── mutations ── */

function buildRow(values: TeamFormValues) {
  const now = new Date().toISOString();
  const isPublishing = values.publication_state === "published";
  return {
    name: values.name.trim(),
    slug: values.slug.trim().toLowerCase(),
    abbreviation: values.abbreviation.trim(),
    logo_url: values.logo_url.trim() || null,
    primary_color: values.primary_color.trim() || null,
    secondary_color: values.secondary_color.trim() || null,
    franchise_points: values.franchise_points,
    is_active: values.is_active,
    publication_state: values.publication_state,
    published_at: isPublishing ? now : null,
  };
}

export async function createTeam(
  values: TeamFormValues,
): Promise<{ error: string | null; team: AdminTeam | null }> {
  if (!isSupabaseConfigured)
    return { error: "Database is not configured.", team: null };
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured.", team: null };

  const conflict = await checkTeamConflicts(values);
  if (conflict) return { error: conflict, team: null };

  const { data, error } = await supabase
    .from("teams")
    .insert(buildRow(values))
    .select()
    .single();
  if (error) return { error: error.message, team: null };
  return { error: null, team: (data as AdminTeam) ?? null };
}

export async function updateTeam(
  id: string,
  values: TeamFormValues,
): Promise<{ error: string | null; team: AdminTeam | null }> {
  if (!isSupabaseConfigured)
    return { error: "Database is not configured.", team: null };
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured.", team: null };

  const conflict = await checkTeamConflicts(values, id);
  if (conflict) return { error: conflict, team: null };

  const { data, error } = await supabase
    .from("teams")
    .update(buildRow(values))
    .eq("id", id)
    .select()
    .single();
  if (error) return { error: error.message, team: null };
  return { error: null, team: (data as AdminTeam) ?? null };
}

export async function setTeamActive(
  id: string,
  active: boolean,
): Promise<{ error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };
  const { error } = await supabase
    .from("teams")
    .update({ is_active: active })
    .eq("id", id);
  return { error: error ? error.message : null };
}

export async function setTeamPublication(
  id: string,
  state: PublicationState,
): Promise<{ error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { publication_state: state };
  patch.published_at = state === "published" ? now : null;
  const { error } = await supabase.from("teams").update(patch).eq("id", id);
  return { error: error ? error.message : null };
}

export async function deleteTeam(
  id: string,
): Promise<{ error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };
  const { error } = await supabase.from("teams").delete().eq("id", id);
  if (error) {
    // Referenced by another record → explain deactivation instead.
    if (/foreign key|violates/i.test(error.message)) {
      return {
        error:
          "This team is referenced by other records and cannot be deleted. Deactivate it instead.",
      };
    }
    return { error: error.message };
  }
  return { error: null };
}

/* ── bulk import ── */

export interface TeamImportRow {
  name: string;
  slug: string;
  abbreviation: string;
  logo_url?: string;
  primary_color?: string;
  secondary_color?: string;
}

export interface TeamImportPreviewRow {
  index: number;
  raw: TeamImportRow;
  valid: boolean;
  errors: string[];
  duplicate: boolean;
}

export interface TeamImportPreview {
  rows: TeamImportPreviewRow[];
  total: number;
  valid: number;
  invalid: number;
  duplicates: number;
}

/** CSV template header for the importer. */
export const TEAM_IMPORT_TEMPLATE = [
  "name",
  "slug",
  "abbreviation",
  "logo_url",
  "primary_color",
  "secondary_color",
];

/**
 * Validate a batch of team import rows. Required: name, slug, abbreviation.
 * Optional: logo_url, primary_color, secondary_color. Detects duplicates
 * within the file and conflicts with existing database teams (by normalized
 * name/slug/abbreviation). Never guesses missing values.
 */
export function validateTeamImport(
  rows: TeamImportRow[],
  existing: AdminTeam[],
): TeamImportPreview {
  const seenName = new Set<string>();
  const seenSlug = new Set<string>();
  const seenAbbrev = new Set<string>();
  const existingNames = new Set(existing.map((t) => t.name.toLowerCase()));
  const existingSlugs = new Set(existing.map((t) => t.slug.toLowerCase()));
  const existingAbbrev = new Set(
    existing.map((t) => t.abbreviation.toLowerCase()),
  );

  const previewRows: TeamImportPreviewRow[] = rows.map((raw, index) => {
    const errors: string[] = [];

    const name = raw.name?.trim() ?? "";
    const slug = raw.slug?.trim().toLowerCase() ?? "";
    const abbrev = raw.abbreviation?.trim() ?? "";
    const logo = raw.logo_url?.trim() ?? "";
    const primary = raw.primary_color?.trim() ?? "";
    const secondary = raw.secondary_color?.trim() ?? "";

    if (!name) errors.push("Name is required.");
    else if (name.length > 100)
      errors.push("Name must be 100 characters or fewer.");

    if (!slug) errors.push("Slug is required.");
    else if (!SLUG_RE.test(slug))
      errors.push("Slug must be lowercase letters, numbers, and hyphens.");

    if (!abbrev) errors.push("Abbreviation is required.");
    else if (!ABBREV_RE.test(abbrev))
      errors.push("Abbreviation must be 2–8 letters or numbers.");

    if (primary && !HEX_RE.test(primary))
      errors.push("Primary color must be #RRGGBB.");
    if (secondary && !HEX_RE.test(secondary))
      errors.push("Secondary color must be #RRGGBB.");

    if (logo) {
      try {
        const u = new URL(logo);
        if (u.protocol !== "https:" && u.protocol !== "http:")
          errors.push("Logo URL must be a valid http(s) URL.");
      } catch {
        errors.push("Logo URL must be a valid URL.");
      }
    }

    // within-file duplicates
    let duplicate = false;
    if (name && seenName.has(name.toLowerCase())) {
      duplicate = true;
      errors.push("Duplicate name within file.");
    }
    if (slug && seenSlug.has(slug)) {
      duplicate = true;
      errors.push("Duplicate slug within file.");
    }
    if (abbrev && seenAbbrev.has(abbrev.toLowerCase())) {
      duplicate = true;
      errors.push("Duplicate abbreviation within file.");
    }
    if (name) seenName.add(name.toLowerCase());
    if (slug) seenSlug.add(slug);
    if (abbrev) seenAbbrev.add(abbrev.toLowerCase());

    // conflicts with existing DB teams
    if (name && existingNames.has(name.toLowerCase()))
      errors.push("A team with this name already exists in the database.");
    if (slug && existingSlugs.has(slug))
      errors.push("This slug already exists in the database.");
    if (abbrev && existingAbbrev.has(abbrev.toLowerCase()))
      errors.push("This abbreviation already exists in the database.");

    return {
      index,
      raw: {
        name,
        slug,
        abbreviation: abbrev,
        logo_url: logo || undefined,
        primary_color: primary || undefined,
        secondary_color: secondary || undefined,
      },
      valid: errors.length === 0,
      errors,
      duplicate,
    };
  });

  return {
    rows: previewRows,
    total: previewRows.length,
    valid: previewRows.filter((r) => r.valid).length,
    invalid: previewRows.filter((r) => !r.valid).length,
    duplicates: previewRows.filter((r) => r.duplicate).length,
  };
}

/**
 * Insert all validated rows as drafts in a single authenticated insert.
 * All teams default to: franchise_points=0, is_active=true,
 * publication_state=draft, published_at=null. If any row fails, the batch is
 * treated as failed (no partial-success claim). Audit entries are created by
 * existing database triggers.
 */
export async function importTeams(
  rows: TeamImportRow[],
): Promise<{ error: string | null; inserted: number }> {
  if (!isSupabaseConfigured)
    return { error: "Database is not configured.", inserted: 0 };
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured.", inserted: 0 };

  const payload = rows.map((r) => ({
    name: r.name.trim(),
    slug: r.slug.trim().toLowerCase(),
    abbreviation: r.abbreviation.trim(),
    logo_url: r.logo_url?.trim() || null,
    primary_color: r.primary_color?.trim() || null,
    secondary_color: r.secondary_color?.trim() || null,
    franchise_points: 0,
    is_active: true,
    publication_state: "draft" as PublicationState,
    published_at: null,
  }));

  const { data, error } = await supabase
    .from("teams")
    .insert(payload)
    .select("id");
  if (error) return { error: error.message, inserted: 0 };
  return { error: null, inserted: data?.length ?? 0 };
}
