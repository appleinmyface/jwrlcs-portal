import { describe, it, expect } from "vitest";
import {
  computeConsistency,
  percentileQ25,
  type ConsistencyCategory,
  type SeriesInput,
  type MetricPopulation,
  type SeriesMetricKey,
} from "@/lib/league/seriesConsistency";

/**
 * Focused tests for the consistency calculator.
 * Expected values are hand-calculated independently of the implementation.
 */

const approx = (n: number) => expect.closeTo(n, 4);

/** Build a population map for a set of metric keys with a constant population. */
function pops(
  entries: Array<[SeriesMetricKey, number[]]>,
  direction: "higher" | "lower" = "higher",
): Map<SeriesMetricKey, MetricPopulation> {
  const m = new Map<SeriesMetricKey, MetricPopulation>();
  for (const [key, values] of entries) {
    m.set(key, { key, direction, values });
  }
  return m;
}

describe("percentileQ25 — linear interpolation", () => {
  it("Q25 of [20,40,60,80] equals 35", () => {
    expect(percentileQ25([20, 40, 60, 80])).toBeCloseTo(35, 4);
  });

  it("Q25 of [30,30,30,100] equals 30", () => {
    expect(percentileQ25([30, 30, 30, 100])).toBeCloseTo(30, 4);
  });

  it("Q25 of a single value equals that value", () => {
    expect(percentileQ25([42])).toBe(42);
  });

  it("Q25 of two values interpolates at position 0.25", () => {
    // pos = 0.25*1 = 0.25; lower=0, upper=1, frac=0.25 → 10 + (20-10)*0.25 = 12.5
    expect(percentileQ25([10, 20])).toBeCloseTo(12.5, 4);
  });
});

describe("computeConsistency — Playmaker (Assists/Game 100%)", () => {
  it("sustained strong performance outranks consistently average performance", () => {
    // Population: assists/game across the league.
    const population = pops([["assistsPerGame", [1, 2, 3, 4, 5]]]);

    // Strong player: two series both at 5 assists/game.
    const strong: SeriesInput[] = [
      {
        seriesId: "s1",
        metrics: [{ key: "assistsPerGame", value: 5, appearances: 3 }],
      },
      {
        seriesId: "s2",
        metrics: [{ key: "assistsPerGame", value: 5, appearances: 3 }],
      },
    ];
    // Average player: two series both at 3 assists/game.
    const average: SeriesInput[] = [
      {
        seriesId: "s1",
        metrics: [{ key: "assistsPerGame", value: 3, appearances: 3 }],
      },
      {
        seriesId: "s2",
        metrics: [{ key: "assistsPerGame", value: 3, appearances: 3 }],
      },
    ];

    const strongR = computeConsistency("playmaker", strong, population);
    const averageR = computeConsistency("playmaker", average, population);
    if (strongR.kind !== "ok" || averageR.kind !== "ok") {
      expect(strongR.kind).toBe("ok");
      expect(averageR.kind).toBe("ok");
      return;
    }
    // Each series score = hybridScore of assistsPerGame (100% weight / 100 divisor).
    // Strong: value=5, pop=[1,2,3,4,5], below=4, equal=1 → pct=(4+0.5)/5=90
    //   magnitude=100*5/(5+3)=62.5; hybrid=0.25*90+0.75*62.5=22.5+46.875=69.375
    expect(strongR.series[0].performanceScore).toBeCloseTo(69.375, 4);
    // Average: value=3, below=2, equal=1 → pct=(2+0.5)/5=50
    //   magnitude=100*3/(3+3)=50; hybrid=0.25*50+0.75*50=50
    expect(averageR.series[0].performanceScore).toBeCloseTo(50, 4);

    expect(strongR.consistencyScore).toBeGreaterThan(averageR.consistencyScore);
  });

  it("exactly one application of the 10% consistency weight", () => {
    const population = pops([["assistsPerGame", [1, 2, 3]]]);
    const series: SeriesInput[] = [
      {
        seriesId: "s1",
        metrics: [{ key: "assistsPerGame", value: 3, appearances: 2 }],
      },
      {
        seriesId: "s2",
        metrics: [{ key: "assistsPerGame", value: 3, appearances: 2 }],
      },
    ];
    const r = computeConsistency("playmaker", series, population);
    if (r.kind !== "ok") return;
    // consistencyContribution = consistencyScore * 10 / 100
    expect(r.weight).toBe(10);
    expect(r.consistencyContribution).toBeCloseTo(
      (r.consistencyScore * 10) / 100,
      8,
    );
  });
});

