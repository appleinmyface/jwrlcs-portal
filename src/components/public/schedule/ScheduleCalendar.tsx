import { usePageFilters } from "@/hooks/usePageFilters";
/**
 * ScheduleCalendar — lightweight month/list calendar view.
 *
 * Uses existing dependencies only (no heavy calendar package). Month
 * navigation places matches on their real dates; group and playoff matches are
 * visually distinguished; status is indicated; selecting a date reveals that
 * date's matches. Presentation-only playoff placeholders without dates never
 * appear on the calendar. Mobile uses an agenda list when the grid would be
 * cramped. Actual matches link to Match Details.
 *
 * Undated published regular-season fixtures (scheduled_at null, not completed)
 * are NOT placed on the calendar — instead they appear in an
 * "Awaiting scheduling" list grouped by competition week beside the calendar.
 */
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight, CalendarClock } from "lucide-react";
import type { PubMatch } from "@/lib/supabase/publicSnapshotTypes";
import type { SnapshotIndexes } from "@/lib/supabase/publicSnapshotTypes";
import type { RegularSeasonWeek } from "@/lib/league/scheduleSelectors";
import {
  teamNameForSeasonTeam,
  teamAbbrevForSeasonTeam,
  isCompletedMatch,
} from "@/lib/league/publicStats";
import {
  formatMatchDate,
  isAwaitingScheduling,
} from "@/lib/league/scheduleSelectors";
import { cn } from "@/lib/utils";

