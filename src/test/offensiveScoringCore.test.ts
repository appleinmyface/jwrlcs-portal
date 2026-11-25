import { describe, it, expect } from "vitest";
import {
  computeOffensiveScores,
  OFFENSIVE_WEIGHTS,
  type OffensiveCandidate,
} from "@/lib/league/offensiveScoringCore";
import type { SeriesInput } from "@/lib/league/seriesConsistency";

/* ── helpers ─────────────────────────────────────────────────────────────── */

const APPROX = 1e-6;

function makeSeries(
  goalsPerGame: number,
  assistsPerGame: number,
  shotsPerGame: number,
  seriesId: string,
  appearances = 4,
): SeriesInput {
  return {
    seriesId,
    metrics: [
      { key: "goalsPerGame", value: goalsPerGame, appearances },
      { key: "assistsPerGame", value: assistsPerGame, appearances },
      { key: "shotsPerGame", value: shotsPerGame, appearances },
    ],
  };
}

function makeCandidate(
  playerId: string,
  profile: "A" | "B" | "C",
): OffensiveCandidate {
  const profiles = {
    A: {
      goalsPerGame: 3,
      teamGoalShare: 6 / 11,
      assistsPerGame: 1,
      shotsPerGame: 8,
      adjustedShooting: 229 / 629,
    },
    B: {
      goalsPerGame: 1,
      teamGoalShare: 2 / 11,
      assistsPerGame: 3,
      shotsPerGame: 5,
      adjustedShooting: 93 / 425,
    },
    C: {
      goalsPerGame: 1,
      teamGoalShare: 2 / 11,
      assistsPerGame: 1,
      shotsPerGame: 4,
      adjustedShooting: 31 / 119,
    },
  } as const;

  const p = profiles[profile];
  const series: SeriesInput[] = [0, 1, 2, 3].map((i) =>
    makeSeries(p.goalsPerGame, p.assistsPerGame, p.shotsPerGame, `s${i}`),
  );

  return {
    playerId,
    goalsPerGame: p.goalsPerGame,
    teamGoalShare: p.teamGoalShare,
    assistsPerGame: p.assistsPerGame,
    shotsPerGame: p.shotsPerGame,
    adjustedShooting: p.adjustedShooting,
    series,
  };
}

/* ── tests ───────────────────────────────────────────────────────────────── */

