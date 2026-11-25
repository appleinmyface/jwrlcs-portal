import { describe, it, expect } from "vitest";
import {
  computeHybridNormalization,
  type HybridDirection,
} from "@/lib/league/hybridNormalization";

/**
 * Focused mathematical tests for the standalone hybrid normalization utility.
 *
 * Expected values are hand-calculated independently of the implementation.
 * Approximate assertions are used for floating-point results.
 */

const approx = (n: number) => ({ closeTo: expect.closeTo(n, 4) });

describe("computeHybridNormalization — higher-is-better", () => {
  it("[1,2,3] produces hybrid scores ~[25, 50, 70]", () => {
    const r = computeHybridNormalization([1, 2, 3], "higher");
    expect(r.kind).toBe("ok");
    if (r.kind !== "ok") return;
    expect(r.members[0].hybridScore).toBeCloseTo(25, 4);
    expect(r.members[1].hybridScore).toBeCloseTo(50, 4);
    expect(r.members[2].hybridScore).toBeCloseTo(70, 4);
  });

  it("[1,2,3] reports correct percentile and magnitude components", () => {
    const r = computeHybridNormalization([1, 2, 3], "higher");
    if (r.kind !== "ok") return;
    const [a, b, c] = r.members;
    expect(a.percentile).toBe(0);
    expect(b.percentile).toBe(50);
    expect(c.percentile).toBe(100);
    expect(a.magnitude).toBeCloseTo(100 / 3, 4); // 33.333
    expect(b.magnitude).toBe(50);
    expect(c.magnitude).toBe(60);
    expect(r.populationMean).toBe(2);
    expect(r.populationSize).toBe(3);
  });
});

describe("computeHybridNormalization — lower-is-better", () => {
  it("[1,2,3] produces hybrid scores ~[75, 50, 30]", () => {
    const r = computeHybridNormalization([1, 2, 3], "lower");
    if (r.kind !== "ok") return;
    expect(r.members[0].hybridScore).toBeCloseTo(75, 4);
    expect(r.members[1].hybridScore).toBeCloseTo(50, 4);
    expect(r.members[2].hybridScore).toBeCloseTo(30, 4);
  });

  it("[1,2,3] inverts the percentile and uses lower-is-better magnitude", () => {
    const r = computeHybridNormalization([1, 2, 3], "lower");
    if (r.kind !== "ok") return;
    const [a, b, c] = r.members;
    expect(a.percentile).toBe(100);
    expect(b.percentile).toBe(50);
    expect(c.percentile).toBe(0);
    expect(a.magnitude).toBeCloseTo((100 * 2) / 3, 4); // 66.667
    expect(b.magnitude).toBe(50);
    expect(c.magnitude).toBe(40);
  });
});

describe("computeHybridNormalization — ties", () => {
  it("[1,1,3] higher: tied pair shares a mid percentile", () => {
    const r = computeHybridNormalization([1, 1, 3], "higher");
    if (r.kind !== "ok") return;
    const [a, b, c] = r.members;
    expect(a.percentile).toBe(25);
    expect(b.percentile).toBe(25);
    expect(c.percentile).toBe(100);
    expect(a.hybridScore).toBeCloseTo(34.375, 4);
    expect(b.hybridScore).toBeCloseTo(34.375, 4);
    expect(c.hybridScore).toBeCloseTo(73.2143, 4);
    expect(r.populationMean).toBeCloseTo(5 / 3, 4);
  });

  it("[1,1,3] lower: tied pair shares inverted mid percentile", () => {
    const r = computeHybridNormalization([1, 1, 3], "lower");
    if (r.kind !== "ok") return;
    const [a, b, c] = r.members;
    expect(a.percentile).toBe(75);
    expect(b.percentile).toBe(75);
    expect(c.percentile).toBe(0);
  });
});

