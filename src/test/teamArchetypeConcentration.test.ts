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
function teamPerf(
  over: Partial<TeamPerformanceStats> = {},
): TeamPerformanceStats {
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
    pop.push({ stats: teamStats(`comparison-${i}`, {}), perf: teamPerf() });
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
    {
      id: stId,
      season_id: seasonId,
      team_id: "t1",
      group_code: "A",
      group_seed: null,
      playoff_seed: null,
    },
    {
      id: "st2",
      season_id: seasonId,
      team_id: "t2",
      group_code: "A",
      group_seed: null,
      playoff_seed: null,
    },
  ];
  const allPlayerIds = new Set<string>();
  for (const g of opts.games)
    for (const r of g.rows) allPlayerIds.add(r.playerId);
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
    // A substitute (p4) appears in only two games with strong production.
    // Because only authoritative starters are OMA candidates, p4 can never be
    // the named carry regardless of output. Substitute production IS included
    // in the team totals (per spec), so the substitute's contribution is kept
    // realistic — not so extreme that it dilutes p1's concentration below the
    // 45% gate. This isolates the eligibility rule (substitutes are not
    // candidates) from the share calculation.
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
            { playerId: "p4", goals: 2, assists: 2, score: 400 },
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
    // p4 (substitute) is never a candidate, so the carry is p1.
    expect(ctx?.playerId).toBe("p1");
    // p4 must never be the named carry even though it scored in two games.
    expect(ctx?.playerId).not.toBe("p4");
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

  it("unequal appearances with comparable per-game production does NOT manufacture concentration", () => {
    // Three starters play DIFFERENT numbers of games (6, 5, 4) but produce
    // equivalent output PER APPEARANCE (2 goals + 2 assists each). Remaining
    // lineup slots are filled by a legitimate substitute (p4) so every game
    // has exactly three participants with complete statistics. Playing more
    // games alone must not manufacture a carry relationship: p1's
    // goals-plus-assists share stays well below the 45% gate because teammates
    const sub = { goals: 2, assists: 2, score: 400 };
    const mk = (p1: boolean, p2: boolean, p3: boolean, p4: boolean) => {
      const rows = [];
      if (p1) rows.push({ playerId: "p1", ...sub });
      if (p2) rows.push({ playerId: "p2", ...sub });
      if (p3) rows.push({ playerId: "p3", ...sub });
      if (p4) rows.push({ playerId: "p4", ...sub });
      return rows;
    };
    const { snapshot, indexes } = buildConcentrationSnapshot({
      starterPlayerIds: ["p1", "p2", "p3"],
      games: [
        { id: "g1", matchId: "m1", rows: mk(true, true, true, false) },
        { id: "g2", matchId: "m1", rows: mk(true, true, true, false) },
        { id: "g3", matchId: "m2", rows: mk(true, true, true, false) },
        { id: "g4", matchId: "m2", rows: mk(true, true, false, true) },
        { id: "g5", matchId: "m3", rows: mk(true, true, false, true) },
        { id: "g6", matchId: "m3", rows: mk(true, false, true, true) },
      ],
    });

    // Assert the fixture's actual participation: p1 plays 6, p2 plays 5,
    // p3 plays 4, and every game has exactly three st1 participants.
    const appearances = (playerId: string) =>
      new Set(
        snapshot.stats
          .filter((row) => row.player_id === playerId)
          .map((row) => row.game_id),
      ).size;

    expect(["p1", "p2", "p3"].map(appearances)).toEqual([6, 5, 4]);

    for (const game of snapshot.games) {
      const participants = new Set(
        snapshot.stats
          .filter(
            (row) => row.game_id === game.id && row.season_team_id === "st1",
          )
          .map((row) => row.player_id),
      );
      expect(participants.size).toBe(3);
    }

    const ctx = evaluateOneManArmy("st1", 6, snapshot, indexes);
    // p1 plays all 6 games but teammates produce comparably per appearance, so
    // p1's share stays below the 45% gate — no carry.
    expect(ctx).toBeNull();
  });

  it("balanced baseline: all three starters play all games with equal output (no concentration)", () => {
    // Separate balanced baseline: every starter plays every game with equal
    // per-game output. p1's share is ~33% — below the 45% gate, so no OMA.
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

  it("missing teammate statistics prevents unsupported share calculations", () => {
    // p1 has strong production. In two games a teammate (p2) is absent, so
    // those games have fewer participants but p1's row and the present
    // teammates' rows are still complete. The evaluator counts only games
    // where p1 actually appeared with complete participant rows. p1's share
    // is computed from the same shared games — a missing teammate does not
    // inflate p1's share because the absent teammate contributes nothing to
    // the denominator in those games. p1 still qualifies (6 games, strong
    // concentration), proving the calculation uses complete-denominator games
    // and does not crash on partial lineups.
    const dom = { goals: 3, assists: 3, score: 600 };
    const sup = { goals: 1, assists: 1, score: 200 };
    const { snapshot, indexes } = buildConcentrationSnapshot({
      starterPlayerIds: ["p1", "p2", "p3"],
      games: [
        // m1: complete (all three starters)
        {
          id: "g1",
          matchId: "m1",
          rows: [
            { playerId: "p1", ...dom },
            { playerId: "p2", ...sup },
            { playerId: "p3", ...sup },
          ],
        },
        {
          id: "g2",
          matchId: "m1",
          rows: [
            { playerId: "p1", ...dom },
            { playerId: "p2", ...sup },
            { playerId: "p3", ...sup },
          ],
        },
        // m2: p2 absent (partial lineup, but present rows are complete)
        {
          id: "g3",
          matchId: "m2",
          rows: [
            { playerId: "p1", ...dom },
            { playerId: "p3", ...sup },
          ],
        },
        {
          id: "g4",
          matchId: "m2",
          rows: [
            { playerId: "p1", ...dom },
            { playerId: "p3", ...sup },
          ],
        },
        // m3: complete
        {
          id: "g5",
          matchId: "m3",
          rows: [
            { playerId: "p1", ...dom },
            { playerId: "p2", ...sup },
            { playerId: "p3", ...sup },
          ],
        },
        {
          id: "g6",
          matchId: "m3",
          rows: [
            { playerId: "p1", ...dom },
            { playerId: "p2", ...sup },
            { playerId: "p3", ...sup },
          ],
        },
      ],
    });
    const ctx = evaluateOneManArmy("st1", 6, snapshot, indexes);
    // p1 appeared in all 6 games with complete rows; the absent p2 in games
    // 3-4 simply contributes nothing to those games' denominators. p1's G+A
    // share (36 of 36+4+8+... ) comfortably clears the 45% gate.
    expect(ctx).not.toBeNull();
    expect(ctx!.playerId).toBe("p1");
    expect(ctx!.gamesPlayed).toBe(6);
    expect(ctx!.goalAssistShare).toBeGreaterThanOrEqual(0.45);
  });

  it("a teammate row with non-integer/missing score is skipped (no unsupported share)", () => {
    // A genuinely incomplete teammate row (NaN score) must cause the whole
    // game to be skipped for the candidate's share denominator, rather than
    // producing a NaN/unsupported share. We craft one game where p2's score
    // is NaN; that game is excluded, so p1 is evaluated over the remaining
    // complete games.
    const dom = { goals: 3, assists: 3, score: 600 };
    const sup = { goals: 1, assists: 1, score: 200 };
    const { snapshot, indexes } = buildConcentrationSnapshot({
      starterPlayerIds: ["p1", "p2", "p3"],
      games: [
        {
          id: "g1",
          matchId: "m1",
          rows: [
            { playerId: "p1", ...dom },
            { playerId: "p2", ...sup },
            { playerId: "p3", ...sup },
          ],
        },
        {
          id: "g2",
          matchId: "m1",
          rows: [
            { playerId: "p1", ...dom },
            { playerId: "p2", ...sup },
            { playerId: "p3", ...sup },
          ],
        },
        // g3: p2's score is NaN (incomplete row) → game skipped for p1
        {
          id: "g3",
          matchId: "m2",
          rows: [
            { playerId: "p1", ...dom },
            { playerId: "p2", goals: 1, assists: 1, score: NaN },
            { playerId: "p3", ...sup },
          ],
        },
        {
          id: "g4",
          matchId: "m2",
          rows: [
            { playerId: "p1", ...dom },
            { playerId: "p2", ...sup },
            { playerId: "p3", ...sup },
          ],
        },
        {
          id: "g5",
          matchId: "m3",
          rows: [
            { playerId: "p1", ...dom },
            { playerId: "p2", ...sup },
            { playerId: "p3", ...sup },
          ],
        },
        {
          id: "g6",
          matchId: "m3",
          rows: [
            { playerId: "p1", ...dom },
            { playerId: "p2", ...sup },
            { playerId: "p3", ...sup },
          ],
        },
      ],
    });
    const ctx = evaluateOneManArmy("st1", 6, snapshot, indexes);
    // The incomplete game (g3) is skipped, so p1 is evaluated over 5 games.
    expect(ctx).not.toBeNull();
    expect(ctx!.gamesPlayed).toBe(5);
    // The share must be a finite, supported number (no NaN from the bad row).
    expect(Number.isFinite(ctx!.goalAssistShare)).toBe(true);
    expect(Number.isFinite(ctx!.scoreShare)).toBe(true);
  });

  it("conflicting duplicate records with no provenance are excluded (reduced sample)", () => {
    // Two conflicting rows for the same player in the same game with different
    // values and NO provenance signal. Per the data-quality policy, an
    // ambiguous observation with no authoritative revision is EXCLUDED from the
    // affected contribution calculation rather than guessed — array order
    // never decides the contribution. The candidate is evaluated over the
    // remaining complete games (5 of 6).
    const base = omaFixture();
    const conflictStats = [
      ...base.snapshot.stats,
      {
        id: "stat-g1-p1-zzz",
        game_id: "g1",
        player_id: "p1",
        season_team_id: "st1",
        score: 9999,
        goals: 99,
        assists: 99,
        saves: 0,
        shots: 5,
        is_mvp: false,
      },
    ];
    // Reorder so the conflicting (higher-id) row comes FIRST in the array —
    // array order must not change the outcome.
    conflictStats.sort((a, b) => {
      if (
        a.game_id === "g1" &&
        b.game_id === "g1" &&
        a.player_id === "p1" &&
        b.player_id === "p1"
      ) {
        return -1;
      }
      return 0;
    });
    const snap: PublicSnapshot = { ...base.snapshot, stats: conflictStats };
    const idx = buildIndexes(snap);
    const ctx = evaluateOneManArmy("st1", 6, snap, idx);
    // The ambiguous game (g1) is excluded, so p1 is evaluated over 5 games.
    expect(ctx).not.toBeNull();
    expect(ctx!.playerId).toBe("p1");
    expect(ctx!.gamesPlayed).toBe(5);
    // The inflated 99/99 row did not inflate p1's totals (finite share).
    expect(Number.isFinite(ctx!.goalAssistShare)).toBe(true);
  });

  it("conflicting duplicate records resolve to the higher-provenance row", () => {
    // Two conflicting rows for the same player in the same game, but one carries
    // a higher provenance ("parser_verified") than the other (none). The
    // higher-provenance row is authoritative regardless of array order, so the
    // game is retained (not excluded) and the candidate is evaluated over all
    // 6 games using the authoritative values.
    const base = omaFixture();
    // Replace p1's g1 row with two conflicting rows: an authoritative
    // (parser_verified) DOM row and a non-authoritative inflated row.
    const withoutG1P1 = base.snapshot.stats.filter(
      (s) => !(s.game_id === "g1" && s.player_id === "p1"),
    );
    const conflictStats = [
      ...withoutG1P1,
      {
        id: "stat-g1-p1-low",
        game_id: "g1",
        player_id: "p1",
        season_team_id: "st1",
        score: 600,
        goals: 3,
        assists: 3,
        saves: 0,
        shots: 5,
        is_mvp: false,
        demolitions_inflicted_source: "parser_verified",
      },
      {
        id: "stat-g1-p1-zzz",
        game_id: "g1",
        player_id: "p1",
        season_team_id: "st1",
        score: 9999,
        goals: 99,
        assists: 99,
        saves: 0,
        shots: 5,
        is_mvp: false,
      },
    ];
    // Insert the inflated (non-authoritative) row FIRST — order must not matter.
    conflictStats.sort((a, b) => {
      if (
        a.game_id === "g1" &&
        b.game_id === "g1" &&
        a.player_id === "p1" &&
        b.player_id === "p1"
      ) {
        return a.id === "stat-g1-p1-zzz" ? -1 : 1;
      }
      return 0;
    });
    const snap: PublicSnapshot = { ...base.snapshot, stats: conflictStats };
    const idx = buildIndexes(snap);
    const ctx = evaluateOneManArmy("st1", 6, snap, idx);
    // The authoritative DOM row wins, so the game is retained (6 games) and the
    // inflated 99/99 values are ignored.
    expect(ctx?.playerId).toBe("p1");
    expect(ctx!.gamesPlayed).toBe(6);
  });

  it("missing lineup context makes OMA/3HA unavailable (disclosed, not silent)", () => {
    const subject = teamStats("ctx", { gamesPlayed: 10, seriesPlayed: 3 });
    const sPerf = teamPerf();
    const pop = teamPopulation(4, subject, sPerf);
    const dist = buildTeamDistributions(pop);
    const a = assignTeamPlayStyle(subject, sPerf, dist, {}, {});
    expect(a.contributionTrait).toBeNull();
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

  it("lineup context adds an OMA trait without replacing the primary style", () => {
    const { snapshot, indexes } = omaFixture();
    const stats = teamStats("st1", {
      gamesPlayed: 6,
      seriesPlayed: 3,
      goalsFor: 24,
    });
    const perf = teamPerf({ gamesPlayed: 6, goalsFor: 24 });
    const pop = teamPopulation(4, stats, perf);
    const dist = buildTeamDistributions(pop);
    const a = assignTeamPlayStyle(stats, perf, dist, {}, { snapshot, indexes });
    expect(a.contributionTrait).not.toBeNull();
    expect(a.contributionTrait?.oneManArmy?.playerId).toBe("p1");

    const withoutLineupContext = assignTeamPlayStyle(stats, perf, dist, {}, {});

    expect(withoutLineupContext.archetype).toBeTruthy();
    expect(a.archetype).toEqual(withoutLineupContext.archetype);
    expect(["One Man Army", "Three-Headed Attack"]).not.toContain(
      a.archetype?.name,
    );
  });
});

it("a high-output substitute that dilutes the starter below the gate yields NO carry", () => {
  // Negative regression: the substitute's legitimate production stays in the
  // team denominators (per spec). When that production is high enough to
  // push the eligible starter (p1) below the 45% goals-plus-assists gate,
  // One Man Army must NOT be awarded — the correct result is that nobody
  // qualifies. Substitute production is NOT reduced to make a starter qualify.
  const { snapshot, indexes } = buildConcentrationSnapshot({
    starterPlayerIds: ["p1", "p2", "p3"],
    games: [
      // m1: p4 (substitute) produces heavily in both games, diluting p1.
      ...[1, 2].map((i) => ({
        id: `g${i}`,
        matchId: "m1",
        rows: [
          { playerId: "p1", ...DOM },
          { playerId: "p2", ...SUP },
          { playerId: "p3", ...SUP },
          { playerId: "p4", goals: 6, assists: 6, score: 1200 },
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
  // p1's G+A = 6*(3+3) = 36. Team G+A = 36 + 12 [p2] + 12 [p3] + 24 [p4] = 84.
  // p1 share = 36/84 ≈ 42.9% < 45% gate → no carry. The substitute is never a
  // candidate, so nobody is named.
  expect(ctx).toBeNull();
});
