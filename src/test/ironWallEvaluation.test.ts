/**
 * QA Iron Wall snapshot-adapter integration test.
 *
 * SYNTHETIC fixtures. No production records are changed.
 *
 * Reuses the established differentiated six-player fixture (two teams, A/B/C
 * profiles, 16 games across 4 series, 6–5 official scores, eight wins per
 * team) with verified demolition records.
 *
 * Expected results (from the consolidated awards plan):
 *   Profile C: Iron Wall 68.503373819163, Consistency 68.201754385965, rank 1
 *   Profile B: Iron Wall 47.403846153846, Consistency 47.115384615385, rank 3
 *   Profile A: Iron Wall 26.750000000000, Consistency 26.666666666667, rank 5
 */

import { describe, it, expect } from "vitest";
import {
  buildMvpFixture,
  uniform,
  type GameSpec,
  type PlayerStatSpec,
} from "./mvpEvaluationFixtures";
import { evaluateIronWall } from "@/lib/league/ironWallEvaluation";
import { computeDemolitionBaseline } from "@/lib/league/adjustedDemolitions";

/* ── fixture ─────────────────────────────────────────────────────────────── */

/** 16 games across 4 series, alternating blue/orange so each team is blue 8
 *  times and orange 8 times. Each team wins 8 games (6–5). */
function buildIronWallFixture(
  st1Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec],
  st2Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec],
): GameSpec[] {
  const games: GameSpec[] = [];
  const defaultWinners: ("blue" | "orange")[] = [
    "blue",
    "blue",
    "orange",
    "orange",
  ];
  for (let s = 0; s < 4; s++) {
    const matchId = `m${s + 1}`;
    for (let k = 0; k < 4; k++) {
      const gi = s * 4 + k;
      const st1IsBlue = gi % 2 === 0;
      const winner = defaultWinners[gi % 4];
      const blueScore = winner === "blue" ? 6 : 5;
      const orangeScore = winner === "blue" ? 5 : 6;
      if (st1IsBlue) {
        games.push({
          blue: { team: "st1", stats: st1Stats },
          orange: { team: "st2", stats: st2Stats },
          matchId,
          winner,
          blueScore,
          orangeScore,
        });
      } else {
        games.push({
          blue: { team: "st2", stats: st2Stats },
          orange: { team: "st1", stats: st1Stats },
          matchId,
          winner,
          blueScore,
          orangeScore,
        });
      }
    }
  }
  return games;
}

const ST1: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
  uniform("p1a", 3, 1, 1, 600, 8, 1, "manual"),
  uniform("p2b", 1, 3, 2, 450, 5, 2, "manual"),
  uniform("p3c", 1, 1, 4, 400, 4, 3, "manual"),
];
const ST2: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
  uniform("o1a", 3, 1, 1, 600, 8, 1, "manual"),
  uniform("o2b", 1, 3, 2, 450, 5, 2, "manual"),
  uniform("o3c", 1, 1, 4, 400, 4, 3, "manual"),
];
const PLAYERS = ["p1a", "p2b", "p3c", "o1a", "o2b", "o3c"];
const TEAMS = ["st1", "st2"];

const APPROX = 1e-6;