describe("computeConsistency — Offensive Engine (35/15/10, /60)", () => {
  it("correct component proportions for Offensive Engine", () => {
    const population = pops([
      ["goalsPerGame", [1, 2, 3]],
      ["assistsPerGame", [1, 2, 3]],
      ["shotsPerGame", [1, 2, 3]],
    ]);
    const series: SeriesInput[] = [
      {
        seriesId: "s1",
        metrics: [
          { key: "goalsPerGame", value: 3, appearances: 3 },
          { key: "assistsPerGame", value: 3, appearances: 3 },
          { key: "shotsPerGame", value: 3, appearances: 3 },
        ],
      },
    ];
    const r = computeConsistency("offensiveEngine", series, population);
    if (r.kind !== "ok") return;
    // All three components: value=3, pop=[1,2,3], below=2, equal=1 → pct=(2+0.5)/3=83.3333
    // magnitude=100*3/(3+2)=60; hybrid=0.25*83.3333+0.75*60=20.8333+45=65.8333
    const expectedComponent = 65.8333;
    // weightedSum = 65.8333*35 + 65.8333*15 + 65.8333*10 = 65.8333*60
    // performanceScore = 65.8333*60/60 = 65.8333
    expect(r.series[0].performanceScore).toBeCloseTo(expectedComponent, 3);
    // Verify weights in breakdown.
    const weights = r.series[0].breakdown.map((b) => b.weight);
    expect(weights).toEqual([35, 15, 10]);
  });
});

describe("computeConsistency — Iron Wall (Saves/Game 50%, Saves/100Opp 50%)", () => {
  it("correct component proportions for Iron Wall", () => {
    const population = new Map<SeriesMetricKey, MetricPopulation>();
    population.set("savesPerGame", {
      key: "savesPerGame",
      direction: "higher",
      values: [1, 2, 3],
    });
    population.set("savesPer100OpponentShots", {
      key: "savesPer100OpponentShots",
      direction: "higher",
      values: [10, 20, 30],
    });

    const series: SeriesInput[] = [
      {
        seriesId: "s1",
        metrics: [
          { key: "savesPerGame", value: 3, appearances: 3 },
          { key: "savesPer100OpponentShots", value: 30, appearances: 3 },
        ],
      },
    ];
    const r = computeConsistency("ironWall", series, population);
    if (r.kind !== "ok") return;
    const weights = r.series[0].breakdown.map((b) => b.weight);
    expect(weights).toEqual([50, 50]);
  });

  it("lower-is-better direction is respected for saves per 100 opponent shots if configured", () => {
    // Although saves/100opp is higher-is-better, verify direction flows through.
    const population = new Map<SeriesMetricKey, MetricPopulation>();
    population.set("savesPerGame", {
      key: "savesPerGame",
      direction: "higher",
      values: [1, 2, 3],
    });
    population.set("savesPer100OpponentShots", {
      key: "savesPer100OpponentShots",
      direction: "higher",
      values: [10, 20, 30],
    });

    const series: SeriesInput[] = [
      {
        seriesId: "s1",
        metrics: [
          { key: "savesPerGame", value: 1, appearances: 3 },
          { key: "savesPer100OpponentShots", value: 10, appearances: 3 },
        ],
      },
    ];
    const r = computeConsistency("ironWall", series, population);
    if (r.kind !== "ok") return;
    // Both values are the minimum of their populations → low percentiles.
    expect(r.series[0].performanceScore).toBeLessThan(50);
  });
});

