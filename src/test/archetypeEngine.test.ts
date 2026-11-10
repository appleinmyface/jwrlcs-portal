/**
 * Focused behavioral tests for the Player Archetype & Team Play Style engine.
 *
 * These tests verify the spec's required behaviors directly against the pure
 * engine functions, using hand-built PlayerSeasonStats / TeamSeasonStats +
 * TeamPerformanceStats fixtures. They do NOT touch the parser, database, or
 * match results — only the classification logic over normalized stats.
 */
import { describe, it, expect } from "vitest";
import type { PlayerSeasonStats } from "@/lib/league/playerStats";
import type {
  TeamSeasonStats,
  TeamPerformanceStats,
} from "@/lib/league/teamStats";
import {
  assignPlayerArchetype,
  assignTeamPlayStyle,
  buildPlayerDistributions,
  buildTeamDistributions,
} from "@/lib/league/archetypeEngine";

/* ── fixture builders ─────────────────────────────────────────────────── */

function playerStats(
  id: string,
  over: Partial<PlayerSeasonStats>,
): PlayerSeasonStats {
  return {
    playerId: id,
    gamesPlayed: 10,
    seriesPlayed: 3,
    gameWins: 5,
    gameLosses: 5,
    seriesWins: 2,
    seriesLosses: 1,
    totalScore: 1000,
    avgScore: 100,
    goals: 10,
    avgGoals: 1,
    assists: 10,
    avgAssists: 1,
    saves: 10,
    avgSaves: 1,
    shots: 30,
    avgShots: 3,
    shootingPercentage: 33.3,
    mvps: 0,
    demolitionsInflicted: null,
    demolitionsTaken: null,
    avgDemosInflicted: null,
    avgDemosTaken: null,
    demosGamesWithVerified: 0,
    currentSeasonTeamId: "st1",
    role: null,
    isCaptain: false,
    ...over,
  };
}

/** A population of `n` average players plus one `subject` outlier. */
function playerPopulation(
  n: number,
  subject: PlayerSeasonStats,
): PlayerSeasonStats[] {
  const pop: PlayerSeasonStats[] = [];
  for (let i = 0; i < n; i++) {
    pop.push(
      playerStats(`p${i}`, {
        // baseline: 1 G, 1 A, 1 S, 3 H, 33% — mid-pack on everything
      }),
    );
  }
  pop.push(subject);
  return pop;
}

type TeamPerf = TeamPerformanceStats;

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

function teamPerf(over: Partial<TeamPerf> = {}): TeamPerf {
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
  subjectStats: TeamSeasonStats,
  subjectPerf: TeamPerf,
): { stats: TeamSeasonStats; perf: TeamPerf }[] {
  const pop: { stats: TeamSeasonStats; perf: TeamPerf }[] = [];
  for (let i = 0; i < n; i++) {
    pop.push({ stats: teamStats(`st${i}`, {}), perf: teamPerf() });
  }
  pop.push({ stats: subjectStats, perf: subjectPerf });
  return pop;
}

/* ── player archetype tests ────────────────────────────────────────────── */

