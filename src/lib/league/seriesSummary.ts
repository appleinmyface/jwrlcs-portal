/**
 * Series-summary aggregation + Series MVP/SVP awards (pure, no network).
 *
 * One authoritative selector over the resolved match games. Both the series
 * scoreboard tables, the MatchSeriesRecap comparison tables, and the new
 * Series MVP/SVP awards consume these so the totals can never diverge.
 *
 * Coverage semantics mirror the league-wide demolition selectors
 * (src/lib/league/demolitionStats.ts):
 *   - A verified demolition count is a nonnegative integer; `null`/`undefined`
 *     means unavailable (never coerced to 0); `0` is a real zero.
 *   - Per-player series DEM/TAKEN = SUM of non-null per-game values for that
 *     metric. A player with no verified samples for a metric → null (never 0).
 *   - Team series DEM/TAKEN = SUM of per-game complete-coverage totals for that
 *     metric (every one of that team's participant stat rows for the game has a
 *     non-null value for the metric). Partial games contribute a known subtotal
 *     with an explicit coverage label, never a complete total.
 *   - Shooting % = total goals / total shots × 100, computed on the totals
 *     (never as an average of per-game percentages). Zero shots → unavailable.
 *
 * Only completed games on a published match reach here (resolveMatch already
 * filters games to completed + published). Players are grouped by stable
 * player id AND their team attribution for each game, so a substitute who
 * appeared for one team is counted once for that team and not duplicated.
 */
import type {
  MatchGameStatRow,
  ResolvedMatchGame,
} from "@/lib/league/publicStats";

/** A verified demolition count: nonnegative integer, else null. */
function verifiedDemo(v: number | null | undefined): number | null {
  if (
    typeof v === "number" &&
    Number.isFinite(v) &&
    Number.isInteger(v) &&
    v >= 0
  ) {
    return v;
  }
  return null;
}

/** Sum non-null values; null when there are none (never 0). */
function sumOrNull(xs: number[]): number | null {
  if (xs.length === 0) return null;
  return xs.reduce((a, b) => a + b, 0);
}

/**
 * Add a nullable demolition value into an accumulator that may itself be null.
 * null + value = value; null + null = null; known + value = known + value.
 * Used while folding per-game rows into a series total.
 */
function addDemo(
  acc: number | null,
  v: number | null | undefined,
): number | null {
  const x = verifiedDemo(v);
  if (acc === null) return x;
  if (x === null) return acc;
  return acc + x;
}

export interface SeriesPlayerTotals {
  playerId: string;
  seasonTeamId: string | null;
  score: number;
  goals: number;
  assists: number;
  saves: number;
  shots: number;
  isMvp: boolean;
  /** SUM of verified demolitions inflicted across the player's games (null = unavailable). */
  demolitionsInflicted: number | null;
  /** SUM of verified demolitions taken across the player's games (null = unavailable). */
  demolitionsTaken: number | null;
  /** Distinct games this player actually participated in (>= 1 stat row). */
  gamesPlayed: number;
  /** Games with at least one verified demolition sample (inflicted or taken). */
  gamesWithVerifiedDemos: number;
  /** Total eligible games for this player's team (the games that contribute to the team rows). */
  totalEligibleGames: number;
}

export interface SeriesTeamTotals {
  seasonTeamId: string;
  goals: number;
  goalsAgainst: number;
  shots: number;
  assists: number;
  saves: number;
  score: number;
  /** SUM of complete-coverage per-game inflicted (null = no complete game; see partial). */
  demolitionsInflicted: number | null;
  /** SUM of complete-coverage per-game taken (null = no complete game; see partial). */
  demolitionsTaken: number | null;
  /** Known partial inflicted subtotal from games without full coverage (0 when none known). */
  partialDemosInflicted: number;
  /** Known partial taken subtotal from games without full coverage (0 when none known). */
  partialDemosTaken: number;
  /** Distinct games this team appeared in. */
  games: number;
  /** Games with complete inflicted coverage for every team participant. */
  gamesWithCompleteInflicted: number;
  /** Games with complete taken coverage for every team participant. */
  gamesWithCompleteTaken: number;
  /** Players on this team with at least one verified inflicted sample. */
  playersWithVerifiedInflicted: number;
  /** Players on this team with at least one verified taken sample. */
  playersWithVerifiedTaken: number;
}

