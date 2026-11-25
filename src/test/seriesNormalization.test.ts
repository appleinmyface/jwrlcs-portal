import { describe, it, expect } from "vitest";
import { normalizeSeriesValue } from "@/lib/league/seriesNormalization";

/**
 * Focused mathematical tests for series normalization (midpoint insertion).
 *
 * Expected values are hand-calculated independently of the implementation.
 */

const approx = (n: number) => expect.closeTo(n, 4);

describe("normalizeSeriesValue — midpoint-insertion percentile", () => {
  it("reference [1,2,3], observation 1.5: percentile ~33.3333, mean 2, hybrid ~40.47619", () => {
    const r = normalizeSeriesValue(1.5, [1, 2, 3], "higher");
    expect(r.kind).toBe("ok");
    if (r.kind !== "ok") return;
    expect(r.result.populationMean).toBe(2);
    expect(r.result.populationSize).toBe(3);
    // below=1 (the 1), equal=0 → (1 + 0/2)/3 = 33.3333
    expect(r.result.percentile).toBeCloseTo(33.3333, 4);
    // magnitude higher = 100*1.5/(1.5+2) = 100*1.5/3.5 = 42.8571
    expect(r.result.magnitude).toBeCloseTo(42.8571, 4);
    // hybrid = 0.25*33.3333 + 0.75*42.8571 = 8.3333 + 32.1429 = 40.4762
    expect(r.result.hybridScore).toBeCloseTo(40.47619, 4);
  });

  it("value below the population range receives a low percentile", () => {
    const r = normalizeSeriesValue(0.5, [1, 2, 3], "higher");
    if (r.kind !== "ok") return;
    // below=0, equal=0 → 0
    expect(r.result.percentile).toBe(0);
    expect(r.result.magnitude).toBeCloseTo((100 * 0.5) / (0.5 + 2), 4);
  });

  it("value above the population range receives a high percentile", () => {
    const r = normalizeSeriesValue(5, [1, 2, 3], "higher");
    if (r.kind !== "ok") return;
    // below=3, equal=0 → 100
    expect(r.result.percentile).toBe(100);
    expect(r.result.magnitude).toBeCloseTo((100 * 5) / (5 + 2), 4);
  });

  it("value equal to a population member uses midpoint insertion", () => {
    // [1,2,3], value=2: below=1, equal=1 → (1 + 1/2)/3 = 50
    const r = normalizeSeriesValue(2, [1, 2, 3], "higher");
    if (r.kind !== "ok") return;
    expect(r.result.percentile).toBeCloseTo(50, 4);
  });

  it("ties: value equal to multiple population members", () => {
    // [1,1,3], value=1: below=0, equal=2 → (0 + 2/2)/3 = 33.3333
    const r = normalizeSeriesValue(1, [1, 1, 3], "higher");
    if (r.kind !== "ok") return;
    expect(r.result.percentile).toBeCloseTo(33.3333, 4);
    // mean = 5/3
    expect(r.result.populationMean).toBeCloseTo(5 / 3, 4);
  });
});

describe("normalizeSeriesValue — lower-is-better", () => {
  it("inverts the percentile for lower-is-better", () => {
    // [1,2,3], value=1.5 higher percentile = 33.3333; lower = 100-33.3333 = 66.6667
    const r = normalizeSeriesValue(1.5, [1, 2, 3], "lower");
    if (r.kind !== "ok") return;
    expect(r.result.percentile).toBeCloseTo(66.6667, 4);
    // magnitude lower = 100*mean/(value+mean) = 100*2/3.5 = 57.1429
    expect(r.result.magnitude).toBeCloseTo(57.1429, 4);
  });

  it("value below range is best for lower-is-better", () => {
    const r = normalizeSeriesValue(0.5, [1, 2, 3], "lower");
    if (r.kind !== "ok") return;
    expect(r.result.percentile).toBe(100);
  });

  it("value above range is worst for lower-is-better", () => {
    const r = normalizeSeriesValue(5, [1, 2, 3], "lower");
    if (r.kind !== "ok") return;
    expect(r.result.percentile).toBe(0);
  });
});

