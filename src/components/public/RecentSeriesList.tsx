/**
 * RecentSeriesList — expandable accordion of a player's recent series.
 *
 * Groups records by stable match_id (not per-game). Each collapsed row shows
 * opponent, W/L, series score, date, games played, and a compact performance
 * summary following the selected display mode. Expanding reveals every game
 * in chronological game-number order with a "View Full Series" link to the
 * existing Match Details route.
 *
 * On mobile only one series may remain open at a time; desktop supports
 * multiple. Accessible: aria-expanded, button semantics, keyboard support,
 * rotating chevron.
 */
import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  teamNameForSeasonTeam,
  teamAbbrevForSeasonTeam,
  teamLogoForSeasonTeam,
  teamColorForSeasonTeam,
  fmtPct,
  fmtNum,
  type PlayerRecentSeries,
  type PlayerRecentGame,
} from "@/lib/league/publicStats";
import { buildSeriesPerfSummary, fmtDemo } from "@/lib/league/statDisplay";
import type { StatDisplayMode } from "@/lib/league/statDisplay";
import { TeamLogoMark } from "@/components/public/TeamLogoMark";
import type { SnapshotIndexes } from "@/lib/supabase/publicSnapshotTypes";

export interface RecentSeriesListProps {
  series: PlayerRecentSeries[];
  gamesByMatch: Map<string, PlayerRecentGame[]>;
  indexes: SnapshotIndexes;
  mode: StatDisplayMode;
  /** Limit initial display; "View All Series" expands. */
  initialLimit?: number;
}

export function RecentSeriesList({
  series,
  gamesByMatch,
  indexes,
  mode,
  initialLimit = 5,
}: RecentSeriesListProps) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);

  const visible = showAll ? series : series.slice(0, initialLimit);
  const hasMore = series.length > initialLimit;

  if (series.length === 0) {
    return (
      <p className="px-4 py-6 text-center text-sm text-muted">
        No series played yet.
      </p>
    );
  }

  return (
    <div className="divide-y divide-border/50">
      {visible.map((s) => {
        const oppName = teamNameForSeasonTeam(s.opponentSeasonTeamId, indexes);
        const games = gamesByMatch.get(s.matchId) ?? [];
        const isOpen = openId === s.matchId;
        return (
          <RecentSeriesRow
            key={s.matchId}
            series={s}
            games={games}
            oppName={oppName}
            indexes={indexes}
            mode={mode}
            isOpen={isOpen}
            onToggle={() => setOpenId(isOpen ? null : s.matchId)}
          />
        );
      })}
      {hasMore && !showAll && (
        <div className="px-4 py-3">
          <button
            type="button"
            onClick={() => setShowAll(true)}
            className="touch-target w-full rounded-md border border-border bg-card-2 px-3 py-2 text-xs font-semibold text-secondary transition-colors hover:border-primary/40 hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            View All Series ({series.length})
          </button>
        </div>
      )}
    </div>
  );
}

/* ── collapsed row + expanded panel ── */

function RecentSeriesRow({
  series,
  games,
  oppName,
  indexes,
  mode,
  isOpen,
  onToggle,
}: {
  series: PlayerRecentSeries;
  games: PlayerRecentGame[];
  oppName: string;
  indexes: SnapshotIndexes;
  mode: StatDisplayMode;
  isOpen: boolean;
  onToggle: () => void;
}) {
  const summary = buildSeriesPerfSummary(
    {
      score: series.seriesScore_total,
      goals: series.goals,
      assists: series.assists,
      saves: series.saves,
      shots: series.shots,
      gamesPlayed: series.gamesPlayedByPlayer,
    },
    mode,
  );
  const dateStr = series.completedAt
    ? new Date(series.completedAt).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "—";

  return (
    <div>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        aria-controls={`series-panel-${series.matchId}`}
        className="touch-target flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <TeamLogoMark
          seasonTeamId={series.opponentSeasonTeamId}
          indexes={indexes}
          decorative
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate text-sm font-semibold text-foreground">
              vs {oppName}
            </span>
            <span
              className={cn(
                "inline-flex h-5 min-w-5 items-center justify-center rounded px-1 text-[10px] font-bold",
                series.result === "W"
                  ? "bg-success/20 text-success"
                  : series.result === "L" ? "bg-destructive/20 text-destructive" : "bg-card-2 text-muted",
              )}
            >
              {series.result ?? "Result unavailable"}
            </span>
          </div>
          <p className="mt-0.5 truncate text-xs text-muted">
            {series.seriesScore.team != null && series.seriesScore.opp != null && `${series.seriesScore.team}–${series.seriesScore.opp} · `}{dateStr} ·{" "}
            {series.gamesPlayedByPlayer} game
            {series.gamesPlayedByPlayer === 1 ? "" : "s"}
          </p>
        </div>
        <div className="hidden min-w-0 max-w-[55%] flex-1 truncate text-right text-[11px] text-secondary sm:block">
          {summary}
        </div>
        <ChevronDown
          className={cn(
            "h-4 w-4 shrink-0 text-muted transition-transform",
            isOpen && "rotate-180",
          )}
          aria-hidden="true"
        />
      </button>

      {/* mobile summary line */}
      <p className="truncate px-4 pb-2 text-[11px] text-secondary sm:hidden">
        {summary}
      </p>

      {isOpen && (
        <RecentSeriesExpanded
          series={series}
          games={games}
          oppName={oppName}
          indexes={indexes}
        />
      )}
    </div>
  );
}

