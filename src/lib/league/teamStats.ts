/**
 * Team season statistic selectors + standings (pure, no network requests).
 *
 * Team scores come from games.blue_score / games.orange_score (authoritative),
 * never from summing player goals (own goals can differ).
 * Series record derived only from completed matches via winner_season_team_id.
 * Standings use no invented points system — sorted by series wins, then game
 * differential, then goal differential.
 */
import type {
  PublicSnapshot,
  SnapshotIndexes,
  PubGame,
  PubMembership,
} from "@/lib/supabase/publicSnapshotTypes";
import {
  safeDiv,
  shootingPercentage,
  isCompletedGame,
  isCompletedMatch,
} from "./publicStatsHelpers";
import {
  computeTeamDemolitionAggregates,
  computePlayerDemolitionAggregates,
} from "./demolitionStats";

export interface TeamSeasonStats {
  seasonTeamId: string;
  groupCode: string | null;
  seriesPlayed: number;
  seriesWins: number;
  seriesLosses: number;
  seriesWinPct: number;
  gamesPlayed: number;
  gameWins: number;
  gameLosses: number;
  gameDifferential: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifferential: number;
  currentStreak: string;
  lastFive: ("W" | "L")[];
  rosterSize: number;
  starters: number;
  substitutes: number;
  coaches: number;
  captainPlayerId: string | null;
  upcomingMatchId: string | null;
}

/**
 * Team performance derived from player_game_statistics (score/assists/saves/
 * shots) plus authoritative game scores (goals for/against). Used by the
 * Per Game / Totals toggle on Team Profile. Shooting % = player goals / shots.
 */
export interface TeamPerformanceStats {
  /** Sum of player_game_statistics.score for this team's players. */
  playerScore: number;
  /** Authoritative goals for from game blue/orange scores. */
  goalsFor: number;
  /** Authoritative goals against from opponent game scores. */
  goalsAgainst: number;
  /** Sum of player assists. */
  assists: number;
  /** Sum of player saves. */
  saves: number;
  /** Sum of player shots. */
  shots: number;
  /** Player credited goals (for shooting %). */
  playerGoals: number;
  /** Shooting % = playerGoals / shots. */
  shootingPercentage: number;
  /** Games played by this team (completed). */
  gamesPlayed: number;
  /**
   * Verified demolitions (parser 0.3.0 / migration 004). Team totals require
   * complete participant coverage for the metric in each game; a partial game
   * is skipped (never shown as a complete total). `null` = no complete-coverage
   * game; `0` = a verified zero. Averages divide by complete-coverage games.
   */
  demolitionsInflicted: number | null;
  demolitionsTaken: number | null;
  avgDemosInflicted: number | null;
  avgDemosTaken: number | null;
  /** Games with complete coverage for BOTH metrics (differential denominator). */
  demosGamesWithVerified: number;
  demosTotalEligible: number;
  /** Games with complete participant coverage for the inflicted metric. */
  demosInflictedCoveredGames: number;
  /** Games with complete participant coverage for the taken metric. */
  demosTakenCoveredGames: number;
  /** Total eligible completed team games (denominator for coverage labels). */
  demosEligibleTeamGames: number;
}

function teamGoalsFor(game: PubGame, seasonTeamId: string): number {
  if (game.blue_season_team_id === seasonTeamId) return game.blue_score ?? 0;
  if (game.orange_season_team_id === seasonTeamId)
    return game.orange_score ?? 0;
  return 0;
}
function teamGoalsAgainst(game: PubGame, seasonTeamId: string): number {
  if (game.blue_season_team_id === seasonTeamId) return game.orange_score ?? 0;
  if (game.orange_season_team_id === seasonTeamId) return game.blue_score ?? 0;
  return 0;
}