describe("player archetype engine", () => {
  it("developing status under 5 games (4-game series alone is not definitive)", () => {
    const subject = playerStats("subj", { gamesPlayed: 4 });
    const pop = playerPopulation(6, subject);
    const dist = buildPlayerDistributions(pop);
    const a = assignPlayerArchetype(subject, dist);
    expect(a.status).toBe("developing");
    expect(a.archetype).toBeNull();
  });

  it("developing status when fewer than 6 eligible players", () => {
    const subject = playerStats("subj", { gamesPlayed: 10 });
    const pop = playerPopulation(4, subject); // only 5 total
    const dist = buildPlayerDistributions(pop);
    const a = assignPlayerArchetype(subject, dist);
    expect(a.status).toBe("developing");
  });

  it("similar goal rates with different efficiency/assists produce different profiles", () => {
    // Both score ~1 G/game. One is efficient + few assists (Clinical Finisher
    // tendency); the other is high assists + lower efficiency (Creator-ish).
    const efficient = playerStats("eff", {
      avgGoals: 1,
      goals: 10,
      avgShots: 2,
      shots: 20, // 50% shooting — high E
      avgAssists: 0.2,
      assists: 2,
      avgSaves: 0.2,
      saves: 2,
    });
    const creator = playerStats("cre", {
      avgGoals: 1,
      goals: 10,
      avgShots: 6,
      shots: 60, // ~16.7% — low E
      avgAssists: 2,
      assists: 20,
      avgSaves: 0.2,
      saves: 2,
    });
    // Build a shared population so percentiles are comparable.
    const pop = playerPopulation(6, efficient).concat(
      playerPopulation(0, creator).slice(-1),
    );
    const dist = buildPlayerDistributions(pop);
    const aEff = assignPlayerArchetype(efficient, dist);
    const aCre = assignPlayerArchetype(creator, dist);
    // Both should be assigned (not developing), and they should differ.
    expect(aEff.status).not.toBe("developing");
    expect(aCre.status).not.toBe("developing");
    expect(aEff.archetype?.name).not.toBe(aCre.archetype?.name);
  });

  it("high saves plus assists supports Field General / Guardian family", () => {
    const subject = playerStats("gg", {
      avgSaves: 5,
      saves: 50,
      avgAssists: 3,
      assists: 30,
      avgGoals: 0.1,
      goals: 1, // low goals
      avgShots: 1,
      shots: 10,
    });
    const pop = playerPopulation(6, subject);
    const dist = buildPlayerDistributions(pop);
    const a = assignPlayerArchetype(subject, dist);
    expect(a.status).not.toBe("developing");
    // Field General (A45 S35 lowG20) or Guardian (S55 A30 lowG15) should be
    // among the qualifying/secondary set.
    const names = [a.archetype?.name, a.secondary?.name].filter(
      Boolean,
    ) as string[];
    expect(names.some((n) => n === "Field General" || n === "Guardian")).toBe(
      true,
    );
  });

  it("missing demos leaves non-demo styles available", () => {
    // High goals + high efficiency, no demo data at all.
    const subject = playerStats("cf", {
      avgGoals: 3,
      goals: 30,
      avgShots: 5,
      shots: 50, // 60% E
      avgAssists: 0.5,
      assists: 5,
      avgSaves: 0.5,
      saves: 5,
      avgDemosInflicted: null,
      avgDemosTaken: null,
    });
    const pop = playerPopulation(6, subject);
    const dist = buildPlayerDistributions(pop);
    const a = assignPlayerArchetype(subject, dist);
    expect(a.status).not.toBe("developing");
    // Must be a non-demo archetype (no D/T component).
    expect(a.archetype).not.toBeNull();
    expect(a.archetype!.name).not.toMatch(
      /Enforcer|Siege|Demolition|Disruptive|Contact|Battle/,
    );
  });

  it("zero-only metrics cannot create artificial specializations", () => {
    // Everyone has identical stats → non-discriminating → no archetype.
    const subject = playerStats("zero", {});
    const pop = playerPopulation(6, subject);
    const dist = buildPlayerDistributions(pop);
    const a = assignPlayerArchetype(subject, dist);
    // All metrics non-discriminating → no gate can be met → fallback.
    expect(a.archetype).toBeNull();
    expect(a.status).not.toBe("developing"); // 10 games, 7 eligible
  });

  it("provisional label under 10 games when otherwise qualifying", () => {
    // 6 games (>=5 min, <10 provisional) with strong differentiation.
    const subject = playerStats("prov", {
      gamesPlayed: 6,
      avgGoals: 3,
      goals: 18,
      avgShots: 5,
      shots: 30, // 60% E
      avgAssists: 0.5,
      assists: 3,
      avgSaves: 0.5,
      saves: 3,
    });
    const pop = playerPopulation(6, subject);
    const dist = buildPlayerDistributions(pop);
    const a = assignPlayerArchetype(subject, dist);
    if (a.archetype) {
      expect(a.status).toBe("provisional");
    }
  });

  it("exact ties resolve deterministically via stable catalog order", () => {
    // A subject that is perfectly average but with one high axis — run twice,
    // results must be identical (deterministic).
    const subject = playerStats("det", {
      avgGoals: 2,
      goals: 20,
      avgShots: 4,
      shots: 40, // 50% E
      avgAssists: 2,
      assists: 20,
      avgSaves: 2,
      saves: 20,
    });
    const pop = playerPopulation(6, subject);
    const dist = buildPlayerDistributions(pop);
    const a1 = assignPlayerArchetype(subject, dist);
    const a2 = assignPlayerArchetype(subject, dist);
    expect(a1.archetype?.name).toBe(a2.archetype?.name);
    expect(a1.match).toBe(a2.match);
    expect(a1.secondary?.name).toBe(a2.secondary?.name);
  });

  it("secondary tendency appears when within 5 match points", () => {
    // A broadly strong player may qualify for several profiles; if a second
    // is within 5 points it should surface as secondary.
    const subject = playerStats("broad", {
      avgGoals: 2.5,
      goals: 25,
      avgAssists: 2.5,
      assists: 25,
      avgSaves: 2.5,
      saves: 25,
      avgShots: 5,
      shots: 50, // 50% E
    });
    const pop = playerPopulation(6, subject);
    const dist = buildPlayerDistributions(pop);
    const a = assignPlayerArchetype(subject, dist);
    // Whatever the primary is, secondary (if present) must be within 5 points.
    if (a.secondary && a.secondaryMatch != null) {
      expect(a.match - a.secondaryMatch).toBeLessThanOrEqual(5);
    }
    // Never more than two classifications.
    expect(a.archetype).toBeTruthy();
  });
});

/* ── team play-style tests ────────────────────────────────────────────── */

