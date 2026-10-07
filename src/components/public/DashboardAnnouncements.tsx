/**
 * DashboardAnnouncements — pinned-first published announcements for a season.
 *
 * Renders plain text preserving line breaks (no dangerouslySetInnerHTML).
 * Expired announcements are filtered out. Pinned announcements appear first.
 */
import { Pin } from "lucide-react";
import type { PubAnnouncement } from "@/lib/supabase/announcements";

function isActive(a: PubAnnouncement): boolean {
  if (a.expires_at) {
    return new Date(a.expires_at).getTime() > Date.now();
  }
  return true;
}

export function DashboardAnnouncements({
  announcements,
}: {
  announcements: PubAnnouncement[];
}) {
  const active = announcements.filter(isActive);
  if (active.length === 0) return null;
  const pinned = active.filter((a) => a.pinned);
  const rest = active.filter((a) => !a.pinned);

  return (
    <section className="space-y-3">
      {pinned.length > 0 && (
        <div className="space-y-3">
          {pinned.map((a) => (
            <AnnouncementCard key={a.id} a={a} pinned />
          ))}
        </div>
      )}
      {rest.length > 0 && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {rest.map((a) => (
            <AnnouncementCard key={a.id} a={a} />
          ))}
        </div>
      )}
    </section>
  );
}

function AnnouncementCard({
  a,
  pinned = false,
}: {
  a: PubAnnouncement;
  pinned?: boolean;
}) {
  return (
    <article
      className={`card-edge rounded-lg border bg-card-grad p-4 ${pinned ? "border-primary/40" : "border-border"}`}
    >
      <div className="mb-1 flex items-center gap-2">
        {pinned && (
          <Pin className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
        )}
        {a.category && (
          <span className="rounded border border-border bg-card-2 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-muted">
            {a.category}
          </span>
        )}
        {a.published_at && (
          <span className="text-[11px] text-muted">
            {new Date(a.published_at).toLocaleDateString()}
          </span>
        )}
      </div>
      <h3 className="text-display text-sm font-bold text-foreground">
        {a.title}
      </h3>
      {a.body && (
        <p className="mt-1.5 whitespace-pre-line text-sm text-secondary">
          {a.body}
        </p>
      )}
      {a.cta_url && a.cta_label && (
        <a
          href={a.cta_url}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2 inline-flex items-center text-xs font-semibold text-primary hover:underline"
        >
          {a.cta_label}
        </a>
      )}
    </article>
  );
}
