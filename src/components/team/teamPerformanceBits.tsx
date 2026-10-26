/**
 * Demolition + leader presentational helpers for TeamProfile.
 *
 * Extracted to keep TeamProfile within the per-file line limit. These reuse the
 * pure `buildTeamDemoPerfCards` display model and the team-demolition coverage
 * counts from computeTeamPerformance.
 *
 * Null/zero/coverage semantics (required by the integration spec):
 *  - `null` (no complete-coverage game for the metric) renders as "—"; `0` is
 *    a verified zero and renders as "0".
 *  - Team rates divide by complete-coverage TEAM GAMES for that metric, not
 *    player appearances.
 *  - Coverage is "N of M games"; a metric whose covered games < eligible games
 *    is labelled partial.
 */
import type { StatDisplayMode } from "@/lib/league/statDisplay";
import {
  buildTeamDemoPerfCards,
  fmtDemo,
  fmtDemoAvg,
} from "@/lib/league/statDisplay";
import type { TeamPerformanceStats, TeamLeader } from "@/lib/league/teamStats";
import { playerDisplayName } from "@/lib/league/publicStats";
import { Hammer } from "lucide-react";
import type { SnapshotIndexes } from "@/lib/supabase/publicSnapshotTypes";

export interface TeamLeaderRowProps {
  label: string;
  icon: React.ElementType;
  leaders: TeamLeader[];
  pick: (l: TeamLeader) => string;
  mode: StatDisplayMode;
  /** Extra eligibility filter (e.g. verified-sample games for demolition
   * leaders); defaults to gamesPlayed > 0 (or all in totals mode). */
  eligible?: (l: TeamLeader) => boolean;
  /** When provided, the leading player's name is shown beside the value. */
  nameFor?: (l: TeamLeader) => string;
  indexes: SnapshotIndexes;
}

export function TeamLeaderRow({
  label,
  icon: Icon,
  leaders,
  pick,
  mode,
  eligible,
  nameFor,
  indexes,
}: TeamLeaderRowProps) {
  const top = [...leaders]
    .filter((l) =>
      eligible ? eligible(l) : l.gamesPlayed > 0 || mode === "totals",
    )
    .sort((a, b) => {
      const av = Number(pick(a).replace(/[^0-9.-]/g, ""));
      const bv = Number(pick(b).replace(/[^0-9.-]/g, ""));
      return bv - av;
    })[0];
  return (
    <li className="flex items-center justify-between rounded-md px-1 py-0.5">
      <span className="inline-flex items-center gap-1.5 text-muted">
        <Icon className="h-3.5 w-3.5" /> {label}
      </span>
      {top && (
        <span className="inline-flex items-baseline gap-1.5 text-right">
          {nameFor && (
            <span className="max-w-[7rem] truncate text-xs font-medium text-secondary">
              {nameFor(top)}
            </span>
          )}
          <span className="font-semibold text-foreground">{pick(top)}</span>
        </span>
      )}
    </li>
  );
}

/**
 * A demolition leader row. Eligible only on verified-sample games (per-metric),
 * so the leading player is identified by their own verified demolition data.
 * `0` is a real verified zero (0); `null` (no verified sample) renders as "—".
 */
export function TeamDemoLeaderRow({
  leaders,
  mode,
  indexes,
  icon: Icon = Hammer,
}: {
  leaders: TeamLeader[];
  mode: StatDisplayMode;
  indexes: SnapshotIndexes;
  icon?: React.ElementType;
}) {
  return (
    <TeamLeaderRow
      label="Demos"
      icon={Icon}
      leaders={leaders}
      mode={mode}
      eligible={(l) => l.demosGamesWithVerified > 0}
      nameFor={(l) => playerDisplayName(l.playerId, indexes)}
      indexes={indexes}
      pick={(l) =>
        mode === "perGame"
          ? fmtDemoAvg(l.avgDemosInflicted)
          : fmtDemo(l.demolitionsInflicted)
      }
    />
  );
}

/**
 * Two demolition cards + coverage labels for the team performance section.
 * `0` is a verified zero; `null` (no complete-coverage game) renders as "—".
 * Coverage uses complete-coverage TEAM GAMES for that metric; a metric whose
 * covered games < eligible games is labelled partial.
 */
export function TeamDemoCards({
  perf,
  mode,
}: {
  perf: TeamPerformanceStats;
  mode: StatDisplayMode;
}) {
  const res = buildTeamDemoPerfCards(
    {
      demolitionsInflicted: perf.demolitionsInflicted,
      demolitionsTaken: perf.demolitionsTaken,
      avgDemosInflicted: perf.avgDemosInflicted,
      avgDemosTaken: perf.avgDemosTaken,
      demosInflictedCoveredGames: perf.demosInflictedCoveredGames,
      demosTakenCoveredGames: perf.demosTakenCoveredGames,
      demosEligibleTeamGames: perf.demosEligibleTeamGames,
    },
    mode,
  );
  const infPartial =
    perf.demosEligibleTeamGames > 0 &&
    perf.demosInflictedCoveredGames < perf.demosEligibleTeamGames;
  const takenPartial =
    perf.demosEligibleTeamGames > 0 &&
    perf.demosTakenCoveredGames < perf.demosEligibleTeamGames;
  return (
    <div className="mt-3 border-t border-border/60 pt-3">
      <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-muted">
        Demolitions
      </p>
      <div className="grid grid-cols-2 gap-2">
        {res.cards.map((c) => (
          <div
            key={c.key}
            className="rounded-md border border-border/60 bg-card-2 px-3 py-2"
          >
            <p className="text-[10px] uppercase tracking-wide text-muted">
              {c.label}
            </p>
            <p className="text-display text-lg font-bold tnum text-foreground">
              {c.value}
            </p>
          </div>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] text-muted">
        <span
          title="Coverage: games with complete participant demolition data for the metric"
          className={infPartial ? "text-warning" : undefined}
        >
          Demos: {res.inflictedCoverage}
          {infPartial ? " · partial" : ""}
        </span>
        <span
          title="Coverage: games with complete participant demolition data for the metric"
          className={takenPartial ? "text-warning" : undefined}
        >
          Taken: {res.takenCoverage}
          {takenPartial ? " · partial" : ""}
        </span>
      </div>
    </div>
  );
}