export function computeTeamSeasonStats(
  seasonTeamId: string,
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): TeamSeasonStats {
  const teamMatches = (indexes.matchesBySeasonTeamId.get(seasonTeamId) ?? [])
    .filter(isCompletedMatch)
    .sort((a, b) => (a.completed_at ?? "").localeCompare(b.completed_at ?? ""));

  let seriesWins = 0;
  let seriesLosses = 0;
  const lastFive: ("W" | "L")[] = [];
  for (const m of teamMatches) {
    const won = m.winner_season_team_id === seasonTeamId;
    if (won) seriesWins++;
    else seriesLosses++;
    lastFive.push(won ? "W" : "L");
  }
  const last5 = lastFive.slice(-5).reverse();

  let streak = "";
  if (lastFive.length > 0) {
    const rev = [...lastFive].reverse();
    const first = rev[0];
    let count = 0;
    for (const r of rev) {
      if (r === first) count++;
      else break;
    }
    streak = `${first}${count}`;
  }

  const teamGames = snap.games.filter(
    (g) =>
      isCompletedGame(g) &&
      (g.blue_season_team_id === seasonTeamId ||
        g.orange_season_team_id === seasonTeamId),
  );
  let gameWins = 0;
  let gameLosses = 0;
  let goalsFor = 0;
  let goalsAgainst = 0;
  for (const g of teamGames) {
    goalsFor += teamGoalsFor(g, seasonTeamId);
    goalsAgainst += teamGoalsAgainst(g, seasonTeamId);
    if (g.winner_season_team_id === seasonTeamId) gameWins++;
    else if (g.winner_season_team_id) gameLosses++;
  }

  const mems = indexes.membershipsBySeasonTeamId.get(seasonTeamId) ?? [];
  const activeMems = mems.filter(
    (m) =>
      (m.membership_status ?? "").toLowerCase() === "active" &&
      m.ended_at === null,
  );
  const role = (m: PubMembership) => (m.membership_role ?? "").toLowerCase();
  const starters = activeMems.filter((m) => role(m) === "starter").length;
  const substitutes = activeMems.filter((m) => role(m) === "substitute").length;
  const coaches = activeMems.filter((m) => role(m) === "coach").length;
  const captain = activeMems.find((m) => m.is_captain);

  const upcoming = (indexes.matchesBySeasonTeamId.get(seasonTeamId) ?? [])
    .filter((m) => !isCompletedMatch(m))
    .filter((m) => (m.status ?? "").toLowerCase() !== "cancelled")
    .sort((a, b) =>
      (a.scheduled_at ?? "").localeCompare(b.scheduled_at ?? ""),
    )[0];

  const groupCode =
    indexes.seasonTeamsById.get(seasonTeamId)?.group_code ?? null;

  return {
    seasonTeamId,
    groupCode,
    seriesPlayed: teamMatches.length,
    seriesWins,
    seriesLosses,
    seriesWinPct: safeDiv(seriesWins, teamMatches.length) * 100,
    gamesPlayed: teamGames.length,
    gameWins,
    gameLosses,
    gameDifferential: gameWins - gameLosses,
    goalsFor,
    goalsAgainst,
    goalDifferential: goalsFor - goalsAgainst,
    currentStreak: streak,
    lastFive: last5,
    rosterSize: activeMems.length,
    starters,
    substitutes,
    coaches,
    captainPlayerId: captain?.player_id ?? null,
    upcomingMatchId: upcoming?.id ?? null,
  };
}

/**
 * Compute a team's performance stats for the Per Game / Totals toggle.
 * Goals for/against come from authoritative game scores; score/assists/saves/
 * shots come from summed player statistics. Shooting % = player goals / shots.
 */
