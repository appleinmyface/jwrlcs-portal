/**
 * ReplaySeriesOverview — Section 1: compact series summary + game-results table.
 *
 * Shows the scheduled match, best-of, file/game counts, mapped series score,
 * and team/player/warning progress. Includes a compact game-results table that
 * replaces TBD with real JWRLCS team names once teams are mapped. The series
 * score is derived by stable season_team_id (teams may switch colors between
 * games), not by raw blue/orange totals.
 */
import { CheckCircle2, AlertTriangle } from "lucide-react";
import type { ParseSeriesResponse, ReplayGame } from "@/lib/replay/types";
import type { SeasonTeamOption } from "@/lib/supabase/schedule";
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
}: ReplaySeriesOverviewProps) {
  const homeId = home?.id ?? null;
  const awayId = away?.id ?? null;
  const score = computeSeriesScore(games, gameStates, homeId, awayId);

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

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        <div className="rounded-lg border border-border bg-card-grad card-edge p-4 lg:col-span-2">
          <h3 className="text-display text-sm font-bold text-foreground">
            Series Overview
          </h3>
          <p className="mt-0.5 text-xs text-muted">
            {matchCode} · Best-of-{bestOf} · {response.game_count} game(s)
            parsed
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Metric label="Replay files" value={fileCount} />
            <Metric label="Games parsed" value={games.length} />
            <Metric label="Admin overrides" value={overrides} tone="gold" />
            <Metric
              label="Unacked warnings"
              value={unackedWarnings}
              tone={unackedWarnings > 0 ? "warning" : "success"}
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

      {/* Game results table */}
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
            {games.map((g) => {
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
                  key={g.game_number}
                  className="border-b border-border/60 last:border-0"
                >
                  <td className="px-3 py-2 font-mono text-xs text-muted">
                    {g.game_number}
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
}: {
  label: string;
  done: number;
  total: number;
}) {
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
