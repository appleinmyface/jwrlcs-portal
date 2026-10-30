/**
 * MatchDetailsScoreboard — per-game scoreboard + game-tab content for the
 * completed/in-progress match-detail views.
 *
 * Pure presentation over the resolved match games. Reused by MatchDetails so
 * the page stays focused. No network requests.
 */
import { Link } from "react-router-dom";
import { Clock, Trophy } from "lucide-react";
import TeamLogo from "@/components/common/TeamLogo";
import {
  teamNameForSeasonTeam,
  teamAbbrevForSeasonTeam,
  teamLogoForSeasonTeam,
  teamColorForSeasonTeam,
  playerDisplayName,
  playerSlug,
  fmtNum,
  fmtPct,
  shootingPercentage,
  type MatchGameStatRow,
  type ResolvedMatchGame,
} from "@/lib/league/publicStats";
import type { SnapshotIndexes } from "@/lib/supabase/publicSnapshotTypes";
import { computeSeriesSummary } from "@/lib/league/seriesSummary";
import { cn } from "@/lib/utils";

export function fmtDemo(v: number | null): string {
  if (v == null) return "—";
  return String(v);
}

export function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function SeriesScoreboardTable({
  title,
  rows,
  indexes,
  isWinner,
}: {
  title: string;
  rows: MatchGameStatRow[];
  indexes: SnapshotIndexes;
  isWinner: boolean;
}) {
  // Team-total row. Core stats are simple sums. DEM/TAKEN team totals use the
  // complete-coverage rule: the team total for a metric is the sum of per-game
  // complete-coverage totals only when every one of that game's participant
  // stat rows has a non-null value for it; otherwise the metric stays null (—)
  // and any known value is a partial. Because the rows passed here are already
  // per-player series aggregates, "complete coverage" means every player row
  // on this team carries a non-null value for that metric.
  const playerInf = rows
    .map((r) => r.demolitionsInflicted)
    .filter((v): v is number => v != null);
  const playerTaken = rows
    .map((r) => r.demolitionsTaken)
    .filter((v): v is number => v != null);
  const infComplete = rows.length > 0 && playerInf.length === rows.length;
  const takenComplete = rows.length > 0 && playerTaken.length === rows.length;
  const knownInf = playerInf.reduce((a, b) => a + b, 0);
  const knownTaken = playerTaken.reduce((a, b) => a + b, 0);
  const totals: MatchGameStatRow = {
    playerId: "",
    seasonTeamId: null,
    score: rows.reduce((s, r) => s + r.score, 0),
    goals: rows.reduce((s, r) => s + r.goals, 0),
    assists: rows.reduce((s, r) => s + r.assists, 0),
    saves: rows.reduce((s, r) => s + r.saves, 0),
    shots: rows.reduce((s, r) => s + r.shots, 0),
    isMvp: false,
    demolitionsInflicted: infComplete ? knownInf : null,
    demolitionsTaken: takenComplete ? knownTaken : null,
  };
  // Partial-coverage labels for the team-total DEM/TAKEN cells.
  const infTitle =
    !infComplete && playerInf.length > 0
      ? `${knownInf} known · partial coverage (${playerInf.length}/${rows.length} players)`
      : undefined;
  const takenTitle =
    !takenComplete && playerTaken.length > 0
      ? `${knownTaken} known · partial coverage (${playerTaken.length}/${rows.length} players)`
      : undefined;

  return (
    <div
      className={cn(
        "rounded-lg border bg-card-grad card-edge",
        isWinner ? "border-success/30" : "border-border",
      )}
    >
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-2.5">
        <h4 className="text-display text-sm font-bold text-foreground">
          {title}
        </h4>
        {isWinner && (
          <span className="inline-flex items-center gap-1 rounded-full border border-success/30 bg-success/15 px-2 py-0.5 text-[10px] font-bold uppercase text-success">
            <Trophy className="h-3 w-3" /> Win
          </span>
        )}
      </div>
      {rows.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-muted">
          No statistics recorded.
        </p>
      ) : (
        <div className="scroll-x">
          <table className="w-full min-w-[520px] text-sm">
            <thead className="bg-card-2 text-left text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="px-3 py-2 font-semibold">Player</th>
                <th className="px-3 py-2 text-right font-semibold">Score</th>
                <th className="px-3 py-2 text-right font-semibold">G</th>
                <th className="px-3 py-2 text-right font-semibold">A</th>
                <th className="px-3 py-2 text-right font-semibold">Sv</th>
                <th className="px-3 py-2 text-right font-semibold">Sh</th>
                <th
                  className="px-3 py-2 text-right font-semibold"
                  title="Demolitions inflicted"
                >
                  DEM
                </th>
                <th
                  className="px-3 py-2 text-right font-semibold"
                  title="Demolitions taken"
                >
                  TAKEN
                </th>
                <th className="px-3 py-2 text-right font-semibold">Shot %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {rows.map((r) => {
                const pslug = playerSlug(r.playerId, indexes);
                return (
                  <tr key={r.playerId} className="hover:bg-muted/20">
                    <td className="whitespace-nowrap px-3 py-2 font-medium text-foreground">
                      {pslug ? (
                        <Link
                          to={`/players/${pslug}`}
                          className="hover:text-primary"
                        >
                          {playerDisplayName(r.playerId, indexes)}
                        </Link>
                      ) : (
                        playerDisplayName(r.playerId, indexes)
                      )}
                      {r.isMvp && (
                        <span className="ml-1.5 text-[10px] font-bold text-gold">
                          MVP
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right tnum text-secondary">
                      {fmtNum(r.score)}
                    </td>
                    <td className="px-3 py-2 text-right tnum text-secondary">
                      {r.goals}
                    </td>
                    <td className="px-3 py-2 text-right tnum text-secondary">
                      {r.assists}
                    </td>
                    <td className="px-3 py-2 text-right tnum text-secondary">
                      {r.saves}
                    </td>
                    <td className="px-3 py-2 text-right tnum text-secondary">
                      {r.shots}
                    </td>
                    <td className="px-3 py-2 text-right tnum text-secondary">
                      {fmtDemo(r.demolitionsInflicted)}
                    </td>
                    <td className="px-3 py-2 text-right tnum text-secondary">
                      {fmtDemo(r.demolitionsTaken)}
                    </td>
                    <td className="px-3 py-2 text-right tnum text-secondary">
                      {fmtPct(shootingPercentage(r.goals, r.shots))}
                    </td>
                  </tr>
                );
              })}
              <tr className="border-t-2 border-border bg-card-2/50 font-semibold">
                <td className="whitespace-nowrap px-3 py-2.5 text-foreground">
                  Team Total
                </td>
                <td className="px-3 py-2.5 text-right tnum text-foreground">
                  {fmtNum(totals.score)}
                </td>
                <td className="px-3 py-2.5 text-right tnum text-foreground">
                  {totals.goals}
                </td>
                <td className="px-3 py-2.5 text-right tnum text-foreground">
                  {totals.assists}
                </td>
                <td className="px-3 py-2.5 text-right tnum text-foreground">
                  {totals.saves}
                </td>
                <td className="px-3 py-2.5 text-right tnum text-foreground">
                  {totals.shots}
                </td>
                <td
                  className="px-3 py-2.5 text-right tnum text-foreground"
                  title={infTitle}
                >
                  {fmtDemo(totals.demolitionsInflicted)}
                </td>
                <td
                  className="px-3 py-2.5 text-right tnum text-foreground"
                  title={takenTitle}
                >
                  {fmtDemo(totals.demolitionsTaken)}
                </td>
                <td className="px-3 py-2.5 text-right tnum text-foreground">
                  {fmtPct(shootingPercentage(totals.goals, totals.shots))}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function GameTabContent({
  game,
  indexes,
}: {
  game: ResolvedMatchGame;
  indexes: SnapshotIndexes;
}) {
  const blueName = teamNameForSeasonTeam(game.blueSeasonTeamId, indexes);
  const orangeName = teamNameForSeasonTeam(game.orangeSeasonTeamId, indexes);
  const blueWon = game.winnerSeasonTeamId === game.blueSeasonTeamId;
  const orangeWon = game.winnerSeasonTeamId === game.orangeSeasonTeamId;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-center gap-4 rounded-lg border border-border bg-card-2 px-4 py-3">
        <div className="flex items-center gap-2">
          <TeamLogo
            name={blueName}
            abbreviation={teamAbbrevForSeasonTeam(
              game.blueSeasonTeamId,
              indexes,
            )}
            logoUrl={teamLogoForSeasonTeam(game.blueSeasonTeamId, indexes)}
            color={teamColorForSeasonTeam(game.blueSeasonTeamId, indexes)}
            size="sm"
          />
          <span className="text-sm font-semibold text-cyan-bright">
            {teamAbbrevForSeasonTeam(game.blueSeasonTeamId, indexes)}
          </span>
        </div>
        <span className="text-display text-2xl font-bold tnum text-foreground">
          {game.blueScore ?? 0} <span className="text-muted">–</span>{" "}
          {game.orangeScore ?? 0}
        </span>
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-warning">
            {teamAbbrevForSeasonTeam(game.orangeSeasonTeamId, indexes)}
          </span>
          <TeamLogo
            name={orangeName}
            abbreviation={teamAbbrevForSeasonTeam(
              game.orangeSeasonTeamId,
              indexes,
            )}
            logoUrl={teamLogoForSeasonTeam(game.orangeSeasonTeamId, indexes)}
            color={teamColorForSeasonTeam(game.orangeSeasonTeamId, indexes)}
            size="sm"
          />
        </div>
      </div>

      <div className="flex flex-wrap justify-center gap-2">
        {game.overtime && (
          <span className="inline-flex items-center gap-1 rounded-full border border-warning/30 bg-warning/10 px-2.5 py-0.5 text-[11px] font-bold uppercase text-warning">
            <Clock className="h-3 w-3" /> Overtime
          </span>
        )}
        {game.durationSeconds != null && (
          <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/30 px-2.5 py-0.5 text-[11px] font-medium text-muted">
            <Clock className="h-3 w-3" /> {formatDuration(game.durationSeconds)}
          </span>
        )}
        {game.playedAt && (
          <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/30 px-2.5 py-0.5 text-[11px] font-medium text-muted">
            {new Date(game.playedAt).toLocaleDateString()}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <SeriesScoreboardTable
          title={`${blueName} (Blue)`}
          rows={game.blueStats}
          indexes={indexes}
          isWinner={blueWon}
        />
        <SeriesScoreboardTable
          title={`${orangeName} (Orange)`}
          rows={game.orangeStats}
          indexes={indexes}
          isWinner={orangeWon}
        />
      </div>
    </div>
  );
}

/**
 * Aggregate per-player series totals across all games for the recap tab.
 * Delegates to the authoritative `computeSeriesSummary` selector so the
 * scoreboard tables, the MatchSeriesRecap comparison, and the Series MVP/SVP
 * awards all share one source of truth. This fixes the prior bug where
 * demolitions were never accumulated across games (only Game 1's value
 * survived): the selector folds every game's verified DEM/TAKEN into the
 * per-player series total with correct null/zero/coverage semantics.
 *
 * Returns MatchGameStatRow[] for each team, sorted by score desc.
 */
export function aggregateSeriesTotals(
  games: ResolvedMatchGame[],
  homeId: string,
  awayId: string,
): { home: MatchGameStatRow[]; away: MatchGameStatRow[] } {
  const summary = computeSeriesSummary({
    games,
    homeSeasonTeamId: homeId,
    awaySeasonTeamId: awayId,
  });
  const toRows = (teamId: string): MatchGameStatRow[] =>
    summary.players
      .filter((p) => p.seasonTeamId === teamId)
      .map((p) => ({
        playerId: p.playerId,
        seasonTeamId: p.seasonTeamId,
        score: p.score,
        goals: p.goals,
        assists: p.assists,
        saves: p.saves,
        shots: p.shots,
        isMvp: p.isMvp,
        demolitionsInflicted: p.demolitionsInflicted,
        demolitionsTaken: p.demolitionsTaken,
      }))
      .sort(
        (a, b) => b.score - a.score || a.playerId.localeCompare(b.playerId),
      );
  return { home: toRows(homeId), away: toRows(awayId) };
}
