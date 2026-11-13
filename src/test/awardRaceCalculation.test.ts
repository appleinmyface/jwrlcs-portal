/**
 * Aggregate-ratio + denominator-completeness tests for the Best Playmaker and
 * Defensive Player appearance-matched metrics, exercised through the
 * production `computePlayerAwardMetrics` entry point.
 */
import { describe, it, expect } from "vitest";
import { computePlayerAwardMetrics } from "@/lib/league/awardRace";
import { buildIndexes } from "@/lib/supabase/publicSnapshotTypes";
import {
  buildSnapshot,
  fullGame,
  type GameInput,
} from "./awardRaceCoverageFixtures";

describe("Team Goals Assisted % — aggregate ratio", () => {
  it("aggregates assists / team score across games before dividing", () => {
    // Game 1: 2 assists / 4 team goals. Game 2: 1 assist / 6 team goals.
    // Aggregate: (2+1)/(4+6) = 3/10 = 30%.
    const games: GameInput[] = [
      fullGame(
        "g1",
        "m1",
        "T1",
        "T2",
        4,
        1,
        [
          {
            player: "A1",
            team: "T1",
            goals: 0,
            assists: 2,
            saves: 0,
            shots: 2,
          },
          {
            player: "A2",
            team: "T1",
            goals: 2,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "A3",
            team: "T1",
            goals: 2,
            assists: 0,
            saves: 0,
            shots: 3,
          },
        ],
        [
          {
            player: "B1",
            team: "T2",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "B2",
            team: "T2",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "B3",
            team: "T2",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
        ],
      ),
      fullGame(
        "g2",
        "m2",
        "T1",
        "T2",
        6,
        2,
        [
          {
            player: "A1",
            team: "T1",
            goals: 0,
            assists: 1,
            saves: 0,
            shots: 2,
          },
          {
            player: "A2",
            team: "T1",
            goals: 3,
            assists: 0,
            saves: 0,
            shots: 4,
          },
          {
            player: "A3",
            team: "T1",
            goals: 3,
            assists: 0,
            saves: 0,
            shots: 4,
          },
        ],
        [
          {
            player: "B1",
            team: "T2",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "B2",
            team: "T2",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "B3",
            team: "T2",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
        ],
      ),
    ];
    const snap = buildSnapshot(games, ["A1", "A2", "A3", "B1", "B2", "B3"]);
    const m = computePlayerAwardMetrics(snap, buildIndexes(snap));
    const a1 = m.get("A1")!;
    expect(a1.teamGoalsAssistedPct).toBeCloseTo(30, 10);
    expect(a1.teamGoalsAssistedGames).toBe(2);
  });

  it("does not average per-game percentages", () => {
    // Per-game averages would give (50% + 16.67%)/2 = 33.33%, not 30%.
    const games: GameInput[] = [
      fullGame(
        "g1",
        "m1",
        "T1",
        "T2",
        4,
        1,
        [
          {
            player: "A1",
            team: "T1",
            goals: 0,
            assists: 2,
            saves: 0,
            shots: 2,
          },
          {
            player: "A2",
            team: "T1",
            goals: 2,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "A3",
            team: "T1",
            goals: 2,
            assists: 0,
            saves: 0,
            shots: 3,
          },
        ],
        [
          {
            player: "B1",
            team: "T2",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "B2",
            team: "T2",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "B3",
            team: "T2",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
        ],
      ),
      fullGame(
        "g2",
        "m2",
        "T1",
        "T2",
        6,
        2,
        [
          {
            player: "A1",
            team: "T1",
            goals: 0,
            assists: 1,
            saves: 0,
            shots: 2,
          },
          {
            player: "A2",
            team: "T1",
            goals: 3,
            assists: 0,
            saves: 0,
            shots: 4,
          },
          {
            player: "A3",
            team: "T1",
            goals: 3,
            assists: 0,
            saves: 0,
            shots: 4,
          },
        ],
        [
          {
            player: "B1",
            team: "T2",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "B2",
            team: "T2",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "B3",
            team: "T2",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
        ],
      ),
    ];
    const snap = buildSnapshot(games, ["A1", "A2", "A3", "B1", "B2", "B3"]);
    const m = computePlayerAwardMetrics(snap, buildIndexes(snap));
    expect(m.get("A1")!.teamGoalsAssistedPct).toBeCloseTo(30, 10);
  });

  it("excludes games the player missed from both numerator and denominator", () => {
    // A1 plays game 1 only (2 assists / 4 team goals = 50%); misses game 2.
    const games: GameInput[] = [
      fullGame(
        "g1",
        "m1",
        "T1",
        "T2",
        4,
        1,
        [
          {
            player: "A1",
            team: "T1",
            goals: 0,
            assists: 2,
            saves: 0,
            shots: 2,
          },
          {
            player: "A2",
            team: "T1",
            goals: 2,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "A3",
            team: "T1",
            goals: 2,
            assists: 0,
            saves: 0,
            shots: 3,
          },
        ],
        [
          {
            player: "B1",
            team: "T2",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "B2",
            team: "T2",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "B3",
            team: "T2",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
        ],
      ),
      fullGame(
        "g2",
        "m2",
        "T1",
        "T2",
        6,
        2,
        [
          {
            player: "A4",
            team: "T1",
            goals: 0,
            assists: 5,
            saves: 0,
            shots: 2,
          },
          {
            player: "A2",
            team: "T1",
            goals: 3,
            assists: 0,
            saves: 0,
            shots: 4,
          },
          {
            player: "A3",
            team: "T1",
            goals: 3,
            assists: 0,
            saves: 0,
            shots: 4,
          },
        ],
        [
          {
            player: "B1",
            team: "T2",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "B2",
            team: "T2",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "B3",
            team: "T2",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
        ],
      ),
    ];
    const snap = buildSnapshot(games, [
      "A1",
      "A2",
      "A3",
      "A4",
      "B1",
      "B2",
      "B3",
    ]);
    const m = computePlayerAwardMetrics(snap, buildIndexes(snap));
    const a1 = m.get("A1")!;
    expect(a1.appearances).toBe(1);
    expect(a1.teamGoalsAssistedPct).toBeCloseTo(50, 10);
    expect(a1.teamGoalsAssistedGames).toBe(1);
  });

  it("a transferred player's denominator follows the team in each appearance", () => {
    // A1: game 1 for T1 (2 assists / 4 team goals); game 2 for T2 (1 assist /
    // 6 team goals). Aggregate across both teams: (2+1)/(4+6) = 30%.
    const games: GameInput[] = [
      fullGame(
        "g1",
        "m1",
        "T1",
        "T2",
        4,
        1,
        [
          {
            player: "A1",
            team: "T1",
            goals: 0,
            assists: 2,
            saves: 0,
            shots: 2,
          },
          {
            player: "A2",
            team: "T1",
            goals: 2,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "A3",
            team: "T1",
            goals: 2,
            assists: 0,
            saves: 0,
            shots: 3,
          },
        ],
        [
          {
            player: "B1",
            team: "T2",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "B2",
            team: "T2",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "B3",
            team: "T2",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
        ],
      ),
      fullGame(
        "g2",
        "m2",
        "T1",
        "T2",
        2,
        6,
        [
          {
            player: "A2",
            team: "T1",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 4,
          },
          {
            player: "A3",
            team: "T1",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 4,
          },
          {
            player: "A4",
            team: "T1",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 4,
          },
        ],
        [
          {
            player: "A1",
            team: "T2",
            goals: 0,
            assists: 1,
            saves: 0,
            shots: 2,
          },
          {
            player: "B2",
            team: "T2",
            goals: 3,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "B3",
            team: "T2",
            goals: 3,
            assists: 0,
            saves: 0,
            shots: 3,
          },
        ],
      ),
    ];
    const snap = buildSnapshot(games, ["A1", "A2", "A3", "A4", "B2", "B3"]);
    const m = computePlayerAwardMetrics(snap, buildIndexes(snap));
    const a1 = m.get("A1")!;
    expect(a1.appearances).toBe(2);
    expect(a1.teamGoalsAssistedPct).toBeCloseTo(30, 10);
  });

  it("a known zero numerator with a positive denominator is a valid zero", () => {
    const games: GameInput[] = [
      fullGame(
        "g1",
        "m1",
        "T1",
        "T2",
        3,
        1,
        [
          {
            player: "A1",
            team: "T1",
            goals: 3,
            assists: 0,
            saves: 0,
            shots: 5,
          },
          {
            player: "A2",
            team: "T1",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "A3",
            team: "T1",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
        ],
        [
          {
            player: "B1",
            team: "T2",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "B2",
            team: "T2",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "B3",
            team: "T2",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
        ],
      ),
    ];
    const snap = buildSnapshot(games, ["A1", "A2", "A3", "B1", "B2", "B3"]);
    const m = computePlayerAwardMetrics(snap, buildIndexes(snap));
    expect(m.get("A1")!.teamGoalsAssistedPct).toBe(0);
    expect(m.get("A1")!.teamGoalsAssistedGames).toBe(1);
  });

  it("a zero aggregate denominator is unavailable (null, not 0)", () => {
    const games: GameInput[] = [
      fullGame(
        "g1",
        "m1",
        "T1",
        "T2",
        0,
        2,
        [
          {
            player: "A1",
            team: "T1",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 2,
          },
          {
            player: "A2",
            team: "T1",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "A3",
            team: "T1",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
        ],
        [
          {
            player: "B1",
            team: "T2",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "B2",
            team: "T2",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "B3",
            team: "T2",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
        ],
      ),
    ];
    const snap = buildSnapshot(games, ["A1", "A2", "A3", "B1", "B2", "B3"]);
    const m = computePlayerAwardMetrics(snap, buildIndexes(snap));
    expect(m.get("A1")!.teamGoalsAssistedPct).toBeNull();
    expect(m.get("A1")!.teamGoalsAssistedGames).toBe(0);
  });
});

describe("Saves per 100 Opponent Shots — aggregate ratio", () => {
  it("aggregates saves / opponent shots across games before dividing", () => {
    // Game 1: 3 saves, opponent shots 10. Game 2: 2 saves, opponent shots 20.
    // Aggregate: (3+2)/(10+20) = 5/30 = 16.666... saves per 100 shots.
    const games: GameInput[] = [
      fullGame(
        "g1",
        "m1",
        "T1",
        "T2",
        2,
        1,
        [
          {
            player: "A1",
            team: "T1",
            goals: 1,
            assists: 0,
            saves: 3,
            shots: 3,
          },
          {
            player: "A2",
            team: "T1",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "A3",
            team: "T1",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
        ],
        [
          {
            player: "B1",
            team: "T2",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 4,
          },
          {
            player: "B2",
            team: "T2",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "B3",
            team: "T2",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
        ],
      ),
      fullGame(
        "g2",
        "m2",
        "T1",
        "T2",
        3,
        2,
        [
          {
            player: "A1",
            team: "T1",
            goals: 1,
            assists: 0,
            saves: 2,
            shots: 3,
          },
          {
            player: "A2",
            team: "T1",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "A3",
            team: "T1",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 3,
          },
        ],
        [
          {
            player: "B1",
            team: "T2",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 8,
          },
          {
            player: "B2",
            team: "T2",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 6,
          },
          {
            player: "B3",
            team: "T2",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 6,
          },
        ],
      ),
    ];
    const snap = buildSnapshot(games, ["A1", "A2", "A3", "B1", "B2", "B3"]);
    const m = computePlayerAwardMetrics(snap, buildIndexes(snap));
    const a1 = m.get("A1")!;
    expect(a1.savesPer100OpponentShots).toBeCloseTo((5 / 30) * 100, 10);
    expect(a1.savesPer100OpponentShotsGames).toBe(2);
  });

  it("a known zero saves with positive opponent shots is a valid zero", () => {
    const games: GameInput[] = [
      fullGame(
        "g1",
        "m1",
        "T1",
        "T2",
        2,
        1,
        [
          {
            player: "A1",
            team: "T1",
            goals: 2,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "A2",
            team: "T1",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "A3",
            team: "T1",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
        ],
        [
          {
            player: "B1",
            team: "T2",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 4,
          },
          {
            player: "B2",
            team: "T2",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "B3",
            team: "T2",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
        ],
      ),
    ];
    const snap = buildSnapshot(games, ["A1", "A2", "A3", "B1", "B2", "B3"]);
    const m = computePlayerAwardMetrics(snap, buildIndexes(snap));
    expect(m.get("A1")!.savesPer100OpponentShots).toBe(0);
  });

  it("a zero aggregate opponent-shot denominator is unavailable", () => {
    const games: GameInput[] = [
      fullGame(
        "g1",
        "m1",
        "T1",
        "T2",
        2,
        0,
        [
          {
            player: "A1",
            team: "T1",
            goals: 2,
            assists: 0,
            saves: 5,
            shots: 3,
          },
          {
            player: "A2",
            team: "T1",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "A3",
            team: "T1",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
        ],
        [
          {
            player: "B1",
            team: "T2",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 0,
          },
          {
            player: "B2",
            team: "T2",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 0,
          },
          {
            player: "B3",
            team: "T2",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 0,
          },
        ],
      ),
    ];
    const snap = buildSnapshot(games, ["A1", "A2", "A3", "B1", "B2", "B3"]);
    const m = computePlayerAwardMetrics(snap, buildIndexes(snap));
    expect(m.get("A1")!.savesPer100OpponentShots).toBeNull();
    expect(m.get("A1")!.savesPer100OpponentShotsGames).toBe(0);
  });
});

describe("Opponent-shot completeness", () => {
  it("duplicate rows do not inflate shots or measured-game counts", () => {
    const games: GameInput[] = [
      fullGame(
        "g1",
        "m1",
        "T1",
        "T2",
        2,
        1,
        [
          {
            player: "A1",
            team: "T1",
            goals: 1,
            assists: 0,
            saves: 3,
            shots: 3,
          },
          {
            player: "A2",
            team: "T1",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "A3",
            team: "T1",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
        ],
        [
          {
            player: "B1",
            team: "T2",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 4,
          },
          {
            player: "B2",
            team: "T2",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "B3",
            team: "T2",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
        ],
      ),
    ];
    // Append a duplicate B1 row (same player, same game).
    games[0].stats.push({
      player: "B1",
      team: "T2",
      goals: 1,
      assists: 0,
      saves: 0,
      shots: 4,
    });
    const snap = buildSnapshot(games, ["A1", "A2", "A3", "B1", "B2", "B3"]);
    const m = computePlayerAwardMetrics(snap, buildIndexes(snap));
    const a1 = m.get("A1")!;
    // Opponent shots stay 10 (deduped): 3 saves / 10 * 100 = 30.
    expect(a1.savesPer100OpponentShots).toBeCloseTo(30, 10);
    expect(a1.savesPer100OpponentShotsGames).toBe(1);
  });

  it("spectators (no stat row) do not contribute opponent shots", () => {
    const games: GameInput[] = [
      fullGame(
        "g1",
        "m1",
        "T1",
        "T2",
        2,
        1,
        [
          {
            player: "A1",
            team: "T1",
            goals: 1,
            assists: 0,
            saves: 7,
            shots: 3,
          },
          {
            player: "A2",
            team: "T1",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "A3",
            team: "T1",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
        ],
        [
          {
            player: "B1",
            team: "T2",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 4,
          },
          {
            player: "B2",
            team: "T2",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          // B3 absent — spectator, no row.
        ],
      ),
    ];
    const snap = buildSnapshot(games, ["A1", "A2", "A3", "B1", "B2", "B3"]);
    const m = computePlayerAwardMetrics(snap, buildIndexes(snap));
    const a1 = m.get("A1")!;
    // Only present opponent rows count: 7 saves / 7 shots * 100 = 100.
    expect(a1.savesPer100OpponentShots).toBeCloseTo(100, 10);
  });

  it("missing opponent participant rows make that game's denominator unavailable", () => {
    const games: GameInput[] = [
      fullGame(
        "g1",
        "m1",
        "T1",
        "T2",
        2,
        1,
        [
          {
            player: "A1",
            team: "T1",
            goals: 1,
            assists: 0,
            saves: 3,
            shots: 3,
          },
          {
            player: "A2",
            team: "T1",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "A3",
            team: "T1",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
        ],
        [], // No T2 rows.
      ),
    ];
    const snap = buildSnapshot(games, ["A1", "A2", "A3", "B1", "B2", "B3"]);
    const m = computePlayerAwardMetrics(snap, buildIndexes(snap));
    const a1 = m.get("A1")!;
    expect(a1.savesPer100OpponentShots).toBeNull();
    expect(a1.savesPer100OpponentShotsGames).toBe(0);
  });

  it("an incomplete opponent row set is not treated as a complete team total silently", () => {
    // Game 1: full T2 set (shots=10). Game 2: only B1 present (shots=2).
    // Aggregate uses present-row sums only: (3+2)/(10+2) = 5/12 * 100.
    const games: GameInput[] = [
      fullGame(
        "g1",
        "m1",
        "T1",
        "T2",
        2,
        1,
        [
          {
            player: "A1",
            team: "T1",
            goals: 1,
            assists: 0,
            saves: 3,
            shots: 3,
          },
          {
            player: "A2",
            team: "T1",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "A3",
            team: "T1",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
        ],
        [
          {
            player: "B1",
            team: "T2",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 4,
          },
          {
            player: "B2",
            team: "T2",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "B3",
            team: "T2",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
        ],
      ),
      fullGame(
        "g2",
        "m2",
        "T1",
        "T2",
        2,
        1,
        [
          {
            player: "A1",
            team: "T1",
            goals: 1,
            assists: 0,
            saves: 2,
            shots: 3,
          },
          {
            player: "A2",
            team: "T1",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "A3",
            team: "T1",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
        ],
        [
          {
            player: "B1",
            team: "T2",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 2,
          },
        ],
      ),
    ];
    const snap = buildSnapshot(games, ["A1", "A2", "A3", "B1", "B2", "B3"]);
    const m = computePlayerAwardMetrics(snap, buildIndexes(snap));
    const a1 = m.get("A1")!;
    expect(a1.savesPer100OpponentShots).toBeCloseTo((5 / 12) * 100, 10);
    expect(a1.savesPer100OpponentShotsGames).toBe(2);
  });
});

describe("demolitionsInflictedGames — published measured-game count", () => {
  it("publishes the count of appearances with verified demolition data", () => {
    // A1 has verified demolition data in 2 of 3 appearances (game 2 omits the
    // demolitions_inflicted field entirely). The published measured-game
    // count must be 2, not the init 0 — the coverage gate reads this field.
    const games: GameInput[] = [
      fullGame(
        "g1",
        "m1",
        "T1",
        "T2",
        3,
        1,
        [
          {
            player: "A1",
            team: "T1",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 3,
            demos: 4,
          },
          {
            player: "A2",
            team: "T1",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "A3",
            team: "T1",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 3,
          },
        ],
        [
          {
            player: "B1",
            team: "T2",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "B2",
            team: "T2",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "B3",
            team: "T2",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
        ],
      ),
      fullGame(
        "g2",
        "m2",
        "T1",
        "T2",
        3,
        1,
        [
          // No `demos` field → no verified demolition observation for this game.
          {
            player: "A1",
            team: "T1",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "A2",
            team: "T1",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "A3",
            team: "T1",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 3,
          },
        ],
        [
          {
            player: "B1",
            team: "T2",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "B2",
            team: "T2",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "B3",
            team: "T2",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
        ],
      ),
      fullGame(
        "g3",
        "m3",
        "T1",
        "T2",
        3,
        1,
        [
          {
            player: "A1",
            team: "T1",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 3,
            demos: 2,
          },
          {
            player: "A2",
            team: "T1",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "A3",
            team: "T1",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 3,
          },
        ],
        [
          {
            player: "B1",
            team: "T2",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "B2",
            team: "T2",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "B3",
            team: "T2",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
        ],
      ),
    ];
    const snap = buildSnapshot(games, ["A1", "A2", "A3", "B1", "B2", "B3"]);
    const m = computePlayerAwardMetrics(snap, buildIndexes(snap));
    const a1 = m.get("A1")!;
    expect(a1.appearances).toBe(3);
    expect(a1.demolitionsInflictedGames).toBe(2);
    // (4 + 2) / 2 = 3 demolitions per measured game.
    expect(a1.demolitionsInflictedPerGame).toBe(3);
  });

  it("known zero demos count as a measured observation", () => {
    const games: GameInput[] = [
      fullGame(
        "g1",
        "m1",
        "T1",
        "T2",
        3,
        1,
        [
          {
            player: "A1",
            team: "T1",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 3,
            demos: 0,
          },
          {
            player: "A2",
            team: "T1",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "A3",
            team: "T1",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 3,
          },
        ],
        [
          {
            player: "B1",
            team: "T2",
            goals: 1,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "B2",
            team: "T2",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
          {
            player: "B3",
            team: "T2",
            goals: 0,
            assists: 0,
            saves: 0,
            shots: 3,
          },
        ],
      ),
    ];
    const snap = buildSnapshot(games, ["A1", "A2", "A3", "B1", "B2", "B3"]);
    const m = computePlayerAwardMetrics(snap, buildIndexes(snap));
    const a1 = m.get("A1")!;
    expect(a1.demolitionsInflictedGames).toBe(1);
    expect(a1.demolitionsInflictedPerGame).toBe(0);
  });
});
