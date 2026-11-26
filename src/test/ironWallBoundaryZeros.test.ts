/**
 * Iron Wall boundary: valid zeros vs unavailable denominators.
 * SYNTHETIC fixtures.
 */

import { describe, it, expect } from "vitest";
import { buildIndexes } from "@/lib/supabase/publicSnapshotTypes";
import { evaluateIronWall } from "@/lib/league/ironWallEvaluation";
import { uniform } from "./mvpEvaluationFixtures";
import {
  APPROX,
  ST2,
  TEAMS,
  buildIronWallFixture,
  buildSnap,
} from "./ironWallBoundaryFixtures";

describe("Iron Wall boundary: valid zeros vs unavailable denominators", () => {
  it("zero player saves with positive team saves and opponent shots is a valid zero", () => {
    const st1 = [
      uniform("pZero", 3, 1, 0, 600, 8, 1, "manual"),
      uniform("p2b", 1, 3, 2, 450, 5, 2, "manual"),
      uniform("p3c", 1, 1, 4, 400, 4, 3, "manual"),
    ] as const;
    const games = buildIronWallFixture(
      st1 as unknown as [(typeof ST2)[0], (typeof ST2)[0], (typeof ST2)[0]],
      ST2,
    );
    const { snap, indexes } = buildSnap(games, [
      "pZero",
      "p2b",
      "p3c",
      "o1a",
      "o2b",
      "o3c",
    ]);

    const result = evaluateIronWall(snap, indexes);
    expect(result.inputValid).toBe(true);
    expect(result.qualifiedCount).toBe(6);

    const zeroCandidate = result.candidates.find(
      (c) => c.playerId === "pZero",
    )!;
    expect(zeroCandidate.eligibility.state).toBe("eligible");
    expect(zeroCandidate.raw.teamSaveShare).toBe(0);
    expect(zeroCandidate.raw.savesPer100OpponentShots).toBe(0);
    expect(zeroCandidate.raw.savesPerGame).toBe(0);
  });

  it("zero aggregate team saves makes Team Save Share unavailable", () => {
    const st1 = [
      uniform("p1a", 3, 1, 0, 600, 8, 1, "manual"),
      uniform("p2b", 1, 3, 0, 450, 5, 2, "manual"),
      uniform("p3c", 1, 1, 0, 400, 4, 3, "manual"),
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
    for (const pid of ["p1a", "p2b", "p3c"]) {
      const c = result.candidates.find((c) => c.playerId === pid)!;
      expect(c.raw.teamSaveShare).toBe(null);
    }
    expect(result.qualifiedCount).toBe(3);
    expect(result.raceSufficient).toBe(true);
  });

  it("zero aggregate opponent shots makes Saves per 100 Opponent Shots unavailable", () => {
    const st1 = [
      uniform("p1a", 3, 1, 1, 600, 8, 1, "manual"),
      uniform("p2b", 1, 3, 2, 450, 5, 2, "manual"),
      uniform("p3c", 1, 1, 4, 400, 4, 3, "manual"),
    ] as const;
    const st2 = [
      uniform("o1a", 3, 1, 1, 600, 0, 1, "manual"),
      uniform("o2b", 1, 3, 2, 450, 0, 2, "manual"),
      uniform("o3c", 1, 1, 4, 400, 0, 3, "manual"),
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

    const result = evaluateIronWall(snap, indexes);
    for (const pid of ["p1a", "p2b", "p3c"]) {
      const c = result.candidates.find((c) => c.playerId === pid)!;
      expect(c.raw.savesPer100OpponentShots).toBe(null);
    }
    for (const pid of ["o1a", "o2b", "o3c"]) {
      const c = result.candidates.find((c) => c.playerId === pid)!;
      expect(c.raw.savesPer100OpponentShots).not.toBe(null);
    }
    expect(result.qualifiedCount).toBe(3);
  });

  it("missing teammate-save records remain unknown, not zero", () => {
    const st1 = [
      uniform("p1a", 3, 1, 1, 600, 8, 1, "manual"),
      uniform("p2b", 1, 3, 2, 450, 5, 2, "manual"),
      uniform("p3c", 1, 1, 4, 400, 4, 3, "manual"),
    ] as const;
    const games = buildIronWallFixture(
      st1 as unknown as [(typeof ST2)[0], (typeof ST2)[0], (typeof ST2)[0]],
      ST2,
    );
    const { snap } = buildSnap(games, [
      "p1a",
      "p2b",
      "p3c",
      "o1a",
      "o2b",
      "o3c",
    ]);

    // Patch: set p2b's saves to null in all stat rows.
    for (const s of snap.stats) {
      if (s.player_id === "p2b") {
        s.saves = null as unknown as number;
      }
    }
    const rebuilt = buildIndexes(snap);

    const result = evaluateIronWall(snap, rebuilt);
    const p1a = result.candidates.find((c) => c.playerId === "p1a")!;
    expect(p1a.raw.teamSaveShare).toBe(null);

    const p3c = result.candidates.find((c) => c.playerId === "p3c")!;
    expect(p3c.raw.teamSaveShare).toBe(null);

    // st2 players unaffected
    expect(result.qualifiedCount).toBe(3);
  });
});
