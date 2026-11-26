/**
 * Iron Wall boundary: demolition availability modes.
 * SYNTHETIC fixtures.
 */

import { describe, it, expect } from "vitest";
import { evaluateIronWall } from "@/lib/league/ironWallEvaluation";
import { computeDemolitionBaseline } from "@/lib/league/adjustedDemolitions";
import { uniform } from "./mvpEvaluationFixtures";
import {
  APPROX,
  ST2,
  buildIronWallFixture,
  buildSnap,
} from "./ironWallBoundaryFixtures";

describe("Iron Wall boundary: demolition availability", () => {
  it("no verified individual demolition sample with valid league baseline → baseline substitution available", () => {
    // p1a: no demolition data (source null). Others have verified demos.
    const st1 = [
      uniform("p1a", 3, 1, 1, 600, 8),
      uniform("p2b", 1, 3, 2, 450, 5, 2, "manual"),
      uniform("p3c", 1, 1, 4, 400, 4, 3, "manual"),
    ] as const;
    const games = buildIronWallFixture(
      st1 as unknown as [(typeof ST2)[0], (typeof ST2)[0], (typeof ST2)[0]],
      ST2,
    );
    const { snap, indexes } = buildSnap(games, [
      "p1a",
      "p2b",
      "p3c",
      "o1a",
      "o2b",
      "o3c",
    ]);

    const result = evaluateIronWall(snap, indexes);

    // Baseline: 5 verified players.
    // p2b: 16×2=32, p3c: 16×3=48, o1a: 16×1=16, o2b: 16×2=32, o3c: 16×3=48
    // Total demos = 176, total games = 80, baseline = 176/80 = 2.2
    // p1a adjusted = (0 + 6×2.2) / (0 + 6) = 13.2/6 = 2.2
    const p1a = result.candidates.find((c) => c.playerId === "p1a")!;
    expect(p1a.eligibility.state).toBe("eligible");
    expect(p1a.raw.adjustedDemolitionsPerGame).not.toBe(null);
    expect(p1a.raw.adjustedDemolitionsPerGame).toBeCloseTo(2.2, APPROX);
  });

  it("no verified league demolition exposure → required metric unavailable", () => {
    // No player has verified demolition data.
    const st1 = [
      uniform("p1a", 3, 1, 1, 600, 8),
      uniform("p2b", 1, 3, 2, 450, 5),
      uniform("p3c", 1, 1, 4, 400, 4),
    ] as const;
    const st2 = [
      uniform("o1a", 3, 1, 1, 600, 8),
      uniform("o2b", 1, 3, 2, 450, 5),
      uniform("o3c", 1, 1, 4, 400, 4),
    ] as const;
    const games = buildIronWallFixture(
      st1 as unknown as [(typeof ST2)[0], (typeof ST2)[0], (typeof ST2)[0]],
      st2 as unknown as [(typeof ST2)[0], (typeof ST2)[0], (typeof ST2)[0]],
    );
    const { snap, indexes } = buildSnap(games, [
      "p1a",
      "p2b",
      "p3c",
      "o1a",
      "o2b",
      "o3c",
    ]);

    const baseline = computeDemolitionBaseline(snap, indexes);
    expect(baseline.leagueDemosPerGame).toBe(null);

    const result = evaluateIronWall(snap, indexes);

    for (const c of result.candidates) {
      expect(c.raw.adjustedDemolitionsPerGame).toBe(null);
    }
    expect(result.qualifiedCount).toBe(0);
    expect(result.raceSufficient).toBe(false);
    expect(result.ranking).toHaveLength(0);
    expect(
      result.limitations.some((l) =>
        l.includes("verified league demolition baseline unavailable"),
      ),
    ).toBe(true);
  });
});