export function computeTeamPerformance(
  seasonTeamId: string,
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): TeamPerformanceStats {
  const teamGames = snap.games.filter(
    (g) =>
      isCompletedGame(g) &&
      (g.blue_season_team_id === seasonTeamId ||
        g.orange_season_team_id === seasonTeamId),
  );
  let goalsFor = 0;
  let goalsAgainst = 0;
  for (const g of teamGames) {
    goalsFor += teamGoalsFor(g, seasonTeamId);
    goalsAgainst += teamGoalsAgainst(g, seasonTeamId);
  }

  const teamStats = indexes.statisticsBySeasonTeamId.get(seasonTeamId) ?? [];
  const gameById = indexes.gamesById;
  let playerScore = 0;
  let assists = 0;
  let saves = 0;
  let shots = 0;
  let playerGoals = 0;
  for (const s of teamStats) {
    const g = gameById.get(s.game_id);
    if (!g || !isCompletedGame(g)) continue;
    playerScore += s.score;
    assists += s.assists;
    saves += s.saves;
    shots += s.shots;
    playerGoals += s.goals;
  }
  // Verified demolition aggregates — team totals require complete participant
  // coverage for the metric in each game; partial games are skipped. Reuses
  // the pure demolitionStats selector so the team's demolitions/Game divide by
  // complete-coverage TEAM GAMES (not player appearances).
  const demoAggs = computeTeamDemolitionAggregates(seasonTeamId, snap, indexes);
  return {
    playerScore,
    goalsFor,
    goalsAgainst,
    assists,
    saves,
    shots,
    playerGoals,
    shootingPercentage: shootingPercentage(playerGoals, shots),
    gamesPlayed: teamGames.length,
    demolitionsInflicted: demoAggs.demolitionsInflicted,
    demolitionsTaken: demoAggs.demolitionsTaken,
    avgDemosInflicted: demoAggs.avgInflicted,
    avgDemosTaken: demoAggs.avgTaken,
    demosGamesWithVerified: demoAggs.gamesWithVerifiedData,
    demosTotalEligible: demoAggs.totalEligibleGames,
    demosInflictedCoveredGames: demoAggs.gamesWithCompleteInflicted,
    demosTakenCoveredGames: demoAggs.gamesWithCompleteTaken,
    demosEligibleTeamGames: demoAggs.totalEligibleGames,
  };
}

/**
 * A team leaderboard row for the Statistics page — combines authoritative
 * team goal totals with summed player statistics and verified demolitions,
 * plus the per-game rates the leaderboard cards need.
 *
 * Field names mirror PlayerLeaderRow (goals, avgGoals, totalScore, avgScore,
 * assists, avgAssists, saves, avgSaves, shots, avgShots, shootingPercentage,
 * demolitionsInflicted, demolitionsTaken, avgDemosInflicted, avgDemosTaken,
 * gamesPlayed) so ONE shared category configuration drives both the Players
 * and Teams views. Extra team-specific fields (goalsAgainst, coveredGames,
 * demo coverage counts) support team-only displays.
 *
 * Denominators (spec):
 *  - goals / goalsAgainst / gamesPlayed: authoritative team game scores over
 *    eligible completed team games.
 *  - totalScore / assists / saves / shots / playerGoals: summed
 *    participating-player statistics over covered team games (games with at
 *    least one stat row), NOT player appearances and NOT an average of player
 *    averages.
 *  - shootingPercentage: summed player goals / summed player shots × 100 over
 *    the same covered games (never an average of player percentages). No
 *    shots → 0 (rendered as unavailable by callers when shots === 0).
 *  - demolitions: combined verified team demolitions over complete-coverage
 *    team games; null when no complete-coverage game (unavailable, never 0).
 *  - Per-game rates divide each total by the relevant covered-game count
 *    (goals use gamesPlayed; player-derived totals use coveredGames; demos use
 *    the metric's complete-coverage game count).
 */
export interface TeamLeaderRow {
  seasonTeamId: string;
  teamId: string;
  /** Group code for the season team (table display). */
  groupCode: string | null;
  /** Eligible completed team games (authoritative goal denominator). */
  gamesPlayed: number;
  /** Covered team games (games with ≥1 player stat row) for player-derived totals. */
  coveredGames: number;
  // Totals (names mirror PlayerLeaderRow for the shared category config)
  /** Authoritative team goals from completed game scores. */
  goals: number;
  /** Authoritative goals conceded from opponent game scores. */
  goalsAgainst: number;
  /** Summed player score over covered games. */
  totalScore: number;
  assists: number;
  saves: number;
  shots: number;
  /** Summed player credited goals (shooting-% numerator). */
  playerGoals: number;
  shootingPercentage: number;
  demolitionsInflicted: number | null;
  demolitionsTaken: number | null;
  /** Complete-coverage team games for the inflicted metric (demo denominator). */
  demosInflictedCoveredGames: number;
  /** Complete-coverage team games for the taken metric (demo denominator). */
  demosTakenCoveredGames: number;
  // Per-game rates
  avgGoals: number;
  avgGoalsAgainst: number;
  avgScore: number;
  avgAssists: number;
  avgSaves: number;
  avgShots: number;
  avgDemosInflicted: number | null;
  avgDemosTaken: number | null;
}

/**
 * Build a team leaderboard row for one season_team. Reuses
 * `computeTeamPerformance` (authoritative goals + summed player stats + the
 * pure demolition selector) so denominators match the team profile exactly.
 * Teams with no eligible completed games return `gamesPlayed === 0` so callers
 * can exclude them from leaderboards.
 */
