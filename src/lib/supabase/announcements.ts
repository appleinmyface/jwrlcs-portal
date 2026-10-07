/**
 * Optional public announcements + events loader.
 *
 * These tables (season_announcements, season_events) are deployed separately
 * from the core league snapshot. They are loaded as an OPTIONAL supplemental
 * query so a missing table or failure never breaks the public dashboard —
 * callers simply receive an empty list and hide the section. No service-role
 * key; uses the anonymous browser client and existing RLS.
 *
 * IMPORTANT: the live database column is `season_announcements.is_pinned`
 * (NOT `pinned`). The query selects `is_pinned` and maps it to a friendly
 * `pinned` property for the UI.
 */
import { getSupabaseClient } from "./client";
import { isSupabaseConfigured } from "./config";

export interface PubAnnouncement {
  id: string;
  season_id: string;
  category: string | null;
  title: string;
  body: string | null;
  /** Friendly UI property, mapped from the live `is_pinned` column. */
  pinned: boolean;
  published_at: string | null;
  expires_at: string | null;
  cta_label: string | null;
  cta_url: string | null;
}

export interface PubSeasonEvent {
  id: string;
  season_id: string;
  event_type: string | null;
  title: string;
  description: string | null;
  /** Friendly UI property, mapped from the live `starts_at` column. */
  scheduled_at: string | null;
  /** Friendly UI property, mapped from the live `ends_at` column. */
  end_at: string | null;
  cta_label: string | null;
  cta_url: string | null;
}

export interface AnnouncementsResult {
  announcements: PubAnnouncement[];
  events: PubSeasonEvent[];
  error: string | null;
}

/**
 * Load published announcements + events for a season. Returns empty lists on
 * any failure (including a not-yet-deployed table) so the dashboard stays
 * usable. The error is surfaced for optional display only.
 *
 * Pinned announcements are ordered first via `.order("is_pinned", ...)`.
 */
export async function loadAnnouncementsAndEvents(
  seasonId: string | null,
): Promise<AnnouncementsResult> {
  if (!isSupabaseConfigured || !seasonId) {
    return { announcements: [], events: [], error: null };
  }
  const supabase = getSupabaseClient();
  if (!supabase) return { announcements: [], events: [], error: null };

  let announcements: PubAnnouncement[] = [];
  let events: PubSeasonEvent[] = [];
  let error: string | null = null;

  try {
    const { data: aData, error: aErr } = await supabase
      .from("season_announcements")
      .select(
        "id, season_id, category, title, body, is_pinned, published_at, expires_at, cta_label, cta_url",
      )
      .eq("season_id", seasonId)
      .eq("publication_state", "published")
      .order("is_pinned", { ascending: false })
      .order("published_at", { ascending: false, nullsFirst: false });
    if (aErr) error = aErr.message;
    else
      announcements = (aData ?? []).map((r) => ({
        id: String(r.id),
        season_id: String(r.season_id),
        category: r.category ? String(r.category) : null,
        title: String(r.title ?? ""),
        body: r.body ? String(r.body) : null,
        // Map the live is_pinned column to the friendly UI property.
        pinned: Boolean(r.is_pinned ?? false),
        published_at: r.published_at ? String(r.published_at) : null,
        expires_at: r.expires_at ? String(r.expires_at) : null,
        cta_label: r.cta_label ? String(r.cta_label) : null,
        cta_url: r.cta_url ? String(r.cta_url) : null,
      }));
  } catch (e) {
    error = (e as Error).message;
  }

  try {
    // The live columns are starts_at / ends_at (NOT scheduled_at / end_at).
    // Map them to the friendly UI properties scheduled_at / end_at.
    const { data: eData, error: eErr } = await supabase
      .from("season_events")
      .select(
        "id, season_id, event_type, title, description, starts_at, ends_at, cta_label, cta_url",
      )
      .eq("season_id", seasonId)
      .eq("publication_state", "published")
      .order("starts_at", { ascending: true, nullsFirst: false });
    if (eErr && !error) error = eErr.message;
    else if (!eErr)
      events = (eData ?? []).map((r) => ({
        id: String(r.id),
        season_id: String(r.season_id),
        event_type: r.event_type ? String(r.event_type) : null,
        title: String(r.title ?? ""),
        description: r.description ? String(r.description) : null,
        // Map the live starts_at column to the friendly UI property.
        scheduled_at: r.starts_at ? String(r.starts_at) : null,
        end_at: r.ends_at ? String(r.ends_at) : null,
        cta_label: r.cta_label ? String(r.cta_label) : null,
        cta_url: r.cta_url ? String(r.cta_url) : null,
      }));
  } catch (e) {
    if (!error) error = (e as Error).message;
  }

  return { announcements, events, error };
}
