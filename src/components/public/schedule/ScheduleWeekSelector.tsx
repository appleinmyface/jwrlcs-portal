/**
 * ScheduleWeekSelector — week navigation for the regular-season schedule.
 *
 * One clear week selector: previous / next buttons plus a week dropdown (which
 * itself displays the current week, so no redundant prominent label sits
 * beside it). Keyboard accessible, 44px touch targets, boundary-disabled
 * controls, screen-reader announcement of the selected week.
 */
import { ChevronLeft, ChevronRight, CalendarClock } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { RegularSeasonWeek } from "@/lib/league/scheduleSelectors";

interface Props {
  weeks: RegularSeasonWeek[];
  selectedIndex: number;
  onSelect: (index: number) => void;
  defaultIndex: number;
}

export default function ScheduleWeekSelector({
  weeks,
  selectedIndex,
  onSelect,
  defaultIndex,
}: Props) {
  const current = weeks[selectedIndex];
  const atStart = selectedIndex <= 0;
  const atEnd = selectedIndex >= weeks.length - 1;
  const viewingOther = selectedIndex !== defaultIndex;

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card-2 p-2">
      <button
        type="button"
        onClick={() => !atStart && onSelect(selectedIndex - 1)}
        disabled={atStart}
        aria-label="Previous week"
        className="touch-target inline-flex items-center justify-center rounded-md border border-border px-2 py-1 text-muted transition-colors hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
      </button>

      {/* One clear week selector — the dropdown shows the current week, so a
          redundant prominent label beside it is removed. */}
      {weeks.length > 1 ? (
        <Select
          value={String(selectedIndex)}
          onValueChange={(v) => onSelect(Number(v))}
        >
          <SelectTrigger
            className="h-9 w-[150px] border-border bg-card text-xs font-semibold"
            aria-label="Select week"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {weeks.map((w, i) => (
              <SelectItem key={w.bucket.week} value={String(i)}>
                {w.bucket.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : (
        <span
          className="min-w-[140px] text-center text-display text-sm font-bold text-foreground"
          role="status"
          aria-live="polite"
        >
          {current?.bucket.label ?? "Week 1"}
        </span>
      )}

      <button
        type="button"
        onClick={() => !atEnd && onSelect(selectedIndex + 1)}
        disabled={atEnd}
        aria-label="Next week"
        className="touch-target inline-flex items-center justify-center rounded-md border border-border px-2 py-1 text-muted transition-colors hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ChevronRight className="h-4 w-4" aria-hidden="true" />
      </button>

      {viewingOther && (
        <button
          type="button"
          onClick={() => onSelect(defaultIndex)}
          className="touch-target inline-flex items-center gap-1 rounded-md border border-primary/40 bg-primary/10 px-2 py-1 text-xs font-semibold text-primary transition-colors hover:bg-primary/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
          Current Week
        </button>
      )}
    </div>
  );
}
