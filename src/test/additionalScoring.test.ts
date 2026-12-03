import { describe, it, expect } from "vitest";
import { computeHybridNormalization } from "@/lib/league/hybridNormalization";
import {
  pressure,
  expectedAtRating,
  rankAward,
  leaders,
} from "@/lib/league/additionalScoring";
describe("additional awards", () => {
  it("uses signed magnitude, full precision and neutral identical populations", () => {
    const n = computeHybridNormalization([-2, 0, 2], "higher", true);
    if (n.kind !== "ok") throw Error("expected population");
    expect(n.members[0].magnitude).toBeCloseTo(20);
    expect(n.members[2].hybridScore).toBeCloseTo(85);
    for (const k of [-2, 0, 2]) {
      const tie = computeHybridNormalization([k, k], "higher", true);
      expect(tie.kind === "ok" && tie.members[0].hybridScore).toBe(50);
    }
  });
  it("computes elimination pressure before kickoff for either team", () => {
    expect([
      pressure(7, 2, 2),
      pressure(7, 0, 3),
      pressure(7, 3, 1),
      pressure(7, 2, 3),
      pressure(7, 3, 3),
      pressure(5, 2, 2),
    ]).toEqual([0, 1, 1, 2, 3, 3]);
  });
  it("keeps excluded players in normalization and supports genuinely tied recipients", () => {
    const rows = [4, 2, 2].map((v, i) => ({
      id: String(i),
      team: "a",
      values: { primary: v, secondary: v },
      games: 12,
      series: 4,
      restriction: i === 0 ? "MVP" : null,
    }));
    const ranked = rankAward(rows, [
      ["primary", 50],
      ["secondary", 50],
    ]);
    expect(ranked.map((r) => r.rank)).toEqual([1, 2, 2]);
    expect(leaders(ranked).map((r) => r.id)).toEqual(["1", "2"]);
    expect(ranked[1].score).toBeLessThan(50);
  });
  it("predicts from the other drafted players and resists one high outlier", () => {
    const points = [1, 2, 3, 4, 5].map((x) => ({
      rating: x * 100,
      performance: x === 5 ? 100 : 10 * x,
    }));
    expect(expectedAtRating(points, 250)?.prediction).toBe(25);
    expect(
      expectedAtRating(
        points.map((p) => ({ ...p, rating: 100 })),
        250,
      ),
    ).toBeNull();
  });
});
