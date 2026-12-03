import { usePageFilters } from "@/hooks/usePageFilters";
/**
 * Schedule — public schedule/results page using the normalized Supabase snapshot.
 *
 * Organized into two phases — Regular Season and Playoffs — via an accessible
 * phase selector. Schedule/Calendar remains a separate view selector.
 *
 * Regular Season:
 *  - Week selector + Group A / Group B sections for the selected week.
 *  - Predetermined published fixtures remain visible even when scheduled_at is
 *    null. Competition-week assignment (round_number) is independent of the
 *    actual match date.
 * Playoffs:
 *  - Compact format/projection notice + a "View Full Bracket" link.
 *  - Fixtures organized into Upper Bracket / Lower Bracket / Grand Finals
 *    sections with readable round headings. All 15 topology slots appear,
 *    including conditional GF2.
 *
 * No Supabase writes. Uses the existing public snapshot, playoff data, and
 * double-elimination topology.
 */
import { useMemo } from "react";
import {
  CalendarDays,
  LayoutList,
  Swords,
  Trophy,
  Link as LinkIcon,
} from "lucide-react";
import { Link } from "react-router-dom";
import { usePublicSnapshot } from "@/lib/usePublicSnapshot";
import { usePlayoffs } from "@/lib/usePlayoffs";
import {
  buildRegularSeasonWeeks,
  defaultRegularWeekIndex,
  buildPlayoffSchedule,
  groupPlayoffBySection,
} from "@/lib/league/scheduleSelectors";
import type { PubMatch } from "@/lib/supabase/publicSnapshotTypes";
import PageHeader from "@/components/common/PageHeader";
import EmptyState from "@/components/common/EmptyState";
import LoadingSkeleton from "@/components/common/LoadingSkeleton";
import ErrorState from "@/components/common/ErrorState";
import SegmentedToggle from "@/components/common/SegmentedToggle";
import ScheduleWeekSelector from "@/components/public/schedule/ScheduleWeekSelector";
import WeeklyScheduleSection from "@/components/public/schedule/WeeklyScheduleSection";
import PlayoffScheduleSection from "@/components/public/schedule/PlayoffScheduleSection";
import ScheduleCalendar from "@/components/public/schedule/ScheduleCalendar";
import { cn } from "@/lib/utils";

type ViewMode = "schedule" | "calendar";
type Phase = "regular" | "playoffs";
type GroupFilter = "all" | "A" | "B";

