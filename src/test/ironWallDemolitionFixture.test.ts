/**
 * QA Iron Wall demolition baseline + adjusted-rates prerequisite.
 *
 * SYNTHETIC fixtures. No production records are changed.
 *
 * Verifies the verified-demolition fixture builder produces:
 *  - 96 verified player appearances (6 players × 16 games).
 *  - 192 verified demolitions (A=1/game, B=2/game, C=3/game; 2 of each).
 *  - League baseline = 2.
 *  - Adjusted rate A = 14/11, B = 2, C = 30/11.
 *
 * 16 games across 4 series (m1–m4), 4 games each. Each team wins 8 games
 * (alternating), producing 6–5 official scores and 88 official goals.
 */

import { describe, it, expect } from "vitest";
import {
  buildMvpFixture,
  uniform,
  type GameSpec,
  type PlayerStatSpec,
} from "./mvpEvaluationFixtures";
import {
  computeDemolitionBaseline,
  computeAdjustedDemolitions,
} from "@/lib/league/adjustedDemolitions";

/* ── fixture ─────────────────────────────────────────────────────────────── */

/** Build 16 games across 4 series, alternating blue/orange so each team is
 *  blue 8 times and orange 8 times. Each team wins 8 games (6–5). */
function buildDemolitionFixture(
  st1Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec],
  st2Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec],
): GameSpec[] {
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
      if (st1IsBlue) {
        games.push({
          blue: { team: "st1", stats: st1Stats },
          orange: { team: "st2", stats: st2Stats },
          matchId,
          winner,
          blueScore,
          orangeScore,
        });
      } else {
        games.push({
          blue: { team: "st2", stats: st2Stats },
          orange: { team: "st1", stats: st1Stats },
          matchId,
          winner,
          blueScore,
          orangeScore,
        });
      }
    }
  }
  return games;
}

const ST1: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
  uniform("p1a", 3, 1, 1, 600, 8, 1, "manual"),
  uniform("p2b", 1, 3, 2, 450, 5, 2, "manual"),
  uniform("p3c", 1, 1, 4, 400, 4, 3, "manual"),
];
const ST2: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
  uniform("o1a", 3, 1, 1, 600, 8, 1, "manual"),
  uniform("o2b", 1, 3, 2, 450, 5, 2, "manual"),
  uniform("o3c", 1, 1, 4, 400, 4, 3, "manual"),
];
const PLAYERS = ["p1a", "p2b", "p3c", "o1a", "o2b", "o3c"];
const TEAMS = ["st1", "st2"];

const APPROX = 1e-9;

/* ── tests ───────────────────────────────────────────────────────────────── */

describe("Iron Wall demolition fixture prerequisite", () => {
  it("produces 96 verified appearances and 192 verified demolitions", () => {
    const games = buildDemolitionFixture(ST1, ST2);
    const { snap, indexes } = buildMvpFixture({
      games,
      players: PLAYERS,
      teams: TEAMS,
    });

    const baseline = computeDemolitionBaseline(snap, indexes);

    // 6 players × 16 games = 96 verified appearances.
    expect(baseline.leagueGames).toBe(96);
    // Per player: 1+1+1+1+1+1 ... per appearance.
    // A players (2): 16×1 = 16 each → 32
    // B players (2): 16×2 = 32 each → 64
    // C players (2): 16×3 = 48 each → 96
    // Total = 32 + 64 + 96 = 192
    expect(baseline.leagueDemos).toBe(192);
  });

  it("league baseline = 192/96 = 2", () => {
    const games = buildDemolitionFixture(ST1, ST2);
    const { snap, indexes } = buildMvpFixture({
      games,
      players: PLAYERS,
      teams: TEAMS,
    });

    const baseline = computeDemolitionBaseline(snap, indexes);

    expect(baseline.leagueDemosPerGame).not.toBeNull();
    expect(baseline.leagueDemosPerGame!).toBeCloseTo(2, APPROX);
  });

  it("adjusted demolition rate A = 14/11", () => {
    const games = buildDemolitionFixture(ST1, ST2);
    const { snap, indexes } = buildMvpFixture({
      games,
      players: PLAYERS,
      teams: TEAMS,
    });

    const baseline = computeDemolitionBaseline(snap, indexes);
    const result = computeAdjustedDemolitions(snap, indexes, "p1a", baseline);

    expect(result.kind).toBe("ok");
    if (result.kind !== "ok") return;
    // A: 16 verified appearances, 16 verified demolitions (1/game).
    expect(result.verifiedGames).toBe(16);
    expect(result.verifiedDemos).toBe(16);
    // adjustedRate = (16 + 6×2) / (16 + 6) = (16 + 12) / 22 = 28/22 = 14/11.
    expect(result.adjustedRate).toBeCloseTo(14 / 11, APPROX);
  });

  it("adjusted demolition rate B = 2", () => {
    const games = buildDemolitionFixture(ST1, ST2);
    const { snap, indexes } = buildMvpFixture({
      games,
      players: PLAYERS,
      teams: TEAMS,
    });

    const baseline = computeDemolitionBaseline(snap, indexes);
    const result = computeAdjustedDemolitions(snap, indexes, "p2b", baseline);

    expect(result.kind).toBe("ok");
    if (result.kind !== "ok") return;
    // B: 16 verified appearances, 32 verified demolitions (2/game).
    expect(result.verifiedGames).toBe(16);
    expect(result.verifiedDemos).toBe(32);
    // adjustedRate = (32 + 6×2) / (16 + 6) = (32 + 12) / 22 = 44/22 = 2.
    expect(result.adjustedRate).toBeCloseTo(2, APPROX);
  });

  it("adjusted demolition rate C = 30/11", () => {
    const games = buildDemolitionFixture(ST1, ST2);
    const { snap, indexes } = buildMvpFixture({
      games,
      players: PLAYERS,
      teams: TEAMS,
    });

    const baseline = computeDemolitionBaseline(snap, indexes);
    const result = computeAdjustedDemolitions(snap, indexes, "p3c", baseline);

    expect(result.kind).toBe("ok");
    if (result.kind !== "ok") return;
    // C: 16 verified appearances, 48 verified demolitions (3/game).
    expect(result.verifiedGames).toBe(16);
    expect(result.verifiedDemos).toBe(48);
    // adjustedRate = (48 + 6×2) / (16 + 6) = (48 + 12) / 22 = 60/22 = 30/11.
    expect(result.adjustedRate).toBeCloseTo(30 / 11, APPROX);
  });
});
