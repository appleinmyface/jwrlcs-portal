/**
 * MatchSeriesRecap — completed-series summary for the match-detail page.
 *
 * Shows the winner and final series score, game-by-game final scores, series
 * team totals and per-game averages, goals scored/conceded and differential,
 * shots and aggregate shooting percentage, assists/saves/demos with correct
 * coverage, and series statistical leaders (scoring/assist/save/demo) when
 * supported. Handles ties explicitly. Never invents an official MVP from
 * scoreboard score — uses factual "Series statistical leaders" labels.
 *
 * Uses the existing resolved-match games + per-game stat rows. Pure
 * presentation over data already resolved by resolveMatch. No network requests.
 */
import { useMemo } from "react";
import type {
  ResolvedMatchGame,
  MatchGameStatRow,
} from "@/lib/league/publicStats";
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
} from "@/lib/league/publicStats";
import type { SnapshotIndexes } from "@/lib/supabase/publicSnapshotTypes";
import type { PubMatch } from "@/lib/supabase/publicSnapshotTypes";
import { Link } from "react-router-dom";
import { Trophy } from "lucide-react";
import { cn } from "@/lib/utils";
import { computeSeriesAwards } from "@/lib/league/seriesAwards";
import { SeriesAwardsSection } from "@/components/public/SeriesAwards";

interface Props {
  games: ResolvedMatchGame[];
  match: PubMatch;
  homeSeasonTeamId: string;
  awaySeasonTeamId: string;
  homeSeriesWins: number;
  awaySeriesWins: number;
  winnerSeasonTeamId: string | null;
  indexes: SnapshotIndexes;
}

interface SeriesTotals {
  goals: number;
  goalsAgainst: number;
  assists: number;
  saves: number;
  shots: number;
  playerGoals: number;
  score: number;
  demosInflicted: number | null;
  demosTaken: number | null;
  games: number;
}

function emptyTotals(): SeriesTotals {
  return {
    goals: 0,
    goalsAgainst: 0,
    assists: 0,
    saves: 0,
    shots: 0,
    playerGoals: 0,
    score: 0,
    demosInflicted: null,
    demosTaken: null,
    games: 0,
  };
}

function teamGoalsInGame(
  game: ResolvedMatchGame,
  seasonTeamId: string,
): number {
  if (game.blueSeasonTeamId === seasonTeamId) return game.blueScore ?? 0;
  if (game.orangeSeasonTeamId === seasonTeamId) return game.orangeScore ?? 0;
  return 0;
}

function opponentGoalsInGame(
  game: ResolvedMatchGame,
  seasonTeamId: string,
): number {
  if (game.blueSeasonTeamId === seasonTeamId) return game.orangeScore ?? 0;
  if (game.orangeSeasonTeamId === seasonTeamId) return game.blueScore ?? 0;
  return 0;
}

function statsForTeam(
  games: ResolvedMatchGame[],
  seasonTeamId: string,
): MatchGameStatRow[] {
  const rows: MatchGameStatRow[] = [];
  for (const g of games) {
    if (g.blueSeasonTeamId === seasonTeamId) rows.push(...g.blueStats);
    else if (g.orangeSeasonTeamId === seasonTeamId) rows.push(...g.orangeStats);
  }
  return rows;
}

function computeSeriesTotals(
  games: ResolvedMatchGame[],
  seasonTeamId: string,
): SeriesTotals {
  const t = emptyTotals();
  const rows = statsForTeam(games, seasonTeamId);
  for (const g of games) {
    if (
      g.blueSeasonTeamId === seasonTeamId ||
      g.orangeSeasonTeamId === seasonTeamId
    ) {
      t.games++;
      t.goals += teamGoalsInGame(g, seasonTeamId);
      t.goalsAgainst += opponentGoalsInGame(g, seasonTeamId);
    }
  }
  let infVals: number[] = [];
  let takenVals: number[] = [];
  for (const r of rows) {
    t.assists += r.assists;
    t.saves += r.saves;
    t.shots += r.shots;
    t.playerGoals += r.goals;
    t.score += r.score;
    if (r.demolitionsInflicted != null) infVals.push(r.demolitionsInflicted);
    if (r.demolitionsTaken != null) takenVals.push(r.demolitionsTaken);
  }
  t.demosInflicted = infVals.length ? infVals.reduce((a, b) => a + b, 0) : null;
  t.demosTaken = takenVals.length ? takenVals.reduce((a, b) => a + b, 0) : null;
  return t;
}

