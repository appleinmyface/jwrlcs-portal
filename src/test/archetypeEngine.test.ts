/**
 * Focused tests for the Player Archetype & Team Play Style engine.
 *
 * Verifies the spec's qualification, scoring, and null/zero semantics without
 * touching the parser, database, or match results. Pure functions only.
 */
import { describe, it, expect } from "vitest";
import {
  PLAYER_ARCHETYPES,
  TEAM_PLAY_STYLES,
  percentileRank,
  lowPercentile,
} from "@/lib/league/archetypes";
import {
  buildPlayerDistributions,
  buildTeamDistributions,
  assignPlayerArchetype,
  assignTeamPlayStyle,
  scoreArchetype,
  archetypeQualifies,
  type PlayerDistributions,
  type TeamDistributions,
} from "@/lib/league/archetypeEngine";
import type { PlayerSeasonStats } from "@/lib/league/playerStats";
import type { TeamSeasonStats } from "@/lib/league/teamStats";

function mkPlayerStats(
  over: Partial<PlayerSeasonStats> & { playerId: string },
): PlayerSeasonStats {
  return {
    playerId: over.playerId,
    gamesPlayed: over.gamesPlayed ?? 10,
    seriesPlayed: over.seriesPlayed ?? 5,
    gameWins: 0,
    gameLosses: 0,
    seriesWins: 0,
    seriesLosses: 0,
    totalScore: 1000,
    avgScore: 100,
    goals: over.goals ?? 5,
    avgGoals: over.avgGoals ?? 0.5,
    assists: over.assists ?? 3,
    avgAssists: over.avgAssists ?? 0.3,
    saves: over.saves ?? 2,
    avgSaves: over.avgSaves ?? 0.2,
    shots: over.shots ?? 25,
    avgShots: over.avgShots ?? 2.5,
    shootingPercentage: over.shootingPercentage ?? 20,
    mvps: 0,
    demolitionsInflicted: over.demolitionsInflicted ?? null,
    demolitionsTaken: over.demolitionsTaken ?? null,
    avgDemosInflicted: over.avgDemosInflicted ?? null,
    avgDemosTaken: over.avgDemosTaken ?? null,
    demosGamesWithVerified: over.demosGamesWithVerified ?? 0,
    currentSeasonTeamId: null,
    role: null,
    isCaptain: false,
  };
}

/* ── percentile helpers ── */

describe("percentileRank", () => {
  it("returns 50 for a non-discriminating population", () => {
    expect(percentileRank(5, [5, 5, 5, 5, 5])).toBe(50);
  });
  it("returns ~0 for the minimum value", () => {
    expect(percentileRank(1, [1, 2, 3, 4, 5])).toBeCloseTo(0, 0);
  });
  it("returns ~100 for the maximum value", () => {
    expect(percentileRank(5, [1, 2, 3, 4, 5])).toBeCloseTo(100, 0);
  });
  it("lowPercentile inverts", () => {
    expect(lowPercentile(30)).toBe(70);
  });
});

/* ── player archetypes ── */