describe("computeHybridNormalization — identical / zero / singleton", () => {
  it("identical positive values are neutral 50 throughout", () => {
    const r = computeHybridNormalization([5, 5, 5], "higher");
    if (r.kind !== "ok") return;
    for (const m of r.members) {
      expect(m.percentile).toBe(50);
      expect(m.magnitude).toBe(50);
      expect(m.hybridScore).toBe(50);
    }
    expect(r.populationMean).toBe(5);
  });

  it("all-zero population is neutral 50 (genuine zeros valid)", () => {
    const r = computeHybridNormalization([0, 0, 0], "higher");
    if (r.kind !== "ok") return;
    expect(r.members).toHaveLength(3);
    for (const m of r.members) {
      expect(m.percentile).toBe(50);
      expect(m.magnitude).toBe(50);
      expect(m.hybridScore).toBe(50);
    }
    expect(r.populationMean).toBe(0);
  });

  it("lower-is-better identical values are also neutral 50", () => {
    const r = computeHybridNormalization([7, 7, 7], "lower");
    if (r.kind !== "ok") return;
    for (const m of r.members) {
      expect(m.percentile).toBe(50);
      expect(m.magnitude).toBe(50);
      expect(m.hybridScore).toBe(50);
    }
  });

  it("a singleton receives neutral 50", () => {
    const r = computeHybridNormalization([42], "higher");
    if (r.kind !== "ok") return;
    expect(r.members).toHaveLength(1);
    expect(r.members[0].percentile).toBe(50);
    expect(r.members[0].magnitude).toBe(50);
    expect(r.members[0].hybridScore).toBe(50);
    expect(r.populationSize).toBe(1);
  });
});

describe("computeHybridNormalization — zeros alongside positives", () => {
  it("[0, 10] higher: zero is low, ten is high", () => {
    const r = computeHybridNormalization([0, 10], "higher");
    if (r.kind !== "ok") return;
    const [z, t] = r.members;
    expect(z.percentile).toBe(0);
    expect(t.percentile).toBe(100);
    expect(z.magnitude).toBe(0); // 100*0/(0+5)
    expect(t.magnitude).toBeCloseTo((100 * 10) / 15, 4); // 66.667
    expect(z.hybridScore).toBe(0);
    expect(t.hybridScore).toBeCloseTo(0.25 * 100 + 0.75 * ((100 * 10) / 15), 4);
  });

  it("[0, 10] lower: zero is best, ten is worst", () => {
    const r = computeHybridNormalization([0, 10], "lower");
    if (r.kind !== "ok") return;
    const [z, t] = r.members;
    expect(z.percentile).toBe(100);
    expect(t.percentile).toBe(0);
    // magnitude lower = 100*mean/(value+mean); mean=5
    expect(z.magnitude).toBe(100); // 100*5/(0+5)
    expect(t.magnitude).toBeCloseTo((100 * 5) / 15, 4); // 33.333
  });
});

describe("computeHybridNormalization — empty / invalid", () => {
  it("empty population is unavailable", () => {
    const r = computeHybridNormalization([], "higher");
    expect(r.kind).toBe("unavailable");
    if (r.kind === "unavailable") expect(r.reason).toContain("empty");
  });

  it("null member is unavailable (no silent filtering)", () => {
    const r = computeHybridNormalization([1, null, 3], "higher");
    expect(r.kind).toBe("unavailable");
    if (r.kind === "unavailable") expect(r.reason).toContain("invalid member");
  });

  it("undefined member is unavailable", () => {
    const r = computeHybridNormalization([1, undefined, 3], "higher");
    expect(r.kind).toBe("unavailable");
  });

  it("NaN member is unavailable", () => {
    const r = computeHybridNormalization([1, NaN, 3], "higher");
    expect(r.kind).toBe("unavailable");
  });

  it("Infinity member is unavailable", () => {
    const r = computeHybridNormalization([1, Infinity, 3], "higher");
    expect(r.kind).toBe("unavailable");
  });

  it("negative member is unavailable (not clamped)", () => {
    const r = computeHybridNormalization([1, -2, 3], "higher");
    expect(r.kind).toBe("unavailable");
    if (r.kind === "unavailable") expect(r.reason).toContain("negative");
  });
});