export interface SeriesSummary {
  players: SeriesPlayerTotals[];
  homeTeam: SeriesTeamTotals;
  awayTeam: SeriesTeamTotals;
}

export interface SeriesSummaryInput {
  games: ResolvedMatchGame[];
  homeSeasonTeamId: string;
  awaySeasonTeamId: string;
}

/**
 * Compute the authoritative series summary: per-player series totals grouped
 * by team, plus per-team series totals with correct demolition coverage. This
 * is the single source consumed by the scoreboard tables, the recap comparison,
 * and the Series MVP/SVP awards.
 */
export function computeSeriesSummary({
  games,
  homeSeasonTeamId,
  awaySeasonTeamId,
}: SeriesSummaryInput): SeriesSummary {
  const teamIds = [homeSeasonTeamId, awaySeasonTeamId];

  // Per-player totals keyed by `${playerId}:${seasonTeamId}` so a player who
  // (hypothetically) appeared for both sides is grouped per team, and a
  // substitute is counted once for the team they played for.
  const playerMap = new Map<string, SeriesPlayerTotals>();

  for (const teamId of teamIds) {
    const teamGames = games.filter(
      (g) =>
        g.blueSeasonTeamId === teamId || g.orangeSeasonTeamId === teamId,
    );
    const rows: MatchGameStatRow[] = [];
    for (const g of teamGames) {
      if (g.blueSeasonTeamId === teamId) rows.push(...g.blueStats);
      else if (g.orangeSeasonTeamId === teamId) rows.push(...g.orangeStats);
    }
    for (const r of rows) {
      const key = `${r.playerId}:${r.seasonTeamId ?? ""}`;
      const acc = playerMap.get(key);
      if (acc) {
        acc.score += r.score;
        acc.goals += r.goals;
        acc.assists += r.assists;
        acc.saves += r.saves;
        acc.shots += r.shots;
        acc.isMvp = acc.isMvp || r.isMvp;
        acc.demolitionsInflicted = addDemo(
          acc.demolitionsInflicted,
          r.demolitionsInflicted,
        );
        acc.demolitionsTaken = addDemo(
          acc.demolitionsTaken,
          r.demolitionsTaken,
        );
        acc.gamesPlayed += 1;
        if (
          verifiedDemo(r.demolitionsInflicted) !== null ||
          verifiedDemo(r.demolitionsTaken) !== null
        ) {
          acc.gamesWithVerifiedDemos += 1;
        }
        acc.totalEligibleGames = teamGames.length;
      } else {
        playerMap.set(key, {
          playerId: r.playerId,
          seasonTeamId: r.seasonTeamId,
          score: r.score,
          goals: r.goals,
          assists: r.assists,
          saves: r.saves,
          shots: r.shots,
          isMvp: r.isMvp,
          demolitionsInflicted: verifiedDemo(r.demolitionsInflicted),
          demolitionsTaken: verifiedDemo(r.demolitionsTaken),
          gamesPlayed: 1,
          gamesWithVerifiedDemos:
            verifiedDemo(r.demolitionsInflicted) !== null ||
            verifiedDemo(r.demolitionsTaken) !== null
              ? 1
              : 0,
          totalEligibleGames: teamGames.length,
        });
      }
    }
  }

  const players = Array.from(playerMap.values());
  // Sort by score desc so the table reads top-scorer first; stable ids keep
  // ties deterministic.
  players.sort(
    (a, b) =>
      b.score - a.score || a.playerId.localeCompare(b.playerId),
  );

  return {
    players,
    homeTeam: computeSeriesTeamTotals(
      games,
      homeSeasonTeamId,
    ),
    awayTeam: computeSeriesTeamTotals(
      games,
      awaySeasonTeamId,
    ),
  };
}