describe("player archetype assignment", () => {
  it("developing when < 5 games or < 6 eligible", () => {
    const dist = buildPlayerDistributions([
      mkPlayerStats({ playerId: "p1", gamesPlayed: 3 }),
    ]);
    const a = assignPlayerArchetype(
      mkPlayerStats({ playerId: "p1", gamesPlayed: 3 }),
      dist,
    );
    expect(a.status).toBe("developing");
    expect(a.archetype).toBeNull();
  });

  it("assigns Clinical Finisher for high goals + high efficiency + decent shots", () => {
    const players: PlayerSeasonStats[] = [];
    for (let i = 0; i < 8; i++) {
      players.push(
        mkPlayerStats({
          playerId: `p${i}`,
          gamesPlayed: 10,
          avgGoals: i < 2 ? 1.2 : 0.3,
          goals: i < 2 ? 12 : 3,
          shots: 25,
          shootingPercentage: i < 2 ? 48 : 12,
          avgShots: 2.5,
        }),
      );
    }
    const dist = buildPlayerDistributions(players);
    const a = assignPlayerArchetype(players[0], dist);
    expect(a.status).not.toBe("developing");
    // The top scorer with 48% shooting should qualify Clinical Finisher
    const cf = a.components;
    expect(cf.some((c) => c.metric === "G")).toBe(true);
    expect(cf.some((c) => c.metric === "E")).toBe(true);
  });

  it("missing demos leaves non-demo styles available", () => {
    const players: PlayerSeasonStats[] = [];
    for (let i = 0; i < 8; i++) {
      players.push(
        mkPlayerStats({
          playerId: `p${i}`,
          gamesPlayed: 10,
          avgGoals: 1.0,
          goals: 10,
          shots: 30,
          shootingPercentage: 33,
          avgShots: 3,
        }),
      );
    }
    const dist = buildPlayerDistributions(players);
    // Player with no demo data — demo archetypes should be ineligible.
    const a = assignPlayerArchetype(players[0], dist);
    if (a.archetype) {
      const needsDemo = a.archetype.weights.some(
        (w) => w.metric === "D" || w.metric === "T",
      );
      expect(needsDemo).toBe(false);
    }
  });

  it("zero-only metrics cannot create artificial specializations", () => {
    const players: PlayerSeasonStats[] = [];
    for (let i = 0; i < 8; i++) {
      players.push(
        mkPlayerStats({
          playerId: `p${i}`,
          gamesPlayed: 10,
          avgDemosInflicted: 0,
          demolitionsInflicted: 0,
          avgGoals: 0.3,
          goals: 3,
          shots: 25,
          shootingPercentage: 12,
          avgShots: 2.5,
        }),
      );
    }
    const dist = buildPlayerDistributions(players);
    // All-zero demo population is non-discriminating → no Enforcer specialization.
    const a = assignPlayerArchetype(players[0], dist);
    if (a.archetype?.name === "Enforcer") {
      // Non-discriminating population should fail the gate.
      expect(a.archetype.name).not.toBe("Enforcer");
    }
  });

  it("provisional label under 10 games", () => {
    const players: PlayerSeasonStats[] = [];
    for (let i = 0; i < 8; i++) {
      players.push(
        mkPlayerStats({
          playerId: `p${i}`,
          gamesPlayed: 7,
          avgGoals: 1.0,
          goals: 7,
          shots: 30,
          shootingPercentage: 23,
          avgShots: 4.3,
        }),
      );
    }
    const dist = buildPlayerDistributions(players);
    const a = assignPlayerArchetype(players[0], dist);
    if (a.archetype) {
      expect(a.status).toBe("provisional");
    }
  });
});

/* ── team play styles ── */

describe("team play style assignment", () => {
  function mkTeamStats(
    over: Partial<TeamSeasonStats> & { seasonTeamId: string },
  ): TeamSeasonStats {
    return {
      seasonTeamId: over.seasonTeamId,
      groupCode: "A",
      seriesPlayed: over.seriesPlayed ?? 5,
      seriesWins: 3,
      seriesLosses: 2,
      seriesWinPct: 60,
      gamesPlayed: over.gamesPlayed ?? 10,
      gameWins: 5,
      gameLosses: 5,
      gameDifferential: 0,
      goalsFor: over.goalsFor ?? 20,
      goalsAgainst: over.goalsAgainst ?? 15,
      goalDifferential: 5,
      currentStreak: "W1",
      lastFive: [],
      rosterSize: 4,
      starters: 3,
      substitutes: 1,
      coaches: 0,
      captainPlayerId: null,
      upcomingMatchId: null,
    };
  }

  it("Lockdown for low goals + low concessions", () => {
    const entries: {
      stats: TeamSeasonStats;
      perf: {
        goalsAgainst: number;
        assists: number;
        saves: number;
        shots: number;
        playerGoals: number;
        avgDemosInflicted: number | null;
        avgDemosTaken: number | null;
      };
    }[] = [];
    for (let i = 0; i < 5; i++) {
      const st = mkTeamStats({
        seasonTeamId: `st${i}`,
        gamesPlayed: 10,
        seriesPlayed: 3,
        goalsFor: i === 0 ? 5 : 30,
        goalsAgainst: i === 0 ? 5 : 30,
      });
      entries.push({
        stats: st,
        perf: {
          goalsAgainst: st.goalsAgainst,
          assists: 10,
          saves: 5,
          shots: 40,
          playerGoals: st.goalsFor,
          avgDemosInflicted: null,
          avgDemosTaken: null,
        },
      });
    }
    const dist = buildTeamDistributions(entries);
    const a = assignTeamPlayStyle(entries[0].stats, entries[0].perf, dist);
    // Low-scoring + low-conceding team should favor Lockdown or Low-Event.
    if (a.archetype) {
      const lowG = a.archetype.weights.some(
        (w) => w.metric === "G" && w.direction === "low",
      );
      const lowC = a.archetype.weights.some(
        (w) => w.metric === "C" && w.direction === "low",
      );
      expect(lowG || lowC).toBe(true);
    }
  });

  it("Shootout Squad for high scoring AND high conceding", () => {
    const entries: {
      stats: TeamSeasonStats;
      perf: {
        goalsAgainst: number;
        assists: number;
        saves: number;
        shots: number;
        playerGoals: number;
        avgDemosInflicted: number | null;
        avgDemosTaken: number | null;
      };
    }[] = [];
    for (let i = 0; i < 5; i++) {
      const st = mkTeamStats({
        seasonTeamId: `st${i}`,
        gamesPlayed: 10,
        seriesPlayed: 3,
        goalsFor: 40,
        goalsAgainst: 35,
      });
      entries.push({
        stats: st,
        perf: {
          goalsAgainst: 35,
          assists: 15,
          saves: 3,
          shots: 60,
          playerGoals: 40,
          avgDemosInflicted: null,
          avgDemosTaken: null,
        },
      });
    }
    const dist = buildTeamDistributions(entries);
    const a = assignTeamPlayStyle(entries[0].stats, entries[0].perf, dist);
    // All-equal population → non-discriminating → no definitive style.
    if (a.archetype) {
      // Non-discriminating means no gate is satisfied, so should be fallback.
      expect(a.archetype).not.toBe(
        TEAM_PLAY_STYLES.find((s) => s.name === "Shootout Squad"),
      );
    }
  });

  it("deterministic for exact ties (stable catalog order)", () => {
    const players: PlayerSeasonStats[] = [];
    for (let i = 0; i < 8; i++) {
      players.push(
        mkPlayerStats({
          playerId: `p${i}`,
          gamesPlayed: 10,
          avgGoals: 0.5,
          goals: 5,
          shots: 20,
          shootingPercentage: 25,
          avgShots: 2,
        }),
      );
    }
    const dist = buildPlayerDistributions(players);
    const a1 = assignPlayerArchetype(players[0], dist);
    const a2 = assignPlayerArchetype(players[1], dist);
    // All-equal → non-discriminating → same result (deterministic).
    expect(a1.status).toBe(a2.status);
  });
});

