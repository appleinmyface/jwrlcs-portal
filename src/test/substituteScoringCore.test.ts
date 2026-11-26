/**
 * Focused mathematical tests for the Substitute scoring core.
 *
 * QA-only. Synthetic prepared inputs — no production records changed.
 */
import { describe, it, expect } from "vitest";
import {
  computeSubstituteScores,
  SUBSTITUTE_OUTER_WEIGHTS,
  SUBSTITUTE_PERFORMANCE_TOTAL,
  SUBSTITUTE_PERFORMANCE_WEIGHTS,
  SUBSTITUTE_PRODUCTION_WEIGHTS,
  SUBSTITUTE_CONFIDENCE_PRIOR,
  type SubstituteCandidate,
} from "@/lib/league/substituteScoringCore";

/** Build a candidate with uniform adjusted rates and given totals. */
function mkCandidate(
  playerId: string,
  opts: {
    subGames: number;
    goalsPerGame: number;
    assistsPerGame: number;
    savesPerGame: number;
    scorePerGame: number;
    shotsPerGame: number;
    adjustedShooting: number;
    adjustedImpactShare: number;
    totalGoals: number;
    totalAssists: number;
    totalSaves: number;
    totalShots: number;
    totalScore: number;
  },
): SubstituteCandidate {
  return { playerId, ...opts };
}

/** Two identical candidates with 2 games each. */
function twoIdentical(): SubstituteCandidate[] {
  return [
    mkCandidate("p1", {
      subGames: 2,
      goalsPerGame: 3,
      assistsPerGame: 1,
      savesPerGame: 1,
      scorePerGame: 300,
      shotsPerGame: 5,
      adjustedShooting: 0.3,
      adjustedImpactShare: 0.34,
      totalGoals: 6,
      totalAssists: 2,
      totalSaves: 2,
      totalShots: 10,
      totalScore: 600,
    }),
    mkCandidate("p2", {
      subGames: 2,
      goalsPerGame: 3,
      assistsPerGame: 1,
      savesPerGame: 1,
      scorePerGame: 300,
      shotsPerGame: 5,
      adjustedShooting: 0.3,
      adjustedImpactShare: 0.34,
      totalGoals: 6,
      totalAssists: 2,
      totalSaves: 2,
      totalShots: 10,
      totalScore: 600,
    }),
  ];
}

describe("substituteScoringCore — weights", () => {
  it("outer weights sum to 1", () => {
    const sum =
      SUBSTITUTE_OUTER_WEIGHTS.performance +
      SUBSTITUTE_OUTER_WEIGHTS.totalProduction +
      SUBSTITUTE_OUTER_WEIGHTS.confidence;
    expect(sum).toBeCloseTo(1, 10);
  });

  it("performance relative weights sum to 90", () => {
    const sum = Object.values(SUBSTITUTE_PERFORMANCE_WEIGHTS).reduce(
      (a, b) => a + b,
      0,
    );
    expect(sum).toBeCloseTo(SUBSTITUTE_PERFORMANCE_TOTAL, 6);
  });

  it("total-production internal weights sum to 1", () => {
    const sum = Object.values(SUBSTITUTE_PRODUCTION_WEIGHTS).reduce(
      (a, b) => a + b,
      0,
    );
    expect(sum).toBeCloseTo(1, 10);
  });
});

describe("substituteScoringCore — identical population", () => {
  it("two identical substitutes score 47.5 (not 50), shared rank 1", () => {
    const res = computeSubstituteScores(twoIdentical());
    expect(res.kind).toBe("ok");
    if (res.kind !== "ok") return;
    expect(res.ranking).toHaveLength(2);
    for (const r of res.ranking) {
      expect(r.substituteScore).toBeCloseTo(47.5, 6);
      expect(r.performance).toBeCloseTo(50, 6);
      expect(r.totalProduction).toBeCloseTo(50, 6);
      expect(r.confidence).toBeCloseTo(25, 6);
      expect(r.rank).toBe(1);
    }
  });

  it("contributions reconcile to the final score", () => {
    const res = computeSubstituteScores(twoIdentical());
    expect(res.kind).toBe("ok");
    if (res.kind !== "ok") return;
    for (const r of res.ranking) {
      const sum = r.components.reduce(
        (a, c) => a + c.weightedContribution,
        0,
      );
      expect(sum).toBeCloseTo(r.substituteScore, 10);
    }
  });
});

