/**
 * useArchetypes — builds season-wide percentile distributions ONCE per
 * snapshot/filter scope and exposes memoized assignment functions.
 *
 * Archetypes are season-wide; a listing search/team filter must NOT change the
 * comparison population or assigned style. Distributions are built from the full
 * eligible player/team set in the selected season, not the filtered subset.
 */
import { useMemo } from "react";
import type {
  PublicSnapshot,
  SnapshotIndexes,
  PubTeam,
} from "@/lib/supabase/publicSnapshotTypes";
import { computePlayerSeasonStats } from "@/lib/league/playerStats";
import {
  computeTeamSeasonStats,
  computeTeamPerformance,
} from "@/lib/league/teamStats";
import {
  buildPlayerDistributions,
  buildTeamDistributions,
  assignPlayerArchetype,
  assignTeamPlayStyle,
  type PlayerDistributions,
  type TeamDistributions,
  type ArchetypeAssignment,
} from "@/lib/league/archetypeEngine";
import {
  buildPlayerBenchmarks,
  buildTeammateContext,
  buildMmrContext,
} from "@/lib/league/archetypeContext";

export interface ArchetypesApi {
  playerDistributions: PlayerDistributions;
  teamDistributions: TeamDistributions;
  getPlayerArchetype: (playerId: string) => ArchetypeAssignment;
  getTeamPlayStyle: (seasonTeamId: string) => ArchetypeAssignment;
}

const EMPTY_PLAYER: ArchetypeAssignment = {
  archetype: null,
  match: 0,
  secondary: null,
  secondaryMatch: null,
  status: "developing",
  components: [],
  unavailableMetrics: [],
};

const EMPTY_TEAM: ArchetypeAssignment = {
  archetype: null,
  match: 0,
  secondary: null,
  secondaryMatch: null,
  status: "developing",
  components: [],
  unavailableMetrics: [],
};

export function useArchetypes(
  snapshot: PublicSnapshot | null,
  indexes: SnapshotIndexes | null,
): ArchetypesApi {
  return useMemo(() => {
    if (!snapshot || !indexes) {
      return {
        playerDistributions: {
          G: [],
          A: [],
          S: [],
          H: [],
          E: [],
          D: [],
          T: [],
          eligibleCount: 0,
        },
        teamDistributions: {
          G: [],
          C: [],
          A: [],
          S: [],
          H: [],
          E: [],
          D: [],
          T: [],
          eligibleCount: 0,
        },
        getPlayerArchetype: () => EMPTY_PLAYER,
        getTeamPlayStyle: () => EMPTY_TEAM,
      };
    }

    // Player distributions — full eligible set for the season.
    const playerStats = snapshot.players.map((p) =>
      computePlayerSeasonStats(p.id, snapshot, indexes),
    );
    const playerDistributions = buildPlayerDistributions(playerStats);

    // Team distributions — full eligible set + performance for A/S/H/E/demos.
    const teamEntries = snapshot.seasonTeams
      .map((st) => {
        const team = snapshot.teams.find((t) => t.id === st.team_id) as
          PubTeam | undefined;
        const stats = computeTeamSeasonStats(st.id, snapshot, indexes);
        const perf = computeTeamPerformance(st.id, snapshot, indexes);
        return {
          team: team as PubTeam,
          stats,
          perf: {
            goalsAgainst: perf.goalsAgainst,
            assists: perf.assists,
            saves: perf.saves,
            shots: perf.shots,
            playerGoals: perf.playerGoals,
            avgDemosInflicted: perf.avgDemosInflicted,
            avgDemosTaken: perf.avgDemosTaken,
          },
        };
      })
      .filter((e) => e.team);
    const teamDistributions = buildTeamDistributions(
      teamEntries.map(({ stats, perf }) => ({ stats, perf })),
    );

    // Memoized per-player assignment cache. Context (benchmarks, teammate,
    // MMR) is built once per player and passed through to the engine; it never
    // changes which archetype is assigned, only the explanatory context.
    const playerCache = new Map<string, ArchetypeAssignment>();
    const getPlayerArchetype = (playerId: string): ArchetypeAssignment => {
      const cached = playerCache.get(playerId);
      if (cached) return cached;
      const ps = playerStats.find((s) => s.playerId === playerId);
      const result = ps
        ? assignPlayerArchetype(
            ps,
            playerDistributions,
            {},
            {
              benchmarks: buildPlayerBenchmarks(playerId, playerStats, ps),
              teammate: buildTeammateContext(playerId, snapshot, indexes),
              mmr: buildMmrContext(playerId, snapshot, indexes),
            },
          )
        : EMPTY_PLAYER;
      playerCache.set(playerId, result);
      return result;
    };

    const teamCache = new Map<string, ArchetypeAssignment>();
    const getTeamPlayStyle = (seasonTeamId: string): ArchetypeAssignment => {
      const cached = teamCache.get(seasonTeamId);
      if (cached) return cached;
      const entry = teamEntries.find(
        (e) => e.stats.seasonTeamId === seasonTeamId,
      );
      const result = entry
        ? assignTeamPlayStyle(entry.stats, entry.perf, teamDistributions, {}, {
            snapshot,
            indexes,
          })
        : EMPTY_TEAM;
      teamCache.set(seasonTeamId, result);
      return result;
    };

    return {
      playerDistributions,
      teamDistributions,
      getPlayerArchetype,
      getTeamPlayStyle,
    };
  }, [snapshot, indexes]);
}