describe("offensiveScoringCore", () => {
  it("scores the differentiated six-player fixture with expected values", () => {
    const candidates: OffensiveCandidate[] = [
      makeCandidate("a1", "A"),
      makeCandidate("a2", "A"),
      makeCandidate("b1", "B"),
      makeCandidate("b2", "B"),
      makeCandidate("c1", "C"),
      makeCandidate("c2", "C"),
    ];

    const result = computeOffensiveScores(candidates);
    expect(result).not.toHaveProperty("kind");
    const ok = result as Exclude<typeof result, { kind: string }>;

    expect(ok.ranking).toHaveLength(6);

    const byId = new Map(ok.candidates.map((c) => [c.playerId, c]));

    // Expected final scores and consistency scores.
    const expected: Record<
      string,
      { score: number; consistency: number; rank: number }
    > = {
      a1: { score: 63.671752374251, consistency: 60.181656504065, rank: 1 },
      a2: { score: 63.671752374251, consistency: 60.181656504065, rank: 1 },
      b1: { score: 43.161285887355, consistency: 46.471974206349, rank: 3 },
      b2: { score: 43.161285887355, consistency: 46.471974206349, rank: 3 },
      c1: { score: 36.125668742091, consistency: 36.248802681992, rank: 5 },
      c2: { score: 36.125668742091, consistency: 36.248802681992, rank: 5 },
    };

    for (const [pid, exp] of Object.entries(expected)) {
      const c = byId.get(pid)!;
      expect(c.offensiveScore).toBeCloseTo(exp.score, 6);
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

  it("profile A weighted contributions match the independently calculated values", () => {
    const candidates: OffensiveCandidate[] = [
      makeCandidate("a1", "A"),
      makeCandidate("a2", "A"),
      makeCandidate("b1", "B"),
      makeCandidate("b2", "B"),
      makeCandidate("c1", "C"),
      makeCandidate("c2", "C"),
    ];

    const result = computeOffensiveScores(candidates);
    const ok = result as Exclude<typeof result, { kind: string }>;
    const a1 = ok.candidates.find((c) => c.playerId === "a1")!;

    const expectedContributions: Record<string, number> = {
      goalsPerGame: 24.75,
      teamGoalShare: 17.678571428571,
      assistsPerGame: 5.34375,
      shotsPerGame: 6.640243902439,
      adjustedShooting: 3.241021392834,
      consistency: 6.018165650407,
    };

    for (const [key, exp] of Object.entries(expectedContributions)) {
      const comp = a1.components.find((c) => c.key === key)!;
      expect(comp.weightedContribution).toBeCloseTo(exp, 6);
    }

    // Sum of contributions reconciles to the returned score.
    const sum = a1.components.reduce(
      (acc, comp) => acc + comp.weightedContribution,
      0,
    );
    expect(sum).toBeCloseTo(a1.offensiveScore, 10);
  });

  it("weights total 100%", () => {
    const total = Object.values(OFFENSIVE_WEIGHTS).reduce(
      (acc, w) => acc + w,
      0,
    );
    expect(total).toBeCloseTo(100, 10);
  });

  it("contributions reconcile to the returned score for every candidate", () => {
    const candidates: OffensiveCandidate[] = [
      makeCandidate("a1", "A"),
      makeCandidate("a2", "A"),
      makeCandidate("b1", "B"),
      makeCandidate("b2", "B"),
      makeCandidate("c1", "C"),
      makeCandidate("c2", "C"),
    ];

    const result = computeOffensiveScores(candidates);
    const ok = result as Exclude<typeof result, { kind: string }>;

    for (const c of ok.candidates) {
      const sum = c.components.reduce(
        (acc, comp) => acc + comp.weightedContribution,
        0,
      );
      expect(sum).toBeCloseTo(c.offensiveScore, 10);
    }
  });

  it("identical season and series populations produce neutral scores of 50", () => {
    const base = {
      goalsPerGame: 2,
      teamGoalShare: 0.3,
      assistsPerGame: 2,
      shotsPerGame: 6,
      adjustedShooting: 0.3,
    };

    const candidates: OffensiveCandidate[] = [0, 1, 2].map((i) => ({
      playerId: `n${i}`,
      ...base,
      series: [0, 1, 2, 3].map((s) => ({
        seriesId: `s${s}`,
        metrics: [
          { key: "goalsPerGame", value: base.goalsPerGame, appearances: 4 },
          { key: "assistsPerGame", value: base.assistsPerGame, appearances: 4 },
          { key: "shotsPerGame", value: base.shotsPerGame, appearances: 4 },
        ],
      })),
    }));

    const result = computeOffensiveScores(candidates);
    const ok = result as Exclude<typeof result, { kind: string }>;

    for (const c of ok.candidates) {
      expect(c.offensiveScore).toBeCloseTo(50, 6);
      expect(c.rank).toBe(1);
    }
  });

  it("valid zeros remain valid", () => {
    const candidates: OffensiveCandidate[] = [
      makeCandidate("a1", "A"),
      makeCandidate("a2", "A"),
      makeCandidate("b1", "B"),
      makeCandidate("b2", "B"),
      makeCandidate("c1", "C"),
      makeCandidate("c2", "C"),
    ];
    // Zero goals is a genuine zero, not a missing value.
    candidates[0].goalsPerGame = 0;
    candidates[0].series[0].metrics[0].value = 0;

    const result = computeOffensiveScores(candidates);
    expect(result).not.toHaveProperty("kind");
    const ok = result as Exclude<typeof result, { kind: string }>;
    expect(ok.ranking).toHaveLength(6);
    const a1 = ok.candidates.find((c) => c.playerId === "a1")!;
    const goalsComp = a1.components.find((c) => c.key === "goalsPerGame")!;
    expect(goalsComp.rawValue).toBe(0);
    expect(goalsComp.hybridScore).toBeGreaterThanOrEqual(0);
  });

  it("missing required inputs produce explicit unavailability", () => {
    const bad = {
      ...makeCandidate("a1", "A"),
      teamGoalShare: undefined as unknown as number,
    };
    const result = computeOffensiveScores([bad, makeCandidate("b1", "B")]);
    expect(result).toHaveProperty("kind", "unavailable");
  });

  it("invalid required inputs produce explicit unavailability", () => {
    const bad = {
      ...makeCandidate("a1", "A"),
      goalsPerGame: NaN,
    };
    const result = computeOffensiveScores([bad, makeCandidate("b1", "B")]);
    expect(result).toHaveProperty("kind", "unavailable");
  });

  it("missing required series inputs are not silently dropped", () => {
    const bad = makeCandidate("a1", "A");
    // Remove the shotsPerGame metric from one series — the consistency
    // calculator must reject it, not silently drop the component.
    bad.series[1].metrics = bad.series[1].metrics.filter(
      (m) => m.key !== "shotsPerGame",
    );
    const result = computeOffensiveScores([bad, makeCandidate("b1", "B")]);
    expect(result).toHaveProperty("kind", "unavailable");
    const reason = (result as { kind: string; reason: string }).reason;
    expect(reason).toContain("shotsPerGame");
  });

  it("rejects empty candidate population", () => {
    const result = computeOffensiveScores([]);
    expect(result).toHaveProperty("kind", "unavailable");
  });

  it("rejects candidate with empty series array", () => {
    const bad: OffensiveCandidate = {
      ...makeCandidate("a1", "A"),
      series: [],
    };
    const result = computeOffensiveScores([bad, makeCandidate("b1", "B")]);
    expect(result).toHaveProperty("kind", "unavailable");
  });

  it("retains all six candidates in the output beyond a five-player display limit", () => {
    const candidates: OffensiveCandidate[] = [
      makeCandidate("a1", "A"),
      makeCandidate("a2", "A"),
      makeCandidate("b1", "B"),
      makeCandidate("b2", "B"),
      makeCandidate("c1", "C"),
      makeCandidate("c2", "C"),
    ];
    const result = computeOffensiveScores(candidates);
    const ok = result as Exclude<typeof result, { kind: string }>;
    expect(ok.ranking).toHaveLength(6);
    expect(ok.candidates).toHaveLength(6);
  });

  it("magnitude changes affect scoring even when percentile positions remain unchanged", () => {
    // Population [1,1,1,1,1,3] vs [1,1,1,1,1,10]: the high player's percentile
    // is 100 in both, the low players' percentile is 40 in both — percentile
    // positions are unchanged. But the population mean changes, so every
    // member's magnitude score changes.
    const base = {
      teamGoalShare: 0.3,
      assistsPerGame: 2,
      shotsPerGame: 6,
      adjustedShooting: 0.3,
    };
    const mk = (pid: string, goals: number): OffensiveCandidate => ({
      playerId: pid,
      goalsPerGame: goals,
      ...base,
      series: [0, 1, 2, 3].map((s) => ({
        seriesId: `s${s}`,
        metrics: [
          { key: "goalsPerGame", value: goals, appearances: 4 },
          { key: "assistsPerGame", value: base.assistsPerGame, appearances: 4 },
          { key: "shotsPerGame", value: base.shotsPerGame, appearances: 4 },
        ],
      })),
    });

    const before = computeOffensiveScores([
      mk("x1", 3),
      mk("x2", 1),
      mk("x3", 1),
      mk("x4", 1),
      mk("x5", 1),
      mk("x6", 1),
    ]);
    const after = computeOffensiveScores([
      mk("x1", 10),
      mk("x2", 1),
      mk("x3", 1),
      mk("x4", 1),
      mk("x5", 1),
      mk("x6", 1),
    ]);

    const beforeOk = before as Exclude<typeof before, { kind: string }>;
    const afterOk = after as Exclude<typeof after, { kind: string }>;

    // Percentile positions unchanged: x1 at 100, others at 40 in both runs.
    for (const c of beforeOk.candidates) {
      const comp = c.components.find((k) => k.key === "goalsPerGame")!;
      const expectedPct = c.playerId === "x1" ? 100 : 40;
      expect(comp.percentile).toBeCloseTo(expectedPct, 6);
    }
    for (const c of afterOk.candidates) {
      const comp = c.components.find((k) => k.key === "goalsPerGame")!;
      const expectedPct = c.playerId === "x1" ? 100 : 40;
      expect(comp.percentile).toBeCloseTo(expectedPct, 6);
    }

    // Magnitude changed: x1's magnitude increased, others decreased.
    const beforeX1 = beforeOk.candidates
      .find((c) => c.playerId === "x1")!
      .components.find((k) => k.key === "goalsPerGame")!;
    const afterX1 = afterOk.candidates
      .find((c) => c.playerId === "x1")!
      .components.find((k) => k.key === "goalsPerGame")!;
    expect(afterX1.magnitude).toBeGreaterThan(beforeX1.magnitude);

    const beforeX2 = beforeOk.candidates
      .find((c) => c.playerId === "x2")!
      .components.find((k) => k.key === "goalsPerGame")!;
    const afterX2 = afterOk.candidates
      .find((c) => c.playerId === "x2")!
      .components.find((k) => k.key === "goalsPerGame")!;
    expect(afterX2.magnitude).toBeLessThan(beforeX2.magnitude);

    // Scores changed accordingly.
    expect(afterX1.weightedContribution).toBeGreaterThan(
      beforeX1.weightedContribution,
    );
    expect(afterX2.weightedContribution).toBeLessThan(
      beforeX2.weightedContribution,
    );
  });

  it("consistency details include per-series performance scores", () => {
    const candidates: OffensiveCandidate[] = [
      makeCandidate("a1", "A"),
      makeCandidate("a2", "A"),
      makeCandidate("b1", "B"),
      makeCandidate("b2", "B"),
      makeCandidate("c1", "C"),
      makeCandidate("c2", "C"),
    ];
    const result = computeOffensiveScores(candidates);
    const ok = result as Exclude<typeof result, { kind: string }>;

    for (const c of ok.candidates) {
      expect(c.consistency.kind).toBe("ok");
      const cons = c.consistency as Extract<
        typeof c.consistency,
        { kind: "ok" }
      >;
      expect(cons.series).toHaveLength(4);
      expect(cons.seriesCount).toBe(4);
      expect(cons.weight).toBe(10);
      for (const s of cons.series) {
        expect(s.performanceScore).toBeGreaterThan(0);
        expect(s.breakdown).toHaveLength(3);
      }
    }
  });
});