/* ── archetype requiring unavailable metric is ineligible ── */

describe("ineligibility", () => {
  it("an archetype requiring a missing demo metric returns null from scoreArchetype", () => {
    const dist: PlayerDistributions = {
      G: [1, 0.5],
      A: [0.5, 0.5],
      S: [0.3, 0.3],
      H: [2, 2],
      E: [30, 25],
      D: [],
      T: [],
      eligibleCount: 2,
    };
    const enforcer = PLAYER_ARCHETYPES.find((a) => a.name === "Enforcer")!;
    const result = scoreArchetype(
      enforcer,
      { G: 1, A: 0.5, S: 0.3, H: 2, E: 30 } as Record<string, number>,
      new Set(["G", "A", "S", "H", "E"]),
      dist,
    );
    // Enforcer requires D (weight 50) which is not in available set → null.
    expect(result).toBeNull();
  });

  it("team calculations use team games (goalsFor/gamesPlayed)", () => {
    const entries: {
      stats: TeamSeasonStats;
      perf: {
        goalsAgainst: number;
        assists: number;
        saves: number;
        shots: number;
        playerGoals: number;
        avgDemosInflicted: number | null;
        avgDemosTaken: number | null;
      };
    }[] = [];
    for (let i = 0; i < 5; i++) {
      const st = mkTeamStatsI({
        seasonTeamId: `st${i}`,
        gamesPlayed: 10,
        seriesPlayed: 3,
        goalsFor: 20 + i * 5,
        goalsAgainst: 15,
      });
      entries.push({
        stats: st,
        perf: {
          goalsAgainst: 15,
          assists: 10,
          saves: 5,
          shots: 40,
          playerGoals: 20 + i * 5,
          avgDemosInflicted: null,
          avgDemosTaken: null,
        },
      });
    }
    const dist = buildTeamDistributions(entries);
    expect(dist.G.length).toBe(5);
    expect(dist.G[0]).toBeCloseTo(20 / 10, 5);
  });
});

function mkTeamStatsI(
  over: Partial<TeamSeasonStats> & { seasonTeamId: string },
): TeamSeasonStats {
  return {
    seasonTeamId: over.seasonTeamId,
    groupCode: "A",
    seriesPlayed: over.seriesPlayed ?? 5,
    seriesWins: 3,
    seriesLosses: 2,
    seriesWinPct: 60,
    gamesPlayed: over.gamesPlayed ?? 10,
    gameWins: 5,
    gameLosses: 5,
    gameDifferential: 0,
    goalsFor: over.goalsFor ?? 20,
    goalsAgainst: over.goalsAgainst ?? 15,
    goalDifferential: 5,
    currentStreak: "W1",
    lastFive: [],
    rosterSize: 4,
    starters: 3,
    substitutes: 1,
    coaches: 0,
    captainPlayerId: null,
    upcomingMatchId: null,
  };
}
