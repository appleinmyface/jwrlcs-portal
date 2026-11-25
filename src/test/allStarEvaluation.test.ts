/**
 * QA All-Star evaluation — differentiated end-to-end integration test.
 *
 * SYNTHETIC fixture — no production records are changed. Reuses the raw
 * differentiated MVP fixture (two teams, A/B/C profiles, 4 series × 4 games).
 * The adapter assembles inputs from the snapshot; the All-Star scoring core
 * and statistical helpers are NOT mocked.
 */

import { describe, it, expect } from "vitest";
import { evaluateAllStar } from "@/lib/league/allStarEvaluation";
import {
  buildMvpFixture,
  uniform,
  type GameSpec,
  type PlayerStatSpec,
} from "./mvpEvaluationFixtures";

/**
 * Build 16 games across 4 distinct series (m1–m4), 4 games each.
 * Series 1–2: st1 wins (blue). Series 3–4: st2 wins (orange).
 * Each team wins 2 series / 8 games. Official scores are 6–5 in every game
 * (own-goal difference; winners are NOT reconstructed from player totals).
 */
function buildBaseFixture(
  st1Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec],
  st2Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec],
): GameSpec[] {
  const games: GameSpec[] = [];
  const winners: ("blue" | "orange")[] = ["blue", "blue", "orange", "orange"];
  for (let s = 0; s < 4; s++) {
    const matchId = `m${s + 1}`;
    for (let k = 0; k < 4; k++) {
      games.push({
        blue: { team: "st1", stats: st1Stats },
        orange: { team: "st2", stats: st2Stats },
        matchId,
        winner: winners[s],
      });
    }
  }
  return games;
}