export function computeTeamLeaderRow(
  seasonTeamId: string,
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): TeamLeaderRow {
  const perf = computeTeamPerformance(seasonTeamId, snap, indexes);
  const games = perf.gamesPlayed;
  // Covered games = completed team games with at least one player stat row.
  // Used as the denominator for summed player-derived totals (score/assists/
  // saves/shots/playerGoals). computeTeamPerformance already restricts its
  // sums to completed games with stat rows, so the covered-game count is the
  // number of games that actually contributed player statistics.
  const teamStats = indexes.statisticsBySeasonTeamId.get(seasonTeamId) ?? [];
  const gameById = indexes.gamesById;
  const coveredGameIds = new Set<string>();
  for (const s of teamStats) {
    const g = gameById.get(s.game_id);
    if (g && isCompletedGame(g)) coveredGameIds.add(s.game_id);
  }
  const coveredGames = coveredGameIds.size;

  const demoInfCovered = perf.demosInflictedCoveredGames;
  const demoTakenCovered = perf.demosTakenCoveredGames;

  return {
    seasonTeamId,
    teamId: indexes.seasonTeamsById.get(seasonTeamId)?.team_id ?? seasonTeamId,
    groupCode:
      indexes.seasonTeamsById.get(seasonTeamId)?.group_code ?? null,
    gamesPlayed: games,
    coveredGames,
    goals: perf.goalsFor,
    goalsAgainst: perf.goalsAgainst,
    totalScore: perf.playerScore,
    assists: perf.assists,
    saves: perf.saves,
    shots: perf.shots,
    playerGoals: perf.playerGoals,
    shootingPercentage: perf.shootingPercentage,
    demolitionsInflicted: perf.demolitionsInflicted,
    demolitionsTaken: perf.demolitionsTaken,
    demosInflictedCoveredGames: demoInfCovered,
    demosTakenCoveredGames: demoTakenCovered,
    avgGoals: safeDiv(perf.goalsFor, games),
    avgGoalsAgainst: safeDiv(perf.goalsAgainst, games),
    avgScore: safeDiv(perf.playerScore, coveredGames),
    avgAssists: safeDiv(perf.assists, coveredGames),
    avgSaves: safeDiv(perf.saves, coveredGames),
    avgShots: safeDiv(perf.shots, coveredGames),
    avgDemosInflicted:
      perf.demolitionsInflicted == null
        ? null
        : safeDiv(perf.demolitionsInflicted, demoInfCovered),
    avgDemosTaken:
      perf.demolitionsTaken == null
        ? null
        : safeDiv(perf.demolitionsTaken, demoTakenCovered),
  };
}

export interface TeamLeader {
  playerId: string;
  score: number;
  goals: number;
  assists: number;
  saves: number;
  shots: number;
  shootingPercentage: number;
  mvps: number;
  gamesPlayed: number;
  /** Verified per-player demolition totals (parser 0.3.0); null when no sample. */
  demolitionsInflicted: number | null;
  demolitionsTaken: number | null;
  /** Per-game demolition averages over verified samples; null when no sample. */
  avgDemosInflicted: number | null;
  avgDemosTaken: number | null;
  /** Verified-sample count for the demolition leader denominator. */
  demosGamesWithVerified: number;
}