describe("computeHybridNormalization — invariance & order independence", () => {
  it("input order does not change per-value results", () => {
    const a = computeHybridNormalization([3, 1, 2], "higher");
    const b = computeHybridNormalization([1, 2, 3], "higher");
    if (a.kind !== "ok" || b.kind !== "ok") return;
    // Sort members by value and compare hybrid scores.
    const sortFn = (x: { value: number }, y: { value: number }) =>
      x.value - y.value;
    const am = [...a.members].sort(sortFn);
    const bm = [...b.members].sort(sortFn);
    for (let i = 0; i < am.length; i++) {
      expect(am[i].hybridScore).toBeCloseTo(bm[i].hybridScore, 8);
      expect(am[i].percentile).toBe(bm[i].percentile);
      expect(am[i].magnitude).toBeCloseTo(bm[i].magnitude, 8);
    }
  });

  it("multiplying all values by a positive constant leaves scores invariant", () => {
    const base = computeHybridNormalization([1, 2, 3], "higher");
    const scaled = computeHybridNormalization([10, 20, 30], "higher");
    if (base.kind !== "ok" || scaled.kind !== "ok") return;
    for (let i = 0; i < base.members.length; i++) {
      expect(base.members[i].hybridScore).toBeCloseTo(
        scaled.members[i].hybridScore,
        6,
      );
      expect(base.members[i].percentile).toBe(scaled.members[i].percentile);
      expect(base.members[i].magnitude).toBeCloseTo(
        scaled.members[i].magnitude,
        6,
      );
    }
  });

  it("scores are bounded in [0, 100]", () => {
    const r = computeHybridNormalization([0, 1, 2, 5, 100], "higher");
    if (r.kind !== "ok") return;
    for (const m of r.members) {
      expect(m.percentile).toBeGreaterThanOrEqual(0);
      expect(m.percentile).toBeLessThanOrEqual(100);
      expect(m.magnitude).toBeGreaterThanOrEqual(0);
      expect(m.magnitude).toBeLessThanOrEqual(100);
      expect(m.hybridScore).toBeGreaterThanOrEqual(0);
      expect(m.hybridScore).toBeLessThanOrEqual(100);
    }
  });

  it("lower-is-better scores are bounded in [0, 100]", () => {
    const r = computeHybridNormalization([0, 1, 2, 5, 100], "lower");
    if (r.kind !== "ok") return;
    for (const m of r.members) {
      expect(m.percentile).toBeGreaterThanOrEqual(0);
      expect(m.percentile).toBeLessThanOrEqual(100);
      expect(m.magnitude).toBeGreaterThanOrEqual(0);
      expect(m.magnitude).toBeLessThanOrEqual(100);
      expect(m.hybridScore).toBeGreaterThanOrEqual(0);
      expect(m.hybridScore).toBeLessThanOrEqual(100);
    }
  });
});

describe("computeHybridNormalization — magnitude affects results at equal percentile", () => {
  it("two populations with the same percentile positions but different magnitudes differ", () => {
    // [1,2,3] and [10,20,30] are scale-invariant (covered above). Construct
    // two populations where the rank positions match but the magnitude
    // relationship differs.
    const a = computeHybridNormalization([1, 2, 3], "higher");
    // [1, 2, 100]: same rank positions (0/50/100 percentile) but the top
    // value is a much larger magnitude outlier.
    const b = computeHybridNormalization([1, 2, 100], "higher");
    if (a.kind !== "ok" || b.kind !== "ok") return;
    // Percentile positions are identical for the three ranks.
    for (let i = 0; i < 3; i++) {
      expect(a.members[i].percentile).toBe(b.members[i].percentile);
    }
    // But the magnitude (and therefore hybrid) of the top member differs.
    expect(a.members[2].magnitude).not.toBe(b.members[2].magnitude);
    expect(a.members[2].hybridScore).not.toBe(b.members[2].hybridScore);
  });
});