function RecentSeriesExpanded({
  series,
  games,
  oppName,
  indexes,
}: {
  series: PlayerRecentSeries;
  games: PlayerRecentGame[];
  oppName: string;
  indexes: SnapshotIndexes;
}) {
  const sortedGames = [...games].sort((a, b) => a.gameNumber - b.gameNumber);
  return (
    <div
      id={`series-panel-${series.matchId}`}
      className="border-t border-border/50 bg-card-2/40 px-4 py-3"
    >
      <div className="scroll-x overflow-x-auto">
        <table className="w-full min-w-[720px] text-xs">
          <thead className="text-left text-[10px] uppercase tracking-wide text-muted">
            <tr>
              <th className="px-2 py-1.5 font-semibold">Game</th>
              <th className="px-2 py-1.5 font-semibold">Side</th>
              <th className="px-2 py-1.5 text-right font-semibold">Score</th>
              <th className="px-2 py-1.5 text-right font-semibold">G</th>
              <th className="px-2 py-1.5 text-right font-semibold">A</th>
              <th className="px-2 py-1.5 text-right font-semibold">Sv</th>
              <th className="px-2 py-1.5 text-right font-semibold">Sh</th>
              <th
                className="px-2 py-1.5 text-right font-semibold"
                title="Demolitions inflicted"
              >
                DEM
              </th>
              <th
                className="px-2 py-1.5 text-right font-semibold"
                title="Demolitions taken"
              >
                TAKEN
              </th>
              <th className="px-2 py-1.5 text-right font-semibold">Shot%</th>
              <th className="px-2 py-1.5 text-center font-semibold">MVP</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/40">
            {sortedGames.map((g) => {
              const blueName = teamNameForSeasonTeam(
                g.side === "blue" ? g.teamSeasonTeamId : g.opponentSeasonTeamId,
                indexes,
              );
              const orangeName = teamNameForSeasonTeam(
                g.side === "orange"
                  ? g.teamSeasonTeamId
                  : g.opponentSeasonTeamId,
                indexes,
              );
              return (
                <tr key={g.gameId}>
                  <td className="px-2 py-1.5 text-muted">#{g.gameNumber}</td>
                  <td className="px-2 py-1.5">
                    <span
                      className={cn(
                        "rounded px-1.5 py-0.5 text-[10px] font-bold uppercase",
                        g.side === "blue"
                          ? "bg-primary-2/20 text-cyan-bright"
                          : "bg-warning/20 text-warning",
                      )}
                    >
                      {g.side ?? "—"}
                    </span>
                  </td>
                  <td className="px-2 py-1.5 text-right tnum text-secondary">
                    {g.teamScore ?? "–"}–{g.opponentScore ?? "–"}
                  </td>
                  <td className="px-2 py-1.5 text-right tnum text-secondary">
                    {g.goals}
                  </td>
                  <td className="px-2 py-1.5 text-right tnum text-secondary">
                    {g.assists}
                  </td>
                  <td className="px-2 py-1.5 text-right tnum text-secondary">
                    {g.saves}
                  </td>
                  <td className="px-2 py-1.5 text-right tnum text-secondary">
                    {g.shots}
                  </td>
                  <td
                    className="px-2 py-1.5 text-right tnum text-secondary"
                    title="Demolitions inflicted"
                  >
                    {fmtDemo(g.demolitionsInflicted)}
                  </td>
                  <td
                    className="px-2 py-1.5 text-right tnum text-secondary"
                    title="Demolitions taken"
                  >
                    {fmtDemo(g.demolitionsTaken)}
                  </td>
                  <td className="px-2 py-1.5 text-right tnum text-secondary">
                    {fmtPct(g.shootingPercentage)}
                  </td>
                  <td className="px-2 py-1.5 text-center">
                    {g.isMvp ? (
                      <span className="text-gold">★</span>
                    ) : (
                      <span className="text-transparent">·</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] text-muted">
          Blue: {teamNameForSeasonTeam(games[0]?.teamSeasonTeamId, indexes)} ·
          Orange: {oppName}
        </p>
        <Link
          to={`/matches/${series.matchId}`}
          className="touch-target inline-flex items-center gap-1.5 rounded-md border border-primary/40 bg-primary/10 px-3 py-2 text-xs font-semibold text-primary transition-colors hover:bg-primary/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          View Full Series
          <ExternalLink className="h-3 w-3" />
        </Link>
      </div>
    </div>
  );
}

export { RecentSeriesRow, RecentSeriesExpanded };
