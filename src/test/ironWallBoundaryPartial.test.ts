/**
 * Iron Wall boundary: partial-series participation (1 + 4 + 4 + 4 appearances).
 * SYNTHETIC fixtures.
 */

import { describe, it, expect } from "vitest";
import { evaluateIronWall } from "@/lib/league/ironWallEvaluation";
import { computeDemolitionBaseline } from "@/lib/league/adjustedDemolitions";
import { uniform, type GameSpec, type PlayerStatSpec } from "./mvpEvaluationFixtures";
import { APPROX } from "./ironWallBoundaryFixtures";

describe("Iron Wall boundary: partial-series participation", () => {
  it("uses 13 appearances across 1+4+4+4 games with substitute replacements", () => {
    const st1Full: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("p1a", 3, 1, 1, 600, 8, 1, "manual"),
      uniform("p2b", 1, 3, 2, 450, 5, 2, "manual"),
      uniform("p3c", 1, 1, 4, 400, 4, 3, "manual"),
    ];
    const st1Sub: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("p1sub", 3, 1, 1, 600, 8, 1, "manual"),
      uniform("p2b", 1, 3, 2, 450, 5, 2, "manual"),
      uniform("p3c", 1, 1, 4, 400, 4, 3, "manual"),
    ];
    const st2: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("o1a", 3, 1, 1, 600, 8, 1, "manual"),
      uniform("o2b", 1, 3, 2, 450, 5, 2, "manual"),
      uniform("o3c", 1, 1, 4, 400, 4, 3, "manual"),
    ];

    const games: GameSpec[] = [];
    const defaultWinners: ("blue" | "orange")[] = [
      "blue",
      "blue",
      "orange",
      "orange",
    ];
    for (let s = 0; s < 4; s++) {
      const matchId = `m${s + 1}`;
      for (let k = 0; k < 4; k++) {
        const gi = s * 4 + k;
        const st1IsBlue = gi % 2 === 0;
        const winner = defaultWinners[gi % 4];
        const blueScore = winner === "blue" ? 6 : 5;
        const orangeScore = winner === "blue" ? 5 : 6;
        // Series 1 (s=0): p1a plays only game k=0; games k=1,2,3 use sub.
        const useSub = s === 0 && k > 0;
        const st1Lineup = useSub ? st1Sub : st1Full;
        if (st1IsBlue) {
          games.push({
            blue: { team: "st1", stats: st1Lineup },
            orange: { team: "st2", stats: st2 },
            matchId,
            winner,
            blueScore,
            orangeScore,
          });
        } else {
          games.push({
            blue: { team: "st2", stats: st2 },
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
      "p1sub",
      "p2b",
      "p3c",
      "o1a",
      "o2b",
      "o3c",
    ];
    const { snap, indexes } = buildMvpFixture({
      games,
      players: allPlayers,
      teams: ["st1", "st2"],
    });

    // ── Assert fixture participation before evaluation ──
    const p1aRows = snap.stats.filter((s) => s.player_id === "p1a");
    const p1aGames = new Set(p1aRows.map((s) => s.game_id));
    expect(p1aGames.size).toBe(13);

    const p1aSeries = new Set(
      p1aRows.map((s) => {
        const game = snap.games.find((g) => g.id === s.game_id)!;
        return game.match_id;
      }),
    );
    expect(p1aSeries.size).toBe(4);

    const series1Games = p1aRows.filter((s) => {
      const game = snap.games.find((g) => g.id === s.game_id)!;
      return game.match_id === "m1";
    });
    expect(series1Games).toHaveLength(1);

    const subRows = snap.stats.filter((s) => s.player_id === "p1sub");
    expect(subRows).toHaveLength(3);

    const st1Games = snap.games.filter(
      (g) =>
        g.blue_season_team_id === "st1" ||
        g.orange_season_team_id === "st1",
    );
    expect(st1Games).toHaveLength(16);

    // ── Evaluate ──
    const result = evaluateIronWall(snap, indexes);

    const p1a = result.candidates.find((c) => c.playerId === "p1a")!;
    expect(p1a.eligibility.state).toBe("eligible");
    expect(p1a.raw.appearances).toBe(13);

    // Saves/game = (1 × 13) / 13 = 1
    expect(p1a.raw.savesPerGame).toBeCloseTo(1, APPROX);

    // Opponent shots: 13 appearances × 17 opp shots/game = 221
    expect(p1a.raw.savesPer100OpponentShots).toBeCloseTo(
      (100 * 13) / 221,
      APPROX,
    );

    // Team saves: 13 × 7 = 91; player saves = 13; share = 13/91 = 1/7
    expect(p1a.raw.teamSaveShare).toBeCloseTo(1 / 7, APPROX);

    // Goals against: valid positive number
    expect(p1a.raw.teamGoalsAgainstPerGame).not.toBe(null);
    expect(p1a.raw.teamGoalsAgainstPerGame!).toBeGreaterThan(0);

    // Demolition baseline: all verified obs
    // p1a: 13×1=13, p1sub: 3×1=3, p2b: 16×2=32, p3c: 16×3=48
    // o1a: 16×1=16, o2b: 16×2=32, o3c: 16×3=48
    // Total demos = 192, total games = 96, baseline = 2
    const baseline = computeDemolitionBaseline(snap, indexes);
    expect(baseline.leagueDemosPerGame).toBeCloseTo(2, APPROX);

    // Adjusted = (13 + 6×2) / (13 + 6) = 25/19
    expect(p1a.raw.adjustedDemolitionsPerGame).toBeCloseTo(25 / 19, APPROX);

    const inRanking = result.ranking.find((r) => r.playerId === "p1a");
    expect(inRanking).toBeTruthy();
  });
});

// local import to avoid circular dependency on the fixtures module
import { buildMvpFixture } from "./mvpEvaluationFixtures";