interface Props {
  matches: PubMatch[];
  indexes: SnapshotIndexes;
  /** Regular-season weeks (with group splits) for the awaiting-scheduling list. */
  regularWeeks?: RegularSeasonWeek[];
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function dateKey(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate(),
  ).padStart(2, "0")}`;
}

export default function ScheduleCalendar({
  matches,
  indexes,
  regularWeeks,
}: Props) {
  const today = new Date();
  const { params, update } = usePageFilters();
  const month = params.get("month") ?? "";
  const validMonth = /^\d{4}-(0[1-9]|1[0-2])$/.test(month);
  const viewYear = validMonth ? Number(month.slice(0, 4)) : today.getFullYear();
  const viewMonth = validMonth ? Number(month.slice(5)) - 1 : today.getMonth();
  const selectedDay = params.get("day");

  const byDay = useMemo(() => {
    const map = new Map<string, PubMatch[]>();
    for (const m of matches) {
      const key = dateKey(m.scheduled_at) ?? dateKey(m.completed_at);
      if (!key) continue;
      const list = map.get(key) ?? [];
      list.push(m);
      map.set(key, list);
    }
    return map;
  }, [matches]);

  const firstDay = new Date(viewYear, viewMonth, 1);
  const startWeekday = firstDay.getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

  const changeMonth = (offset: number) => {
    const date = new Date(viewYear, viewMonth + offset, 1);
    update({ month: dateKey(date.toISOString())!.slice(0, 7), day: null });
  };

  const cells: (number | null)[] = [];
  for (let i = 0; i < startWeekday; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  const selectedMatches = selectedDay ? (byDay.get(selectedDay) ?? []) : [];

  // Undated published regular-season fixtures, grouped by competition week.
  const awaitingByWeek = useMemo(() => {
    if (!regularWeeks) return [];
    return regularWeeks
      .map((w) => ({
        label: w.bucket.label,
        matches: [...w.groupA, ...w.groupB, ...w.ungrouped].filter(
          (m) =>
            isAwaitingScheduling(m) &&
            (m.phase ?? "").toLowerCase() !== "playoff",
        ),
      }))
      .filter((w) => w.matches.length > 0);
  }, [regularWeeks]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card-2 p-2">
        <button
          type="button"
          onClick={() => changeMonth(-1)}
          aria-label="Previous month"
          className="touch-target inline-flex items-center justify-center rounded-md border border-border px-2 py-1 text-muted hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </button>
        <span className="text-display text-sm font-bold text-foreground">
          {MONTHS[viewMonth]} {viewYear}
        </span>
        <button
          type="button"
          onClick={() => changeMonth(1)}
          aria-label="Next month"
          className="touch-target inline-flex items-center justify-center rounded-md border border-border px-2 py-1 text-muted hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Desktop grid */}
      <div className="hidden sm:block">
        <div className="grid grid-cols-7 gap-1">
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
            <div
              key={d}
              className="pb-1 text-center text-[10px] font-bold uppercase tracking-wide text-muted"
            >
              {d}
            </div>
          ))}
          {cells.map((day, i) => {
            if (day === null)
              return <div key={`e-${i}`} className="min-h-[64px]" />;
            const key = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
            const dayMatches = byDay.get(key) ?? [];
            const isSelected = selectedDay === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => update({ day: isSelected ? null : key })}
                className={cn(
                  "min-h-[64px] rounded-md border p-1 text-left align-top transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isSelected
                    ? "border-primary/50 bg-primary/10"
                    : "border-border bg-card-2/40 hover:border-primary/30",
                )}
              >
                <span className="text-xs font-semibold text-muted">{day}</span>
                {dayMatches.length > 0 && (
                  <div className="mt-1 space-y-0.5">
                    {dayMatches.slice(0, 2).map((m) => (
                      <div
                        key={m.id}
                        className={cn(
                          "truncate rounded px-1 py-0.5 text-[9px] font-medium",
                          (m.phase ?? "").toLowerCase() === "playoff"
                            ? "bg-gold/15 text-gold"
                            : "bg-primary/15 text-primary",
                        )}
                      >
                        {teamAbbrevForSeasonTeam(
                          m.home_season_team_id,
                          indexes,
                        )}
                        {" v "}
                        {teamAbbrevForSeasonTeam(
                          m.away_season_team_id,
                          indexes,
                        )}
                      </div>
                    ))}
                    {dayMatches.length > 2 && (
                      <div className="text-[9px] text-muted">
                        +{dayMatches.length - 2} more
                      </div>
                    )}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Mobile agenda list */}
      <div className="sm:hidden">
        <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-muted">
          {MONTHS[viewMonth]} {viewYear} — Agenda
        </h3>
        {(() => {
          const monthMatches = matches
            .filter((m) => {
              const d = new Date(m.scheduled_at ?? m.completed_at ?? "");
              return (
                !Number.isNaN(d.getTime()) &&
                d.getFullYear() === viewYear &&
                d.getMonth() === viewMonth
              );
            })
            .sort((a, b) =>
              (a.scheduled_at ?? a.completed_at ?? "").localeCompare(
                b.scheduled_at ?? b.completed_at ?? "",
              ),
            );
          if (monthMatches.length === 0)
            return (
              <p className="text-sm text-muted">
                No matches scheduled this month.
              </p>
            );
          return (
            <div className="space-y-2">
              {monthMatches.map((m) => (
                <CalendarMatchRow key={m.id} match={m} indexes={indexes} />
              ))}
            </div>
          );
        })()}
      </div>

      {/* Selected day matches (desktop) */}
      {selectedDay && (
        <div className="rounded-lg border border-border bg-card-2/40 p-3">
          <h3 className="mb-2 text-sm font-bold text-foreground">
            {new Date(selectedDay).toLocaleDateString(undefined, {
              weekday: "long",
              month: "long",
              day: "numeric",
              year: "numeric",
            })}
          </h3>
          {selectedMatches.length === 0 ? (
            <p className="text-sm text-muted">No matches on this date.</p>
          ) : (
            <div className="space-y-2">
              {selectedMatches.map((m) => (
                <CalendarMatchRow key={m.id} match={m} indexes={indexes} />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Awaiting scheduling — undated published fixtures grouped by week */}
      {awaitingByWeek.length > 0 && (
        <div className="rounded-lg border border-warning/20 bg-warning/5 p-3">
          <h3 className="mb-2 flex items-center gap-1.5 text-sm font-bold text-foreground">
            <CalendarClock
              className="h-4 w-4 text-warning"
              aria-hidden="true"
            />
            Awaiting scheduling
          </h3>
          <p className="mb-3 text-xs text-muted">
            Published matchups without an arranged date/time. These appear in
            the weekly schedule but not on the calendar.
          </p>
          <div className="space-y-3">
            {awaitingByWeek.map((wk) => (
              <div key={wk.label}>
                <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-muted">
                  {wk.label}
                </p>
                <div className="space-y-2">
                  {wk.matches.map((m) => (
                    <CalendarMatchRow key={m.id} match={m} indexes={indexes} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function CalendarMatchRow({
  match,
  indexes,
}: {
  match: PubMatch;
  indexes: SnapshotIndexes;
}) {
  const completed = isCompletedMatch(match);
  const homeName = teamNameForSeasonTeam(match.home_season_team_id, indexes);
  const awayName = teamNameForSeasonTeam(match.away_season_team_id, indexes);
  const isPlayoff = (match.phase ?? "").toLowerCase() === "playoff";
  return (
    <Link
      to={`/matches/${match.id}`}
      className="flex items-center justify-between gap-2 rounded-md border border-border bg-card-grad p-2 transition-colors hover:border-primary/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-foreground">
          {homeName} vs {awayName}
        </p>
        <p className="text-[10px] uppercase tracking-wide text-muted">
          {match.phase}
          {match.group_code ? ` · Group ${match.group_code}` : ""}
          {match.round_name ? ` · ${match.round_name}` : ""}
        </p>
      </div>
      <div className="shrink-0 text-right">
        {completed ? (
          <span className="text-display text-sm font-bold tnum text-foreground">
            {match.home_series_wins ?? 0}–{match.away_series_wins ?? 0}
          </span>
        ) : (
          <span className="text-xs text-muted">
            {formatMatchDate(match.scheduled_at)}
          </span>
        )}
        {isPlayoff && (
          <span className="ml-1 rounded bg-gold/15 px-1 text-[9px] font-bold uppercase text-gold">
            PO
          </span>
        )}
      </div>
    </Link>
  );
}
