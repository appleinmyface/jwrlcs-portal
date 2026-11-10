/**
 * Lineup-concentration archetype tests (One Man Army / Three-Headed Attack).
 *
 * Synthetic fixtures (hand-built PublicSnapshot) — not real match data.
 */
import { describe, it, expect } from "vitest";
import type {
  TeamSeasonStats,
  TeamPerformanceStats,
} from "@/lib/league/teamStats";
import {
  assignTeamPlayStyle,
  buildTeamDistributions,
} from "@/lib/league/archetypeEngine";
import {
  evaluateOneManArmy,
  evaluateThreeHeadedAttack,
} from "@/lib/league/teamArchetypeContext";
import {
  buildIndexes,
  type PublicSnapshot,
  type PubGame,
  type PubStat,
  type PubMembership,
  type PubMatch,
} from "@/lib/supabase/publicSnapshotTypes";

function teamStats(
  seasonTeamId: string,
  over: Partial<TeamSeasonStats>,
): TeamSeasonStats {
  return {
    seasonTeamId,
    groupCode: "A",
    seriesPlayed: 3,
    seriesWins: 2,
    seriesLosses: 1,
    seriesWinPct: 66.7,
    gamesPlayed: 10,
    gameWins: 5,
    gameLosses: 5,
    gameDifferential: 0,
    goalsFor: 20,
    goalsAgainst: 20,
    goalDifferential: 0,
    currentStreak: "W1",
    lastFive: ["W", "L", "W", "L", "W"],
    rosterSize: 3,
    starters: 3,
    substitutes: 0,
    coaches: 0,
    captainPlayerId: null,
    upcomingMatchId: null,
    ...over,
  };
}
function teamPerf(over: Partial<TeamPerformanceStats> = {}): TeamPerformanceStats {
  return {
    playerScore: 200,
    goalsFor: 20,
    goalsAgainst: 20,
    assists: 20,
    saves: 20,
    shots: 60,
    playerGoals: 20,
    shootingPercentage: 33.3,
    gamesPlayed: 10,
    demolitionsInflicted: null,
    demolitionsTaken: null,
    avgDemosInflicted: null,
    avgDemosTaken: null,
    demosGamesWithVerified: 0,
    demosTotalEligible: 10,
    demosInflictedCoveredGames: 0,
    demosTakenCoveredGames: 0,
    demosEligibleTeamGames: 10,
    ...over,
  };
}
function teamPopulation(
  n: number,
  sStats: TeamSeasonStats,
  sPerf: TeamPerformanceStats,
) {
  const pop: { stats: TeamSeasonStats; perf: TeamPerformanceStats }[] = [];
  for (let i = 0; i < n; i++)
    pop.push({ stats: teamStats(`st${i}`, {}), perf: teamPerf() });
  pop.push({ stats: sStats, perf: sPerf });
  return pop;
}

