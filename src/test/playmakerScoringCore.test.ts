import { describe, it, expect } from "vitest";
import {
  computePlaymakerScores,
  PLAYMAKER_WEIGHTS,
  type PlaymakerCandidate,
  type PlaymakerScoringOutput,
} from "@/lib/league/playmakerScoringCore";
import type { SeriesInput } from "@/lib/league/seriesConsistency";

/* ── helpers ─────────────────────────────────────────────────────────────── */

const APPROX = 1e-6;

function makeSeries(
  assistsPerGame: number,
  seriesId: string,
  appearances = 4,
): SeriesInput {
  return {
    seriesId,
    metrics: [{ key: "assistsPerGame", value: assistsPerGame, appearances }],
  };
}

function makeCandidate(
  playerId: string,
  profile: "A" | "B" | "C",
): PlaymakerCandidate {
  const profiles = {
    A: {
      assistsPerGame: 1,
      teamGoalsAssisted: 2 / 11,
      adjustedDemolitionsPerGame: 14 / 11,
    },
    B: {
      assistsPerGame: 3,
      teamGoalsAssisted: 6 / 11,
      adjustedDemolitionsPerGame: 2,
    },
    C: {
      assistsPerGame: 1,
      teamGoalsAssisted: 2 / 11,
      adjustedDemolitionsPerGame: 30 / 11,
    },
  } as const;

  const p = profiles[profile];
  return {
    playerId,
    assistsPerGame: p.assistsPerGame,
    teamGoalsAssisted: p.teamGoalsAssisted,
    adjustedDemolitionsPerGame: p.adjustedDemolitionsPerGame,
    series: [
      makeSeries(p.assistsPerGame, "s1"),
      makeSeries(p.assistsPerGame, "s2"),
      makeSeries(p.assistsPerGame, "s3"),
      makeSeries(p.assistsPerGame, "s4"),
    ],
  };
}

function sumContributions(result: {
  components: { weightedContribution: number }[];
}): number {
  return result.components.reduce((sum, c) => sum + c.weightedContribution, 0);
}

/** Narrow a PlaymakerScoringOutput to its success branch. */
function expectOk(
  output: PlaymakerScoringOutput,
): Exclude<PlaymakerScoringOutput, { kind: "unavailable" }> {
  expect(output.kind).not.toBe("unavailable");
  if (output.kind === "unavailable") {
    throw new Error(`unexpected unavailable: ${output.reason}`);
  }
  return output;
}

/* ── differentiated fixture ───────────────────────────────────────────────── */