export function computeTeamLeaders(
  seasonTeamId: string,
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): TeamLeader[] {
  const teamStats = indexes.statisticsBySeasonTeamId.get(seasonTeamId) ?? [];
  const gameById = indexes.gamesById;
  const byPlayer = new Map<string, TeamLeader>();
  for (const s of teamStats) {
    const g = gameById.get(s.game_id);
    if (!g || !isCompletedGame(g)) continue;
    let acc = byPlayer.get(s.player_id);
    if (!acc) {
      acc = {
        playerId: s.player_id,
        score: 0,
        goals: 0,
        assists: 0,
        saves: 0,
        shots: 0,
        shootingPercentage: 0,
        mvps: 0,
        gamesPlayed: 0,
        demolitionsInflicted: null,
        demolitionsTaken: null,
        avgDemosInflicted: null,
        avgDemosTaken: null,
        demosGamesWithVerified: 0,
      };
      byPlayer.set(s.player_id, acc);
    }
    acc.score += s.score;
    acc.goals += s.goals;
    acc.assists += s.assists;
    acc.saves += s.saves;
    acc.shots += s.shots;
    if (s.is_mvp) acc.mvps++;
    acc.gamesPlayed++;
  }
  const leaders = Array.from(byPlayer.values());
  for (const l of leaders) {
    l.shootingPercentage = shootingPercentage(l.goals, l.shots);
    // Reuse the pure per-player demolition selector for each rostered player.
    const pAggs = computePlayerDemolitionAggregates(
      l.playerId,
      indexes.statisticsByPlayerId.get(l.playerId) ?? [],
      gameById,
    );
    l.demolitionsInflicted = pAggs.demolitionsInflicted;
    l.demolitionsTaken = pAggs.demolitionsTaken;
    l.avgDemosInflicted = pAggs.avgInflicted;
    l.avgDemosTaken = pAggs.avgTaken;
    l.demosGamesWithVerified = pAggs.gamesWithVerifiedData;
  }
  return leaders;
}

export interface StandingRow {
  seasonTeamId: string;
  seriesWins: number;
  seriesLosses: number;
  gamesWon: number;
  gamesLost: number;
  gameDifferential: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifferential: number;
  lastFive: ("W" | "L")[];
  groupCode: string | null;
}

export function computeStandings(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): StandingRow[] {
  const rows = new Map<string, StandingRow>();
  const ensure = (id: string, group: string | null): StandingRow => {
    let r = rows.get(id);
    if (!r) {
      r = {
        seasonTeamId: id,
        seriesWins: 0,
        seriesLosses: 0,
        gamesWon: 0,
        gamesLost: 0,
        gameDifferential: 0,
        goalsFor: 0,
        goalsAgainst: 0,
        goalDifferential: 0,
        lastFive: [],
        groupCode: group,
      };
      rows.set(id, r);
    }
    return r;
  };

  for (const m of snap.matches) {
    if (!isCompletedMatch(m)) continue;
    const home = m.home_season_team_id;
    const away = m.away_season_team_id;
    if (!home || !away) continue;
    const homeSt = indexes.seasonTeamsById.get(home);
    const awaySt = indexes.seasonTeamsById.get(away);
    const hr = ensure(home, homeSt?.group_code ?? null);
    const ar = ensure(away, awaySt?.group_code ?? null);
    const homeWon = m.winner_season_team_id === home;
    if (homeWon) {
      hr.seriesWins++;
      ar.seriesLosses++;
    } else {
      ar.seriesWins++;
      hr.seriesLosses++;
    }
    hr.lastFive.push(homeWon ? "W" : "L");
    ar.lastFive.push(homeWon ? "L" : "W");
  }

  for (const g of snap.games) {
    if (!isCompletedGame(g)) continue;
    const blue = g.blue_season_team_id;
    const orange = g.orange_season_team_id;
    if (blue) {
      const r = ensure(
        blue,
        indexes.seasonTeamsById.get(blue)?.group_code ?? null,
      );
      r.goalsFor += g.blue_score ?? 0;
      r.goalsAgainst += g.orange_score ?? 0;
      if (g.winner_season_team_id === blue) r.gamesWon++;
      else if (g.winner_season_team_id) r.gamesLost++;
    }
    if (orange) {
      const r = ensure(
        orange,
        indexes.seasonTeamsById.get(orange)?.group_code ?? null,
      );
      r.goalsFor += g.orange_score ?? 0;
      r.goalsAgainst += g.blue_score ?? 0;
      if (g.winner_season_team_id === orange) r.gamesWon++;
      else if (g.winner_season_team_id) r.gamesLost++;
    }
  }

  const list = Array.from(rows.values());
  for (const r of list) {
    r.gameDifferential = r.gamesWon - r.gamesLost;
    r.goalDifferential = r.goalsFor - r.goalsAgainst;
    r.lastFive = r.lastFive.slice(-5).reverse();
  }
  list.sort(
    (a, b) =>
      b.seriesWins - a.seriesWins ||
      b.gameDifferential - a.gameDifferential ||
      b.goalDifferential - a.goalDifferential ||
      a.seasonTeamId.localeCompare(b.seasonTeamId),
  );
  return list;
}
