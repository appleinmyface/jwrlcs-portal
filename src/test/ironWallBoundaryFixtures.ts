/**
 * Shared synthetic fixture helpers for Iron Wall QA boundary tests.
 *
 * SYNTHETIC fixtures. No production records are changed.
 */

import {
  buildMvpFixture,
  uniform,
  type GameSpec,
  type PlayerStatSpec,
} from "./mvpEvaluationFixtures";
import type {
  PublicSnapshot,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";

export const APPROX = 1e-6;

export const TEAMS = ["st1", "st2"];

export const ST1: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
  uniform("p1a", 3, 1, 1, 600, 8, 1, "manual"),
  uniform("p2b", 1, 3, 2, 450, 5, 2, "manual"),
  uniform("p3c", 1, 1, 4, 400, 4, 3, "manual"),
];

export const ST2: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
  uniform("o1a", 3, 1, 1, 600, 8, 1, "manual"),
  uniform("o2b", 1, 3, 2, 450, 5, 2, "manual"),
  uniform("o3c", 1, 1, 4, 400, 4, 3, "manual"),
];

export const PLAYERS = ["p1a", "p2b", "p3c", "o1a", "o2b", "o3c"];

/**
 * 16 games across 4 series, alternating blue/orange so each team is blue 8
 * times and orange 8 times. Each team wins 8 games (6–5).
 */
export function buildIronWallFixture(
  st1Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec],
  st2Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec],
  opts?: {
    blueScore?: number;
    orangeScore?: number;
    winners?: ("blue" | "orange")[];
  },
): GameSpec[] {
  const games: GameSpec[] = [];
  const defaultWinners: ("blue" | "orange")[] = opts?.winners ?? [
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
      const blueScore = opts?.blueScore ?? (winner === "blue" ? 6 : 5);
      const orangeScore = opts?.orangeScore ?? (winner === "blue" ? 5 : 6);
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

export function buildSnap(
  games: GameSpec[],
  players: string[],
): { snap: PublicSnapshot; indexes: SnapshotIndexes } {
  return buildMvpFixture({ games, players, teams: TEAMS });
}
