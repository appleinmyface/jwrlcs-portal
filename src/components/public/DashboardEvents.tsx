/**
 * DashboardEvents — chronological season events with the next event highlighted.
 *
 * Each event shows date, time, title, type, description, countdown, and CTA.
 * Clearly distinguishes Today / Upcoming / Completed.
 */
import { CalendarClock, ExternalLink } from "lucide-react";
import type { PubSeasonEvent } from "@/lib/supabase/announcements";

function dayBucket(d: Date): "today" | "upcoming" | "completed" {
  const now = new Date();
  const start = new Date(d);
  start.setHours(0, 0, 0, 0);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = start.getTime() - today.getTime();
  const day = 86400000;
  if (diff < -day) return "completed";
  if (diff <= 0) return "today";
  return "upcoming";
}

function countdown(d: Date): string {
  const ms = d.getTime() - Date.now();
  if (ms <= 0) return "Now";
  const days = Math.floor(ms / 86400000);
  if (days > 0) return `in ${days}d`;
  const hours = Math.floor(ms / 3600000);
  if (hours > 0) return `in ${hours}h`;
  const mins = Math.floor(ms / 60000);
  return `in ${mins}m`;
}

export function DashboardEvents({ events }: { events: PubSeasonEvent[] }) {
  if (events.length === 0) return null;
  const sorted = [...events].sort((a, b) =>
    (a.scheduled_at ?? "").localeCompare(b.scheduled_at ?? ""),
  );
  const now = Date.now();
  const nextIdx = sorted.findIndex(
    (e) => e.scheduled_at && new Date(e.scheduled_at).getTime() >= now,
  );

  return (
    <section className="rounded-lg border border-border bg-card-grad card-edge">
      <div className="border-b border-border px-4 py-3">
        <h2 className="text-display text-sm font-bold text-foreground">
          Upcoming Events
        </h2>
      </div>
      <ul className="divide-y divide-border/50">
        {sorted.map((e, i) => {
          const date = e.scheduled_at ? new Date(e.scheduled_at) : null;
          const bucket = date ? dayBucket(date) : "upcoming";
          const isNext = i === nextIdx;
          return (
            <li
              key={e.id}
              className={`flex items-center gap-3 px-4 py-3 ${isNext ? "bg-primary/5" : ""}`}
            >
              <div className="flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-md border border-border bg-card-2">
                <span className="text-[9px] uppercase text-muted">
                  {date
                    ? date.toLocaleString(undefined, { month: "short" })
                    : "TBD"}
                </span>
                <span className="text-display text-sm font-bold tnum text-foreground">
                  {date ? date.getDate() : "—"}
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="truncate text-sm font-semibold text-foreground">
                    {e.title}
                  </p>
                  {isNext && (
                    <span className="rounded border border-primary/40 bg-primary/10 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-primary">
                      Next
                    </span>
                  )}
                </div>
                <p className="text-xs text-muted">
                  {date
                    ? date.toLocaleString(undefined, {
                        weekday: "short",
                        hour: "numeric",
                        minute: "2-digit",
                      })
                    : "Date TBD"}
                  {e.event_type ? ` · ${e.event_type}` : ""}
                  {date && ` · ${countdown(date)}`}
                </p>
                {e.description && (
                  <p className="mt-0.5 truncate text-xs text-secondary">
                    {e.description}
                  </p>
                )}
              </div>
              <span
                className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ${
                  bucket === "today"
                    ? "bg-primary/15 text-primary"
                    : bucket === "completed"
                      ? "bg-muted/20 text-muted"
                      : "bg-success/15 text-success"
                }`}
              >
                {bucket}
              </span>
              {e.cta_url && e.cta_label && (
                <a
                  href={e.cta_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="shrink-0 text-muted hover:text-primary"
                  aria-label={`${e.cta_label} (opens in new tab)`}
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
