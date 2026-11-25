import { describe, it, expect } from "vitest";
import {
  computeAllStarScores,
  type AllStarCandidate,
} from "@/lib/league/allStarScoringCore";
import type { SeriesInput } from "@/lib/league/seriesConsistency";

/* ── helpers ─────────────────────────────────────────────────────────────── */

const APPROX = 1e-6;

function makeSeries(
  goalsPerGame: number,
  assistsPerGame: number,
  savesPerGame: number,
  scorePerGame: number,
  shotsPerGame: number,
  adjustedShooting: number,
  seriesId: string,
  appearances = 4,
): SeriesInput {
  return {
    seriesId,
    metrics: [
      { key: "goalsPerGame", value: goalsPerGame, appearances },
      { key: "assistsPerGame", value: assistsPerGame, appearances },
      { key: "savesPerGame", value: savesPerGame, appearances },
      { key: "scorePerGame", value: scorePerGame, appearances },
      { key: "shotsPerGame", value: shotsPerGame, appearances },
      { key: "adjustedShooting", value: adjustedShooting, appearances },
    ],
  };
}

function makeCandidate(
  playerId: string,
  profile: "A" | "B" | "C",
): AllStarCandidate {
  const profiles = {
    A: {
      goalsPerGame: 3,
      assistsPerGame: 1,
      savesPerGame: 1,
      scorePerGame: 600,
      shotsPerGame: 8,
      adjustedShooting: 229 / 629,
      teamImpactShare: 0.35680962039988406,
      seriesAdjustedShooting: 76 / 221,
    },
    B: {
      goalsPerGame: 1,
      assistsPerGame: 3,
      savesPerGame: 2,
      scorePerGame: 450,
      shotsPerGame: 5,
      adjustedShooting: 93 / 425,
      teamImpactShare: 0.32254419008982904,
      seriesAdjustedShooting: 21 / 85,
    },
    C: {
      goalsPerGame: 1,
      assistsPerGame: 1,
      savesPerGame: 4,
      scorePerGame: 400,
      shotsPerGame: 4,
      adjustedShooting: 31 / 119,
      teamImpactShare: 0.3206461895102869,
      seriesAdjustedShooting: 14 / 51,
    },
  } as const;

  const p = profiles[profile];
  const series: SeriesInput[] = [0, 1, 2, 3].map((i) =>
    makeSeries(
      p.goalsPerGame,
      p.assistsPerGame,
      p.savesPerGame,
      p.scorePerGame,
      p.shotsPerGame,
      p.seriesAdjustedShooting,
      `s${i}`,
    ),
  );

  return {
    playerId,
    goalsPerGame: p.goalsPerGame,
    assistsPerGame: p.assistsPerGame,
    savesPerGame: p.savesPerGame,
    scorePerGame: p.scorePerGame,
    shotsPerGame: p.shotsPerGame,
    adjustedShooting: p.adjustedShooting,
    teamImpactShare: p.teamImpactShare,
    teamSeriesWinPct: 0.5,
    teamGameWinPct: 0.5,
    series,
  };
}

/* ── tests ───────────────────────────────────────────────────────────────── */