function teamGoalsInGame(g: ResolvedMatchGame, teamId: string): number {
  if (g.blueSeasonTeamId === teamId) return g.blueScore ?? 0;
  if (g.orangeSeasonTeamId === teamId) return g.orangeScore ?? 0;
  return 0;
}

function opponentGoalsInGame(g: ResolvedMatchGame, teamId: string): number {
  if (g.blueSeasonTeamId === teamId) return g.orangeScore ?? 0;
  if (g.orangeSeasonTeamId === teamId) return g.blueScore ?? 0;
  return 0;
}

export function computeSeriesTeamTotals(
  games: ResolvedMatchGame[],
  seasonTeamId: string,
): SeriesTeamTotals {
  const teamGames = games.filter(
    (g) =>
      g.blueSeasonTeamId === seasonTeamId ||
      g.orangeSeasonTeamId === seasonTeamId,
  );

  const t: SeriesTeamTotals = {
    seasonTeamId,
    goals: 0,
    goalsAgainst: 0,
    shots: 0,
    assists: 0,
    saves: 0,
    score: 0,
    demolitionsInflicted: null,
    demolitionsTaken: null,
    partialDemosInflicted: 0,
    partialDemosTaken: 0,
    games: teamGames.length,
    gamesWithCompleteInflicted: 0,
    gamesWithCompleteTaken: 0,
    playersWithVerifiedInflicted: 0,
    playersWithVerifiedTaken: 0,
  };

  const infComplete: number[] = [];
  const takenComplete: number[] = [];

  for (const g of teamGames) {
    t.goals += teamGoalsInGame(g, seasonTeamId);
    t.goalsAgainst += opponentGoalsInGame(g, seasonTeamId);
    const rows =
      g.blueSeasonTeamId === seasonTeamId
        ? g.blueStats
        : g.orangeSeasonTeamId === seasonTeamId
          ? g.orangeStats
          : [];
    let infGameSum = 0;
    let takenGameSum = 0;
    let infCompleteAll = true;
    let takenCompleteAll = true;
    for (const r of rows) {
      t.assists += r.assists;
      t.saves += r.saves;
      t.shots += r.shots;
      t.score += r.score;
      const inf = verifiedDemo(r.demolitionsInflicted);
      const taken = verifiedDemo(r.demolitionsTaken);
      if (inf === null) infCompleteAll = false;
      else infGameSum += inf;
      if (taken === null) takenCompleteAll = false;
      else takenGameSum += taken;
    }
    if (infCompleteAll && rows.length > 0) {
      infComplete.push(infGameSum);
      t.gamesWithCompleteInflicted++;
    } else if (infGameSum > 0) {
      t.partialDemosInflicted += infGameSum;
    }
    if (takenCompleteAll && rows.length > 0) {
      takenComplete.push(takenGameSum);
      t.gamesWithCompleteTaken++;
    } else if (takenGameSum > 0) {
      t.partialDemosTaken += takenGameSum;
    }
  }

  t.demolitionsInflicted = sumOrNull(infComplete);
  t.demolitionsTaken = sumOrNull(takenComplete);

  // Count players with any verified sample for coverage labelling.
  const seenInf = new Set<string>();
  const seenTaken = new Set<string>();
  for (const g of teamGames) {
    const rows =
      g.blueSeasonTeamId === seasonTeamId
        ? g.blueStats
        : g.orangeSeasonTeamId === seasonTeamId
          ? g.orangeStats
          : [];
    for (const r of rows) {
      if (verifiedDemo(r.demolitionsInflicted) !== null)
        seenInf.add(r.playerId);
      if (verifiedDemo(r.demolitionsTaken) !== null)
        seenTaken.add(r.playerId);
    }
  }
  t.playersWithVerifiedInflicted = seenInf.size;
  t.playersWithVerifiedTaken = seenTaken.size;

  return t;
}