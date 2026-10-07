/**
 * Admin announcements + events mutations.
 *
 * Uses the authenticated browser Supabase client and existing administrator
 * RLS policies. No service-role key. All writes go through the existing
 * session. Tables: season_announcements, season_events.
 *
 * IMPORTANT: the live database column is `season_announcements.is_pinned`
 * (NOT `pinned`). The friendly UI property is `pinned`; it is mapped to/from
 * `is_pinned` explicitly in every query and payload.
 */
import { getSupabaseClient } from "./client";
import { isSupabaseConfigured } from "./config";

export type AnnouncementPublicationState = "draft" | "published" | "archived";

export interface AnnouncementInput {
  season_id: string;
  category: string | null;
  title: string;
  body: string | null;
  /** Friendly UI property — mapped to the live `is_pinned` column. */
  pinned: boolean;
  publication_state: AnnouncementPublicationState;
  published_at: string | null;
  expires_at: string | null;
  cta_label: string | null;
  cta_url: string | null;
}

/** Raw database row — uses the live `is_pinned` column name. */
export interface AnnouncementDbRow {
  id: string;
  season_id: string;
  category: string | null;
  title: string;
  body: string | null;
  is_pinned: boolean;
  publication_state: AnnouncementPublicationState;
  published_at: string | null;
  expires_at: string | null;
  cta_label: string | null;
  cta_url: string | null;
}

/** Friendly UI row — `pinned` mapped from `is_pinned`. */
export interface AnnouncementRow {
  id: string;
  season_id: string;
  category: string | null;
  title: string;
  body: string | null;
  pinned: boolean;
  publication_state: AnnouncementPublicationState;
  published_at: string | null;
  expires_at: string | null;
  cta_label: string | null;
  cta_url: string | null;
}

/** Map a raw DB row (is_pinned) to the friendly UI row (pinned). */
function toAnnouncementRow(r: AnnouncementDbRow): AnnouncementRow {
  return {
    id: r.id,
    season_id: r.season_id,
    category: r.category,
    title: r.title,
    body: r.body,
    pinned: Boolean(r.is_pinned ?? false),
    publication_state: r.publication_state,
    published_at: r.published_at,
    expires_at: r.expires_at,
    cta_label: r.cta_label,
    cta_url: r.cta_url,
  };
}

/** Map the friendly UI input (pinned) to the live DB column (is_pinned). */
function toDbInput(input: AnnouncementInput) {
  return {
    season_id: input.season_id,
    category: input.category,
    title: input.title,
    body: input.body,
    is_pinned: input.pinned,
    publication_state: input.publication_state,
    published_at: input.published_at,
    expires_at: input.expires_at,
    cta_label: input.cta_label,
    cta_url: input.cta_url,
  };
}

export type EventPublicationState = "draft" | "published" | "archived";

/**
 * Friendly UI input — uses scheduled_at / end_at. These are mapped to the live
 * database columns starts_at / ends_at in every query and payload.
 */
export interface EventInput {
  season_id: string;
  event_type: string | null;
  title: string;
  description: string | null;
  /** Friendly UI property — mapped to the live `starts_at` column. */
  scheduled_at: string | null;
  /** Friendly UI property — mapped to the live `ends_at` column. */
  end_at: string | null;
  publication_state: EventPublicationState;
  cta_label: string | null;
  cta_url: string | null;
}

/** Friendly UI row — scheduled_at / end_at mapped from starts_at / ends_at. */
export interface EventRow {
  id: string;
  season_id: string;
  event_type: string | null;
  title: string;
  description: string | null;
  scheduled_at: string | null;
  end_at: string | null;
  publication_state: EventPublicationState;
  cta_label: string | null;
  cta_url: string | null;
}

/** Map the friendly UI input (scheduled_at/end_at) to live DB columns. */
function toEventDbInput(input: EventInput) {
  return {
    season_id: input.season_id,
    event_type: input.event_type,
    title: input.title,
    description: input.description,
    starts_at: input.scheduled_at,
    ends_at: input.end_at,
    publication_state: input.publication_state,
    cta_label: input.cta_label,
    cta_url: input.cta_url,
  };
}