describe("Playmaker scoring core — differentiated fixture", () => {
  it("produces the expected six-player ranking with reconciled contributions", () => {
    const candidates: PlaymakerCandidate[] = [
      makeCandidate("pA1", "A"),
      makeCandidate("pA2", "A"),
      makeCandidate("pB1", "B"),
      makeCandidate("pB2", "B"),
      makeCandidate("pC1", "C"),
      makeCandidate("pC2", "C"),
    ];

    const result = expectOk(computePlaymakerScores(candidates));

    // All six candidates retained beyond the five-player display limit.
    expect(result.candidates).toHaveLength(6);
    expect(result.ranking).toHaveLength(6);

    const find = (pid: string) =>
      result.ranking.find((r) => r.playerId === pid)!;

    // Expected: B = 68.476..., C = 38.722..., A = 35.3125
    const pB = find("pB1");
    const pC = find("pC1");
    const pA = find("pA1");

    expect(pB.playmakerScore).toBeCloseTo(68.47619047619, 4);
    expect(pC.playmakerScore).toBeCloseTo(38.722756410256, 4);
    expect(pA.playmakerScore).toBeCloseTo(35.3125, 6);

    // Shared ranks: B = 1, C = 3, A = 5
    expect(pB.rank).toBe(1);
    expect(pC.rank).toBe(3);
    expect(pA.rank).toBe(5);

    // Both copies of each profile share the same score and rank.
    expect(find("pB2").playmakerScore).toBeCloseTo(pB.playmakerScore, 6);
    expect(find("pB2").rank).toBe(pB.rank);
    expect(find("pC2").playmakerScore).toBeCloseTo(pC.playmakerScore, 6);
    expect(find("pC2").rank).toBe(pC.rank);
    expect(find("pA2").playmakerScore).toBeCloseTo(pA.playmakerScore, 6);
    expect(find("pA2").rank).toBe(pA.rank);

    // Consistency scores: B = 69.047..., C = 36.458..., A = 36.458...
    if (pB.consistency.kind === "ok") {
      expect(pB.consistency.consistencyScore).toBeCloseTo(69.047619047619, 4);
    }
    if (pC.consistency.kind === "ok") {
      expect(pC.consistency.consistencyScore).toBeCloseTo(36.458333333333, 4);
    }
    if (pA.consistency.kind === "ok") {
      expect(pA.consistency.consistencyScore).toBeCloseTo(36.458333333333, 4);
    }

    // Profile A's contributions reconcile:
    // Assists/Game: 17.8125
    // Team Goals Assisted: 10.6875
    // Adjusted Demolitions: 3.166666666667
    // Consistency: 3.645833333333
    // Total: 35.3125
    const assistsComp = pA.components.find((c) => c.key === "assistsPerGame")!;
    const tgaComp = pA.components.find((c) => c.key === "teamGoalsAssisted")!;
    const demoComp = pA.components.find(
      (c) => c.key === "adjustedDemolitionsPerGame",
    )!;
    const consistencyComp = pA.components.find((c) => c.key === "consistency")!;

    expect(assistsComp.weightedContribution).toBeCloseTo(17.8125, 6);
    expect(tgaComp.weightedContribution).toBeCloseTo(10.6875, 6);
    expect(demoComp.weightedContribution).toBeCloseTo(3.166666666667, 4);
    expect(consistencyComp.weightedContribution).toBeCloseTo(3.645833333333, 4);

    // Sum of contributions equals the final score.
    expect(sumContributions(pA)).toBeCloseTo(pA.playmakerScore, 6);
    expect(sumContributions(pB)).toBeCloseTo(pB.playmakerScore, 6);
    expect(sumContributions(pC)).toBeCloseTo(pC.playmakerScore, 6);
  });

  it("weights total 100%", () => {
    const total =
      PLAYMAKER_WEIGHTS.assistsPerGame +
      PLAYMAKER_WEIGHTS.teamGoalsAssisted +
      PLAYMAKER_WEIGHTS.consistency +
      PLAYMAKER_WEIGHTS.adjustedDemolitionsPerGame;
    expect(total).toBe(100);
  });

  it("contributions reconcile for every candidate", () => {
    const candidates: PlaymakerCandidate[] = [
      makeCandidate("pA1", "A"),
      makeCandidate("pA2", "A"),
      makeCandidate("pB1", "B"),
      makeCandidate("pB2", "B"),
      makeCandidate("pC1", "C"),
      makeCandidate("pC2", "C"),
    ];
    const result = expectOk(computePlaymakerScores(candidates));
    for (const c of result.candidates) {
      expect(sumContributions(c)).toBeCloseTo(c.playmakerScore, 8);
    }
  });
});

/* ── neutral population ─────────────────────────────────────────────────── */

