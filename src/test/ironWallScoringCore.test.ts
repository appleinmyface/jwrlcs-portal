import { describe, it, expect } from "vitest";
import {
  computeIronWallScores,
  IRON_WALL_WEIGHTS,
  type IronWallCandidate,
} from "@/lib/league/ironWallScoringCore";
import type { SeriesInput } from "@/lib/league/seriesConsistency";

/* ── helpers ─────────────────────────────────────────────────────────────── */

const APPROX = 1e-6;

function makeSeries(
  savesPerGame: number,
  savesPer100OpponentShots: number,
  seriesId: string,
  appearances = 4,
): SeriesInput {
  return {
    seriesId,
    metrics: [
      { key: "savesPerGame", value: savesPerGame, appearances },
      {
        key: "savesPer100OpponentShots",
        value: savesPer100OpponentShots,
        appearances,
      },
    ],
  };
}

function makeCandidate(
  playerId: string,
  profile: "A" | "B" | "C",
): IronWallCandidate {
  const profiles = {
    A: {
      savesPerGame: 1,
      savesPer100OpponentShots: 100 / 17,
      teamSaveShare: 1 / 7,
      teamGoalsAgainstPerGame: 11 / 2,
      adjustedDemolitionsPerGame: 14 / 11,
    },
    B: {
      savesPerGame: 2,
      savesPer100OpponentShots: 200 / 17,
      teamSaveShare: 2 / 7,
      teamGoalsAgainstPerGame: 11 / 2,
      adjustedDemolitionsPerGame: 2,
    },
    C: {
      savesPerGame: 4,
      savesPer100OpponentShots: 400 / 17,
      teamSaveShare: 4 / 7,
      teamGoalsAgainstPerGame: 11 / 2,
      adjustedDemolitionsPerGame: 30 / 11,
    },
  } as const;

  const p = profiles[profile];
  const series: SeriesInput[] = [0, 1, 2, 3].map((i) =>
    makeSeries(p.savesPerGame, p.savesPer100OpponentShots, `s${i}`),
  );

  return {
    playerId,
    savesPerGame: p.savesPerGame,
    savesPer100OpponentShots: p.savesPer100OpponentShots,
    teamSaveShare: p.teamSaveShare,
    teamGoalsAgainstPerGame: p.teamGoalsAgainstPerGame,
    adjustedDemolitionsPerGame: p.adjustedDemolitionsPerGame,
    series,
  };
}

function sixCandidates(): IronWallCandidate[] {
  return [
    makeCandidate("a1", "A"),
    makeCandidate("a2", "A"),
    makeCandidate("b1", "B"),
    makeCandidate("b2", "B"),
    makeCandidate("c1", "C"),
    makeCandidate("c2", "C"),
  ];
}

/* ── tests ───────────────────────────────────────────────────────────────── */

