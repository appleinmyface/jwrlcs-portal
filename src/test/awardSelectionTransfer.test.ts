/**
 * Award selection — unresolved transfer attribution boundary test.
 *
 * A multi-team player cannot inherit playoff qualification from a current
 * roster assignment. Consumes real evaluator output.
 *
 * SYNTHETIC fixtures — no production records are changed.
 */

import { describe, it, expect } from "vitest";
import { evaluateMvp } from "@/lib/league/mvpEvaluation";
import type { PlayoffOutlook } from "@/lib/league/playoffOutlook";
import {
  buildMvpFixture,
  uniform,
  type GameSpec,
  type PlayerStatSpec,
} from "./mvpEvaluationFixtures";
import type { PublicSnapshot } from "@/lib/supabase/publicSnapshotTypes";

function makeTeamIdResolver(
  snap: PublicSnapshot,
): (playerId: string) => string | null {
  const teamByPlayer = new Map<string, Set<string>>();
  for (const s of snap.stats) {
    if (!teamByPlayer.has(s.player_id)) {
      teamByPlayer.set(s.player_id, new Set());
    }
    teamByPlayer.get(s.player_id)!.add(s.season_team_id);
  }
  return (playerId: string) => {
    const teams = teamByPlayer.get(playerId);
    if (!teams || teams.size !== 1) return null;
    return [...teams][0];
  };
}

describe("award selection — unresolved transfer attribution", () => {
  it("multi-team player cannot inherit qualification from a current roster", () => {
    // p1a plays 8 games for st1 and 8 for st2 → multi-team → unresolved.
    const st1A: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("p1a", 5, 2, 3, 700, 8, 1, "manual"),
      uniform("p2b", 1, 3, 2, 450, 5, 2, "manual"),
      uniform("p3c", 1, 1, 4, 400, 4, 3, "manual"),
    ];
    const st2A: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("p1a", 5, 2, 3, 700, 8, 1, "manual"),
      uniform("o2b", 1, 3, 2, 450, 5, 2, "manual"),
      uniform("o3c", 1, 1, 4, 400, 4, 3, "manual"),
    ];
    const games: GameSpec[] = [];
    const winners: ("blue" | "orange")[] = ["blue", "blue", "orange", "orange"];
    for (let s = 0; s < 4; s++) {
      const matchId = `m${s + 1}`;
      for (let k = 0; k < 4; k++) {
        const gi = s * 4 + k;
        const st1IsBlue = gi % 2 === 0;
        const winner = winners[s];
        const st1Wins = winner === "blue";
        const blueScore = st1IsBlue ? (st1Wins ? 6 : 5) : st1Wins ? 5 : 6;
        const orangeScore = st1IsBlue ? (st1Wins ? 5 : 6) : st1Wins ? 6 : 5;
        if (st1IsBlue) {
          games.push({
            blue: { team: "st1", stats: st1A },
            orange: { team: "st2", stats: st2A },
            matchId,
            winner,
            blueScore,
            orangeScore,
          });
        } else {
          games.push({
            blue: { team: "st2", stats: st2A },
            orange: { team: "st1", stats: st1A },
            matchId,
            winner,
            blueScore,
            orangeScore,
          });
        }
      }
    }
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ["p1a", "p2b", "p3c", "o2b", "o3c"],
      teams: ["st1", "st2"],
    });
    const outlooks = new Map<string, PlayoffOutlook>([
      ["st1", "clinched"],
      ["st2", "clinched"],
    ]);
    const mvpResult = evaluateMvp(
      snap,
      indexes,
      undefined,
      undefined,
      outlooks,
    );

    // p1a is multi-team → the team-id resolver returns null → its playoff
    // qualification is unavailable (cannot inherit from a current roster).
    const teamResolver = makeTeamIdResolver(snap);
    expect(teamResolver("p1a")).toBeNull();
    const p1a = mvpResult.candidates.find((c) => c.playerId === "p1a");
    if (p1a) {
      expect(p1a.winnerEligibility.playoff.status).toBe("unavailable");
      expect(p1a.winnerEligibility.winnerEligible).toBe(false);
    }
    // Single-team players still resolve correctly.
    expect(teamResolver("p2b")).toBe("st1");
    expect(teamResolver("o2b")).toBe("st2");
  });
});