describe("Iron Wall adapter integration", () => {
  it("produces correct aggregates and demolition baseline", () => {
    const games = buildIronWallFixture(ST1, ST2);
    const { snap, indexes } = buildMvpFixture({
      games,
      players: PLAYERS,
      teams: TEAMS,
    });

    // Demolition baseline: 96 verified appearances, 192 verified demolitions.
    const baseline = computeDemolitionBaseline(snap, indexes);
    expect(baseline.leagueGames).toBe(96);
    expect(baseline.leagueDemos).toBe(192);
    expect(baseline.leagueDemosPerGame).toBeCloseTo(2, APPROX);
  });

  it("returns the differentiated six-player ranking", () => {
    const games = buildIronWallFixture(ST1, ST2);
    const { snap, indexes } = buildMvpFixture({
      games,
      players: PLAYERS,
      teams: TEAMS,
    });

    const result = evaluateIronWall(snap, indexes);

    expect(result.inputValid).toBe(true);
    expect(result.inputConflicts).toHaveLength(0);
    expect(result.qualifiedCount).toBe(6);
    expect(result.raceSufficient).toBe(true);
    expect(result.ranking).toHaveLength(6);

    // All six candidates retained beyond a five-player display limit.
    const ids = new Set(result.ranking.map((r) => r.playerId));
    for (const p of PLAYERS) expect(ids.has(p)).toBe(true);

    const byId = new Map(result.ranking.map((r) => [r.playerId, r]));
    const p1a = byId.get("p1a")!;
    const p2b = byId.get("p2b")!;
    const p3c = byId.get("p3c")!;
    const o1a = byId.get("o1a")!;
    const o2b = byId.get("o2b")!;
    const o3c = byId.get("o3c")!;

    // Profile C: rank 1, score 68.503373819163, consistency 68.201754385965
    expect(p3c.rank).toBe(1);
    expect(o3c.rank).toBe(1);
    expect(p3c.ironWallScore).toBeCloseTo(68.503373819163, APPROX);
    expect(o3c.ironWallScore).toBeCloseTo(68.503373819163, APPROX);

    // Profile B: rank 3, score 47.403846153846, consistency 47.115384615385
    expect(p2b.rank).toBe(3);
    expect(o2b.rank).toBe(3);
    expect(p2b.ironWallScore).toBeCloseTo(47.403846153846, APPROX);
    expect(o2b.ironWallScore).toBeCloseTo(47.403846153846, APPROX);

    // Profile A: rank 5, score 26.75, consistency 26.666666666667
    expect(p1a.rank).toBe(5);
    expect(o1a.rank).toBe(5);
    expect(p1a.ironWallScore).toBeCloseTo(26.75, APPROX);
    expect(o1a.ironWallScore).toBeCloseTo(26.75, APPROX);
  });

  it("contributions reconcile to the final score", () => {
    const games = buildIronWallFixture(ST1, ST2);
    const { snap, indexes } = buildMvpFixture({
      games,
      players: PLAYERS,
      teams: TEAMS,
    });

    const result = evaluateIronWall(snap, indexes);
    for (const r of result.ranking) {
      const sum = r.components.reduce(
        (acc, c) => acc + c.weightedContribution,
        0,
      );
      expect(sum).toBeCloseTo(r.ironWallScore, APPROX);
    }
  });

  it("Profile A component breakdown matches expectations", () => {
    const games = buildIronWallFixture(ST1, ST2);
    const { snap, indexes } = buildMvpFixture({
      games,
      players: PLAYERS,
      teams: TEAMS,
    });

    const result = evaluateIronWall(snap, indexes);
    const p1a = result.ranking.find((r) => r.playerId === "p1a")!;

    const byKey = new Map(p1a.components.map((c) => [c.key, c]));
    const saves = byKey.get("savesPerGame")!;
    const s100 = byKey.get("savesPer100OpponentShots")!;
    const share = byKey.get("teamSaveShare")!;
    const ga = byKey.get("teamGoalsAgainstPerGame")!;
    const demos = byKey.get("adjustedDemolitionsPerGame")!;
    const cons = byKey.get("consistency")!;

    // Weights: saves 30, s100 30, share 20, ga 5, demos 5, consistency 10
    expect(saves.weight).toBe(30);
    expect(s100.weight).toBe(30);
    expect(share.weight).toBe(20);
    expect(ga.weight).toBe(5);
    expect(demos.weight).toBe(5);
    expect(cons.weight).toBe(10);

    // Profile A contributions (from the plan):
    // saves 7.5, s100 7.5, share 5, ga 2.5, demos 1.5833..., consistency 2.6667
    expect(saves.weightedContribution).toBeCloseTo(7.5, APPROX);
    expect(s100.weightedContribution).toBeCloseTo(7.5, APPROX);
    expect(share.weightedContribution).toBeCloseTo(5, APPROX);
    expect(ga.weightedContribution).toBeCloseTo(2.5, APPROX);
    expect(demos.weightedContribution).toBeCloseTo(1.583333333333, APPROX);
    expect(cons.weightedContribution).toBeCloseTo(2.666666666667, APPROX);

    // Total = 26.75
    const total =
      saves.weightedContribution +
      s100.weightedContribution +
      share.weightedContribution +
      ga.weightedContribution +
      demos.weightedContribution +
      cons.weightedContribution;
    expect(total).toBeCloseTo(26.75, APPROX);
  });

  it("consistency contributes exactly 10% once", () => {
    const games = buildIronWallFixture(ST1, ST2);
    const { snap, indexes } = buildMvpFixture({
      games,
      players: PLAYERS,
      teams: TEAMS,
    });

    const result = evaluateIronWall(snap, indexes);
    for (const r of result.ranking) {
      const cons = r.components.filter((c) => c.key === "consistency");
      expect(cons).toHaveLength(1);
      expect(cons[0].weight).toBe(10);
    }
  });
});
