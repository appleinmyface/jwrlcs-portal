/**
 * Player season statistic selectors (pure, no network requests).
 *
 * games played = unique completed game IDs containing that player
 * series played = unique match IDs containing those games
 * shootingPercentage = totalShots > 0 ? (totalGoals/totalShots)*100 : 0
 * goals may exceed shots (valid replay data) — never rejected or "corrected"
 * averages use actual games played, not scheduled games
 */
import type {
  PublicSnapshot,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";
import {
  safeDiv,
  shootingPercentage,
  isCompletedGame,
  isCompletedMatch,
} from "./publicStatsHelpers";
import { computePlayerDemolitionAggregates } from "./demolitionStats";

/** A non-null nonnegative integer is a verified demolition count; else null. */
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

export interface PlayerSeasonStats {
  playerId: string;
  gamesPlayed: number;
  seriesPlayed: number;
  gameWins: number;
  gameLosses: number;
  seriesWins: number;
  seriesLosses: number;
  totalScore: number;
  avgScore: number;
  goals: number;
  avgGoals: number;
  assists: number;
  avgAssists: number;
  saves: number;
  avgSaves: number;
  shots: number;
  avgShots: number;
  shootingPercentage: number;
  mvps: number;
  /**
   * Verified demolitions (parser 0.3.0 / migration 004). `null` means no
   * verified sample for that metric (never 0); `0` is a real verified zero.
   * Averages divide by games with a verified sample for THAT metric.
   */
  demolitionsInflicted: number | null;
  demolitionsTaken: number | null;
  avgDemosInflicted: number | null;
  avgDemosTaken: number | null;
  /** Games with at least one verified demolition sample (leaderboard eligibility). */
  demosGamesWithVerified: number;
  currentSeasonTeamId: string | null;
  role: string | null;
  isCaptain: boolean;
}

export interface PlayerRecentSeries {
  matchId: string;
  opponentSeasonTeamId: string | null;
  teamSeasonTeamId: string | null;
  result: "W" | "L";
  seriesScore: { team: number; opp: number };
  completedAt: string | null;
  gamesPlayedByPlayer: number;
  seriesScore_total: number;
  goals: number;
  assists: number;
  saves: number;
  shots: number;
  shootingPercentage: number;
  /** Verified series demolition totals; null when no verified sample. */
  demolitionsInflicted: number | null;
  demolitionsTaken: number | null;
}

export interface PlayerRecentGame {
  gameId: string;
  matchId: string;
  gameNumber: number;
  opponentSeasonTeamId: string | null;
  teamSeasonTeamId: string | null;
  side: "blue" | "orange" | null;
  teamScore: number | null;
  opponentScore: number | null;
  result: "W" | "L" | null;
  score: number;
  goals: number;
  assists: number;
  saves: number;
  shots: number;
  shootingPercentage: number;
  isMvp: boolean;
  playedAt: string | null;
  /** Verified per-game demolition counts; null when unavailable, 0 = real zero. */
  demolitionsInflicted: number | null;
  demolitionsTaken: number | null;
}

export interface PlayerSeasonView extends PlayerSeasonStats {
  recentSeries: PlayerRecentSeries[];
  recentGames: PlayerRecentGame[];
}

/** Resolve the player's current (active) membership for the selected season. */
export function resolveCurrentMembership(
  playerId: string,
  indexes: SnapshotIndexes,
): {
  seasonTeamId: string | null;
  role: string | null;
  isCaptain: boolean;
} {
  const mems = indexes.membershipsByPlayerId.get(playerId) ?? [];
  const active = mems
    .filter((m) => (m.membership_status ?? "").toLowerCase() === "active")
    .filter((m) => m.ended_at === null)
    .sort((a, b) => (b.joined_at ?? "").localeCompare(a.joined_at ?? ""));
  const m = active[0];
  return {
    seasonTeamId: m?.season_team_id ?? null,
    role: m?.membership_role ?? null,
    isCaptain: m?.is_captain ?? false,
  };
}

/** Compute a player's season statistics from the normalized snapshot. */
export function computePlayerSeasonStats(
  playerId: string,
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): PlayerSeasonStats {
  const playerStats = indexes.statisticsByPlayerId.get(playerId) ?? [];
  const gameById = indexes.gamesById;

  const gameIdsPlayed = new Set<string>();
  const matchIdsPlayed = new Set<string>();
  let totalScore = 0;
  let goals = 0;
  let assists = 0;
  let saves = 0;
  let shots = 0;
  let mvps = 0;
  let gameWins = 0;
  let gameLosses = 0;

  for (const s of playerStats) {
    const game = gameById.get(s.game_id);
    if (!game || !isCompletedGame(game)) continue;
    gameIdsPlayed.add(s.game_id);
    matchIdsPlayed.add(game.match_id);
    totalScore += s.score;
    goals += s.goals;
    assists += s.assists;
    saves += s.saves;
    shots += s.shots;
    if (s.is_mvp) mvps++;
    const playerTeam = s.season_team_id;
    if (playerTeam && game.winner_season_team_id === playerTeam) gameWins++;
    else if (
      game.winner_season_team_id &&
      game.winner_season_team_id !== playerTeam
    )
      gameLosses++;
  }

  const gamesPlayed = gameIdsPlayed.size;
  const { seasonTeamId: currentTeam } = resolveCurrentMembership(
    playerId,
    indexes,
  );

  let seriesWins = 0;
  let seriesLosses = 0;
  for (const matchId of matchIdsPlayed) {
    const m = indexes.matchesById.get(matchId);
    if (!m || !isCompletedMatch(m)) continue;
    const matchGames = indexes.gamesByMatchId.get(matchId) ?? [];
    const playerTeamInMatch = playerStats
      .filter((s) => {
        const g = gameById.get(s.game_id);
        return g && g.match_id === matchId;
      })
      .map((s) => s.season_team_id)
      .filter(Boolean)[0];
    const teamId = playerTeamInMatch ?? currentTeam;
    if (teamId && m.winner_season_team_id === teamId) seriesWins++;
    else if (m.winner_season_team_id && m.winner_season_team_id !== teamId)
      seriesLosses++;
  }

  const { seasonTeamId, role, isCaptain } = resolveCurrentMembership(
    playerId,
    indexes,
  );

  // Verified demolition aggregates (parser 0.3.0 / migration 004). Reuses the
  // pure demolitionStats selector so null/zero/coverage/per-metric
  // denominators match the dedicated demolition tables exactly.
  const demoAggs = computePlayerDemolitionAggregates(
    playerId,
    playerStats,
    gameById,
  );

  return {
    playerId,
    gamesPlayed,
    seriesPlayed: matchIdsPlayed.size,
    gameWins,
    gameLosses,
    seriesWins,
    seriesLosses,
    totalScore,
    avgScore: safeDiv(totalScore, gamesPlayed),
    goals,
    avgGoals: safeDiv(goals, gamesPlayed),
    assists,
    avgAssists: safeDiv(assists, gamesPlayed),
    saves,
    avgSaves: safeDiv(saves, gamesPlayed),
    shots,
    avgShots: safeDiv(shots, gamesPlayed),
    shootingPercentage: shootingPercentage(goals, shots),
    mvps,
    demolitionsInflicted: demoAggs.demolitionsInflicted,
    demolitionsTaken: demoAggs.demolitionsTaken,
    avgDemosInflicted: demoAggs.avgInflicted,
    avgDemosTaken: demoAggs.avgTaken,
    demosGamesWithVerified: demoAggs.gamesWithVerifiedData,
    currentSeasonTeamId: seasonTeamId,
    role,
    isCaptain,
  };
}

/** Build the full player season view including recent series + games. */
export function computePlayerSeasonView(
  playerId: string,
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): PlayerSeasonView {
  const base = computePlayerSeasonStats(playerId, snap, indexes);
  const playerStats = indexes.statisticsByPlayerId.get(playerId) ?? [];
  const gameById = indexes.gamesById;

  const matchIds = new Set<string>();
  for (const s of playerStats) {
    const g = gameById.get(s.game_id);
    if (g && isCompletedGame(g)) matchIds.add(g.match_id);
  }
  const recentSeries: PlayerRecentSeries[] = [];
  for (const matchId of matchIds) {
    const m = indexes.matchesById.get(matchId);
    if (!m || !isCompletedMatch(m)) continue;
    const matchGames = (indexes.gamesByMatchId.get(matchId) ?? []).filter(
      isCompletedGame,
    );
    const matchStats = playerStats.filter((s) =>
      matchGames.some((g) => g.id === s.game_id),
    );
    const teamId =
      matchStats.map((s) => s.season_team_id).filter(Boolean)[0] ?? null;
    const oppId =
      teamId === m.home_season_team_id
        ? m.away_season_team_id
        : teamId === m.away_season_team_id
          ? m.home_season_team_id
          : null;
    const result: "W" | "L" =
      teamId && m.winner_season_team_id === teamId ? "W" : "L";
    const teamWins =
      teamId === m.home_season_team_id
        ? (m.home_series_wins ?? 0)
        : teamId === m.away_season_team_id
          ? (m.away_series_wins ?? 0)
          : 0;
    const oppWins =
      oppId === m.home_season_team_id
        ? (m.home_series_wins ?? 0)
        : oppId === m.away_season_team_id
          ? (m.away_series_wins ?? 0)
          : 0;
    const goals = matchStats.reduce((a, s) => a + s.goals, 0);
    const assists = matchStats.reduce((a, s) => a + s.assists, 0);
    const saves = matchStats.reduce((a, s) => a + s.saves, 0);
    const shots = matchStats.reduce((a, s) => a + s.shots, 0);
    const score = matchStats.reduce((a, s) => a + s.score, 0);
    // Verified series demolition totals: sum non-null per-game values; null
    // when no game in the series has a verified sample for that metric.
    const infVals = matchStats
      .map((s) => verifiedDemo(s.demolitions_inflicted))
      .filter((v): v is number => v !== null);
    const takenVals = matchStats
      .map((s) => verifiedDemo(s.demolitions_taken))
      .filter((v): v is number => v !== null);
    recentSeries.push({
      matchId,
      opponentSeasonTeamId: oppId,
      teamSeasonTeamId: teamId,
      result,
      seriesScore: { team: teamWins, opp: oppWins },
      completedAt: m.completed_at,
      gamesPlayedByPlayer: matchStats.length,
      seriesScore_total: score,
      goals,
      assists,
      saves,
      shots,
      shootingPercentage: shootingPercentage(goals, shots),
      demolitionsInflicted: infVals.length
        ? infVals.reduce((a, b) => a + b, 0)
        : null,
      demolitionsTaken: takenVals.length
        ? takenVals.reduce((a, b) => a + b, 0)
        : null,
    });
  }
  recentSeries.sort((a, b) =>
    (b.completedAt ?? "").localeCompare(a.completedAt ?? ""),
  );

  const recentGames: PlayerRecentGame[] = [];
  for (const s of playerStats) {
    const g = gameById.get(s.game_id);
    if (!g || !isCompletedGame(g)) continue;
    const teamId = s.season_team_id;
    const isBlue = teamId === g.blue_season_team_id;
    const isOrange = teamId === g.orange_season_team_id;
    const side: "blue" | "orange" | null = isBlue
      ? "blue"
      : isOrange
        ? "orange"
        : null;
    const teamScore = isBlue ? g.blue_score : isOrange ? g.orange_score : null;
    const opponentScore = isBlue
      ? g.orange_score
      : isOrange
        ? g.blue_score
        : null;
    const result: "W" | "L" | null =
      teamScore != null && opponentScore != null
        ? teamScore > opponentScore
          ? "W"
          : teamScore < opponentScore
            ? "L"
            : null
        : null;
    const oppId =
      teamId === g.blue_season_team_id
        ? g.orange_season_team_id
        : teamId === g.orange_season_team_id
          ? g.blue_season_team_id
          : null;
    recentGames.push({
      gameId: g.id,
      matchId: g.match_id,
      gameNumber: g.game_number,
      opponentSeasonTeamId: oppId,
      teamSeasonTeamId: teamId,
      side,
      teamScore,
      opponentScore,
      result,
      score: s.score,
      goals: s.goals,
      assists: s.assists,
      saves: s.saves,
      shots: s.shots,
      shootingPercentage: shootingPercentage(s.goals, s.shots),
      isMvp: s.is_mvp,
      playedAt: g.played_at,
      demolitionsInflicted: verifiedDemo(s.demolitions_inflicted),
      demolitionsTaken: verifiedDemo(s.demolitions_taken),
    });
  }
  recentGames.sort((a, b) =>
    (b.playedAt ?? "").localeCompare(a.playedAt ?? ""),
  );

  return { ...base, recentSeries, recentGames };
}

/**
 * A player's last-five series results as W/L, most-recent first. Derived from
 * the recent series list (already sorted most-recent first). Used for the form
 * chips on player cards.
 */
export function playerLastFive(view: PlayerSeasonView): ("W" | "L")[] {
  return view.recentSeries.slice(0, 5).map((s) => s.result);
}