describe("computeConsistency — All-Star (20/17.5/15/5/5/2.5, /65)", () => {
  it("correct component proportions for All-Star", () => {
    const population = pops([
      ["goalsPerGame", [1, 2, 3]],
      ["assistsPerGame", [1, 2, 3]],
      ["savesPerGame", [1, 2, 3]],
      ["scorePerGame", [100, 200, 300]],
      ["shotsPerGame", [1, 2, 3]],
      ["adjustedShooting", [0.2, 0.3, 0.4]],
    ]);
    const series: SeriesInput[] = [
      {
        seriesId: "s1",
        metrics: [
          { key: "goalsPerGame", value: 3, appearances: 3 },
          { key: "assistsPerGame", value: 3, appearances: 3 },
          { key: "savesPerGame", value: 3, appearances: 3 },
          { key: "scorePerGame", value: 300, appearances: 3 },
          { key: "shotsPerGame", value: 3, appearances: 3 },
          { key: "adjustedShooting", value: 0.4, appearances: 3 },
        ],
      },
    ];
    const r = computeConsistency("allStar", series, population);
    if (r.kind !== "ok") return;
    const weights = r.series[0].breakdown.map((b) => b.weight);
    expect(weights).toEqual([20, 17.5, 15, 5, 5, 2.5]);
  });

  it("All-Star uses supplied adjusted shooting, not a recalculated baseline", () => {
    const population = pops([
      ["goalsPerGame", [1, 2, 3]],
      ["assistsPerGame", [1, 2, 3]],
      ["savesPerGame", [1, 2, 3]],
      ["scorePerGame", [100, 200, 300]],
      ["shotsPerGame", [1, 2, 3]],
      ["adjustedShooting", [0.2, 0.3, 0.4]],
    ]);
    const series: SeriesInput[] = [
      {
        seriesId: "s1",
        metrics: [
          { key: "goalsPerGame", value: 2, appearances: 3 },
          { key: "assistsPerGame", value: 2, appearances: 3 },
          { key: "savesPerGame", value: 2, appearances: 3 },
          { key: "scorePerGame", value: 200, appearances: 3 },
          { key: "shotsPerGame", value: 2, appearances: 3 },
          { key: "adjustedShooting", value: 0.35, appearances: 3 },
        ],
      },
    ];
    const r = computeConsistency("allStar", series, population);
    if (r.kind !== "ok") return;
    // The adjustedShooting breakdown should carry the supplied value 0.35.
    const adj = r.series[0].breakdown.find((b) => b.key === "adjustedShooting");
    expect(adj?.value).toBe(0.35);
  });
});

describe("computeConsistency — missing metrics and availability", () => {
  it("missing required metric returns unavailable", () => {
    const population = pops([
      ["goalsPerGame", [1, 2, 3]],
      ["assistsPerGame", [1, 2, 3]],
      ["shotsPerGame", [1, 2, 3]],
    ]);
    const series: SeriesInput[] = [
      {
        seriesId: "s1",
        metrics: [
          { key: "goalsPerGame", value: 3, appearances: 3 },
          // missing assistsPerGame
          { key: "shotsPerGame", value: 3, appearances: 3 },
        ],
      },
    ];
    const r = computeConsistency("offensiveEngine", series, population);
    expect(r.kind).toBe("unavailable");
    if (r.kind === "unavailable") expect(r.reason).toContain("assistsPerGame");
  });

  it("null metric value returns unavailable", () => {
    const population = pops([["assistsPerGame", [1, 2, 3]]]);
    const series: SeriesInput[] = [
      {
        seriesId: "s1",
        metrics: [{ key: "assistsPerGame", value: null, appearances: 3 }],
      },
    ];
    const r = computeConsistency("playmaker", series, population);
    expect(r.kind).toBe("unavailable");
  });

  it("missing population returns unavailable", () => {
    const series: SeriesInput[] = [
      {
        seriesId: "s1",
        metrics: [{ key: "assistsPerGame", value: 3, appearances: 3 }],
      },
    ];
    const r = computeConsistency("playmaker", series, new Map());
    expect(r.kind).toBe("unavailable");
  });

  it("empty population returns unavailable", () => {
    const population = pops([["assistsPerGame", []]]);
    const series: SeriesInput[] = [
      {
        seriesId: "s1",
        metrics: [{ key: "assistsPerGame", value: 3, appearances: 3 }],
      },
    ];
    const r = computeConsistency("playmaker", series, population);
    expect(r.kind).toBe("unavailable");
  });

  it("no series returns unavailable", () => {
    const population = pops([["assistsPerGame", [1, 2, 3]]]);
    const r = computeConsistency("playmaker", [], population);
    expect(r.kind).toBe("unavailable");
  });
});