function buildConcentrationSnapshot(opts: {
  games: {
    id: string;
    matchId: string;
    rows: { playerId: string; goals: number; assists: number; score: number }[];
  }[];
  starterPlayerIds: string[];
}): { snapshot: PublicSnapshot; indexes: ReturnType<typeof buildIndexes> } {
  const seasonId = "s1";
  const stId = "st1";
  const seasons = [
    { id: seasonId, name: "Season 1", season_number: 1, status: "active" },
  ];
  const teams = [
    {
      id: "t1",
      name: "Team One",
      slug: "team-one",
      abbreviation: "T1",
      logo_url: null,
      primary_color: "#365B9C",
      secondary_color: null,
    },
    {
      id: "t2",
      name: "Team Two",
      slug: "team-two",
      abbreviation: "T2",
      logo_url: null,
      primary_color: "#9C365B",
      secondary_color: null,
    },
  ];
  const seasonTeams = [
    { id: stId, season_id: seasonId, team_id: "t1", group_code: "A", group_seed: null, playoff_seed: null },
    { id: "st2", season_id: seasonId, team_id: "t2", group_code: "A", group_seed: null, playoff_seed: null },
  ];
  const allPlayerIds = new Set<string>();
  for (const g of opts.games) for (const r of g.rows) allPlayerIds.add(r.playerId);
  const players = [...allPlayerIds].map((pid) => ({
    id: pid,
    display_name: `Player ${pid}`,
    slug: `player-${pid}`,
    discord_username: null,
    official_jwrl_rating: null,
    country_code: null,
  }));
  const memberships: PubMembership[] = [];
  for (const pid of opts.starterPlayerIds) {
    memberships.push({
      id: `m-${pid}`,
      season_id: seasonId,
      season_team_id: stId,
      player_id: pid,
      membership_role: "starter",
      membership_status: "active",
      is_captain: false,
      joined_at: null,
      ended_at: null,
    });
  }
  for (const pid of allPlayerIds) {
    if (!opts.starterPlayerIds.includes(pid)) {
      memberships.push({
        id: `m-sub-${pid}`,
        season_id: seasonId,
        season_team_id: stId,
        player_id: pid,
        membership_role: "substitute",
        membership_status: "active",
        is_captain: false,
        joined_at: null,
        ended_at: null,
      });
    }
  }
  const matches: PubMatch[] = [];
  const games: PubGame[] = [];
  const stats: PubStat[] = [];
  const matchIds = new Set<string>();
  for (const g of opts.games) {
    matchIds.add(g.matchId);
    games.push({
      id: g.id,
      match_id: g.matchId,
      game_number: 1,
      blue_season_team_id: stId,
      orange_season_team_id: "st2",
      blue_score: 5,
      orange_score: 3,
      winner_season_team_id: stId,
      status: "completed",
      played_at: null,
      duration_seconds: null,
      overtime_seconds: null,
      publication_state: "published",
    });
    for (const r of g.rows) {
      stats.push({
        id: `stat-${g.id}-${r.playerId}`,
        game_id: g.id,
        player_id: r.playerId,
        season_team_id: stId,
        score: r.score,
        goals: r.goals,
        assists: r.assists,
        saves: 0,
        shots: 5,
        is_mvp: false,
      });
    }
  }
  for (const mid of matchIds) {
    matches.push({
      id: mid,
      season_id: seasonId,
      match_code: mid,
      phase: "regular",
      group_code: "A",
      round_number: null,
      round_name: null,
      bracket_side: null,
      bracket_position: null,
      home_season_team_id: stId,
      away_season_team_id: "st2",
      home_source_match_id: null,
      away_source_match_id: null,
      home_source_outcome: null,
      away_source_outcome: null,
      is_bracket_reset: false,
      best_of: 3,
      scheduled_at: null,
      status: "completed",
      home_series_wins: 2,
      away_series_wins: 0,
      winner_season_team_id: stId,
      completed_at: null,
      publication_state: "published",
      notes: null,
    });
  }
  const snapshot: PublicSnapshot = {
    seasons,
    selectedSeasonId: seasonId,
    teams,
    seasonTeams,
    players,
    accounts: [],
    memberships,
    matches,
    games,
    stats,
    transactions: [],
  };
  return { snapshot, indexes: buildIndexes(snapshot) };
}

const DOM = { goals: 3, assists: 3, score: 600 };
const SUP = { goals: 1, assists: 1, score: 200 };

function omaFixture() {
  return buildConcentrationSnapshot({
    starterPlayerIds: ["p1", "p2", "p3"],
    games: [
      ...[1, 2].map((i) => ({
        id: `g${i}`,
        matchId: "m1",
        rows: [
          { playerId: "p1", ...DOM },
          { playerId: "p2", ...SUP },
          { playerId: "p3", ...SUP },
        ],
      })),
      ...[3, 4].map((i) => ({
        id: `g${i}`,
        matchId: "m2",
        rows: [
          { playerId: "p1", ...DOM },
          { playerId: "p2", ...SUP },
          { playerId: "p3", ...SUP },
        ],
      })),
      ...[5, 6].map((i) => ({
        id: `g${i}`,
        matchId: "m3",
        rows: [
          { playerId: "p1", ...DOM },
          { playerId: "p2", ...SUP },
          { playerId: "p3", ...SUP },
        ],
      })),
    ],
  });
}