describe("ironWallScoringCore", () => {
  it("scores the differentiated six-player fixture with expected values", () => {
    const candidates = sixCandidates();
    const result = computeIronWallScores(candidates);
    expect(result).not.toHaveProperty("kind");
    const ok = result as Exclude<typeof result, { kind: string }>;

    expect(ok.ranking).toHaveLength(6);

    const byId = new Map(ok.candidates.map((c) => [c.playerId, c]));

    const expected: Record<
      string,
      { score: number; consistency: number; rank: number }
    > = {
      a1: { score: 26.75, consistency: 26.666666666667, rank: 5 },
      a2: { score: 26.75, consistency: 26.666666666667, rank: 5 },
      b1: {
        score: 47.403846153846,
        consistency: 47.115384615385,
        rank: 3,
      },
      b2: {
        score: 47.403846153846,
        consistency: 47.115384615385,
        rank: 3,
      },
      c1: {
        score: 68.503373819163,
        consistency: 68.201754385965,
        rank: 1,
      },
      c2: {
        score: 68.503373819163,
        consistency: 68.201754385965,
        rank: 1,
      },
    };

    for (const [pid, exp] of Object.entries(expected)) {
      const c = byId.get(pid)!;
      expect(c.ironWallScore).toBeCloseTo(exp.score, 6);
      expect(c.rank).toBe(exp.rank);

      const consistencyComp = c.components.find(
        (comp) => comp.key === "consistency",
      )!;
      expect(consistencyComp.hybridScore).toBeCloseTo(exp.consistency, 6);
    }

    // Shared ranks: c1/c2 share rank 1, b1/b2 share rank 3, a1/a2 share rank 5.
    const ranks = ok.ranking.map((c) => c.rank);
    expect(ranks).toEqual([1, 1, 3, 3, 5, 5]);
  });

  it("profile A weighted contributions match the independently calculated values", () => {
    const candidates = sixCandidates();
    const result = computeIronWallScores(candidates);
    const ok = result as Exclude<typeof result, { kind: string }>;
    const a1 = ok.candidates.find((c) => c.playerId === "a1")!;

    const expectedContributions: Record<string, number> = {
      savesPerGame: 7.5,
      savesPer100OpponentShots: 7.5,
      teamSaveShare: 5,
      teamGoalsAgainstPerGame: 2.5,
      adjustedDemolitionsPerGame: 1.583333333333,
      consistency: 2.666666666667,
    };

    for (const [key, exp] of Object.entries(expectedContributions)) {
      const comp = a1.components.find((c) => c.key === key)!;
      expect(comp.weightedContribution).toBeCloseTo(exp, 6);
    }

    const sum = a1.components.reduce(
      (acc, comp) => acc + comp.weightedContribution,
      0,
    );
    expect(sum).toBeCloseTo(a1.ironWallScore, 10);
  });

  it("weights total 100%", () => {
    const total = Object.values(IRON_WALL_WEIGHTS).reduce(
      (acc, w) => acc + w,
      0,
    );
    expect(total).toBeCloseTo(100, 10);
  });

  it("contributions reconcile to the returned score for every candidate", () => {
    const candidates = sixCandidates();
    const result = computeIronWallScores(candidates);
    const ok = result as Exclude<typeof result, { kind: string }>;

    for (const c of ok.candidates) {
      const sum = c.components.reduce(
        (acc, comp) => acc + comp.weightedContribution,
        0,
      );
      expect(sum).toBeCloseTo(c.ironWallScore, 10);
    }
  });

  it("identical season and series populations produce neutral scores of 50", () => {
    const base = {
      savesPerGame: 2,
      savesPer100OpponentShots: 10,
      teamSaveShare: 0.3,
      teamGoalsAgainstPerGame: 5,
      adjustedDemolitionsPerGame: 1,
    };

    const candidates: IronWallCandidate[] = [0, 1, 2].map((i) => ({
      playerId: `n${i}`,
      ...base,
      series: [0, 1, 2, 3].map((s) =>
        makeSeries(base.savesPerGame, base.savesPer100OpponentShots, `s${s}`),
      ),
    }));

    const result = computeIronWallScores(candidates);
    const ok = result as Exclude<typeof result, { kind: string }>;

    for (const c of ok.candidates) {
      expect(c.ironWallScore).toBeCloseTo(50, 6);
    }
  });

  it("lower goals conceded improves that component when other inputs are fixed", () => {
    // Two populations: one with a low goals-against candidate, one with a
    // high goals-against candidate. Everything else identical.
    const mk = (teamGoalsAgainstPerGame: number): IronWallCandidate[] => [
      {
        playerId: "x1",
        savesPerGame: 2,
        savesPer100OpponentShots: 10,
        teamSaveShare: 0.3,
        teamGoalsAgainstPerGame,
        adjustedDemolitionsPerGame: 1,
        series: [0, 1, 2, 3].map((s) => makeSeries(2, 10, `s${s}`)),
      },
      {
        playerId: "x2",
        savesPerGame: 2,
        savesPer100OpponentShots: 10,
        teamSaveShare: 0.3,
        teamGoalsAgainstPerGame: 5,
        adjustedDemolitionsPerGame: 1,
        series: [0, 1, 2, 3].map((s) => makeSeries(2, 10, `s${s}`)),
      },
    ];

    const lowResult = computeIronWallScores(mk(2));
    const highResult = computeIronWallScores(mk(8));

    const lowOk = lowResult as Exclude<typeof lowResult, { kind: string }>;
    const highOk = highResult as Exclude<typeof highResult, { kind: string }>;

    const lowComp = lowOk.candidates.find((c) => c.playerId === "x1")!;
    const highComp = highOk.candidates.find((c) => c.playerId === "x1")!;

    const lowGA = lowComp.components.find(
      (c) => c.key === "teamGoalsAgainstPerGame",
    )!;
    const highGA = highComp.components.find(
      (c) => c.key === "teamGoalsAgainstPerGame",
    )!;

    // Lower goals against → higher hybrid score (lower is better).
    expect(lowGA.hybridScore).toBeGreaterThan(highGA.hybridScore);
    expect(lowGA.weightedContribution).toBeGreaterThan(
      highGA.weightedContribution,
    );
  });

  it("genuine zero values remain valid", () => {
    const candidates: IronWallCandidate[] = [
      {
        playerId: "z1",
        savesPerGame: 0,
        savesPer100OpponentShots: 0,
        teamSaveShare: 0,
        teamGoalsAgainstPerGame: 5,
        adjustedDemolitionsPerGame: 0,
        series: [0, 1, 2, 3].map((s) => makeSeries(0, 0, `s${s}`)),
      },
      {
        playerId: "z2",
        savesPerGame: 2,
        savesPer100OpponentShots: 10,
        teamSaveShare: 0.3,
        teamGoalsAgainstPerGame: 5,
        adjustedDemolitionsPerGame: 1,
        series: [0, 1, 2, 3].map((s) => makeSeries(2, 10, `s${s}`)),
      },
    ];

    const result = computeIronWallScores(candidates);
    expect(result).not.toHaveProperty("kind");
    const ok = result as Exclude<typeof result, { kind: string }>;
    expect(ok.candidates).toHaveLength(2);
  });

  it("missing or invalid required season inputs produce explicit unavailability", () => {
    const bad: IronWallCandidate = {
      playerId: "bad",
      savesPerGame: 2,
      savesPer100OpponentShots: 10,
      teamSaveShare: 0.3,
      teamGoalsAgainstPerGame: 5,
      adjustedDemolitionsPerGame: NaN,
      series: [0, 1, 2, 3].map((s) => makeSeries(2, 10, `s${s}`)),
    };

    const result = computeIronWallScores([bad]);
    expect(result).toHaveProperty("kind", "unavailable");
  });

  it("missing or invalid required series inputs produce explicit unavailability", () => {
    const bad: IronWallCandidate = {
      playerId: "bad",
      savesPerGame: 2,
      savesPer100OpponentShots: 10,
      teamSaveShare: 0.3,
      teamGoalsAgainstPerGame: 5,
      adjustedDemolitionsPerGame: 1,
      series: [
        {
          seriesId: "s0",
          metrics: [
            { key: "savesPerGame", value: 2, appearances: 4 },
            // Missing savesPer100OpponentShots.
          ],
        },
      ],
    };

    const result = computeIronWallScores([bad]);
    expect(result).toHaveProperty("kind", "unavailable");
  });

  it("consistency contributes exactly once", () => {
    const candidates = sixCandidates();
    const result = computeIronWallScores(candidates);
    const ok = result as Exclude<typeof result, { kind: string }>;
    const a1 = ok.candidates.find((c) => c.playerId === "a1")!;

    const consistencyComps = a1.components.filter(
      (c) => c.key === "consistency",
    );
    expect(consistencyComps).toHaveLength(1);
    expect(consistencyComps[0].weight).toBe(10);
  });

  it("changing only adjusted demolitions changes only the demolition component, bounded 0–5", () => {
    const mk = (adjustedDemolitionsPerGame: number): IronWallCandidate[] => [
      {
        playerId: "d1",
        savesPerGame: 2,
        savesPer100OpponentShots: 10,
        teamSaveShare: 0.3,
        teamGoalsAgainstPerGame: 5,
        adjustedDemolitionsPerGame,
        series: [0, 1, 2, 3].map((s) => makeSeries(2, 10, `s${s}`)),
      },
      {
        playerId: "d2",
        savesPerGame: 2,
        savesPer100OpponentShots: 10,
        teamSaveShare: 0.3,
        teamGoalsAgainstPerGame: 5,
        adjustedDemolitionsPerGame: 1,
        series: [0, 1, 2, 3].map((s) => makeSeries(2, 10, `s${s}`)),
      },
    ];

    const lowResult = computeIronWallScores(mk(0));
    const highResult = computeIronWallScores(mk(5));

    const lowOk = lowResult as Exclude<typeof lowResult, { kind: string }>;
    const highOk = highResult as Exclude<typeof highResult, { kind: string }>;

    const lowD1 = lowOk.candidates.find((c) => c.playerId === "d1")!;
    const highD1 = highOk.candidates.find((c) => c.playerId === "d1")!;

    // Demolition component differs.
    const lowDemo = lowD1.components.find(
      (c) => c.key === "adjustedDemolitionsPerGame",
    )!;
    const highDemo = highD1.components.find(
      (c) => c.key === "adjustedDemolitionsPerGame",
    )!;
    expect(highDemo.weightedContribution).not.toBeCloseTo(
      lowDemo.weightedContribution,
      6,
    );

    // Contribution bounded 0–5 (weight is 5%).
    expect(lowDemo.weightedContribution).toBeGreaterThanOrEqual(0);
    expect(lowDemo.weightedContribution).toBeLessThanOrEqual(5);
    expect(highDemo.weightedContribution).toBeGreaterThanOrEqual(0);
    expect(highDemo.weightedContribution).toBeLessThanOrEqual(5);

    // Other components are unchanged (same population structure).
    for (const key of [
      "savesPerGame",
      "savesPer100OpponentShots",
      "teamSaveShare",
      "teamGoalsAgainstPerGame",
      "consistency",
    ] as const) {
      const lowComp = lowD1.components.find((c) => c.key === key)!;
      const highComp = highD1.components.find((c) => c.key === key)!;
      expect(highComp.weightedContribution).toBeCloseTo(
        lowComp.weightedContribution,
        10,
      );
    }
  });

  it("all six candidates remain in the full ranking beyond a five-player display limit", () => {
    const candidates = sixCandidates();
    const result = computeIronWallScores(candidates);
    const ok = result as Exclude<typeof result, { kind: string }>;
    expect(ok.ranking).toHaveLength(6);
  });

  it("empty population returns unavailable", () => {
    const result = computeIronWallScores([]);
    expect(result).toHaveProperty("kind", "unavailable");
  });
});
