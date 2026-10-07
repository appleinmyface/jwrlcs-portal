import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import {
  loadGames,
  loadPlayerGameStats,
  validateStatsData,
  computePlayerStats,
  computeTeamStats,
} from "./statsData";
import { useLeagueData } from "./useLeagueData";
import type {
  GameRecord,
  PlayerGameStat,
  PlayerStatTotals,
  TeamStatTotals,
  ValidationReport,
} from "./statsTypes";

export interface StatsQueryResult {
  games: GameRecord[];
  stats: PlayerGameStat[];
  playerStats: PlayerStatTotals[];
  teamStats: TeamStatTotals[];
  validation: ValidationReport;
  isLoading: boolean;
  isError: boolean;
  error: Error | null;
}

/**
 * Loads + validates games.csv and player_game_stats.csv, then derives all
 * player and team statistics. Depends on the core league data (players,
 * teams, schedule) for validation and name resolution.
 */
export function useStatsData(): StatsQueryResult {
  const league = useLeagueData();

  const statsQuery = useQuery({
    queryKey: ["jwrlcs-stats-data"],
    queryFn: async () => {
      const [games, stats] = await Promise.all([
        loadGames().catch(() => [] as GameRecord[]),
        loadPlayerGameStats().catch(() => [] as PlayerGameStat[]),
      ]);
      return { games, stats };
    },
    staleTime: 5 * 60 * 1000,
  });

  const players = league.data?.players ?? [];
  const teams = league.data?.teams ?? [];
  const schedule = league.data?.schedule ?? [];

  const computed = useMemo(() => {
    const games = statsQuery.data?.games ?? [];
    const stats = statsQuery.data?.stats ?? [];

    const validation = validateStatsData({
      games,
      stats,
      players,
      teams,
      schedule,
    });
    const playerStats = computePlayerStats(games, stats, players, teams);
    const teamStats = computeTeamStats(games, stats, teams);

    return { games, stats, validation, playerStats, teamStats };
  }, [statsQuery.data, players, teams, schedule]);

  return {
    games: computed.games,
    stats: computed.stats,
    playerStats: computed.playerStats,
    teamStats: computed.teamStats,
    validation: computed.validation,
    isLoading: league.isLoading || statsQuery.isLoading,
    isError: league.isError || statsQuery.isError,
    error: league.error ?? statsQuery.error,
  };
}