describe("lineup-concentration archetypes (One Man Army / Three-Headed Attack)", () => {
  it("One Man Army qualifies through repeated concentration", () => {
    const { snapshot, indexes } = omaFixture();
    const ctx = evaluateOneManArmy("st1", 6, snapshot, indexes);
    expect(ctx).not.toBeNull();
    expect(ctx!.playerId).toBe("p1");
    expect(ctx!.goalAssistShare).toBeGreaterThanOrEqual(0.45);
    expect(ctx!.scoreShare).toBeGreaterThanOrEqual(0.4);
    expect(ctx!.leadMargin).toBeGreaterThanOrEqual(0.15);
    expect(ctx!.seriesCount).toBeGreaterThanOrEqual(2);
    expect(ctx!.playerSlug).toBe("player-p1");
  });

  it("a high-scoring two-game substitute does NOT become the carry", () => {
    const { snapshot, indexes } = buildConcentrationSnapshot({
      starterPlayerIds: ["p1", "p2", "p3"],
      games: [
        ...[1, 2].map((i) => ({
          id: `g${i}`,
          matchId: "m1",
          rows: [
            { playerId: "p1", ...DOM },
            { playerId: "p2", ...SUP },
            { playerId: "p3", ...SUP },
            { playerId: "p4", goals: 10, assists: 10, score: 1000 },
          ],
        })),
        ...[3, 4].map((i) => ({
          id: `g${i}`,
          matchId: "m2",
          rows: [
            { playerId: "p1", ...DOM },
            { playerId: "p2", ...SUP },
            { playerId: "p3", ...SUP },
          ],
        })),
        ...[5, 6].map((i) => ({
          id: `g${i}`,
          matchId: "m3",
          rows: [
            { playerId: "p1", ...DOM },
            { playerId: "p2", ...SUP },
            { playerId: "p3", ...SUP },
          ],
        })),
      ],
    });
    const ctx = evaluateOneManArmy("st1", 6, snapshot, indexes);
    expect(ctx?.playerId).toBe("p1");
  });

  it("Three-Headed Attack qualifies with balanced productive distribution", () => {
    const { snapshot, indexes } = buildConcentrationSnapshot({
      starterPlayerIds: ["p1", "p2", "p3"],
      games: [1, 2, 3, 4, 5, 6].map((i) => ({
        id: `g${i}`,
        matchId: i <= 2 ? "m1" : i <= 4 ? "m2" : "m3",
        rows: [
          { playerId: "p1", goals: 2, assists: 2, score: 400 },
          { playerId: "p2", goals: 2, assists: 2, score: 400 },
          { playerId: "p3", goals: 2, assists: 2, score: 400 },
        ],
      })),
    });
    expect(evaluateOneManArmy("st1", 6, snapshot, indexes)).toBeNull();
    const tha = evaluateThreeHeadedAttack("st1", 6, snapshot, indexes);
    expect(tha).not.toBeNull();
    expect(tha!.starterCount).toBeGreaterThanOrEqual(3);
    expect(tha!.topShare).toBeLessThanOrEqual(0.38);
  });

  it("unequal appearances with comparable production does NOT manufacture concentration", () => {
    // All three starters play all 6 games with equal per-game output. p1 plays
    // every game but so do p2 and p3, so p1's share stays ~33% — below the 45%
    // gate. Unequal appearances alone (p1 in all games) do not manufacture a
    // carry when teammates produce comparably.
    const { snapshot, indexes } = buildConcentrationSnapshot({
      starterPlayerIds: ["p1", "p2", "p3"],
      games: [1, 2, 3, 4, 5, 6].map((i) => ({
        id: `g${i}`,
        matchId: i <= 2 ? "m1" : i <= 4 ? "m2" : "m3",
        rows: [
          { playerId: "p1", goals: 2, assists: 2, score: 400 },
          { playerId: "p2", goals: 2, assists: 2, score: 400 },
          { playerId: "p3", goals: 2, assists: 2, score: 400 },
        ],
      })),
    });
    const ctx = evaluateOneManArmy("st1", 6, snapshot, indexes);
    expect(ctx).toBeNull();
  });

  it("missing lineup context makes OMA/3HA unavailable (disclosed, not silent)", () => {
    const subject = teamStats("ctx", { gamesPlayed: 10, seriesPlayed: 3 });
    const sPerf = teamPerf();
    const pop = teamPopulation(4, subject, sPerf);
    const dist = buildTeamDistributions(pop);
    const a = assignTeamPlayStyle(subject, sPerf, dist, {}, {});
    expect(a.oneManArmy).toBeNull();
    expect(a.threeHeadedAttack).toBeNull();
    if (!a.archetype) {
      expect(a.fallbackReason).toContain("Lineup-concentration");
    }
  });

  it("duplicate stat rows do not change the OMA result", () => {
    const base = omaFixture();
    const dupStats = [
      ...base.snapshot.stats,
      ...base.snapshot.stats.map((s) => ({ ...s, id: `${s.id}-dup` })),
    ];
    const snap: PublicSnapshot = { ...base.snapshot, stats: dupStats };
    const idx = buildIndexes(snap);
    const ctx = evaluateOneManArmy("st1", 6, snap, idx);
    expect(ctx?.playerId).toBe("p1");
  });

  it("assignTeamPlayStyle surfaces OMA as primary with context", () => {
    const { snapshot, indexes } = omaFixture();
    const stats = teamStats("st1", { gamesPlayed: 6, seriesPlayed: 3, goalsFor: 24 });
    const perf = teamPerf({ gamesPlayed: 6, goalsFor: 24 });
    const pop = teamPopulation(4, stats, perf);
    const dist = buildTeamDistributions(pop);
    const a = assignTeamPlayStyle(stats, perf, dist, {}, { snapshot, indexes });
    expect(a.oneManArmy).not.toBeNull();
    expect(a.oneManArmy?.playerId).toBe("p1");
  });
});