describe("normalizeSeriesValue — constant reference populations", () => {
  it("constant population, value equals constant → neutral 50", () => {
    const r = normalizeSeriesValue(5, [5, 5, 5], "higher");
    if (r.kind !== "ok") return;
    // below=0, equal=3 → (0 + 3/2)/3 = 50
    expect(r.result.percentile).toBe(50);
    expect(r.result.magnitude).toBe(50);
    expect(r.result.hybridScore).toBe(50);
  });

  it("constant population, different value → different score", () => {
    const a = normalizeSeriesValue(5, [5, 5, 5], "higher");
    const b = normalizeSeriesValue(10, [5, 5, 5], "higher");
    if (a.kind !== "ok" || b.kind !== "ok") return;
    // Both have percentile 100 (below=3, equal=0 for value 5? No: value=5, equal=3 → 50)
    // value=5 → percentile 50; value=10 → below=3, equal=0 → 100
    expect(a.result.percentile).toBe(50);
    expect(b.result.percentile).toBe(100);
    expect(a.result.hybridScore).not.toBe(b.result.hybridScore);
  });

  it("constant zero population, zero value → neutral 50", () => {
    const r = normalizeSeriesValue(0, [0, 0, 0], "higher");
    if (r.kind !== "ok") return;
    expect(r.result.percentile).toBe(50);
    expect(r.result.magnitude).toBe(50);
    expect(r.result.hybridScore).toBe(50);
  });

  it("constant zero population, positive value → high score", () => {
    const r = normalizeSeriesValue(3, [0, 0, 0], "higher");
    if (r.kind !== "ok") return;
    // below=3, equal=0 → 100; magnitude = 100*3/(3+0) = 100
    expect(r.result.percentile).toBe(100);
    expect(r.result.magnitude).toBe(100);
    expect(r.result.hybridScore).toBe(100);
  });
});

describe("normalizeSeriesValue — mean is unchanged by series value", () => {
  it("evaluating additional series does not change previously calculated scores", () => {
    const pop = [1, 2, 3];
    const a = normalizeSeriesValue(1.5, pop, "higher");
    const b = normalizeSeriesValue(2.5, pop, "higher");
    if (a.kind !== "ok" || b.kind !== "ok") return;
    // Both use the same mean (2), not modified by inserting 1.5 or 2.5.
    expect(a.result.populationMean).toBe(2);
    expect(b.result.populationMean).toBe(2);
    expect(a.result.populationSize).toBe(3);
    expect(b.result.populationSize).toBe(3);
    // Different values get different scores.
    expect(a.result.hybridScore).not.toBe(b.result.hybridScore);
  });
});

describe("normalizeSeriesValue — empty / invalid", () => {
  it("empty population is unavailable", () => {
    const r = normalizeSeriesValue(1, [], "higher");
    expect(r.kind).toBe("unavailable");
    if (r.kind === "unavailable") expect(r.reason).toContain("empty");
  });

  it("missing value is unavailable", () => {
    const r = normalizeSeriesValue(null, [1, 2, 3], "higher");
    expect(r.kind).toBe("unavailable");
  });

  it("undefined value is unavailable", () => {
    const r = normalizeSeriesValue(undefined, [1, 2, 3], "higher");
    expect(r.kind).toBe("unavailable");
  });

  it("NaN value is unavailable", () => {
    const r = normalizeSeriesValue(NaN, [1, 2, 3], "higher");
    expect(r.kind).toBe("unavailable");
  });

  it("negative value is unavailable", () => {
    const r = normalizeSeriesValue(-1, [1, 2, 3], "higher");
    expect(r.kind).toBe("unavailable");
  });

  it("invalid population member is unavailable (no silent filtering)", () => {
    const r = normalizeSeriesValue(1, [1, null, 3], "higher");
    expect(r.kind).toBe("unavailable");
    if (r.kind === "unavailable") expect(r.reason).toContain("population[1]");
  });

  it("negative population member is unavailable", () => {
    const r = normalizeSeriesValue(1, [1, -2, 3], "higher");
    expect(r.kind).toBe("unavailable");
  });
});

describe("normalizeSeriesValue — bounded and order-independent", () => {
  it("percentile is clamped to [0, 100]", () => {
    const r = normalizeSeriesValue(100, [1, 2, 3], "higher");
    if (r.kind !== "ok") return;
    expect(r.result.percentile).toBeGreaterThanOrEqual(0);
    expect(r.result.percentile).toBeLessThanOrEqual(100);
  });

  it("population order does not affect results", () => {
    const a = normalizeSeriesValue(1.5, [3, 1, 2], "higher");
    const b = normalizeSeriesValue(1.5, [1, 2, 3], "higher");
    if (a.kind !== "ok" || b.kind !== "ok") return;
    expect(a.result.percentile).toBe(b.result.percentile);
    expect(a.result.hybridScore).toBeCloseTo(b.result.hybridScore, 8);
  });
});