function toEventRow(r: {
  id: string;
  season_id: string;
  event_type: string | null;
  title: string;
  description: string | null;
  starts_at: string | null;
  ends_at: string | null;
  publication_state: EventPublicationState;
  cta_label: string | null;
  cta_url: string | null;
}): EventRow {
  return {
    id: r.id,
    season_id: r.season_id,
    event_type: r.event_type,
    title: r.title,
    description: r.description,
    scheduled_at: r.starts_at,
    end_at: r.ends_at,
    publication_state: r.publication_state,
    cta_label: r.cta_label,
    cta_url: r.cta_url,
  };
}

/* ── announcements ── */

export async function fetchAdminAnnouncements(
  seasonId: string,
): Promise<{ rows: AnnouncementRow[]; error: string | null }> {
  if (!isSupabaseConfigured)
    return { rows: [], error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase) return { rows: [], error: "Database is not configured." };
  const { data, error } = await supabase
    .from("season_announcements")
    .select(
      "id, season_id, category, title, body, is_pinned, publication_state, published_at, expires_at, cta_label, cta_url",
    )
    .eq("season_id", seasonId)
    .order("is_pinned", { ascending: false })
    .order("published_at", { ascending: false, nullsFirst: false });
  if (error) return { rows: [], error: error.message };
  return {
    rows: ((data ?? []) as AnnouncementDbRow[]).map(toAnnouncementRow),
    error: null,
  };
}

export async function createAnnouncement(
  input: AnnouncementInput,
): Promise<{ error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };
  const { error } = await supabase
    .from("season_announcements")
    .insert(toDbInput(input));
  return { error: error?.message ?? null };
}

export async function updateAnnouncement(
  id: string,
  patch: Partial<AnnouncementInput>,
): Promise<{ error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };
  // Map pinned → is_pinned when present in the patch.
  const dbPatch: Record<string, unknown> = { ...patch };
  if ("pinned" in dbPatch) {
    dbPatch.is_pinned = dbPatch.pinned;
    delete dbPatch.pinned;
  }
  const { error } = await supabase
    .from("season_announcements")
    .update(dbPatch)
    .eq("id", id);
  return { error: error?.message ?? null };
}

export async function deleteAnnouncement(
  id: string,
): Promise<{ error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };
  const { error } = await supabase
    .from("season_announcements")
    .delete()
    .eq("id", id);
  return { error: error?.message ?? null };
}

/* ── events ── */

export async function fetchAdminEvents(
  seasonId: string,
): Promise<{ rows: EventRow[]; error: string | null }> {
  if (!isSupabaseConfigured)
    return { rows: [], error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase) return { rows: [], error: "Database is not configured." };
  // Live columns are starts_at / ends_at (NOT scheduled_at / end_at).
  const { data, error } = await supabase
    .from("season_events")
    .select(
      "id, season_id, event_type, title, description, starts_at, ends_at, publication_state, cta_label, cta_url",
    )
    .eq("season_id", seasonId)
    .order("starts_at", { ascending: true, nullsFirst: false });
  if (error) return { rows: [], error: error.message };
  return {
    rows: (
      (data ?? []) as {
        id: string;
        season_id: string;
        event_type: string | null;
        title: string;
        description: string | null;
        starts_at: string | null;
        ends_at: string | null;
        publication_state: EventPublicationState;
        cta_label: string | null;
        cta_url: string | null;
      }[]
    ).map(toEventRow),
    error: null,
  };
}

export async function createEvent(
  input: EventInput,
): Promise<{ error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };
  const { error } = await supabase
    .from("season_events")
    .insert(toEventDbInput(input));
  return { error: error?.message ?? null };
}

export async function updateEvent(
  id: string,
  patch: Partial<EventInput>,
): Promise<{ error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };
  // Map friendly scheduled_at/end_at → live starts_at/ends_at when present.
  const dbPatch: Record<string, unknown> = { ...patch };
  if ("scheduled_at" in dbPatch) {
    dbPatch.starts_at = dbPatch.scheduled_at;
    delete dbPatch.scheduled_at;
  }
  if ("end_at" in dbPatch) {
    dbPatch.ends_at = dbPatch.end_at;
    delete dbPatch.end_at;
  }
  const { error } = await supabase
    .from("season_events")
    .update(dbPatch)
    .eq("id", id);
  return { error: error?.message ?? null };
}

export async function deleteEvent(
  id: string,
): Promise<{ error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };
  const { error } = await supabase.from("season_events").delete().eq("id", id);
  return { error: error?.message ?? null };
}