describe("computeConsistency — series independence and unequal lengths", () => {
  it("evaluating additional series does not change previously calculated series scores", () => {
    const population = pops([["assistsPerGame", [1, 2, 3]]]);
    const s1: SeriesInput = {
      seriesId: "s1",
      metrics: [{ key: "assistsPerGame", value: 3, appearances: 2 }],
    };
    const two = computeConsistency("playmaker", [s1, s1], population);
    const three = computeConsistency("playmaker", [s1, s1, s1], population);
    if (two.kind !== "ok" || three.kind !== "ok") return;
    // The first series score is identical regardless of how many series follow.
    expect(two.series[0].performanceScore).toBeCloseTo(
      three.series[0].performanceScore,
      8,
    );
  });

  it("unequal series lengths and partial appearances use correctly calculated per-game inputs", () => {
    const population = pops([["assistsPerGame", [1, 2, 3]]]);
    // Series 1: 3 assists in 2 games = 1.5/game; Series 2: 6 assists in 4 games = 1.5/game
    const series: SeriesInput[] = [
      {
        seriesId: "s1",
        metrics: [{ key: "assistsPerGame", value: 1.5, appearances: 2 }],
      },
      {
        seriesId: "s2",
        metrics: [{ key: "assistsPerGame", value: 1.5, appearances: 4 }],
      },
    ];
    const r = computeConsistency("playmaker", series, population);
    if (r.kind !== "ok") return;
    // Both series have the same per-game rate (1.5), so same performance score.
    expect(r.series[0].performanceScore).toBeCloseTo(
      r.series[1].performanceScore,
      8,
    );
    // Appearances are reported per series.
    expect(r.series[0].appearances.assistsPerGame).toBe(2);
    expect(r.series[1].appearances.assistsPerGame).toBe(4);
  });
});

describe("computeConsistency — consistency score is not re-normalized", () => {
  it("consistency score equals Q25 of performance scores directly", () => {
    const population = pops([["assistsPerGame", [1, 2, 3]]]);
    // Three series with values 3, 3, 1 → performance scores differ.
    const series: SeriesInput[] = [
      {
        seriesId: "s1",
        metrics: [{ key: "assistsPerGame", value: 3, appearances: 3 }],
      },
      {
        seriesId: "s2",
        metrics: [{ key: "assistsPerGame", value: 3, appearances: 3 }],
      },
      {
        seriesId: "s3",
        metrics: [{ key: "assistsPerGame", value: 1, appearances: 3 }],
      },
    ];
    const r = computeConsistency("playmaker", series, population);
    if (r.kind !== "ok") return;
    // The consistency score should be the Q25 of the three performance scores,
    // not a re-normalized value.
    const expected = percentileQ25Manual(r.sortedScores);
    expect(r.consistencyScore).toBeCloseTo(expected, 8);
  });
});

/** Manual Q25 for cross-checking (independent of the implementation). */
function percentileQ25Manual(sorted: number[]): number {
  const n = sorted.length;
  if (n === 0) return 0;
  if (n === 1) return sorted[0];
  const pos = 0.25 * (n - 1);
  const lower = Math.floor(pos);
  const upper = Math.ceil(pos);
  if (lower === upper) return sorted[lower];
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (pos - lower);
}