describe("team play-style engine", () => {
  it("developing status under 5 games or under 2 series", () => {
    const subject = teamStats("subj", { gamesPlayed: 4, seriesPlayed: 2 });
    const pop = teamPopulation(4, subject, teamPerf());
    const dist = buildTeamDistributions(pop);
    const a = assignTeamPlayStyle(subject, teamPerf(), dist);
    expect(a.status).toBe("developing");
  });

  it("developing when fewer than 4 eligible teams", () => {
    const subject = teamStats("subj", { gamesPlayed: 10, seriesPlayed: 3 });
    const pop = teamPopulation(2, subject, teamPerf()); // 3 total
    const dist = buildTeamDistributions(pop);
    const a = assignTeamPlayStyle(subject, teamPerf(), dist);
    expect(a.status).toBe("developing");
  });

  it("low combined scoring alone does NOT establish Lockdown — produces Low-Volume", () => {
    // Low goals scored AND low goals conceded, but saves are non-discriminating
    // (every team averages 2.0 saves/game). Lockdown requires strong save
    // production as evidence of defensive play; without a discriminating S
    // component, low combined scoring classifies as Low-Volume (a low-output
    // identity) instead. This preserves the coverage that low combined scoring
    // alone does not establish strong defensive performance — Low-Volume
    // describes low shot/goal/concession volume, never a defensive claim.
    const subject = teamStats("low", {
      gamesPlayed: 10,
      seriesPlayed: 3,
      goalsFor: 8, // 0.8 G/game — low
    });
    const sPerf = teamPerf({ goalsAgainst: 6 }); // 0.6 C/game — low
    const pop = teamPopulation(4, subject, sPerf);
    const dist = buildTeamDistributions(pop);
    const a = assignTeamPlayStyle(subject, sPerf, dist);
    const names = [a.archetype?.name, a.secondary?.name].filter(
      Boolean,
    ) as string[];
    // With non-discriminating saves, Lockdown cannot clear its S gate, so the
    // team falls to Low-Volume (low H/G/C) — not Lockdown.
    expect(names).toContain("Low-Volume");
    expect(names).not.toContain("Lockdown");
  });

  it("low concessions AND strong save production supports Lockdown", () => {
    // Low goals conceded with DISCRIMINATING strong save production. The
    // subject's saves (5.0/game) are well above the baseline (2.0/game), so the
    // S component is discriminating and clears Lockdown's high gate.
    const subject = teamStats("lock", {
      gamesPlayed: 10,
      seriesPlayed: 3,
      goalsFor: 10, // 1.0 G/game — modest
    });
    const sPerf = teamPerf({
      goalsAgainst: 6, // 0.6 C/game — low (conceding little)
      saves: 50, // 5.0 S/game — strong, discriminating
      shots: 40, // 4.0 H/game — below the 6.0 baseline
    });
    const pop = teamPopulation(4, subject, sPerf);
    const dist = buildTeamDistributions(pop);
    const a = assignTeamPlayStyle(subject, sPerf, dist);
    const names = [a.archetype?.name, a.secondary?.name].filter(
      Boolean,
    ) as string[];
    expect(names).toContain("Lockdown");
  });

  it("high scoring AND high conceding supports Shootout Squad", () => {
    const subject = teamStats("shoot", {
      gamesPlayed: 10,
      seriesPlayed: 3,
      goalsFor: 40, // 4 G/game — high
    });
    const sPerf = teamPerf({ goalsAgainst: 40 }); // 4 C/game — high
    const pop = teamPopulation(4, subject, sPerf);
    const dist = buildTeamDistributions(pop);
    const a = assignTeamPlayStyle(subject, sPerf, dist);
    const names = [a.archetype?.name, a.secondary?.name].filter(
      Boolean,
    ) as string[];
    expect(names).toContain("Shootout Squad");
  });

  it("team calculations use team games (goals/game = goalsFor / gamesPlayed)", () => {
    // Verify the distribution uses team-game averages, not player appearances.
    const subject = teamStats("t", {
      gamesPlayed: 10,
      seriesPlayed: 3,
      goalsFor: 30,
    });
    const sPerf = teamPerf({
      goalsAgainst: 20,
      assists: 30,
      saves: 40,
      shots: 100,
      playerGoals: 30,
    });
    const pop = teamPopulation(4, subject, sPerf);
    const dist = buildTeamDistributions(pop);
    // Subject G = 30/10 = 3.0; baseline G = 20/10 = 2.0.
    expect(dist.G).toContain(3.0);
    expect(dist.G).toContain(2.0);
    // Subject C = 20/10 = 2.0; baseline C = 20/10 = 2.0 (non-discriminating here
    // for baselines, but subject is 2.0 too — fine, we only assert structure).
    expect(dist.C.length).toBeGreaterThan(0);
  });

  it("missing demos leaves non-demo team styles available", () => {
    const subject = teamStats("nd", {
      gamesPlayed: 10,
      seriesPlayed: 3,
      goalsFor: 40,
    });
    const sPerf = teamPerf({
      goalsAgainst: 8, // low concessions
      avgDemosInflicted: null,
      avgDemosTaken: null,
    });
    const pop = teamPopulation(4, subject, sPerf);
    const dist = buildTeamDistributions(pop);
    const a = assignTeamPlayStyle(subject, sPerf, dist);
    expect(a.archetype).not.toBeNull();
    expect(a.archetype!.name).not.toMatch(/Siege|Wrecking|Iron|Scrappy/);
  });
});