describe("allStarScoringCore", () => {
  it("scores the differentiated six-player fixture with expected values", () => {
    const candidates: AllStarCandidate[] = [
      makeCandidate("a1", "A"),
      makeCandidate("a2", "A"),
      makeCandidate("b1", "B"),
      makeCandidate("b2", "B"),
      makeCandidate("c1", "C"),
      makeCandidate("c2", "C"),
    ];

    const result = computeAllStarScores(candidates);
    expect(result).not.toHaveProperty("kind");
    const ok = result as Exclude<typeof result, { kind: string }>;

    expect(ok.ranking).toHaveLength(6);

    const byId = new Map(ok.candidates.map((c) => [c.playerId, c]));

    // Expected final scores and consistency scores.
    const expected: Record<
      string,
      { score: number; consistency: number; rank: number }
    > = {
      a1: { score: 51.383194357621, consistency: 49.220633575458, rank: 1 },
      a2: { score: 51.383194357621, consistency: 49.220633575458, rank: 1 },
      b1: { score: 49.649710078229, consistency: 49.759247564982, rank: 3 },
      b2: { score: 49.649710078229, consistency: 49.759247564982, rank: 3 },
      c1: { score: 43.892589906087, consistency: 44.47943796916, rank: 5 },
      c2: { score: 43.892589906087, consistency: 44.47943796916, rank: 5 },
    };

    for (const [pid, exp] of Object.entries(expected)) {
      const c = byId.get(pid)!;
      expect(c.allStarScore).toBeCloseTo(exp.score, 6);
      expect(c.rank).toBe(exp.rank);

      // Consistency component.
      const consistencyComp = c.components.find(
        (comp) => comp.key === "consistency",
      )!;
      expect(consistencyComp.hybridScore).toBeCloseTo(exp.consistency, 6);
    }

    // Shared ranks: a1/a2 share rank 1, b1/b2 share rank 3, c1/c2 share rank 5.
    const ranks = ok.ranking.map((c) => c.rank);
    expect(ranks).toEqual([1, 1, 3, 3, 5, 5]);
  });

  it("component contributions sum to the returned score", () => {
    const candidates: AllStarCandidate[] = [
      makeCandidate("a1", "A"),
      makeCandidate("a2", "A"),
      makeCandidate("b1", "B"),
      makeCandidate("b2", "B"),
      makeCandidate("c1", "C"),
      makeCandidate("c2", "C"),
    ];

    const result = computeAllStarScores(candidates);
    const ok = result as Exclude<typeof result, { kind: string }>;

    for (const c of ok.candidates) {
      const sum = c.components.reduce(
        (acc, comp) => acc + comp.weightedContribution,
        0,
      );
      expect(sum).toBeCloseTo(c.allStarScore, 10);
    }
  });

  it("weights sum to 100%", () => {
    const candidates: AllStarCandidate[] = [makeCandidate("a1", "A")];
    // Need at least 3 for a meaningful population, but weights are constant.
    candidates.push(makeCandidate("b1", "B"));
    candidates.push(makeCandidate("c1", "C"));

    const result = computeAllStarScores(candidates);
    const ok = result as Exclude<typeof result, { kind: string }>;
    const c = ok.candidates[0];

    const totalWeight = c.components.reduce(
      (acc, comp) => acc + comp.weight,
      0,
    );
    expect(totalWeight).toBeCloseTo(100, 10);
  });

  it("neutral population with series values equal to season values scores 50", () => {
    // All candidates identical: every stat identical, series values identical
    // to season values. Every normalized component is 50. Consistency: all
    // series performance scores are equal → Q25 = that score. With a constant
    // reference population and series value equal to the constant, each
    // series normalizes to 50 → performance score 50 → Q25 = 50 → consistency
    // contribution = 5. Total = 45 (nine stats × 5) + 5 (consistency) = 50.
    const base = {
      goalsPerGame: 2,
      assistsPerGame: 2,
      savesPerGame: 2,
      scorePerGame: 500,
      shotsPerGame: 6,
      adjustedShooting: 0.3,
      teamImpactShare: 0.333333,
      teamSeriesWinPct: 0.5,
      teamGameWinPct: 0.5,
    };

    const candidates: AllStarCandidate[] = [0, 1, 2].map((i) => ({
      playerId: `n${i}`,
      ...base,
      series: [0, 1, 2, 3].map((s) => ({
        seriesId: `s${s}`,
        metrics: [
          { key: "goalsPerGame", value: base.goalsPerGame, appearances: 4 },
          { key: "assistsPerGame", value: base.assistsPerGame, appearances: 4 },
          { key: "savesPerGame", value: base.savesPerGame, appearances: 4 },
          { key: "scorePerGame", value: base.scorePerGame, appearances: 4 },
          { key: "shotsPerGame", value: base.shotsPerGame, appearances: 4 },
          {
            key: "adjustedShooting",
            value: base.adjustedShooting,
            appearances: 4,
          },
        ],
      })),
    }));

    const result = computeAllStarScores(candidates);
    const ok = result as Exclude<typeof result, { kind: string }>;

    for (const c of ok.candidates) {
      expect(c.allStarScore).toBeCloseTo(50, 6);
      expect(c.rank).toBe(1);
    }
  });

  it("rejects invalid inputs with missing metrics", () => {
    const bad = {
      ...makeCandidate("a1", "A"),
      goalsPerGame: undefined as unknown as number,
    };
    const result = computeAllStarScores([bad, makeCandidate("b1", "B")]);
    expect(result).toHaveProperty("kind", "unavailable");
  });

  it("rejects empty candidate population", () => {
    const result = computeAllStarScores([]);
    expect(result).toHaveProperty("kind", "unavailable");
  });

  it("rejects candidate with empty series array", () => {
    const bad: AllStarCandidate = {
      ...makeCandidate("a1", "A"),
      series: [],
    };
    const result = computeAllStarScores([bad, makeCandidate("b1", "B")]);
    expect(result).toHaveProperty("kind", "unavailable");
  });

  it("retains all candidates in the full ranking beyond five", () => {
    const candidates: AllStarCandidate[] = [
      makeCandidate("a1", "A"),
      makeCandidate("a2", "A"),
      makeCandidate("a3", "A"),
      makeCandidate("b1", "B"),
      makeCandidate("b2", "B"),
      makeCandidate("c1", "C"),
    ];
    const result = computeAllStarScores(candidates);
    const ok = result as Exclude<typeof result, { kind: string }>;
    expect(ok.ranking).toHaveLength(6);
  });

  it("one complete component breakdown for profile A", () => {
    const candidates: AllStarCandidate[] = [
      makeCandidate("a1", "A"),
      makeCandidate("b1", "B"),
      makeCandidate("c1", "C"),
    ];
    const result = computeAllStarScores(candidates);
    const ok = result as Exclude<typeof result, { kind: string }>;
    const a1 = ok.candidates.find((c) => c.playerId === "a1")!;

    // Verify each component has the expected structure.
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

    // Verify weightedContribution = weight/100 × hybridScore for each.
    for (const comp of a1.components) {
      expect(comp.weightedContribution).toBeCloseTo(
        (comp.weight / 100) * comp.hybridScore,
        10,
      );
    }

    // Goals/Game raw value.
    const goalsComp = a1.components.find((c) => c.key === "goalsPerGame")!;
    expect(goalsComp.rawValue).toBe(3);
    expect(goalsComp.weight).toBe(20);
  });
});