export default function Schedule() {
  const { snapshot, indexes, isLoading, isError, error, usingCsv, invalidate } =
    usePublicSnapshot();
  const selectedSeasonId = snapshot?.selectedSeasonId ?? null;
  const playoffs = usePlayoffs(selectedSeasonId);

  const { params, choice, update } = usePageFilters();
  const view = choice<ViewMode>("view", ["schedule", "calendar"], "schedule");
  const groupFilter = choice<GroupFilter>("group", ["all", "A", "B"], "all");

  const season = useMemo(() => {
    if (!snapshot || !selectedSeasonId) return null;
    return snapshot.seasons.find((s) => s.id === selectedSeasonId) ?? null;
  }, [snapshot, selectedSeasonId]);

  const regularMatches = useMemo(() => {
    if (!snapshot) return [] as PubMatch[];
    return snapshot.matches.filter(
      (m) => (m.phase ?? "").toLowerCase() !== "playoff",
    );
  }, [snapshot]);

  const weeks = useMemo(
    () => buildRegularSeasonWeeks(null, null, regularMatches),
    [regularMatches],
  );

  const defaultWeek = useMemo(
    () =>
      defaultRegularWeekIndex(weeks, regularMatches, season?.status ?? null),
    [weeks, regularMatches, season?.status],
  );

  const selectedWeek = weeks.findIndex(w => String(w.bucket.week) === params.get("week"));
  const weekIndex = selectedWeek < 0 ? defaultWeek : selectedWeek;
  const setWeekIndex = (index: number) => update({ week: weeks[index]?.bucket.week ?? null });
  const postseason = season?.status === "playoffs" || playoffs.matches.length > 0;
  const phase = choice<Phase>("phase", ["regular", "playoffs"], postseason ? "playoffs" : "regular");

  const currentWeek = weeks[weekIndex] ?? weeks[0] ?? null;

  // Playoff schedule — all 15 nodes grouped into Upper / Lower / Grand Finals.
  const playoffSections = useMemo(() => {
    const slots = buildPlayoffSchedule(playoffs.matches, playoffs.standings);
    return groupPlayoffBySection(slots);
  }, [playoffs.matches, playoffs.standings]);

  const hasOfficialPlayoff = playoffs.matches.length > 0;
  const hasRegularMatches = regularMatches.length > 0;
  const hasAny = hasRegularMatches || hasOfficialPlayoff;

  if (usingCsv)
    return (
      <EmptyState
        title="Schedule"
        message="Live data will appear once the database is connected."
      />
    );
  if (isLoading) return <LoadingSkeleton rows={5} />;
  if (isError)
    return (
      <ErrorState
        message={error ?? "Unable to load schedule."}
        onRetry={invalidate}
      />
    );
  if (!snapshot || !indexes)
    return <EmptyState title="No matches available." />;

  return (
    <div>
      <PageHeader
        title="Schedule & Results"
        eyebrow={season?.name}
        description="Fixtures, results, and confirmed match times."
        actions={
          <SegmentedToggle<ViewMode>
            value={view}
            onChange={view => update({ view })}
            label="Schedule view"
            options={[
              { value: "schedule", label: "Schedule" },
              { value: "calendar", label: "Calendar" },
            ]}
          />
        }
      />

      {!hasAny ? (
        <EmptyState
          title="No matches scheduled"
          message="The schedule will appear here once matches are published."
          icon={CalendarDays}
        />
      ) : view === "calendar" ? (
        <ScheduleCalendar
          matches={snapshot.matches.filter(
            (m) => (m.status ?? "").toLowerCase() !== "cancelled",
          )}
          regularWeeks={weeks}
          indexes={indexes}
        />
      ) : (
        <div className="space-y-6">
          {/* Phase selector — Regular Season / Playoffs */}
          <div className="flex flex-wrap items-center gap-2">
            <PhaseTab
              active={phase === "regular"}
              onClick={() => update({ phase: "regular" })}
              icon={LayoutList}
              label="Regular Season"
              count={hasRegularMatches ? regularMatches.length : 0}
            />
            <PhaseTab
              active={phase === "playoffs"}
              onClick={() => update({ phase: "playoffs" })}
              icon={Swords}
              label="Playoffs"
              count={hasOfficialPlayoff ? playoffs.matches.length : 15}
              accent="gold"
            />
          </div>

          {phase === "regular" ? (
            <section className="space-y-4" aria-label="Regular season schedule">
              {/* Group filter (regular season only) */}
              <div className="flex flex-wrap items-center gap-2">
                <GroupFilterChip
                  active={groupFilter === "all"}
                  onClick={() => update({ group: "all" })}
                  label="All Groups"
                />
                <GroupFilterChip
                  active={groupFilter === "A"}
                  onClick={() => update({ group: "A" })}
                  label="Group A"
                  accent="primary"
                />
                <GroupFilterChip
                  active={groupFilter === "B"}
                  onClick={() => update({ group: "B" })}
                  label="Group B"
                  accent="purple"
                />
              </div>

              {hasRegularMatches && currentWeek ? (
                <>
                  <ScheduleWeekSelector
                    weeks={weeks}
                    selectedIndex={weekIndex}
                    onSelect={setWeekIndex}
                    defaultIndex={defaultWeek}
                  />
                  <div className="space-y-4">
                    {(groupFilter === "all" || groupFilter === "A") && (
                      <WeeklyScheduleSection
                        groupCode="A"
                        matches={currentWeek.groupA}
                        indexes={indexes}
                        weekLabel={currentWeek.bucket.label}
                      />
                    )}
                    {(groupFilter === "all" || groupFilter === "B") && (
                      <WeeklyScheduleSection
                        groupCode="B"
                        matches={currentWeek.groupB}
                        indexes={indexes}
                        weekLabel={currentWeek.bucket.label}
                      />
                    )}
                    {groupFilter === "all" &&
                      currentWeek.ungrouped.length > 0 && (
                        <WeeklyScheduleSection
                          groupCode="A"
                          matches={currentWeek.ungrouped}
                          indexes={indexes}
                          weekLabel={currentWeek.bucket.label}
                        />
                      )}
                  </div>
                </>
              ) : (
                <EmptyState
                  title="No regular-season matches"
                  message="Regular-season matches will appear here once the schedule is published."
                  icon={CalendarDays}
                  compact
                />
              )}
            </section>
          ) : (
            <section className="space-y-4" aria-label="Playoff schedule">
              {/* Compact format / projection notice */}
              <div className="rounded-lg border border-gold/20 bg-gold/5 p-3 text-xs text-secondary">
                <div className="mb-1 flex items-center gap-1.5 font-bold text-foreground">
                  <Trophy className="h-4 w-4 text-gold" aria-hidden="true" />
                  Double-Elimination Playoffs
                </div>
                {!hasOfficialPlayoff
                  ? "Projected playoff schedule based on current group standings. Matchups may change until the official bracket is generated. Downstream slots show source placeholders until participants are decided."
                  : "Official playoff bracket. Downstream slots without an official match show projected participants."}{" "}
                <Link
                  to="/playoffs"
                  className="ml-1 inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                >
                  View Full Bracket
                  <LinkIcon className="h-3 w-3" aria-hidden="true" />
                </Link>
              </div>

              <PlayoffScheduleSection
                sections={playoffSections}
                indexes={indexes}
              />
            </section>
          )}
        </div>
      )}
    </div>
  );
}

function PhaseTab({
  active,
  onClick,
  icon: Icon,
  label,
  count,
  accent = "primary",
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  count?: number;
  accent?: "primary" | "gold";
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        active
          ? accent === "gold"
            ? "border-gold/40 bg-gold/15 text-foreground"
            : "border-primary/40 bg-primary/15 text-foreground"
          : "border-border bg-card-2 text-secondary hover:border-primary/30 hover:text-foreground",
      )}
    >
      <Icon
        className={cn(
          "h-4 w-4",
          active && accent === "gold" ? "text-gold" : "text-primary",
        )}
        aria-hidden="true"
      />
      {label}
      {count != null && count > 0 && (
        <span className="rounded-full border border-border bg-background px-1.5 py-0.5 text-[10px] font-bold tnum text-muted">
          {count}
        </span>
      )}
    </button>
  );
}

function GroupFilterChip({
  active,
  onClick,
  label,
  accent,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  accent?: "primary" | "purple";
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "rounded-full border px-3 py-1 text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        active
          ? accent === "purple"
            ? "border-purple/40 bg-purple/15 text-foreground"
            : "border-primary/40 bg-primary/15 text-foreground"
          : "border-border bg-card-2 text-muted hover:text-foreground",
      )}
    >
      {label}
    </button>
  );
}