describe("Playmaker scoring core — neutral population", () => {
  it("identical season and series populations produce neutral scores of 50", () => {
    const candidates: PlaymakerCandidate[] = [
      {
        playerId: "n1",
        assistsPerGame: 2,
        teamGoalsAssisted: 0.4,
        adjustedDemolitionsPerGame: 3,
        series: [
          makeSeries(2, "s1"),
          makeSeries(2, "s2"),
          makeSeries(2, "s3"),
          makeSeries(2, "s4"),
        ],
      },
      {
        playerId: "n2",
        assistsPerGame: 2,
        teamGoalsAssisted: 0.4,
        adjustedDemolitionsPerGame: 3,
        series: [
          makeSeries(2, "s1"),
          makeSeries(2, "s2"),
          makeSeries(2, "s3"),
          makeSeries(2, "s4"),
        ],
      },
      {
        playerId: "n3",
        assistsPerGame: 2,
        teamGoalsAssisted: 0.4,
        adjustedDemolitionsPerGame: 3,
        series: [
          makeSeries(2, "s1"),
          makeSeries(2, "s2"),
          makeSeries(2, "s3"),
          makeSeries(2, "s4"),
        ],
      },
      {
        playerId: "n4",
        assistsPerGame: 2,
        teamGoalsAssisted: 0.4,
        adjustedDemolitionsPerGame: 3,
        series: [
          makeSeries(2, "s1"),
          makeSeries(2, "s2"),
          makeSeries(2, "s3"),
          makeSeries(2, "s4"),
        ],
      },
    ];
    const result = expectOk(computePlaymakerScores(candidates));
    for (const c of result.candidates) {
      expect(c.playmakerScore).toBeCloseTo(50, 10);
      expect(c.rank).toBe(1);
    }
  });
});

/* ── genuine zeros ──────────────────────────────────────────────────────── */

describe("Playmaker scoring core — genuine zeros", () => {
  it("genuine zero values remain valid", () => {
    const candidates: PlaymakerCandidate[] = [
      {
        playerId: "z1",
        assistsPerGame: 0,
        teamGoalsAssisted: 0,
        adjustedDemolitionsPerGame: 0,
        series: [
          makeSeries(0, "s1"),
          makeSeries(0, "s2"),
          makeSeries(0, "s3"),
          makeSeries(0, "s4"),
        ],
      },
      {
        playerId: "z2",
        assistsPerGame: 2,
        teamGoalsAssisted: 0.4,
        adjustedDemolitionsPerGame: 2,
        series: [
          makeSeries(2, "s1"),
          makeSeries(2, "s2"),
          makeSeries(2, "s3"),
          makeSeries(2, "s4"),
        ],
      },
      {
        playerId: "z3",
        assistsPerGame: 3,
        teamGoalsAssisted: 0.6,
        adjustedDemolitionsPerGame: 4,
        series: [
          makeSeries(3, "s1"),
          makeSeries(3, "s2"),
          makeSeries(3, "s3"),
          makeSeries(3, "s4"),
        ],
      },
    ];
    const result = expectOk(computePlaymakerScores(candidates));
    const z1 = result.candidates.find((c) => c.playerId === "z1")!;
    expect(z1.playmakerScore).toBeGreaterThanOrEqual(0);
    expect(z1.playmakerScore).toBeLessThanOrEqual(100);
  });
});

/* ── missing / invalid inputs ────────────────────────────────────────────── */

describe("Playmaker scoring core — invalid inputs", () => {
  it("missing required season inputs produce explicit unavailability", () => {
    const bad = [
      {
        ...makeCandidate("bad", "A"),
        assistsPerGame: undefined as unknown as number,
      },
    ];
    expect(computePlaymakerScores(bad).kind).toBe("unavailable");
  });

  it("missing required series inputs produce explicit unavailability", () => {
    const bad: PlaymakerCandidate[] = [
      {
        playerId: "bad2",
        assistsPerGame: 1,
        teamGoalsAssisted: 2 / 11,
        adjustedDemolitionsPerGame: 14 / 11,
        series: [],
      },
    ];
    expect(computePlaymakerScores(bad).kind).toBe("unavailable");
  });

  it("empty input produces explicit unavailable result", () => {
    expect(computePlaymakerScores([]).kind).toBe("unavailable");
  });
});

/* ── consistency contributes exactly once ────────────────────────────────── */

describe("Playmaker scoring core — consistency", () => {
  it("consistency contributes exactly once at 10%", () => {
    const candidates: PlaymakerCandidate[] = [
      makeCandidate("c1", "A"),
      makeCandidate("c2", "B"),
      makeCandidate("c3", "C"),
    ];
    const result = expectOk(computePlaymakerScores(candidates));
    for (const c of result.candidates) {
      const consistencyComps = c.components.filter(
        (comp) => comp.key === "consistency",
      );
      expect(consistencyComps).toHaveLength(1);
      expect(consistencyComps[0].weight).toBe(10);
    }
  });
});

