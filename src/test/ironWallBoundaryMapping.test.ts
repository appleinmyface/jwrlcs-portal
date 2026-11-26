/**
 * Iron Wall boundary: asymmetric opponent mapping with blue/orange mirroring.
 * SYNTHETIC fixtures.
 */

import { describe, it, expect } from "vitest";
import { evaluateIronWall } from "@/lib/league/ironWallEvaluation";
import { uniform, type PlayerStatSpec } from "./mvpEvaluationFixtures";
import {
  APPROX,
  TEAMS,
  buildIronWallFixture,
  buildSnap,
} from "./ironWallBoundaryFixtures";

const PLAYERS = ["p1a", "p2b", "p3c", "o1a", "o2b", "o3c"];

describe("Iron Wall boundary: asymmetric opponent mapping", () => {
  it("opponent shots and goals-against use the opposing team, not own team", () => {
    // st1 shots: 8+5+4=17/game; st2 shots: 10+6+3=19/game
    const st1: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("p1a", 3, 1, 1, 600, 8, 1, "manual"),
      uniform("p2b", 1, 3, 2, 450, 5, 2, "manual"),
      uniform("p3c", 1, 1, 4, 400, 4, 3, "manual"),
    ];
    const st2: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("o1a", 3, 1, 1, 600, 10, 1, "manual"),
      uniform("o2b", 1, 3, 2, 450, 6, 2, "manual"),
      uniform("o3c", 1, 1, 4, 400, 3, 3, "manual"),
    ];
    const games = buildIronWallFixture(st1, st2);
    const { snap, indexes } = buildSnap(games, PLAYERS);

    const result = evaluateIronWall(snap, indexes);

    // st1 faces st2's shots: 19 × 16 = 304
    const p1a = result.candidates.find((c) => c.playerId === "p1a")!;
    expect(p1a.raw.savesPer100OpponentShots).toBeCloseTo(
      (100 * 16) / 304,
      APPROX,
    );

    // st2 faces st1's shots: 17 × 16 = 272
    const o1a = result.candidates.find((c) => c.playerId === "o1a")!;
    expect(o1a.raw.savesPer100OpponentShots).toBeCloseTo(
      (100 * 16) / 272,
      APPROX,
    );

    // Goals against: each team wins 8 (score 6), loses 8 (score 5).
    // GA = 8×6 + 8×5 = 88; rate = 88/16 = 5.5
    expect(p1a.raw.teamGoalsAgainstPerGame).toBeCloseTo(5.5, APPROX);
    expect(o1a.raw.teamGoalsAgainstPerGame).toBeCloseTo(5.5, APPROX);

    // Team save share uses own teammates' saves.
    // st1 saves/game: 1+2+4=7; p1a share = 1/7
    expect(p1a.raw.teamSaveShare).toBeCloseTo(1 / 7, APPROX);
    // st2 saves/game: 1+2+4=7; o1a share = 1/7
    expect(o1a.raw.teamSaveShare).toBeCloseTo(1 / 7, APPROX);
  });

  it("mirroring blue/orange identities preserves all metrics and scores", () => {
    const st1: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("p1a", 3, 1, 1, 600, 8, 1, "manual"),
      uniform("p2b", 1, 3, 2, 450, 5, 2, "manual"),
      uniform("p3c", 1, 1, 4, 400, 4, 3, "manual"),
    ];
    const st2: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("o1a", 3, 1, 1, 600, 8, 1, "manual"),
      uniform("o2b", 1, 3, 2, 450, 5, 2, "manual"),
      uniform("o3c", 1, 1, 4, 400, 4, 3, "manual"),
    ];

    const gamesOriginal = buildIronWallFixture(st1, st2);
    const { snap: snapA, indexes: indexesA } = buildSnap(
      gamesOriginal,
      PLAYERS,
    );

    // Mirrored: swap blue and orange in every game.
    const gamesMirrored = gamesOriginal.map((g) => ({
      blue: g.orange,
      orange: g.blue,
      matchId: g.matchId,
      winner:
        g.winner === "blue"
          ? ("orange" as const)
          : g.winner === "orange"
            ? ("blue" as const)
            : null,
      blueScore: g.orangeScore,
      orangeScore: g.blueScore,
    }));
    const { snap: snapB, indexes: indexesB } = buildSnap(
      gamesMirrored,
      PLAYERS,
    );

    const resultA = evaluateIronWall(snapA, indexesA);
    const resultB = evaluateIronWall(snapB, indexesB);

    const mapA = new Map(resultA.ranking.map((r) => [r.playerId, r]));
    const mapB = new Map(resultB.ranking.map((r) => [r.playerId, r]));

    for (const pid of PLAYERS) {
      const ra = mapA.get(pid)!;
      const rb = mapB.get(pid)!;
      expect(rb.ironWallScore).toBeCloseTo(ra.ironWallScore, APPROX);
      expect(rb.rank).toBe(ra.rank);
    }
  });
});