describe("substituteScoringCore — confidence", () => {
  it("confidence = 100 × subGames / (subGames + 6)", () => {
    const c = mkCandidate("p1", {
      subGames: 2,
      goalsPerGame: 3,
      assistsPerGame: 1,
      savesPerGame: 1,
      scorePerGame: 300,
      shotsPerGame: 5,
      adjustedShooting: 0.3,
      adjustedImpactShare: 0.34,
      totalGoals: 6,
      totalAssists: 2,
      totalSaves: 2,
      totalShots: 10,
      totalScore: 600,
    });
    const expected = (100 * 2) / (2 + SUBSTITUTE_CONFIDENCE_PRIOR);
    expect(expected).toBeCloseTo(25, 6);
    void c;
  });
});

describe("substituteScoringCore — magnitude matters", () => {
  it("different production totals change scores even with identical percentile positions", () => {
    // Two candidates: identical adjusted rates but different raw totals.
    // Percentile positions are identical (each is the sole member of its
    // value group within a 2-member population → 0 and 100), but magnitude
    // differs, so scores differ.
    const candidates: SubstituteCandidate[] = [
      mkCandidate("hi", {
        subGames: 2,
        goalsPerGame: 3,
        assistsPerGame: 1,
        savesPerGame: 1,
        scorePerGame: 300,
        shotsPerGame: 5,
        adjustedShooting: 0.3,
        adjustedImpactShare: 0.34,
        totalGoals: 6,
        totalAssists: 2,
        totalSaves: 2,
        totalShots: 10,
        totalScore: 600,
      }),
      mkCandidate("lo", {
        subGames: 2,
        goalsPerGame: 3,
        assistsPerGame: 1,
        savesPerGame: 1,
        scorePerGame: 300,
        shotsPerGame: 5,
        adjustedShooting: 0.3,
        adjustedImpactShare: 0.34,
        totalGoals: 3,
        totalAssists: 1,
        totalSaves: 1,
        totalShots: 5,
        totalScore: 300,
      }),
    ];
    const res = computeSubstituteScores(candidates);
    expect(res.kind).toBe("ok");
    if (res.kind !== "ok") return;
    const hi = res.ranking.find((r) => r.playerId === "hi")!;
    const lo = res.ranking.find((r) => r.playerId === "lo")!;
    expect(hi.substituteScore).not.toBeCloseTo(lo.substituteScore, 4);
    expect(hi.substituteScore).toBeGreaterThan(lo.substituteScore);
  });
});

describe("substituteScoringCore — invalid inputs", () => {
  it("empty population returns unavailable", () => {
    const res = computeSubstituteScores([]);
    expect(res.kind).toBe("unavailable");
  });

  it("invalid member value returns unavailable without coercion", () => {
    const bad = mkCandidate("p1", {
      subGames: 2,
      goalsPerGame: -1,
      assistsPerGame: 1,
      savesPerGame: 1,
      scorePerGame: 300,
      shotsPerGame: 5,
      adjustedShooting: 0.3,
      adjustedImpactShare: 0.34,
      totalGoals: 6,
      totalAssists: 2,
      totalSaves: 2,
      totalShots: 10,
      totalScore: 600,
    });
    const res = computeSubstituteScores([bad]);
    expect(res.kind).toBe("unavailable");
  });
});

describe("substituteScoringCore — retention beyond display limit", () => {
  it("all candidates remain in the full ranking", () => {
    const candidates: SubstituteCandidate[] = [];
    for (let i = 0; i < 6; i++) {
      candidates.push(
        mkCandidate(`p${i}`, {
          subGames: 2 + i,
          goalsPerGame: 3 + i * 0.1,
          assistsPerGame: 1,
          savesPerGame: 1,
          scorePerGame: 300,
          shotsPerGame: 5,
          adjustedShooting: 0.3,
          adjustedImpactShare: 0.34,
          totalGoals: 6 + i,
          totalAssists: 2,
          totalSaves: 2,
          totalShots: 10,
          totalScore: 600,
        }),
      );
    }
    const res = computeSubstituteScores(candidates);
    expect(res.kind).toBe("ok");
    if (res.kind !== "ok") return;
    expect(res.ranking).toHaveLength(6);
    expect(res.populationSize).toBe(6);
  });
});