/* ── demolition component isolation ───────────────────────────────────────── */

describe("Playmaker scoring core — demolition isolation", () => {
  it("changing only adjusted demolitions changes only that component", () => {
    const base: PlaymakerCandidate[] = [
      {
        playerId: "d1",
        assistsPerGame: 2,
        teamGoalsAssisted: 0.4,
        adjustedDemolitionsPerGame: 2,
        series: [
          makeSeries(2, "s1"),
          makeSeries(2, "s2"),
          makeSeries(2, "s3"),
          makeSeries(2, "s4"),
        ],
      },
      {
        playerId: "d2",
        assistsPerGame: 3,
        teamGoalsAssisted: 0.5,
        adjustedDemolitionsPerGame: 2,
        series: [
          makeSeries(3, "s1"),
          makeSeries(3, "s2"),
          makeSeries(3, "s3"),
          makeSeries(3, "s4"),
        ],
      },
      {
        playerId: "d3",
        assistsPerGame: 1,
        teamGoalsAssisted: 0.3,
        adjustedDemolitionsPerGame: 2,
        series: [
          makeSeries(1, "s1"),
          makeSeries(1, "s2"),
          makeSeries(1, "s3"),
          makeSeries(1, "s4"),
        ],
      },
    ];
    const changed: PlaymakerCandidate[] = [
      {
        playerId: "d1",
        assistsPerGame: 2,
        teamGoalsAssisted: 0.4,
        adjustedDemolitionsPerGame: 5,
        series: [
          makeSeries(2, "s1"),
          makeSeries(2, "s2"),
          makeSeries(2, "s3"),
          makeSeries(2, "s4"),
        ],
      },
      {
        playerId: "d2",
        assistsPerGame: 3,
        teamGoalsAssisted: 0.5,
        adjustedDemolitionsPerGame: 5,
        series: [
          makeSeries(3, "s1"),
          makeSeries(3, "s2"),
          makeSeries(3, "s3"),
          makeSeries(3, "s4"),
        ],
      },
      {
        playerId: "d3",
        assistsPerGame: 1,
        teamGoalsAssisted: 0.3,
        adjustedDemolitionsPerGame: 5,
        series: [
          makeSeries(1, "s1"),
          makeSeries(1, "s2"),
          makeSeries(1, "s3"),
          makeSeries(1, "s4"),
        ],
      },
    ];
    const r1 = expectOk(computePlaymakerScores(base));
    const r2 = expectOk(computePlaymakerScores(changed));

    for (let i = 0; i < base.length; i++) {
      const c1 = r1.candidates[i];
      const c2 = r2.candidates[i];

      // Assists/Game, Team Goals Assisted, and Consistency components unchanged.
      const a1 = c1.components.find((c) => c.key === "assistsPerGame")!;
      const a2 = c2.components.find((c) => c.key === "assistsPerGame")!;
      expect(a1.weightedContribution).toBeCloseTo(a2.weightedContribution, 10);

      const t1 = c1.components.find((c) => c.key === "teamGoalsAssisted")!;
      const t2 = c2.components.find((c) => c.key === "teamGoalsAssisted")!;
      expect(t1.weightedContribution).toBeCloseTo(t2.weightedContribution, 10);

      const con1 = c1.components.find((c) => c.key === "consistency")!;
      const con2 = c2.components.find((c) => c.key === "consistency")!;
      expect(con1.weightedContribution).toBeCloseTo(
        con2.weightedContribution,
        10,
      );

      // Demolition component: its contribution stays between 0 and 10.
      const demo2 = c2.components.find(
        (c) => c.key === "adjustedDemolitionsPerGame",
      )!;
      expect(demo2.weightedContribution).toBeGreaterThanOrEqual(0);
      expect(demo2.weightedContribution).toBeLessThanOrEqual(10);
    }
  });
});

/* ── all six candidates beyond display limit ─────────────────────────────── */

