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

function playerValue(row: PlayerLeaderRow, key: string): number | null {
  const v = (row as unknown as Record<string, number | null>)[key];
  return v == null ? null : v;
}

function teamValue(row: TeamLeaderRow, key: string): number | null {
  const v = (row as unknown as Record<string, number | null>)[key];
  return v == null ? null : v;
}

export function useStatsLeaderboards(input: StatsLeaderboardsInput) {
  const {
    snapshot,
    indexes,
    entity,
    weekValue,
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
    return scopeSnapshotByWeek(snapshot, indexes, weekValue);
  }, [snapshot, indexes, entity, weekValue]);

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
    let list = playerLeaders.filter((p) => {
      if (min && p.gamesPlayed < min) return false;
      if (teamFilter !== "all" && p.teamId !== teamFilter) return false;
      return true;
    });
    list = [...list].sort((a, b) => {
      const av = playerValue(a, sortKey) ?? 0;
      const bv = playerValue(b, sortKey) ?? 0;
      const cmp = sortDir === "desc" ? bv - av : av - bv;
      if (cmp !== 0) return cmp;
      return a.displayName.localeCompare(b.displayName);
    });
    return list;
  }, [playerLeaders, minGames, teamFilter, sortKey, sortDir]);

  const filteredTeams = useMemo<TeamLeaderEntry[]>(() => {
    const min = minGames === "any" ? 0 : parseInt(minGames, 10);
    let list = teamLeaders.filter(({ stats }) => {
      if (min && stats.gamesPlayed < min) return false;
      return true;
    });
    list = [...list].sort((a, b) => {
      const av = teamValue(a.stats, sortKey) ?? 0;
      const bv = teamValue(b.stats, sortKey) ?? 0;
      const cmp = sortDir === "desc" ? bv - av : av - bv;
      if (cmp !== 0) return cmp;
      return a.team.name.localeCompare(b.team.name);
    });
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
