/**
 * Iron Wall boundary: minimum competitive population (exactly two qualified).
 * SYNTHETIC fixtures.
 */

import { describe, it, expect } from "vitest";
import { evaluateIronWall } from "@/lib/league/ironWallEvaluation";
import {
  uniform,
  type GameSpec,
  buildMvpFixture,
} from "./mvpEvaluationFixtures";

describe("Iron Wall boundary: minimum competitive population", () => {
  it("exactly two qualified candidates → insufficient race, individual eligibility preserved", () => {
    // 2 teams, 16 games, 4 series. Each team: 1 anchor (16 games) + 2 subs
    // who each play 8 games (2 series) + a series-specific third player.
    // Only the two anchors qualify (16 games, 4 series, 100%).
    const p1a = uniform("p1a", 3, 1, 1, 600, 8, 1, "manual");
    const o1a = uniform("o1a", 3, 1, 1, 600, 8, 1, "manual");

    const games: GameSpec[] = [];
    const defaultWinners: ("blue" | "orange")[] = [
      "blue",
      "blue",
      "orange",
      "orange",
    ];
    for (let s = 0; s < 4; s++) {
      const matchId = `m${s + 1}`;
      const subA1 = uniform("subA1", 1, 3, 2, 450, 5, 2, "manual");
      const subB1 = uniform("subB1", 1, 1, 4, 400, 4, 3, "manual");
      const subA2 = uniform("subA2", 1, 3, 2, 450, 5, 2, "manual");
      const subB2 = uniform("subB2", 1, 1, 4, 400, 4, 3, "manual");
      // subA plays series 0,1; subB plays series 2,3
      const st1Sub = s < 2 ? subA1 : subB1;
      const st2Sub = s < 2 ? subA2 : subB2;
      const st1Lineup: [typeof p1a, typeof p1a, typeof p1a] = [
        p1a,
        st1Sub,
        uniform(`st1r${s}`, 1, 1, 1, 400, 4, 1, "manual"),
      ];
      const st2Lineup: [typeof o1a, typeof o1a, typeof o1a] = [
        o1a,
        st2Sub,
        uniform(`st2r${s}`, 1, 1, 1, 400, 4, 1, "manual"),
      ];
      for (let k = 0; k < 4; k++) {
        const gi = s * 4 + k;
        const st1IsBlue = gi % 2 === 0;
        const winner = defaultWinners[gi % 4];
        const blueScore = winner === "blue" ? 6 : 5;
        const orangeScore = winner === "blue" ? 5 : 6;
        if (st1IsBlue) {
          games.push({
            blue: { team: "st1", stats: st1Lineup },
            orange: { team: "st2", stats: st2Lineup },
            matchId,
            winner,
            blueScore,
            orangeScore,
          });
        } else {
          games.push({
            blue: { team: "st2", stats: st2Lineup },
            orange: { team: "st1", stats: st1Lineup },
            matchId,
            winner,
            blueScore,
            orangeScore,
          });
        }
      }
    }

    const allPlayers = [
      "p1a",
      "o1a",
      "subA1",
      "subB1",
      "subA2",
      "subB2",
      "st1r0",
      "st1r1",
      "st1r2",
      "st1r3",
      "st2r0",
      "st2r1",
      "st2r2",
      "st2r3",
    ];
    const { snap, indexes } = buildMvpFixture({
      games,
      players: allPlayers,
      teams: ["st1", "st2"],
    });

    const result = evaluateIronWall(snap, indexes);

    // Both anchors individually eligible
    const p1aCand = result.candidates.find((c) => c.playerId === "p1a")!;
    expect(p1aCand.eligibility.state).toBe("eligible");

    const o1aCand = result.candidates.find((c) => c.playerId === "o1a")!;
    expect(o1aCand.eligibility.state).toBe("eligible");

    // Exactly 2 qualified
    expect(result.qualifiedCount).toBe(2);
    expect(result.raceSufficient).toBe(false);
    expect(result.ranking).toHaveLength(0);

    // Limitation discloses insufficiency
    expect(
      result.limitations.some((l) =>
        l.includes("insufficient qualified candidates"),
      ),
    ).toBe(true);

    // Subs did not qualify
    for (const subId of ["subA1", "subB1", "subA2", "subB2"]) {
      const c = result.candidates.find((c) => c.playerId === subId);
      if (c) {
        expect(c.eligibility.state).not.toBe("eligible");
      }
    }
  });
});