describe("Playmaker scoring core — population retention", () => {
  it("all six candidates remain available beyond the five-player display limit", () => {
    const candidates: PlaymakerCandidate[] = [
      makeCandidate("pA1", "A"),
      makeCandidate("pA2", "A"),
      makeCandidate("pB1", "B"),
      makeCandidate("pB2", "B"),
      makeCandidate("pC1", "C"),
      makeCandidate("pC2", "C"),
    ];
    const result = expectOk(computePlaymakerScores(candidates));
    expect(result.candidates.length).toBe(6);
    expect(result.ranking.length).toBe(6);
  });
});

/* ── magnitude changes ─────────────────────────────────────────────────── */

describe("Playmaker scoring core — magnitude independence", () => {
  it("magnitude changes affect scoring even when percentile positions stay unchanged", () => {
    // Two populations with the same percentile ordering but different
    // magnitude spreads. All values distinct so percentiles are 0/50/100.
    const pop1: PlaymakerCandidate[] = [
      {
        playerId: "m1",
        assistsPerGame: 1,
        teamGoalsAssisted: 0.1,
        adjustedDemolitionsPerGame: 2,
        series: [
          makeSeries(1, "s1"),
          makeSeries(1, "s2"),
          makeSeries(1, "s3"),
          makeSeries(1, "s4"),
        ],
      },
      {
        playerId: "m2",
        assistsPerGame: 2,
        teamGoalsAssisted: 0.2,
        adjustedDemolitionsPerGame: 2,
        series: [
          makeSeries(2, "s1"),
          makeSeries(2, "s2"),
          makeSeries(2, "s3"),
          makeSeries(2, "s4"),
        ],
      },
      {
        playerId: "m3",
        assistsPerGame: 3,
        teamGoalsAssisted: 0.3,
        adjustedDemolitionsPerGame: 2,
        series: [
          makeSeries(3, "s1"),
          makeSeries(3, "s2"),
          makeSeries(3, "s3"),
          makeSeries(3, "s4"),
        ],
      },
    ];
    // Wider spread — same ordering, different magnitudes.
    const pop2: PlaymakerCandidate[] = [
      {
        playerId: "m1",
        assistsPerGame: 1,
        teamGoalsAssisted: 0.01,
        adjustedDemolitionsPerGame: 2,
        series: [
          makeSeries(1, "s1"),
          makeSeries(1, "s2"),
          makeSeries(1, "s3"),
          makeSeries(1, "s4"),
        ],
      },
      {
        playerId: "m2",
        assistsPerGame: 2,
        teamGoalsAssisted: 0.2,
        adjustedDemolitionsPerGame: 2,
        series: [
          makeSeries(2, "s1"),
          makeSeries(2, "s2"),
          makeSeries(2, "s3"),
          makeSeries(2, "s4"),
        ],
      },
      {
        playerId: "m3",
        assistsPerGame: 3,
        teamGoalsAssisted: 0.99,
        adjustedDemolitionsPerGame: 2,
        series: [
          makeSeries(3, "s1"),
          makeSeries(3, "s2"),
          makeSeries(3, "s3"),
          makeSeries(3, "s4"),
        ],
      },
    ];
    const r1 = expectOk(computePlaymakerScores(pop1));
    const r2 = expectOk(computePlaymakerScores(pop2));

    // m2 is the median in both — percentile 50 for all three metrics in both.
    // But the magnitude differs because the population means differ.
    const m2r1 = r1.candidates.find((c) => c.playerId === "m2")!;
    const m2r2 = r2.candidates.find((c) => c.playerId === "m2")!;

    // The Team Goals Assisted component magnitude differs because the
    // population mean changed while m2's value stayed at 0.2.
    const tga1 = m2r1.components.find((c) => c.key === "teamGoalsAssisted")!;
    const tga2 = m2r2.components.find((c) => c.key === "teamGoalsAssisted")!;
    expect(Math.abs(tga1.hybridScore - tga2.hybridScore)).toBeGreaterThan(
      APPROX,
    );
  });
});