interface LeaderInfo {
  playerId: string;
  value: number;
}

function seriesLeaders(
  games: ResolvedMatchGame[],
  seasonTeamId: string,
): {
  scorer: LeaderInfo[];
  assist: LeaderInfo[];
  save: LeaderInfo[];
  demo: LeaderInfo[];
} {
  const byPlayer = new Map<string, MatchGameStatRow>();
  for (const r of statsForTeam(games, seasonTeamId)) {
    const acc = byPlayer.get(r.playerId);
    if (acc) {
      acc.goals += r.goals;
      acc.assists += r.assists;
      acc.saves += r.saves;
      acc.demolitionsInflicted =
        r.demolitionsInflicted != null
          ? (acc.demolitionsInflicted ?? 0) + r.demolitionsInflicted
          : acc.demolitionsInflicted;
    } else {
      byPlayer.set(r.playerId, { ...r });
    }
  }
  const top = (sel: (r: MatchGameStatRow) => number): LeaderInfo[] => {
    const arr = Array.from(byPlayer.values()).filter((r) => sel(r) > 0);
    if (arr.length === 0) return [];
    const max = Math.max(...arr.map(sel));
    return arr
      .filter((r) => sel(r) === max)
      .map((r) => ({ playerId: r.playerId, value: max }));
  };
  const topDemo = (): LeaderInfo[] => {
    const arr = Array.from(byPlayer.values()).filter(
      (r) => r.demolitionsInflicted != null && r.demolitionsInflicted > 0,
    );
    if (arr.length === 0) return [];
    const max = Math.max(...arr.map((r) => r.demolitionsInflicted as number));
    return arr
      .filter((r) => r.demolitionsInflicted === max)
      .map((r) => ({ playerId: r.playerId, value: max }));
  };
  return {
    scorer: top((r) => r.goals),
    assist: top((r) => r.assists),
    save: top((r) => r.saves),
    demo: topDemo(),
  };
}

function avg(n: number, d: number): number {
  return d > 0 ? n / d : 0;
}

