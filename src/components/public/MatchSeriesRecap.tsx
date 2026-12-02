/**
 * MatchSeriesRecap — completed-series summary for the match-detail page.
 *
 * Reading order:
 *   1. Series result (winner + final series score + factual recap)
 *   2. Game-by-game final scores (explicit "Game N" labels)
 *   3. Team statistics comparison (Totals / Per Game toggle, 3-column)
 *   4. Series MVP and SVP (side by side on wide screens)
 *   5. Each team's statistical leaders
 *
 * Uses the existing resolved-match games + per-game stat rows. Pure
 * presentation over data already resolved by resolveMatch. No network requests.
 */
import { useMemo, useState } from "react";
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
  const infVals: number[] = [];
  const takenVals: number[] = [];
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

/** Format a counting total with thousands separators. */
function fmtCount(v: number | null): string {
  if (v == null) return "—";
  return v.toLocaleString("en-US");
}

/** Format a signed differential with a leading + for positive values. */
function fmtDiff(v: number | null): string {
  if (v == null) return "—";
  if (v > 0) return `+${v.toLocaleString("en-US")}`;
  return v.toLocaleString("en-US");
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

  const [mode, setMode] = useState<"totals" | "perGame">("totals");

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
  const hasScore = homeSeriesWins + awaySeriesWins > 0;
  const isTie = hasScore && !winnerSeasonTeamId && homeSeriesWins === awaySeriesWins;

  const recapText = useMemo(() => {
    if (isTie) {
      return `Series tied ${homeSeriesWins}-${awaySeriesWins} across ${games.length} games.`;
    }
    if (!winnerName) return null;
    const winnerGoals =
      winnerSeasonTeamId === homeSeasonTeamId
        ? homeTotals.goals
        : awayTotals.goals;
    const loserGoals =
      winnerSeasonTeamId === homeSeasonTeamId
        ? awayTotals.goals
        : homeTotals.goals;
    const loserName =
      winnerSeasonTeamId === homeSeasonTeamId ? awayName : homeName;
    const winnerWins =
      winnerSeasonTeamId === homeSeasonTeamId ? homeSeriesWins : awaySeriesWins;
    const loserWins =
      winnerSeasonTeamId === homeSeasonTeamId ? awaySeriesWins : homeSeriesWins;
    const result = hasScore
      ? `${winnerName} won ${winnerWins}-${loserWins} against ${loserName}.`
      : `${winnerName} won against ${loserName}.`;
    if (!games.length || games.some((g) => g.blueScore == null || g.orangeScore == null)) return result;
    const sample = games.length === 1 ? "In the published game" : `Across ${games.length} published games`;
    const unit = winnerGoals === 1 ? "goal" : "goals";
    return `${result} ${sample}, ${winnerName} scored ${winnerGoals} ${unit} and ${loserName} scored ${loserGoals}.`;
  }, [
    hasScore, isTie, winnerName, winnerSeasonTeamId, homeSeasonTeamId, homeSeriesWins,
    awaySeriesWins, games, homeTotals.goals, awayTotals.goals, homeName, awayName,
  ]);

  // Build comparison rows. Each row carries both a totals value and a
  // per-game value for each team, plus a formatter chosen by row type.
  type RowKind = "count" | "diff" | "pct";
  interface CmpRow {
    label: string;
    kind: RowKind;
    h: number | null;
    a: number | null;
    hPerGame: number | null;
    aPerGame: number | null;
  }
  const rows: CmpRow[] = useMemo(() => {
    const hG = homeTotals.games;
    const aG = awayTotals.games;
    const hDiff = homeTotals.goals - homeTotals.goalsAgainst;
    const aDiff = awayTotals.goals - awayTotals.goalsAgainst;
    return [
      {
        label: "Goals Scored",
        kind: "count",
        h: homeTotals.goals,
        a: awayTotals.goals,
        hPerGame: avg(homeTotals.goals, hG),
        aPerGame: avg(awayTotals.goals, aG),
      },
      {
        label: "Goals Conceded",
        kind: "count",
        h: homeTotals.goalsAgainst,
        a: awayTotals.goalsAgainst,
        hPerGame: avg(homeTotals.goalsAgainst, hG),
        aPerGame: avg(awayTotals.goalsAgainst, aG),
      },
      {
        label: "Goal Differential",
        kind: "diff",
        h: hDiff,
        a: aDiff,
        hPerGame: avg(hDiff, hG),
        aPerGame: avg(aDiff, aG),
      },
      {
        label: "Shots",
        kind: "count",
        h: homeTotals.shots,
        a: awayTotals.shots,
        hPerGame: avg(homeTotals.shots, hG),
        aPerGame: avg(awayTotals.shots, aG),
      },
      {
        label: "Shooting %",
        kind: "pct",
        h: shootingPercentage(homeTotals.playerGoals, homeTotals.shots),
        a: shootingPercentage(awayTotals.playerGoals, awayTotals.shots),
        // Shooting % is the aggregate goals-to-shots percentage in both modes.
        hPerGame: shootingPercentage(homeTotals.playerGoals, homeTotals.shots),
        aPerGame: shootingPercentage(awayTotals.playerGoals, awayTotals.shots),
      },
      {
        label: "Assists",
        kind: "count",
        h: homeTotals.assists,
        a: awayTotals.assists,
        hPerGame: avg(homeTotals.assists, hG),
        aPerGame: avg(awayTotals.assists, aG),
      },
      {
        label: "Saves",
        kind: "count",
        h: homeTotals.saves,
        a: awayTotals.saves,
        hPerGame: avg(homeTotals.saves, hG),
        aPerGame: avg(awayTotals.saves, aG),
      },
      {
        label: "Demos Inflicted",
        kind: "count",
        h: homeTotals.demosInflicted,
        a: awayTotals.demosInflicted,
        hPerGame:
          homeTotals.demosInflicted != null
            ? avg(homeTotals.demosInflicted, hG)
            : null,
        aPerGame:
          awayTotals.demosInflicted != null
            ? avg(awayTotals.demosInflicted, aG)
            : null,
      },
      {
        label: "Demos Taken",
        kind: "count",
        h: homeTotals.demosTaken,
        a: awayTotals.demosTaken,
        hPerGame:
          homeTotals.demosTaken != null ? avg(homeTotals.demosTaken, hG) : null,
        aPerGame:
          awayTotals.demosTaken != null ? avg(awayTotals.demosTaken, aG) : null,
      },
    ];
  }, [homeTotals, awayTotals]);

  const fmtValue = (kind: RowKind, v: number | null): string => {
    if (v == null) return "—";
    if (kind === "pct") return fmtPct(v);
    if (kind === "diff") return fmtDiff(v);
    return fmtCount(v);
  };
  const fmtPerGame = (kind: RowKind, v: number | null): string => {
    if (v == null) return "—";
    if (kind === "pct") return fmtPct(v);
    return fmtNum(v, 2);
  };

  return (
    <div className="space-y-4">
      {/* 1. Series result */}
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
          {hasScore && (
            <span className="text-display text-2xl font-bold tnum text-foreground">
              {homeSeriesWins} <span className="text-muted">–</span> {awaySeriesWins}
            </span>
          )}
        </div>
        {recapText && (
          <p className="mt-2 text-center text-xs text-secondary">{recapText}</p>
        )}
      </div>

      {/* 2. Game-by-game final scores */}
      <div className="rounded-lg border border-border bg-card-2/40 p-4">
        <h3 className="mb-2 text-display text-sm font-bold text-foreground">
          Game-by-Game Final Scores
        </h3>
        <div className="flex flex-wrap gap-2">
          {games.map((g, i) => {
            const blueAbbrev = teamAbbrevForSeasonTeam(
              g.blueSeasonTeamId,
              indexes,
            );
            const orangeAbbrev = teamAbbrevForSeasonTeam(
              g.orangeSeasonTeamId,
              indexes,
            );
            const blueWon = g.winnerSeasonTeamId === g.blueSeasonTeamId;
            const orangeWon = g.winnerSeasonTeamId === g.orangeSeasonTeamId;
            return (
              <div
                key={g.gameId}
                className="flex min-w-[7.5rem] flex-col gap-1 rounded-md border border-border bg-card-2 px-3 py-2"
                aria-label={`Game ${i + 1}: ${blueAbbrev} ${g.blueScore ?? 0}, ${orangeAbbrev} ${g.orangeScore ?? 0}`}
              >
                <span className="text-[10px] font-bold uppercase tracking-wide text-muted">
                  Game {i + 1}
                </span>
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={cn(
                      "text-xs font-semibold",
                      blueWon ? "text-success" : "text-cyan-bright",
                    )}
                  >
                    {blueAbbrev}
                  </span>
                  <span className="text-display text-base font-bold tnum text-foreground">
                    {g.blueScore ?? 0} <span className="text-muted">–</span>{" "}
                    {g.orangeScore ?? 0}
                  </span>
                  <span
                    className={cn(
                      "text-xs font-semibold",
                      orangeWon ? "text-success" : "text-warning",
                    )}
                  >
                    {orangeAbbrev}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 3. Team statistics comparison */}
      <div className="overflow-hidden rounded-lg border border-border bg-card-grad card-edge">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5">
          <h3 className="text-display text-sm font-bold text-foreground">
            Team Statistics
          </h3>
          <div
            role="tablist"
            aria-label="Statistic mode"
            className="inline-flex rounded-md border border-border bg-card-2 p-0.5"
          >
            {(["totals", "perGame"] as const).map((m) => (
              <button
                key={m}
                role="tab"
                type="button"
                aria-selected={mode === m}
                onClick={() => setMode(m)}
                className={cn(
                  "rounded px-2.5 py-1 text-xs font-semibold transition-colors",
                  mode === m
                    ? "bg-primary text-primary-foreground"
                    : "text-muted hover:text-foreground",
                )}
              >
                {m === "totals" ? "Totals" : "Per Game"}
              </button>
            ))}
          </div>
        </div>
        <div className="scroll-x">
          <table className="w-full min-w-[440px] text-sm">
            <thead className="bg-card-2 text-left text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="px-3 py-2 text-left font-semibold">
                  {homeName}
                </th>
                <th className="px-3 py-2 text-center font-semibold">
                  Statistic
                </th>
                <th className="px-3 py-2 text-right font-semibold">
                  {awayName}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {rows.map((r) => (
                <tr key={r.label} className="hover:bg-muted/10">
                  <td className="px-3 py-2 text-left tnum text-secondary">
                    {mode === "totals"
                      ? fmtValue(r.kind, r.h)
                      : fmtPerGame(r.kind, r.hPerGame)}
                  </td>
                  <td className="px-3 py-2 text-center text-xs font-medium text-foreground">
                    {r.label}
                  </td>
                  <td className="px-3 py-2 text-right tnum text-secondary">
                    {mode === "totals"
                      ? fmtValue(r.kind, r.a)
                      : fmtPerGame(r.kind, r.aPerGame)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="px-4 py-2 text-[10px] text-muted">
          Goals scored/conceded from authoritative final game scores. Shooting %
          = team goals / team shots (aggregate, not an average of game
          percentages). Demos shown only when verified coverage exists; missing
          demos remain unavailable (—), never zero.
        </p>
      </div>

      {/* 4. Series MVP / Series SVP awards */}
      <SeriesAwardsSection awards={awards} indexes={indexes} />

      {/* 5. Series statistical leaders */}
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