describe("All-Star evaluation — differentiated six-player fixture", () => {
  it("produces the expected six-player ranking with correct scores and ranks", () => {
    const st1Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("p1a", 3, 1, 1, 600, 8),
      uniform("p2b", 1, 3, 2, 450, 5),
      uniform("p3c", 1, 1, 4, 400, 4),
    ];
    const st2Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("o1a", 3, 1, 1, 600, 8),
      uniform("o2b", 1, 3, 2, 450, 5),
      uniform("o3c", 1, 1, 4, 400, 4),
    ];

    const games = buildBaseFixture(st1Stats, st2Stats);
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ["p1a", "p2b", "p3c", "o1a", "o2b", "o3c"],
      teams: ["st1", "st2"],
    });

    const result = evaluateAllStar(snap, indexes);

    // All six qualify and remain in the full ranking.
    expect(result.qualifiedCount).toBe(6);
    expect(result.ranking.length).toBe(6);
    expect(result.raceSufficient).toBe(true);

    const ids = result.ranking.map((c) => c.playerId).sort();
    expect(ids).toEqual(["o1a", "o2b", "o3c", "p1a", "p2b", "p3c"]);

    // League shooting baseline: 5/17.
    // Per game: A=3, B=1, C=1 → 5 goals; A=8, B=5, C=4 → 17 shots.
    // 16 games × (5 goals, 17 shots) → 80/272 = 5/17.
    const baseline = 5 / 17;

    // Series adjusted shooting (per 4-game series):
    // A: (12 + 20×baseline) / (32 + 20) = (12 + 100/17) / 52 = (204+100)/17 / 52
    //    = (304/17) / 52 = 304 / (17×52) = 304/884 = 76/221
    const seriesAdjA = (12 + 20 * baseline) / (32 + 20);
    const seriesAdjB = (4 + 20 * baseline) / (20 + 20);
    const seriesAdjC = (4 + 20 * baseline) / (16 + 20);
    expect(seriesAdjA).toBeCloseTo(76 / 221, 10);
    expect(seriesAdjB).toBeCloseTo(21 / 85, 10);
    expect(seriesAdjC).toBeCloseTo(14 / 51, 10);

    // Expected scores and consistency.
    const expected: Record<
      string,
      { score: number; consistency: number; rank: number }
    > = {
      p1a: { score: 51.383194357621, consistency: 49.220633575458, rank: 1 },
      o1a: { score: 51.383194357621, consistency: 49.220633575458, rank: 1 },
      p2b: { score: 49.649710078229, consistency: 49.759247564982, rank: 3 },
      o2b: { score: 49.649710078229, consistency: 49.759247564982, rank: 3 },
      p3c: { score: 43.892589906087, consistency: 44.47943796916, rank: 5 },
      o3c: { score: 43.892589906087, consistency: 44.47943796916, rank: 5 },
    };

    for (const [pid, exp] of Object.entries(expected)) {
      const c = result.ranking.find((r) => r.playerId === pid)!;
      expect(c).toBeDefined();
      expect(c.allStarScore).toBeCloseTo(exp.score, 6);
      expect(c.rank).toBe(exp.rank);

      const consistencyComp = c.components.find(
        (comp) => comp.key === "consistency",
      )!;
      expect(consistencyComp.hybridScore).toBeCloseTo(exp.consistency, 6);
    }

    // Shared ranks.
    const ranks = result.ranking.map((c) => c.rank);
    expect(ranks).toEqual([1, 1, 3, 3, 5, 5]);
  });

  it("returned weighted contributions sum to the returned final score", () => {
    const st1Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("p1a", 3, 1, 1, 600, 8),
      uniform("p2b", 1, 3, 2, 450, 5),
      uniform("p3c", 1, 1, 4, 400, 4),
    ];
    const st2Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("o1a", 3, 1, 1, 600, 8),
      uniform("o2b", 1, 3, 2, 450, 5),
      uniform("o3c", 1, 1, 4, 400, 4),
    ];

    const games = buildBaseFixture(st1Stats, st2Stats);
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ["p1a", "p2b", "p3c", "o1a", "o2b", "o3c"],
      teams: ["st1", "st2"],
    });

    const result = evaluateAllStar(snap, indexes);

    for (const c of result.ranking) {
      const sum = c.components.reduce(
        (acc, comp) => acc + comp.weightedContribution,
        0,
      );
      expect(sum).toBeCloseTo(c.allStarScore, 10);
    }
  });

  it("consistency contributes exactly 10% once per candidate", () => {
    const st1Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("p1a", 3, 1, 1, 600, 8),
      uniform("p2b", 1, 3, 2, 450, 5),
      uniform("p3c", 1, 1, 4, 400, 4),
    ];
    const st2Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("o1a", 3, 1, 1, 600, 8),
      uniform("o2b", 1, 3, 2, 450, 5),
      uniform("o3c", 1, 1, 4, 400, 4),
    ];

    const games = buildBaseFixture(st1Stats, st2Stats);
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ["p1a", "p2b", "p3c", "o1a", "o2b", "o3c"],
      teams: ["st1", "st2"],
    });

    const result = evaluateAllStar(snap, indexes);

    for (const c of result.ranking) {
      const consistencyComps = c.components.filter(
        (comp) => comp.key === "consistency",
      );
      expect(consistencyComps).toHaveLength(1);
      expect(consistencyComps[0].weight).toBe(10);
      // Contribution = (10/100) × consistencyScore
      expect(consistencyComps[0].weightedContribution).toBeCloseTo(
        0.1 * consistencyComps[0].hybridScore,
        10,
      );
    }
  });

  it("one complete component breakdown for profile A (p1a)", () => {
    const st1Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("p1a", 3, 1, 1, 600, 8),
      uniform("p2b", 1, 3, 2, 450, 5),
      uniform("p3c", 1, 1, 4, 400, 4),
    ];
    const st2Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("o1a", 3, 1, 1, 600, 8),
      uniform("o2b", 1, 3, 2, 450, 5),
      uniform("o3c", 1, 1, 4, 400, 4),
    ];

    const games = buildBaseFixture(st1Stats, st2Stats);
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ["p1a", "p2b", "p3c", "o1a", "o2b", "o3c"],
      teams: ["st1", "st2"],
    });

    const result = evaluateAllStar(snap, indexes);
    const a1 = result.ranking.find((c) => c.playerId === "p1a")!;

    expect(a1.components).toHaveLength(10);

    const keys = a1.components.map((c) => c.key);
    expect(keys).toContain("goalsPerGame");
    expect(keys).toContain("assistsPerGame");
    expect(keys).toContain("savesPerGame");
    expect(keys).toContain("scorePerGame");
    expect(keys).toContain("shotsPerGame");
    expect(keys).toContain("adjustedShooting");
    expect(keys).toContain("teamImpactShare");
    expect(keys).toContain("teamSeriesWinPct");
    expect(keys).toContain("teamGameWinPct");
    expect(keys).toContain("consistency");

    // Verify weightedContribution = (weight/100) × hybridScore for each.
    for (const comp of a1.components) {
      expect(comp.weightedContribution).toBeCloseTo(
        (comp.weight / 100) * comp.hybridScore,
        10,
      );
    }

    // Goals/Game raw value and weight.
    const goalsComp = a1.components.find((c) => c.key === "goalsPerGame")!;
    expect(goalsComp.rawValue).toBeCloseTo(3, 10);
    expect(goalsComp.weight).toBe(20);

    // Team series-win %: st1 won 2 of 4 series = 0.5.
    const seriesWinComp = a1.components.find(
      (c) => c.key === "teamSeriesWinPct",
    )!;
    expect(seriesWinComp.rawValue).toBeCloseTo(0.5, 10);
    expect(seriesWinComp.weight).toBe(5);

    // Team game-win %: st1 won 8 of 16 games = 0.5.
    const gameWinComp = a1.components.find(
      (c) => c.key === "teamGameWinPct",
    )!;
    expect(gameWinComp.rawValue).toBeCloseTo(0.5, 10);
    expect(gameWinComp.weight).toBe(5);
  });
});
