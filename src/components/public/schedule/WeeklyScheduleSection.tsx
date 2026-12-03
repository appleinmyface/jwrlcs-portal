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
    <section className="schedule-group">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="text-xl font-bold">Group {groupCode}</h2>
        <span className="text-xs text-muted">
          {counts.total} match{counts.total === 1 ? "" : "es"}
          {counts.completed > 0 && ` · ${counts.completed} completed`}
          {counts.live > 0 && ` · ${counts.live} live`}
          {datedScheduled > 0 && ` · ${datedScheduled} scheduled`}
          {counts.awaiting > 0 && ` · ${counts.awaiting} awaiting scheduling`}
        </span>
      </div>
      {matches.length === 0 ? (
        <EmptyState
          title={`No Group ${groupCode} matches`}
          message={`No Group ${groupCode} matches are scheduled for ${weekLabel}.`}
          compact
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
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