export default function MatchSeriesRecap({
  games,
  match,
  homeSeasonTeamId,
  awaySeasonTeamId,
  homeSeriesWins,
  awaySeriesWins,
  winnerSeasonTeamId,
  indexes,
}: Props) {
  const homeName = teamNameForSeasonTeam(homeSeasonTeamId, indexes);
  const awayName = teamNameForSeasonTeam(awaySeasonTeamId, indexes);

  const homeTotals = useMemo(
    () => computeSeriesTotals(games, homeSeasonTeamId),
    [games, homeSeasonTeamId],
  );
  const awayTotals = useMemo(
    () => computeSeriesTotals(games, awaySeasonTeamId),
    [games, awaySeasonTeamId],
  );
  const homeLeaders = useMemo(
    () => seriesLeaders(games, homeSeasonTeamId),
    [games, homeSeasonTeamId],
  );
  const awayLeaders = useMemo(
    () => seriesLeaders(games, awaySeasonTeamId),
    [games, awaySeasonTeamId],
  );
  const awards = useMemo(
    () =>
      computeSeriesAwards({
        match,
        games,
        homeSeasonTeamId,
        awaySeasonTeamId,
      }),
    [match, games, homeSeasonTeamId, awaySeasonTeamId],
  );

  const winnerName =
    winnerSeasonTeamId === homeSeasonTeamId
      ? homeName
      : winnerSeasonTeamId === awaySeasonTeamId
        ? awayName
        : null;
  const isTie = !winnerSeasonTeamId && games.length > 0;

  const recapText = useMemo(() => {
    if (isTie) {
      return `Series tied ${homeSeriesWins}-${awaySeriesWins} across ${games.length} games.`;
    }
    if (!winnerName) return null;
    const totalGoals = homeTotals.goals + awayTotals.goals;
    const allScorers = [...homeLeaders.scorer, ...awayLeaders.scorer];
    if (allScorers.length > 0) {
      const top = allScorers.reduce((a, b) => (a.value >= b.value ? a : b));
      const pName = playerDisplayName(top.playerId, indexes);
      return `${winnerName} won ${winnerSeasonTeamId === homeSeasonTeamId ? homeSeriesWins : awaySeriesWins}-${winnerSeasonTeamId === homeSeasonTeamId ? awaySeriesWins : homeSeriesWins}, scoring ${totalGoals} goals across ${games.length} games. ${pName} led the series with ${top.value} goals.`;
    }
    return `${winnerName} won ${winnerSeasonTeamId === homeSeasonTeamId ? homeSeriesWins : awaySeriesWins}-${winnerSeasonTeamId === homeSeasonTeamId ? awaySeriesWins : homeSeriesWins} across ${games.length} games.`;
  }, [
    isTie,
    winnerName,
    winnerSeasonTeamId,
    homeSeriesWins,
    awaySeriesWins,
    games.length,
    homeTotals.goals,
    awayTotals.goals,
    homeLeaders.scorer,
    awayLeaders.scorer,
    indexes,
  ]);

  return (
    <div className="space-y-4">
      {/* Winner banner */}
      <div className="rounded-lg border border-border bg-card-grad card-edge p-4">
        <div className="flex flex-wrap items-center justify-center gap-3">
          {winnerName && (
            <span className="inline-flex items-center gap-1.5 text-sm font-bold text-success">
              <Trophy className="h-4 w-4" /> Winner: {winnerName}
            </span>
          )}
          {isTie && (
            <span className="text-sm font-bold text-warning">
              Series tied {homeSeriesWins}-{awaySeriesWins}
            </span>
          )}
          <span className="text-display text-2xl font-bold tnum text-foreground">
            {homeSeriesWins} <span className="text-muted">–</span>{" "}
            {awaySeriesWins}
          </span>
        </div>
        {recapText && (
          <p className="mt-2 text-center text-xs text-secondary">{recapText}</p>
        )}
      </div>

      {/* Game-by-game final scores */}
      <div className="rounded-lg border border-border bg-card-2/40 p-4">
        <h3 className="mb-2 text-display text-sm font-bold text-foreground">
          Game-by-Game Final Scores
        </h3>
        <div className="flex flex-wrap gap-2">
          {games.map((g) => {
            const blueAbbrev = teamAbbrevForSeasonTeam(
              g.blueSeasonTeamId,
              indexes,
            );
            const orangeAbbrev = teamAbbrevForSeasonTeam(
              g.orangeSeasonTeamId,
              indexes,
            );
            return (
              <div
                key={g.gameId}
                className="flex items-center gap-2 rounded-md border border-border bg-card-2 px-3 py-2"
              >
                <span className="text-xs font-semibold text-cyan-bright">
                  {blueAbbrev}
                </span>
                <span className="text-display text-base font-bold tnum text-foreground">
                  {g.blueScore ?? 0} <span className="text-muted">–</span>{" "}
                  {g.orangeScore ?? 0}
                </span>
                <span className="text-xs font-semibold text-warning">
                  {orangeAbbrev}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Series totals comparison */}
      <div className="overflow-hidden rounded-lg border border-border bg-card-grad card-edge">
        <div className="border-b border-border px-4 py-2.5">
          <h3 className="text-display text-sm font-bold text-foreground">
            Series Totals
          </h3>
        </div>
        <div className="scroll-x">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="bg-card-2 text-left text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="px-3 py-2 font-semibold">{homeName}</th>
                <th className="px-3 py-2 text-center font-semibold">
                  Statistic
                </th>
                <th className="px-3 py-2 text-right font-semibold">
                  {awayName}
                </th>
                <th className="px-3 py-2 text-right font-semibold">/ Game</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              <RecapRow
                label="Goals Scored"
                h={homeTotals.goals}
                a={awayTotals.goals}
                hAvg={avg(homeTotals.goals, homeTotals.games)}
                aAvg={avg(awayTotals.goals, awayTotals.games)}
              />
              <RecapRow
                label="Goals Conceded"
                h={homeTotals.goalsAgainst}
                a={awayTotals.goalsAgainst}
                hAvg={avg(homeTotals.goalsAgainst, homeTotals.games)}
                aAvg={avg(awayTotals.goalsAgainst, awayTotals.games)}
              />
              <RecapRow
                label="Goal Differential"
                h={homeTotals.goals - homeTotals.goalsAgainst}
                a={awayTotals.goals - awayTotals.goalsAgainst}
                hAvg={avg(
                  homeTotals.goals - homeTotals.goalsAgainst,
                  homeTotals.games,
                )}
                aAvg={avg(
                  awayTotals.goals - awayTotals.goalsAgainst,
                  awayTotals.games,
                )}
              />
              <RecapRow
                label="Shots"
                h={homeTotals.shots}
                a={awayTotals.shots}
                hAvg={avg(homeTotals.shots, homeTotals.games)}
                aAvg={avg(awayTotals.shots, awayTotals.games)}
              />
              <RecapRow
                label="Shooting %"
                h={shootingPercentage(homeTotals.playerGoals, homeTotals.shots)}
                a={shootingPercentage(awayTotals.playerGoals, awayTotals.shots)}
                hAvg={shootingPercentage(
                  homeTotals.playerGoals,
                  homeTotals.shots,
                )}
                aAvg={shootingPercentage(
                  awayTotals.playerGoals,
                  awayTotals.shots,
                )}
                isPct
              />
              <RecapRow
                label="Assists"
                h={homeTotals.assists}
                a={awayTotals.assists}
                hAvg={avg(homeTotals.assists, homeTotals.games)}
                aAvg={avg(awayTotals.assists, awayTotals.games)}
              />
              <RecapRow
                label="Saves"
                h={homeTotals.saves}
                a={awayTotals.saves}
                hAvg={avg(homeTotals.saves, homeTotals.games)}
                aAvg={avg(awayTotals.saves, awayTotals.games)}
              />
              <RecapRow
                label="Demos Inflicted"
                h={homeTotals.demosInflicted}
                a={awayTotals.demosInflicted}
                hAvg={
                  homeTotals.demosInflicted != null
                    ? avg(homeTotals.demosInflicted, homeTotals.games)
                    : null
                }
                aAvg={
                  awayTotals.demosInflicted != null
                    ? avg(awayTotals.demosInflicted, awayTotals.games)
                    : null
                }
              />
              <RecapRow
                label="Demos Taken"
                h={homeTotals.demosTaken}
                a={awayTotals.demosTaken}
                hAvg={
                  homeTotals.demosTaken != null
                    ? avg(homeTotals.demosTaken, homeTotals.games)
                    : null
                }
                aAvg={
                  awayTotals.demosTaken != null
                    ? avg(awayTotals.demosTaken, awayTotals.games)
                    : null
                }
              />
            </tbody>
          </table>
        </div>
        <p className="px-4 py-2 text-[10px] text-muted">
          Goals scored/conceded from authoritative final game scores. Shooting %
          = team goals / team shots. Demos shown only when verified coverage
          exists; missing demos remain unavailable (—), never zero.
        </p>
      </div>

      {/* Series MVP / Series SVP awards */}
      <SeriesAwardsSection awards={awards} indexes={indexes} />

      {/* Series statistical leaders */}
      <SeriesLeaders
        homeName={homeName}
        awayName={awayName}
        homeLeaders={homeLeaders}
        awayLeaders={awayLeaders}
        indexes={indexes}
      />
    </div>
  );
}

function RecapRow({
  label,
  h,
  a,
  hAvg,
  aAvg,
  isPct,
}: {
  label: string;
  h: number | null;
  a: number | null;
  hAvg: number | null;
  aAvg: number | null;
  isPct?: boolean;
}) {
  const fmt = (v: number | null) => (v == null ? "—" : String(v));
  const fmtAvg = (v: number | null) =>
    v == null ? "—" : isPct ? fmtPct(v) : fmtNum(v, 2);
  return (
    <tr className="hover:bg-muted/10">
      <td className="px-3 py-2 tnum text-secondary">{fmt(h)}</td>
      <td className="px-3 py-2 text-center text-xs font-medium text-foreground">
        {label}
      </td>
      <td className="px-3 py-2 text-right tnum text-secondary">{fmt(a)}</td>
      <td className="px-3 py-2 text-right tnum text-muted">
        <span className="mr-1">{fmtAvg(hAvg)}</span>
        <span className="text-border">/</span>
        <span className="ml-1">{fmtAvg(aAvg)}</span>
      </td>
    </tr>
  );
}

function SeriesLeaders({
  homeName,
  awayName,
  homeLeaders,
  awayLeaders,
  indexes,
}: {
  homeName: string;
  awayName: string;
  homeLeaders: ReturnType<typeof seriesLeaders>;
  awayLeaders: ReturnType<typeof seriesLeaders>;
  indexes: SnapshotIndexes;
}) {
  const hasAny =
    homeLeaders.scorer.length ||
    homeLeaders.assist.length ||
    homeLeaders.save.length ||
    homeLeaders.demo.length ||
    awayLeaders.scorer.length ||
    awayLeaders.assist.length ||
    awayLeaders.save.length ||
    awayLeaders.demo.length;
  if (!hasAny) return null;
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <LeaderCard
        title={`${homeName} — Series Statistical Leaders`}
        leaders={homeLeaders}
        indexes={indexes}
      />
      <LeaderCard
        title={`${awayName} — Series Statistical Leaders`}
        leaders={awayLeaders}
        indexes={indexes}
      />
    </div>
  );
}

function LeaderCard({
  title,
  leaders,
  indexes,
}: {
  title: string;
  leaders: ReturnType<typeof seriesLeaders>;
  indexes: SnapshotIndexes;
}) {
  const renderLeaders = (label: string, info: LeaderInfo[], suffix = "") => {
    if (info.length === 0) return null;
    // All leaders in a tied group share the same value.
    const value = info[0].value;
    const nameNodes = info.map((l, i) => {
      const name = playerDisplayName(l.playerId, indexes);
      const slug = playerSlug(l.playerId, indexes);
      const node = slug ? (
        <Link
          key={l.playerId}
          to={`/players/${slug}`}
          className="text-primary hover:underline"
        >
          {name}
        </Link>
      ) : (
        <span key={l.playerId}>{name}</span>
      );
      return (
        <span key={l.playerId}>
          {i > 0 ? ", " : ""}
          {node}
        </span>
      );
    });
    return (
      <div>
        <p className="text-[10px] uppercase tracking-wide text-muted">
          {label}
        </p>
        <p className="text-sm font-medium text-foreground">
          {nameNodes}
          <span className="ml-1 tnum text-secondary">
            ({value}
            {suffix})
          </span>
        </p>
      </div>
    );
  };
  return (
    <div className="rounded-lg border border-border bg-card-2/40 p-4">
      <h3 className="mb-2 text-display text-sm font-bold text-foreground">
        {title}
      </h3>
      <div className="space-y-2">
        {renderLeaders("Leading Scorer", leaders.scorer, " G")}
        {renderLeaders("Assist Leader", leaders.assist, " A")}
        {renderLeaders("Save Leader", leaders.save, " Sv")}
        {renderLeaders("Demolition Leader", leaders.demo, " DEM")}
      </div>
      <p className="mt-2 text-[10px] text-muted">
        Series statistical leaders from recorded statistics. Ties shown
        together. Not an official MVP award.
      </p>
    </div>
  );
}
