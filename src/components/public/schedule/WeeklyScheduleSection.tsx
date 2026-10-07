/**
 * WeeklyScheduleSection — one group section within a regular-season week.
 *
 * Shows the group header with accent color, accurate match counts that
 * distinguish "scheduled" (has a date) from "awaiting scheduling" (undated),
 * and a responsive matchup-card grid. Renders a compact empty state when that
 * group has no matches in the selected week.
 */
import type { PubMatch } from "@/lib/supabase/publicSnapshotTypes";
import type { SnapshotIndexes } from "@/lib/supabase/publicSnapshotTypes";
import { countByStatus } from "@/lib/league/scheduleSelectors";
import MatchScheduleCard from "./MatchScheduleCard";
import EmptyState from "@/components/common/EmptyState";
import { cn } from "@/lib/utils";

interface Props {
  groupCode: "A" | "B";
  matches: PubMatch[];
  indexes: SnapshotIndexes;
  weekLabel: string;
}

export default function WeeklyScheduleSection({
  groupCode,
  matches,
  indexes,
  weekLabel,
}: Props) {
  const counts = countByStatus(matches);
  const datedScheduled = counts.scheduled - counts.awaiting;

  return (
    <section className="rounded-lg border border-border bg-card-2/40 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={cn(
              "inline-flex h-6 items-center rounded-md border px-2 text-[11px] font-bold uppercase tracking-wide",
              groupCode === "A"
                ? "border-primary/30 bg-primary/10 text-primary"
                : "border-purple/30 bg-purple/10 text-purple",
            )}
          >
            Group {groupCode}
          </span>
          <span className="text-xs text-muted">
            {counts.total} match{counts.total === 1 ? "" : "es"}
            {counts.completed > 0 && ` · ${counts.completed} completed`}
            {counts.live > 0 && ` · ${counts.live} live`}
            {datedScheduled > 0 && ` · ${datedScheduled} scheduled`}
            {counts.awaiting > 0 && ` · ${counts.awaiting} awaiting scheduling`}
          </span>
        </div>
      </div>
      {matches.length === 0 ? (
        <EmptyState
          title={`No Group ${groupCode} matches`}
          message={`No Group ${groupCode} matches are scheduled for ${weekLabel}.`}
          compact
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {matches.map((m) => (
            <MatchScheduleCard
              key={m.id}
              match={m}
              indexes={indexes}
              weekLabel={weekLabel}
            />
          ))}
        </div>
      )}
    </section>
  );
}
