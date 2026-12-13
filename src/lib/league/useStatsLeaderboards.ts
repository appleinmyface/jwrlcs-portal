/**
 * useStatsLeaderboards — extracted leaderboard + eligibility state for the
 * Statistics page (pure derived state, no network requests).
 *
 * Encapsulates the week-scoped player/team leaderboard computation, the
 * season-to-date featured eligibility gate, and the filter/sort composition
 * so the Stats page component stays focused on presentation. All logic here
 * mirrors what previously lived inline in Stats.tsx.
 */
import { useMemo } from "react";
import { statsTableValue } from "./statsTableFilters";
import type {
  PublicSnapshot,
  SnapshotIndexes,
  PubTeam,
} from "@/lib/supabase/publicSnapshotTypes";
import {
  computePlayerLeaderboard,
  computeTeamLeaderRow,
  type PlayerLeaderRow,
} from "@/lib/league/publicStats";
import type { TeamLeaderRow } from "@/lib/league/teamStats";
import {
  scopeSnapshotByWeek,
  scopeStatsPhase,
  type StatsPhase,
  type WeekScopedData,
} from "@/lib/league/weekScope";
import {
  buildFeaturedEligibility,
  type PlayerFeaturedEligibility,
} from "@/lib/league/statsEligibility";

export interface StatsLeaderboardsInput {
  snapshot: PublicSnapshot | null;
  indexes: SnapshotIndexes | null;
  entity: "players" | "teams" | "awards";
  weekValue: string;
  phase?: StatsPhase;
  /** UI "Min Games" filter (table + leaderboard pre-filter, not eligibility). */
  minGames: string;
  /** UI team filter (players only). */
  teamFilter: string;
  sortKey: string;
  sortDir: "desc" | "asc";
}

export interface TeamLeaderEntry {
  team: PubTeam;
  stats: TeamLeaderRow;
}

/** Missing measurements follow measured values in either sort direction. */
function compareStat(
  a: PlayerLeaderRow | TeamLeaderRow,
  b: PlayerLeaderRow | TeamLeaderRow,
  key: string,
  direction: "asc" | "desc",
): number {
  const av = statsTableValue(a, key);
  const bv = statsTableValue(b, key);
  if (av === bv) return 0;
  if (av === null) return 1;
  if (bv === null) return -1;
  return direction === "asc" ? av - bv : bv - av;
}

export function useStatsLeaderboards(input: StatsLeaderboardsInput) {
  const {
    snapshot,
    indexes,
    entity,
    weekValue,
    phase = "all",
    minGames,
    teamFilter,
    sortKey,
    sortDir,
  } = input;

  const scoped = useMemo<WeekScopedData | null>(() => {
    if (!snapshot || !indexes) return null;
    if (entity === "awards") {
      return { snapshot, indexes, isAllWeeks: true };
    }
    if (weekValue === "all") return scopeStatsPhase(snapshot, indexes, phase);
    return scopeSnapshotByWeek(snapshot, indexes, weekValue);
  }, [snapshot, indexes, entity, weekValue, phase]);

  // Season-to-date featured eligibility from the UNSCOPED snapshot through
  // the selected week. Only the players view uses it.
  const featuredEligibility = useMemo<
    Map<string, PlayerFeaturedEligibility> | undefined
  >(() => {
    if (!snapshot || !indexes || entity !== "players") return undefined;
    return buildFeaturedEligibility(snapshot, indexes, weekValue);
  }, [snapshot, indexes, entity, weekValue]);

  const playerLeaders = useMemo<PlayerLeaderRow[]>(
    () =>
      scoped ? computePlayerLeaderboard(scoped.snapshot, scoped.indexes) : [],
    [scoped],
  );

  const teamLeaders = useMemo<TeamLeaderEntry[]>(() => {
    if (!scoped) return [];
    const out: TeamLeaderEntry[] = [];
    for (const st of scoped.snapshot.seasonTeams) {
      const team = scoped.snapshot.teams.find((t) => t.id === st.team_id);
      if (!team) continue;
      const stats = computeTeamLeaderRow(
        st.id,
        scoped.snapshot,
        scoped.indexes,
      );
      if (stats.gamesPlayed === 0) continue;
      out.push({ team, stats });
    }
    return out;
  }, [scoped]);

  // Filtered + sorted players (team filter + UI min games + sort). Used by
  // BOTH leaderboard cards and the table (before table-search). NOT
  // restricted by the 10-game featured gate — players with fewer games
  // remain visible in the full stats table and their profiles.
  const filteredPlayers = useMemo<PlayerLeaderRow[]>(() => {
    const min = minGames === "any" ? 0 : parseInt(minGames, 10);
    const list = playerLeaders.filter((p) => {
      if (phase !== "all" && weekValue === "all" && !p.gamesPlayed) return false;
      if (min && p.gamesPlayed < min) return false;
      if (teamFilter !== "all" && p.teamId !== teamFilter) return false;
      return true;
    });
    list.sort((a, b) => compareStat(a, b, sortKey, sortDir) || a.displayName.localeCompare(b.displayName));
    return list;
  }, [playerLeaders, phase, weekValue, minGames, teamFilter, sortKey, sortDir]);

  const filteredTeams = useMemo<TeamLeaderEntry[]>(() => {
    const min = minGames === "any" ? 0 : parseInt(minGames, 10);
    const list = teamLeaders.filter(({ stats }) => {
      if (min && stats.gamesPlayed < min) return false;
      return true;
    });
    list.sort((a, b) => compareStat(a.stats, b.stats, sortKey, sortDir) || a.team.name.localeCompare(b.team.name));
    return list;
  }, [teamLeaders, minGames, sortKey, sortDir]);

  return {
    scoped,
    featuredEligibility,
    playerLeaders,
    teamLeaders,
    filteredPlayers,
    filteredTeams,
  };
}
