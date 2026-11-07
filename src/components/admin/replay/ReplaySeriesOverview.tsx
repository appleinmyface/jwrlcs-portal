/**
 * ReplaySeriesOverview — Section 1: compact series summary + game-results table.
 *
 * Shows the scheduled match, best-of, file/game counts, mapped series score,
 * and team/player/warning progress. The game-results table renders the
 * AUTHORITATIVE ordered mixed series (replay + manual games), not just the
 * parser response — a CSV-only series has zero replay games, so the table
 * would otherwise be empty. The series score is derived by stable
 * season_team_id (teams may switch colors between games) over the mixed
 * series, so a CSV-only series with six manual games shows its real score
 * (e.g. NBD Esports 2–4 Eternity) instead of 0–0.
 */
import { CheckCircle2, AlertTriangle } from "lucide-react";
import type { ParseSeriesResponse, ReplayGame } from "@/lib/replay/types";
import type { SeasonTeamOption } from "@/lib/supabase/schedule";
import {
  computeMixedSeriesScore,
  isWholeNonnegative,
  type SeriesGame,
} from "@/lib/replay/mixedSeries";
import {
  computeSeriesScore,
  countMappedIdentities,
  countOverrides,
  countWarningGroups,
  type GameReviewState,
} from "./reviewHelpers";

export interface ReplaySeriesOverviewProps {
  response: ParseSeriesResponse;
  games: ReplayGame[];
  gameStates: Record<number, GameReviewState>;
  bestOf: number;
  fileCount: number;
  home: SeasonTeamOption | undefined;
  away: SeasonTeamOption | undefined;
  homeName: string;
  awayName: string;
  matchCode: string;
  seriesWarnings: { acknowledged: boolean }[];
  /** Ordered mixed series (replay + manual games). Single source of truth. */
  series?: SeriesGame[];
}

