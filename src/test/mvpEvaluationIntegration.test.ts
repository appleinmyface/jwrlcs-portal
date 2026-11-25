/**
 * Additional MVP evaluation integration tests: corrected-record equivalence
 * and eliminated-team population retention.
 *
 * SYNTHETIC fixtures — no production records are changed.
 */

import { describe, it, expect } from "vitest";
import { evaluateMvp } from "@/lib/league/mvpEvaluation";
import {
  buildMvpFixture,
  uniform,
  type GameSpec,
  type PlayerStatSpec,
} from "./mvpEvaluationFixtures";
import { buildIndexes } from "@/lib/supabase/publicSnapshotTypes";

function buildBaseFixture(
  st1Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec],
  st2Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec],
): GameSpec[] {
  const games: GameSpec[] = [];
  const winners: ("blue" | "orange")[] = ["blue", "blue", "orange", "orange"];
  for (let s = 0; s < 4; s++) {
    const matchId = `m${s + 1}`;
    for (let k = 0; k < 4; k++) {
      games.push({
        blue: { team: "st1", stats: st1Stats },
        orange: { team: "st2", stats: st2Stats },
        matchId,
        winner: winners[s],
      });
    }
  }
  return games;
}

describe("MVP evaluation — corrected-record equivalence", () => {
  it("authoritative corrected records produce the same result as corrected-only snapshot", () => {
    const st1Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("p1", 3, 1, 3, 100, 5),
      uniform("p2", 2, 1, 3, 100, 5),
      uniform("p3", 2, 1, 3, 100, 5),
    ];
    const st2Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("o1", 2, 1, 3, 100, 5),
      uniform("o2", 2, 1, 3, 100, 5),
      uniform("o3", 2, 1, 3, 100, 5),
    ];

    const games = buildBaseFixture(st1Stats, st2Stats);
    const { snap: correctedOnly, indexes: correctedIdx } = buildMvpFixture({
      games,
      players: ["p1", "p2", "p3", "o1", "o2", "o3"],
      teams: ["st1", "st2"],
    });

    // "original + correction": duplicate every p1 row, inserting the
    // corrected row (goals=3) FIRST, followed by an original row (goals=2).
    // Dedup keeps the first occurrence → corrected value wins.
    const dupStats = [];
    for (const s of correctedOnly.stats) {
      if (s.player_id === "p1") {
        dupStats.push(s);
        dupStats.push({ ...s, id: `${s.id}-orig`, goals: 2 });
      } else {
        dupStats.push(s);
      }
    }
    const dupSnap = { ...correctedOnly, stats: dupStats };
    const dupIdx = buildIndexes(dupSnap);

    const correctedResult = evaluateMvp(correctedOnly, correctedIdx);
    const dupResult = evaluateMvp(dupSnap, dupIdx);

    expect(dupResult.qualifiedCount).toBe(correctedResult.qualifiedCount);
    expect(dupResult.ranking.length).toBe(correctedResult.ranking.length);

    for (let i = 0; i < correctedResult.ranking.length; i++) {
      expect(dupResult.ranking[i].playerId).toBe(
        correctedResult.ranking[i].playerId,
      );
      expect(dupResult.ranking[i].mvpScore).toBeCloseTo(
        correctedResult.ranking[i].mvpScore!,
        10,
      );
      expect(dupResult.ranking[i].rank).toBe(correctedResult.ranking[i].rank);
    }

    // p1's raw goals reflect the corrected value (3), not the original (2).
    const dupP1 = dupResult.candidates.find((c) => c.playerId === "p1")!;
    expect(dupP1.raw.goalsPerGame).toBeCloseTo(3, 10);
  });
});

describe("MVP evaluation — eliminated-team population retention", () => {
  it("players from a demonstrably eliminated team remain in the statistical population", () => {
    const st1Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("p1", 2, 1, 3, 100, 5),
      uniform("p2", 2, 1, 3, 100, 5),
      uniform("p3", 2, 1, 3, 100, 5),
    ];
    const st2Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("o1", 2, 1, 3, 100, 5),
      uniform("o2", 2, 1, 3, 100, 5),
      uniform("o3", 2, 1, 3, 100, 5),
    ];
    const st3Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("e1", 2, 1, 3, 100, 5),
      uniform("e2", 2, 1, 3, 100, 5),
      uniform("e3", 2, 1, 3, 100, 5),
    ];

    // st3 loses every series (0-4) → demonstrably eliminated.
    // Each team plays 4 series × 4 games = 16 games.
    const series: [
      string,
      string,
      [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec],
      string,
      [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec],
      "blue" | "orange",
    ][] = [
      ["m1", "st1", st1Stats, "st2", st2Stats, "blue"],
      ["m2", "st1", st1Stats, "st3", st3Stats, "blue"],
      ["m3", "st2", st2Stats, "st3", st3Stats, "blue"],
      ["m4", "st2", st2Stats, "st1", st1Stats, "blue"],
      ["m5", "st3", st3Stats, "st1", st1Stats, "orange"],
      ["m6", "st3", st3Stats, "st2", st2Stats, "orange"],
    ];
    const games: GameSpec[] = [];
    for (const [
      matchId,
      blueTeam,
      blueStats,
      orangeTeam,
      orangeStats,
      winner,
    ] of series) {
      for (let k = 0; k < 4; k++) {
        games.push({
          blue: { team: blueTeam, stats: blueStats },
          orange: { team: orangeTeam, stats: orangeStats },
          matchId,
          winner,
        });
      }
    }

    const { snap, indexes } = buildMvpFixture({
      games,
      players: ["p1", "p2", "p3", "o1", "o2", "o3", "e1", "e2", "e3"],
      teams: ["st1", "st2", "st3"],
    });

    const result = evaluateMvp(snap, indexes);

    // st3 lost every series (0-4) — demonstrably eliminated.
    const e1 = result.candidates.find((c) => c.playerId === "e1")!;
    expect(e1.eligibility.state).toBe("eligible");
    expect(e1.eligibility.gameCount).toBe(16);
    expect(e1.eligibility.seriesCount).toBe(4);
    expect(e1.raw.teamGameWinPct).toBeCloseTo(0, 10);
    expect(e1.raw.teamWins).toBe(0);

    // All 9 players qualify and remain in the population.
    expect(result.qualifiedCount).toBe(9);
    expect(result.raceSufficient).toBe(true);

    const eliminatedIds = result.ranking
      .filter((c) => c.playerId.startsWith("e"))
      .map((c) => c.playerId)
      .sort();
    expect(eliminatedIds).toEqual(["e1", "e2", "e3"]);

    for (const c of result.ranking) {
      expect(c.mvpScore).not.toBeNull();
      expect(isFinite(c.mvpScore!)).toBe(true);
    }
  });
});
