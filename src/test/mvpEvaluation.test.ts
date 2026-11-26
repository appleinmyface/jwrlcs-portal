/**
 * End-to-end QA MVP evaluation test (consolidated JWRLCS awards revision plan).
 *
 * SYNTHETIC fixture — no production records are changed. Values are
 * hand-calculated to exercise the complete snapshot-to-MVP-score path.
 *
 * Fixture: two teams, three players each, four BO7 series, four games per
 * series (16 games). Each team wins two series (eight game wins). All six
 * players participate in every game with identical positive statistics.
 *
 * Because every player has identical values across all eight MVP metrics,
 * every normalized metric equals 50, producing an MVP score of exactly 50
 * with shared rank 1 for all six candidates.
 */

import { describe, it, expect } from "vitest";
import { evaluateMvp, MVP_WEIGHTS } from "@/lib/league/mvpEvaluation";
import {
  buildMvpFixture,
  uniform,
  type GameSpec,
  type PlayerStatSpec,
} from "./mvpEvaluationFixtures";

/**
 * Build 16 games across 4 distinct series (m1–m4), 4 games each.
 * Series 1–2: st1 wins (blue winner). Series 3–4: st2 wins (orange winner).
 * Each team wins 2 series / 8 games.
 */
function buildIdenticalFixture(): GameSpec[] {
  const st1Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
    uniform("p1", 2, 1, 3, 100, 5),
    uniform("p2", 2, 1, 3, 100, 5),
    uniform("p3", 2, 1, 3, 100, 5),
  ];
  const st2Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
    uniform("o1", 2, 1, 3, 100, 5),
    uniform("o2", 2, 1, 3, 100, 5),
    uniform("o3", 2, 1, 3, 100, 5),
  ];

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

/**
 * Build 16 games where p1 misses the first 4 games (series 1 only).
 * p1 plays 12/16, 3 series, 12/16 = 75% participation.
 * st1 wins series 1–2 (blue), st2 wins series 3–4 (orange).
 */
function buildMissedGamesFixture(): GameSpec[] {
  const full: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
    uniform("p1", 2, 1, 3, 100, 5),
    uniform("p2", 2, 1, 3, 100, 5),
    uniform("p3", 2, 1, 3, 100, 5),
  ];
  const sub: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
    uniform("p1-sub", 2, 1, 3, 100, 5),
    uniform("p2", 2, 1, 3, 100, 5),
    uniform("p3", 2, 1, 3, 100, 5),
  ];
  const st2Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
    uniform("o1", 2, 1, 3, 100, 5),
    uniform("o2", 2, 1, 3, 100, 5),
    uniform("o3", 2, 1, 3, 100, 5),
  ];

  const games: GameSpec[] = [];
  const winners: ("blue" | "orange")[] = ["blue", "blue", "orange", "orange"];
  for (let s = 0; s < 4; s++) {
    const matchId = `m${s + 1}`;
    for (let k = 0; k < 4; k++) {
      // In series 1 (s=0), p1 is replaced by p1-sub.
      const blueStats = s === 0 ? sub : full;
      games.push({
        blue: { team: "st1", stats: blueStats },
        orange: { team: "st2", stats: st2Stats },
        matchId,
        winner: winners[s],
      });
    }
  }
  return games;
}

describe("MVP evaluation — deterministic end-to-end", () => {
  it("six identical candidates all score 50 with shared rank 1", () => {
    const games = buildIdenticalFixture();
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ["p1", "p2", "p3", "o1", "o2", "o3"],
      teams: ["st1", "st2"],
    });

    const result = evaluateMvp(snap, indexes);

    // All six candidates must qualify.
    expect(result.qualifiedCount).toBe(6);
    expect(result.raceSufficient).toBe(true);

    // All six must be in the ranking (proves >5 display limit).
    expect(result.ranking.length).toBe(6);

    const ids = result.ranking.map((c) => c.playerId).sort();
    expect(ids).toEqual(["o1", "o2", "o3", "p1", "p2", "p3"]);

    for (const c of result.ranking) {
      expect(c.eligibility.state).toBe("eligible");
      expect(c.eligibility.gameCount).toBe(16);
      expect(c.eligibility.seriesCount).toBe(4);
      expect(c.mvpScore).toBeCloseTo(50, 5);
      expect(c.rank).toBe(1);
    }
  });

  it("each metric contribution matches the configured weight at neutral 50", () => {
    const games = buildIdenticalFixture();
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ["p1", "p2", "p3", "o1", "o2", "o3"],
      teams: ["st1", "st2"],
    });

    const result = evaluateMvp(snap, indexes);
    const c = result.ranking[0];
    expect(c).toBeDefined();

    // Weights sum to 100%.
    const totalWeight = Object.values(MVP_WEIGHTS).reduce((a, b) => a + b, 0);
    expect(totalWeight).toBeCloseTo(1, 10);

    // At neutral 50, each metric contributes weight × 50.
    // Revised 7-component weights (teamGameWinPct removed from scoring).
    const expected: Record<string, number> = {
      goalsPerGame: 10,
      assistsPerGame: 7.5,
      savesPerGame: 7.5,
      scorePerGame: 10,
      shotsPerGame: 3.75,
      adjustedShooting: 2.5,
      teamImpactShare: 8.75,
    };

    for (const key of Object.keys(
      MVP_WEIGHTS,
    ) as (keyof typeof MVP_WEIGHTS)[]) {
      const m = c.metrics[key];
      expect(m).not.toBeNull();
      expect(m!.hybridScore).toBeCloseTo(50, 5);
      expect(m!.weightedContribution).toBeCloseTo(expected[key], 5);
    }

    // Final MVP score = 50.
    expect(c.mvpScore).toBeCloseTo(50, 5);
  });

  it("weights sum to 100%", () => {
    const total = Object.values(MVP_WEIGHTS).reduce((a, b) => a + b, 0);
    expect(total).toBeCloseTo(1, 10);
  });

  it("team game-win percentage uses the team denominator including missed games", () => {
    const games = buildMissedGamesFixture();
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ["p1", "p1-sub", "p2", "p3", "o1", "o2", "o3"],
      teams: ["st1", "st2"],
    });

    const result = evaluateMvp(snap, indexes);

    const p1Candidate = result.candidates.find((c) => c.playerId === "p1");
    expect(p1Candidate).toBeDefined();
    // p1 appeared in 12 games (series 2-4) across only 3 series — below the
    // default 4-series minimum, so state is notYetMet (provisional).
    expect(p1Candidate!.eligibility.state).toBe("notYetMet");
    // Team won 8/16 = 50% regardless of p1's participation.
    expect(p1Candidate!.raw.teamGameWinPct).toBeCloseTo(0.5, 5);
    expect(p1Candidate!.raw.teamGameCount).toBe(16);
    expect(p1Candidate!.raw.teamWins).toBe(8);
    // p1's appearances = 12.
    expect(p1Candidate!.raw.appearances).toBe(12);
  });
});