export function ReplaySeriesOverview({
  response,
  games,
  gameStates,
  bestOf,
  fileCount,
  home,
  away,
  homeName,
  awayName,
  matchCode,
  seriesWarnings,
  series,
}: ReplaySeriesOverviewProps) {
  const homeId = home?.id ?? null;
  const awayId = away?.id ?? null;

  // Series score over the AUTHORITATIVE mixed series when present; fall back
  // to the parser-response score for a replay-only series.
  const score =
    series && series.length > 0
      ? computeMixedSeriesScore(series, gameStates, homeId, awayId)
      : computeSeriesScore(games, gameStates, homeId, awayId);

  // Series-aware counts. A CSV-only series has zero replay games; a replay
  // series may have added manual games. The mixed series is authoritative.
  const replayCount =
    series?.filter((s) => s.kind === "replay").length ?? games.length;
  const manualCount = series?.filter((s) => s.kind === "manual").length ?? 0;
  const totalCount = series?.length ?? games.length;
  const playerStatRows = series
    ? series.reduce(
        (n, sg) =>
          sg.kind === "manual" ? n + sg.manual.players.length : n + 6,
        0,
      )
    : games.length * 6;

  // Replay-only progress: hidden when no replay games exist (CSV-only series)
  // so the overview shows actionable manual-game status instead.
  const hasReplayGames = replayCount > 0;
  const teamMapped = games.filter((g) => {
    const st = gameStates[g.game_number];
    return (
      st &&
      st.blueSeasonTeamId &&
      st.orangeSeasonTeamId &&
      st.blueSeasonTeamId !== st.orangeSeasonTeamId
    );
  }).length;
  const playerMapping = countMappedIdentities(games, gameStates);
  const playerMapped = playerMapping.mapped;
  const totalPlayers = playerMapping.total;
  const overrides = countOverrides(games, gameStates);
  const warningGroups = countWarningGroups(
    response,
    gameStates,
    seriesWarnings,
  );
  const unackedWarnings = warningGroups.unacknowledged;

  // Manual-game readiness across the mixed series.
  const manualGames = series?.filter((s) => s.kind === "manual") ?? [];
  const manualComplete = manualGames.filter((sg) => {
    if (sg.kind !== "manual") return false;
    return (
      isWholeNonnegative(sg.manual.blue_score) &&
      isWholeNonnegative(sg.manual.orange_score) &&
      sg.manual.blue_score !== sg.manual.orange_score &&
      sg.manual.players.every(
        (p) =>
          p.player_id &&
          isWholeNonnegative(p.score) &&
          isWholeNonnegative(p.goals) &&
          isWholeNonnegative(p.assists) &&
          isWholeNonnegative(p.saves) &&
          isWholeNonnegative(p.shots),
      )
    );
  }).length;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        <div className="rounded-lg border border-border bg-card-grad card-edge p-4 lg:col-span-2">
          <h3 className="text-display text-sm font-bold text-foreground">
            Series Overview
          </h3>
          <p className="mt-0.5 text-xs text-muted">
            {matchCode} · Best-of-{bestOf} · {totalCount} game
            {totalCount === 1 ? "" : "s"}: {manualCount} manual
            {manualCount === 1 ? "" : ""}, {replayCount} replay
            {replayCount === 1 ? "" : "s"}
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Metric label="Replay files" value={fileCount} />
            <Metric label="Manual games" value={manualCount} />
            <Metric label="Replay games" value={replayCount} />
            <Metric
              label="Player stat rows"
              value={playerStatRows}
              tone="gold"
            />
          </div>
        </div>

        <div className="rounded-lg border border-border bg-card-2 p-4">
          <p className="text-[10px] uppercase tracking-wide text-muted">
            Mapped series score
          </p>
          <div className="mt-1 flex items-center justify-between">
            <span className="truncate text-sm text-secondary">{homeName}</span>
            <span className="text-display text-2xl font-bold text-foreground">
              {score.home} – {score.away}
            </span>
            <span className="truncate text-sm text-secondary">{awayName}</span>
          </div>
        </div>
      </div>

      {/* Progress row */}
      {hasReplayGames ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <ProgressCard
            label="Team mapping"
            done={teamMapped}
            total={games.length}
          />
          <ProgressCard
            label="Player mapping"
            done={playerMapped}
            total={totalPlayers}
          />
          <ProgressCard
            label="Warnings acknowledged"
            done={warningGroups.acknowledged}
            total={warningGroups.total}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <ProgressCard
            label="Manual games complete"
            done={manualComplete}
            total={manualCount}
          />
          <ProgressCard
            label="Replay-only mapping"
            done={0}
            total={0}
            notApplicable
          />
          <ProgressCard
            label="Warnings acknowledged"
            done={warningGroups.acknowledged}
            total={warningGroups.total}
          />
        </div>
      )}

      {/* Game results table — the authoritative mixed series */}
      <div className="overflow-x-auto rounded-lg border border-border bg-card-2">
        <table className="w-full min-w-[640px] border-collapse text-sm">
          <thead>
            <tr className="border-b border-border text-left text-[11px] uppercase tracking-wide text-muted">
              <th className="px-3 py-2 font-semibold">Game</th>
              <th className="px-3 py-2 font-semibold">Blue</th>
              <th className="px-3 py-2 text-center font-semibold">Score</th>
              <th className="px-3 py-2 font-semibold">Orange</th>
              <th className="px-3 py-2 font-semibold">Winner</th>
              <th className="px-3 py-2 font-semibold">Status</th>
            </tr>
          </thead>
          <tbody>
            {(series ?? []).map((sg, i) => {
              const displayNumber = i + 1;
              if (sg.kind === "replay") {
                const g = sg.replay;
                const st = gameStates[g.game_number];
                const blueTeam = st?.blueSeasonTeamId
                  ? teamName(st.blueSeasonTeamId, home, away)
                  : "TBD";
                const orangeTeam = st?.orangeSeasonTeamId
                  ? teamName(st.orangeSeasonTeamId, home, away)
                  : "TBD";
                const winnerColor = g.winner_color;
                const winnerName =
                  winnerColor && st
                    ? winnerColor === "blue"
                      ? blueTeam
                      : orangeTeam
                    : "—";
                const needsMapping =
                  !st ||
                  !st.blueSeasonTeamId ||
                  !st.orangeSeasonTeamId ||
                  st.blueSeasonTeamId === st.orangeSeasonTeamId;
                return (
                  <tr
                    key={sg.stableId}
                    className="border-b border-border/60 last:border-0"
                  >
                    <td className="px-3 py-2 font-mono text-xs text-muted">
                      {displayNumber}
                    </td>
                    <td className="px-3 py-2 text-foreground">{blueTeam}</td>
                    <td className="px-3 py-2 text-center font-semibold text-foreground">
                      {g.final_score.blue}–{g.final_score.orange}
                    </td>
                    <td className="px-3 py-2 text-foreground">{orangeTeam}</td>
                    <td className="px-3 py-2 capitalize text-secondary">
                      {winnerName}
                    </td>
                    <td className="px-3 py-2">
                      {needsMapping ? (
                        <Badge tone="warning">Needs mapping</Badge>
                      ) : (
                        <Badge tone="success">Complete</Badge>
                      )}
                    </td>
                  </tr>
                );
              }
              // Manual game.
              const m = sg.manual;
              const blueTeam = m.blue_season_team_id
                ? teamName(m.blue_season_team_id, home, away)
                : "TBD";
              const orangeTeam = m.orange_season_team_id
                ? teamName(m.orange_season_team_id, home, away)
                : "TBD";
              const scoreLabel =
                isWholeNonnegative(m.blue_score) &&
                isWholeNonnegative(m.orange_score)
                  ? `${m.blue_score}–${m.orange_score}`
                  : "Incomplete";
              const blueWins =
                isWholeNonnegative(m.blue_score) &&
                isWholeNonnegative(m.orange_score) &&
                m.blue_score > m.orange_score;
              const orangeWins =
                isWholeNonnegative(m.blue_score) &&
                isWholeNonnegative(m.orange_score) &&
                m.orange_score > m.blue_score;
              const winnerName = blueWins
                ? blueTeam
                : orangeWins
                  ? orangeTeam
                  : "—";
              const complete =
                isWholeNonnegative(m.blue_score) &&
                isWholeNonnegative(m.orange_score) &&
                m.blue_score !== m.orange_score &&
                m.players.length === 6 &&
                m.players.every(
                  (p) =>
                    p.player_id &&
                    isWholeNonnegative(p.score) &&
                    isWholeNonnegative(p.goals) &&
                    isWholeNonnegative(p.assists) &&
                    isWholeNonnegative(p.saves) &&
                    isWholeNonnegative(p.shots),
                );
              return (
                <tr
                  key={sg.stableId}
                  className="border-b border-border/60 last:border-0"
                >
                  <td className="px-3 py-2 font-mono text-xs text-muted">
                    {displayNumber}
                  </td>
                  <td className="px-3 py-2 text-foreground">{blueTeam}</td>
                  <td className="px-3 py-2 text-center font-semibold text-foreground">
                    {scoreLabel}
                  </td>
                  <td className="px-3 py-2 text-foreground">{orangeTeam}</td>
                  <td className="px-3 py-2 capitalize text-secondary">
                    {winnerName}
                  </td>
                  <td className="px-3 py-2">
                    {complete ? (
                      <Badge tone="success">Complete</Badge>
                    ) : (
                      <Badge tone="warning">Needs review</Badge>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function teamName(
  id: string,
  home: SeasonTeamOption | undefined,
  away: SeasonTeamOption | undefined,
): string {
  if (home?.id === id) return home.team.name;
  if (away?.id === id) return away.team.name;
  return "TBD";
}

function Metric({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone?: "success" | "warning" | "gold";
}) {
  const color =
    tone === "success"
      ? "text-success"
      : tone === "warning"
        ? "text-warning"
        : tone === "gold"
          ? "text-gold"
          : "text-foreground";
  return (
    <div className="rounded-md border border-border bg-card-2 px-2 py-1.5">
      <p className="text-[10px] uppercase tracking-wide text-muted">{label}</p>
      <p className={`text-display text-lg font-bold ${color}`}>{value}</p>
    </div>
  );
}

function ProgressCard({
  label,
  done,
  total,
  notApplicable,
}: {
  label: string;
  done: number;
  total: number;
  notApplicable?: boolean;
}) {
  if (notApplicable) {
    return (
      <div className="rounded-lg border border-dashed border-border bg-card-2/60 p-3 opacity-70">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold text-secondary">{label}</p>
          <span className="text-[10px] font-bold uppercase tracking-wide text-muted">
            N/A
          </span>
        </div>
        <p className="mt-1 text-[11px] text-muted">
          Not applicable — no replay games.
        </p>
      </div>
    );
  }
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  const complete = done >= total && total > 0;
  return (
    <div className="rounded-lg border border-border bg-card-2 p-3">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold text-secondary">{label}</p>
        {complete ? (
          <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />
        ) : (
          <AlertTriangle className="h-4 w-4 text-warning" aria-hidden="true" />
        )}
      </div>
      <p className="mt-1 text-display text-lg font-bold text-foreground">
        {done} of {total}
      </p>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted/40">
        <div
          className={`h-full ${complete ? "bg-success" : "bg-warning"}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

function Badge({
  tone,
  children,
}: {
  tone: "success" | "warning";
  children: React.ReactNode;
}) {
  const cls =
    tone === "success"
      ? "border-success/30 bg-success/10 text-success"
      : "border-warning/30 bg-warning/10 text-warning";
  return (
    <span
      className={`rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${cls}`}
    >
      {children}
    </span>
  );
}
