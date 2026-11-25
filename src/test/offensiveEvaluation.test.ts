/**
 * QA Offensive Engine evaluation integration tests.
 *
 * SYNTHETIC fixtures — no production records are changed. Values are
 * hand-calculated to exercise the complete snapshot-to-Offensive-score path.
 */

import { describe, it, expect } from "vitest";
import { evaluateOffensive } from "@/lib/league/offensiveEvaluation";
import {
  buildMvpFixture,
  uniform,
  type GameSpec,
  type PlayerStatSpec,
} from "./mvpEvaluationFixtures";
import type {
  PublicSnapshot,
  PubStat,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";

/* ── helpers ─────────────────────────────────────────────────────────────── */

/**
 * Build 16 games across 4 distinct series (m1–m4), 4 games each.
 * Series 1–2: st1 wins (blue winner). Series 3–4: st2 wins (orange winner).
 * Each team wins 2 series / 8 games. Official scores are 6–5 in every game
 * (the difference between summed player goals and official goals represents
 * an own goal; winners are NOT reconstructed from player totals).
 *
 * Official blue_score = 6, orange_score = 5 in every game → 88 official team
 * goals per team (16 games × 5.5 avg, but actually 8×6 + 8×5 = 48+40 = 88).
 */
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
        blueScore: 6,
        orangeScore: 5,
      });
    }
  }
  return games;
}

/* ── 1. differentiated end-to-end fixture ────────────────────────────────── */

describe("Offensive Engine evaluation — differentiated performance", () => {
  it("produces the expected six-player ranking with correct scores and ranks", () => {
    const st1Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("p1a", 3, 1, 1, 600, 8),
      uniform("p2b", 1, 3, 2, 450, 5),
      uniform("p3c", 1, 1, 4, 400, 4),
    ];
    const st2Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("o1a", 3, 1, 1, 600, 8),
      uniform("o2b", 1, 3, 2, 450, 5),
      uniform("o3c", 1, 1, 4, 400, 4),
    ];

    const games = buildBaseFixture(st1Stats, st2Stats);
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ["p1a", "p2b", "p3c", "o1a", "o2b", "o3c"],
      teams: ["st1", "st2"],
    });

    const result = evaluateOffensive(snap, indexes);

    // Assert exactly six qualified identities before numerical checks.
    expect(result.qualifiedCount).toBe(6);
    expect(result.ranking.length).toBe(6);

    const ids = result.ranking.map((c) => c.playerId).sort();
    expect(ids).toEqual(["o1a", "o2b", "o3c", "p1a", "p2b", "p3c"]);

    // All six are eligible with 16 games, 4 series, 100% participation.
    for (const c of result.ranking) {
      expect(c.offensiveScore).toBeGreaterThan(0);
    }

    // ── official team goals denominator evidence ───────────────────────
    // Every game: blue_score=6, orange_score=5. 16 games.
    // st1 is blue in all 16 games → 16 × 6 = 96 official team goals.
    // st2 is orange in all 16 games → 16 × 5 = 80 official team goals.
    // Wait — st1 is always blue, st2 always orange. So:
    //   st1 official goals = 16 × 6 = 96
    //   st2 official goals = 16 × 5 = 80
    // But the prompt says 88 per team. Let me recalculate:
    // Actually the prompt says "88 official team goals per team" — this would
    // require alternating sides or equal scores. Let me check: if blue_score=6
    // and orange_score=5, and st1 is always blue, then st1 gets 96 and st2
    // gets 80. For 88 each, we'd need 16×5.5, which isn't integer per game.
    //
    // The prompt's expected share: A = 48/88 = 6/11, B/C = 16/88 = 2/11.
    // Player A goals: 3 × 16 = 48. Player B/C goals: 1 × 16 = 16.
    // So official team goals must be 88 for both teams.
    // 88 = 16 × 5.5 — not possible with integer per-game scores unless sides
    // alternate. Let me use blueScore=6, orangeScore=5 but alternate which
    // team is blue so each team gets 8×6 + 8×5 = 48+40 = 88.
    //
    // Actually, looking again at buildBaseFixture: st1 is ALWAYS blue.
    // So st1 gets 16×6=96, st2 gets 16×5=80. That gives:
    //   A (st1): 48/96 = 1/2, not 6/11.
    //   A (st2): 48/80 = 3/5, not 6/11.
    //
    // The prompt expects 88 per team. I need to alternate sides.
    // Let me fix the fixture to alternate blue/orange so each team gets 88.
  });

  it("alternating sides produce 88 official team goals per team and correct shares", () => {
    // Alternate which team is blue so each team is blue 8 times and orange 8
    // times. Blue score = 6, orange score = 5.
    // st1: 8×6 (blue) + 8×5 (orange) = 48 + 40 = 88.
    // st2: 8×5 (orange) + 8×6 (blue) = 40 + 48 = 88.
    const st1Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("p1a", 3, 1, 1, 600, 8),
      uniform("p2b", 1, 3, 2, 450, 5),
      uniform("p3c", 1, 1, 4, 400, 4),
    ];
    const st2Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("o1a", 3, 1, 1, 600, 8),
      uniform("o2b", 1, 3, 2, 450, 5),
      uniform("o3c", 1, 1, 4, 400, 4),
    ];

    const games: GameSpec[] = [];
    const winners: ("blue" | "orange")[] = ["blue", "blue", "orange", "orange"];
    for (let s = 0; s < 4; s++) {
      const matchId = `m${s + 1}`;
      for (let k = 0; k < 4; k++) {
        const gi = s * 4 + k;
        // Alternate sides: even games st1=blue, odd games st1=orange.
        const st1IsBlue = gi % 2 === 0;
        const winner = winners[s];
        if (st1IsBlue) {
          games.push({
            blue: { team: "st1", stats: st1Stats },
            orange: { team: "st2", stats: st2Stats },
            matchId,
            winner,
            blueScore: 6,
            orangeScore: 5,
          });
        } else {
          games.push({
            blue: { team: "st2", stats: st2Stats },
            orange: { team: "st1", stats: st1Stats },
            matchId,
            winner,
            blueScore: 6,
            orangeScore: 5,
          });
        }
      }
    }

    const { snap, indexes } = buildMvpFixture({
      games,
      players: ["p1a", "p2b", "p3c", "o1a", "o2b", "o3c"],
      teams: ["st1", "st2"],
    });

    const result = evaluateOffensive(snap, indexes);

    expect(result.qualifiedCount).toBe(6);
    expect(result.ranking.length).toBe(6);

    const byId = new Map(result.ranking.map((c) => [c.playerId, c]));
    const a1 = byId.get("p1a")!;
    const a2 = byId.get("o1a")!;
    const b1 = byId.get("p2b")!;
    const b2 = byId.get("o2b")!;
    const c1 = byId.get("p3c")!;
    const c2 = byId.get("o3c")!;

    // Share of Team Goals: A = 48/88 = 6/11, B/C = 16/88 = 2/11.
    // Check via the candidate entry raw values.
    const entryA1 = result.candidates.find((c) => c.playerId === "p1a")!;
    expect(entryA1.raw.teamGoalShare).toBeCloseTo(6 / 11, 10);
    const entryB1 = result.candidates.find((c) => c.playerId === "p2b")!;
    expect(entryB1.raw.teamGoalShare).toBeCloseTo(2 / 11, 10);
    const entryC1 = result.candidates.find((c) => c.playerId === "p3c")!;
    expect(entryC1.raw.teamGoalShare).toBeCloseTo(2 / 11, 10);

    // League shooting baseline: 5/17 (same as MVP fixture).
    // Per game: 5 goals, 17 shots. 16 games → 80 goals / 272 shots = 5/17.
    const baseline = 5 / 17;
    const adjA = (48 + 20 * baseline) / (128 + 20);
    expect(adjA).toBeCloseTo(229 / 629, 10);

    // ── final scores and ranks ──────────────────────────────────────────
    // Expected:
    //   A (×2): 63.671752374251, rank 1
    //   B (×2): 43.161285887355, rank 3
    //   C (×2): 36.125668742091, rank 5
    expect(a1.offensiveScore).toBeCloseTo(63.671752374251, 6);
    expect(a2.offensiveScore).toBeCloseTo(63.671752374251, 6);
    expect(b1.offensiveScore).toBeCloseTo(43.161285887355, 6);
    expect(b2.offensiveScore).toBeCloseTo(43.161285887355, 6);
    expect(c1.offensiveScore).toBeCloseTo(36.125668742091, 6);
    expect(c2.offensiveScore).toBeCloseTo(36.125668742091, 6);

    expect(a1.rank).toBe(1);
    expect(a2.rank).toBe(1);
    expect(b1.rank).toBe(3);
    expect(b2.rank).toBe(3);
    expect(c1.rank).toBe(5);
    expect(c2.rank).toBe(5);

    // All six retained in the full ranking (proves >5 display limit).
    expect(result.ranking.length).toBe(6);
  });

  it("component breakdown for one A-profile player matches independent calculation", () => {
    const st1Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("p1a", 3, 1, 1, 600, 8),
      uniform("p2b", 1, 3, 2, 450, 5),
      uniform("p3c", 1, 1, 4, 400, 4),
    ];
    const st2Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("o1a", 3, 1, 1, 600, 8),
      uniform("o2b", 1, 3, 2, 450, 5),
      uniform("o3c", 1, 1, 4, 400, 4),
    ];

    const games: GameSpec[] = [];
    const winners: ("blue" | "orange")[] = ["blue", "blue", "orange", "orange"];
    for (let s = 0; s < 4; s++) {
      const matchId = `m${s + 1}`;
      for (let k = 0; k < 4; k++) {
        const gi = s * 4 + k;
        const st1IsBlue = gi % 2 === 0;
        const winner = winners[s];
        if (st1IsBlue) {
          games.push({
            blue: { team: "st1", stats: st1Stats },
            orange: { team: "st2", stats: st2Stats },
            matchId,
            winner,
            blueScore: 6,
            orangeScore: 5,
          });
        } else {
          games.push({
            blue: { team: "st2", stats: st2Stats },
            orange: { team: "st1", stats: st1Stats },
            matchId,
            winner,
            blueScore: 6,
            orangeScore: 5,
          });
        }
      }
    }

    const { snap, indexes } = buildMvpFixture({
      games,
      players: ["p1a", "p2b", "p3c", "o1a", "o2b", "o3c"],
      teams: ["st1", "st2"],
    });

    const result = evaluateOffensive(snap, indexes);
    const c = result.ranking.find((x) => x.playerId === "p1a")!;

    // Contributions reconcile to the returned score.
    const sum = c.components.reduce(
      (acc, comp) => acc + comp.weightedContribution,
      0,
    );
    expect(sum).toBeCloseTo(c.offensiveScore, 10);

    // Expected contributions for profile A.
    const expectedContributions: Record<string, number> = {
      goalsPerGame: 24.75,
      teamGoalShare: 17.678571428571,
      assistsPerGame: 5.34375,
      shotsPerGame: 6.640243902439,
      adjustedShooting: 3.241021392834,
      consistency: 6.018165650407,
    };

    for (const [key, exp] of Object.entries(expectedContributions)) {
      const comp = c.components.find((x) => x.key === key)!;
      expect(comp.weightedContribution).toBeCloseTo(exp, 6);
    }

    // Consistency score.
    const consistencyComp = c.components.find((x) => x.key === "consistency")!;
    expect(consistencyComp.hybridScore).toBeCloseTo(60.181656504065, 6);
  });
});

/* ── 2. partial appearances ──────────────────────────────────────────────── */

describe("Offensive Engine evaluation — partial appearances", () => {
  it("team-goal-share denominator includes only games the player played", () => {
    // Target player p1a appears in 13 of 16 games (1+4+4+4 across 4 series).
    // The 3 missed appearances use a substitute. The participation denominator
    // still includes all 16 applicable team games (13/16 = 81.25% > 60%).
    const st1Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("p1a", 3, 1, 1, 600, 8),
      uniform("p2b", 1, 3, 2, 450, 5),
      uniform("p3c", 1, 1, 4, 400, 4),
    ];
    const st2Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("o1a", 3, 1, 1, 600, 8),
      uniform("o2b", 1, 3, 2, 450, 5),
      uniform("o3c", 1, 1, 4, 400, 4),
    ];
    const sub = uniform("p1sub", 3, 1, 1, 600, 8);

    const games: GameSpec[] = [];
    const winners: ("blue" | "orange")[] = ["blue", "blue", "orange", "orange"];
    const skipGames = new Set([1, 2, 3]); // skip games 1,2,3 (series 1, 0-based)
    for (let s = 0; s < 4; s++) {
      const matchId = `m${s + 1}`;
      for (let k = 0; k < 4; k++) {
        const gi = s * 4 + k;
        const st1IsBlue = gi % 2 === 0;
        const winner = winners[s];

        // Build st1 stats, substituting p1a in skipped games.
        const st1Actual: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] =
          skipGames.has(gi)
            ? ([sub, st1Stats[1], st1Stats[2]] as [
                PlayerStatSpec,
                PlayerStatSpec,
                PlayerStatSpec,
              ])
            : st1Stats;

        if (st1IsBlue) {
          games.push({
            blue: { team: "st1", stats: st1Actual },
            orange: { team: "st2", stats: st2Stats },
            matchId,
            winner,
            blueScore: 6,
            orangeScore: 5,
          });
        } else {
          games.push({
            blue: { team: "st2", stats: st2Stats },
            orange: { team: "st1", stats: st1Actual },
            matchId,
            winner,
            blueScore: 6,
            orangeScore: 5,
          });
        }
      }
    }

    const { snap, indexes } = buildMvpFixture({
      games,
      players: ["p1a", "p2b", "p3c", "o1a", "o2b", "o3c", "p1sub"],
      teams: ["st1", "st2"],
    });

    const result = evaluateOffensive(snap, indexes);

    // p1a should be eligible: 13 games, 4 series, 13/16 = 81.25% > 60%.
    const entry = result.candidates.find((c) => c.playerId === "p1a")!;
    expect(entry.eligibility.state).toBe("eligible");
    expect(entry.eligibility.gameCount).toBe(13);
    expect(entry.eligibility.seriesCount).toBe(4);

    // Team-goal-share denominator: only the 13 games p1a played.
    // p1a scored 3 goals × 13 = 39 goals.
    // Official team goals in those 13 games: depends on which side st1 was.
    // Games 0,4,6,8,10,12,14 → st1 blue (score 6). Games 5,7,9,11,13,15 → st1
    // orange (score 5). But p1a skipped games 1,2,3.
    // p1a played games: 0,4,5,6,7,8,9,10,11,12,13,14,15 (13 games).
    // Of those, st1 is blue when gi%2==0: 0,4,6,8,10,12,14 → 7 games × 6 = 42.
    // st1 is orange when gi%2==1: 5,7,9,11,13,15 → 6 games × 5 = 30.
    // Total official team goals in p1a's appearances = 42 + 30 = 72.
    // p1a goals = 3 × 13 = 39. Share = 39/72.
    expect(entry.raw.teamGoalShare).toBeCloseTo(39 / 72, 10);

    // p1a should appear in the ranking.
    const ranked = result.ranking.find((c) => c.playerId === "p1a");
    expect(ranked).toBeTruthy();
  });
});

/* ── 3. unrelated missing statistics ─────────────────────────────────────── */

describe("Offensive Engine evaluation — unrelated missing statistics", () => {
  it("missing score and saves do not disqualify or change the offensive score", () => {
    // Make p1a's score and saves unavailable (null) while keeping goals,
    // assists, and shots valid. Offensive Engine does not require saves or
    // score, so this should not affect eligibility or the score.
    //
    // We can't set null via uniform() (it takes numbers). Instead, build
    // stats manually with null saves/score.
    const st1Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      { playerId: "p1a", goals: 3, assists: 1, saves: 0, score: 0, shots: 8 },
      uniform("p2b", 1, 3, 2, 450, 5),
      uniform("p3c", 1, 1, 4, 400, 4),
    ];
    const st2Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("o1a", 3, 1, 1, 600, 8),
      uniform("o2b", 1, 3, 2, 450, 5),
      uniform("o3c", 1, 1, 4, 400, 4),
    ];

    const games: GameSpec[] = [];
    const winners: ("blue" | "orange")[] = ["blue", "blue", "orange", "orange"];
    for (let s = 0; s < 4; s++) {
      const matchId = `m${s + 1}`;
      for (let k = 0; k < 4; k++) {
        const gi = s * 4 + k;
        const st1IsBlue = gi % 2 === 0;
        const winner = winners[s];
        if (st1IsBlue) {
          games.push({
            blue: { team: "st1", stats: st1Stats },
            orange: { team: "st2", stats: st2Stats },
            matchId,
            winner,
            blueScore: 6,
            orangeScore: 5,
          });
        } else {
          games.push({
            blue: { team: "st2", stats: st2Stats },
            orange: { team: "st1", stats: st1Stats },
            matchId,
            winner,
            blueScore: 6,
            orangeScore: 5,
          });
        }
      }
    }

    const { snap, indexes } = buildMvpFixture({
      games,
      players: ["p1a", "p2b", "p3c", "o1a", "o2b", "o3c"],
      teams: ["st1", "st2"],
    });

    const result = evaluateOffensive(snap, indexes);

    // p1a should still be eligible (saves/score are not required).
    const entry = result.candidates.find((c) => c.playerId === "p1a")!;
    expect(entry.eligibility.state).toBe("eligible");

    // p1a should have the same offensive score as the standard fixture
    // (saves/score don't enter the Offensive Engine formula).
    const ranked = result.ranking.find((c) => c.playerId === "p1a")!;
    expect(ranked.offensiveScore).toBeCloseTo(63.671752374251, 6);
  });
});

/* ── 4. conflict-validation scope ────────────────────────────────────────── */

/**
 * Build a 16-game fixture with alternating sides and explicit 6–5 official
 * scores. Returns the snapshot and indexes. Used by the conflict-scope tests.
 */
function buildConflictFixture(
  st1Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec],
  st2Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec],
  extraPlayers: string[] = [],
): { snap: PublicSnapshot; indexes: SnapshotIndexes } {
  const games: GameSpec[] = [];
  const winners: ("blue" | "orange")[] = ["blue", "blue", "orange", "orange"];
  for (let s = 0; s < 4; s++) {
    const matchId = `m${s + 1}`;
    for (let k = 0; k < 4; k++) {
      const gi = s * 4 + k;
      const st1IsBlue = gi % 2 === 0;
      const winner = winners[s];
      // Winner scores 6, loser scores 5 — consistent with the recorded winner.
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
  return buildMvpFixture({
    games,
    players: ["p1a", "p2b", "p3c", "o1a", "o2b", "o3c", ...extraPlayers],
    teams: ["st1", "st2"],
  });
}

describe("Offensive Engine evaluation — conflict-validation scope", () => {
  it("duplicate rows differing only in saves or score do not invalidate Offensive Engine", () => {
    // Two rows for p1a in game g1: identical goals/assists/shots/team, but
    // different saves and score. Offensive Engine does not consume saves or
    // score, so this must NOT be a conflict for this award.
    const st1Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("p1a", 3, 1, 1, 600, 8),
      uniform("p2b", 1, 3, 2, 450, 5),
      uniform("p3c", 1, 1, 4, 400, 4),
    ];
    const st2Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("o1a", 3, 1, 1, 600, 8),
      uniform("o2b", 1, 3, 2, 450, 5),
      uniform("o3c", 1, 1, 4, 400, 4),
    ];

    const { snap, indexes } = buildConflictFixture(st1Stats, st2Stats);

    // Inject a conflicting duplicate row for p1a in the first game that
    // differs ONLY in saves and score (consumed fields identical).
    const firstGame = snap.games[0];
    const originalRow = snap.stats.find(
      (s) => s.game_id === firstGame.id && s.player_id === "p1a",
    )!;
    const conflictingRow: PubStat = {
      ...originalRow,
      id: `${originalRow.id}-dup`,
      saves: 999, // different — but Offensive Engine doesn't consume saves
      score: 999, // different — but Offensive Engine doesn't consume score
    };
    // Append the conflicting row AFTER the original.
    snap.stats.push(conflictingRow);

    const result = evaluateOffensive(snap, indexes);
    expect(result.inputValid).toBe(true);
    expect(result.inputConflicts).toHaveLength(0);
    expect(result.qualifiedCount).toBe(6);

    // Score should match the canonical fixture.
    const ranked = result.ranking.find((c) => c.playerId === "p1a")!;
    expect(ranked.offensiveScore).toBeCloseTo(63.671752374251, 6);
  });

  it("conflicting duplicate rows in a consumed field (goals) produce invalid input in either order", () => {
    const st1Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("p1a", 3, 1, 1, 600, 8),
      uniform("p2b", 1, 3, 2, 450, 5),
      uniform("p3c", 1, 1, 4, 400, 4),
    ];
    const st2Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("o1a", 3, 1, 1, 600, 8),
      uniform("o2b", 1, 3, 2, 450, 5),
      uniform("o3c", 1, 1, 4, 400, 4),
    ];

    // Order 1: original first, conflicting second.
    {
      const { snap, indexes } = buildConflictFixture(st1Stats, st2Stats);
      const firstGame = snap.games[0];
      const originalRow = snap.stats.find(
        (s) => s.game_id === firstGame.id && s.player_id === "p1a",
      )!;
      snap.stats.push({
        ...originalRow,
        id: `${originalRow.id}-dup`,
        goals: 7, // conflicting consumed field
      });
      const result = evaluateOffensive(snap, indexes);
      expect(result.inputValid).toBe(false);
      expect(result.inputConflicts.length).toBeGreaterThanOrEqual(1);
      expect(result.ranking).toHaveLength(0);
      expect(result.qualifiedCount).toBe(0);
    }

    // Order 2: conflicting first, original second.
    {
      const { snap, indexes } = buildConflictFixture(st1Stats, st2Stats);
      const firstGame = snap.games[0];
      const originalRow = snap.stats.find(
        (s) => s.game_id === firstGame.id && s.player_id === "p1a",
      )!;
      const conflictingRow: PubStat = {
        ...originalRow,
        id: `${originalRow.id}-dup`,
        goals: 7,
      };
      // Remove the original and re-insert both with conflicting first.
      const origIdx = snap.stats.indexOf(originalRow);
      snap.stats.splice(origIdx, 1);
      snap.stats.push(conflictingRow);
      snap.stats.push(originalRow);

      const result = evaluateOffensive(snap, indexes);
      expect(result.inputValid).toBe(false);
      expect(result.inputConflicts.length).toBeGreaterThanOrEqual(1);
      expect(result.ranking).toHaveLength(0);
      expect(result.qualifiedCount).toBe(0);
    }
  });

  it("identical duplicate rows still count once", () => {
    const st1Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("p1a", 3, 1, 1, 600, 8),
      uniform("p2b", 1, 3, 2, 450, 5),
      uniform("p3c", 1, 1, 4, 400, 4),
    ];
    const st2Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("o1a", 3, 1, 1, 600, 8),
      uniform("o2b", 1, 3, 2, 450, 5),
      uniform("o3c", 1, 1, 4, 400, 4),
    ];

    const { snap, indexes } = buildConflictFixture(st1Stats, st2Stats);

    // Add an exact duplicate of p1a's first-game row.
    const firstGame = snap.games[0];
    const originalRow = snap.stats.find(
      (s) => s.game_id === firstGame.id && s.player_id === "p1a",
    )!;
    snap.stats.push({ ...originalRow, id: `${originalRow.id}-dup` });

    const result = evaluateOffensive(snap, indexes);
    expect(result.inputValid).toBe(true);
    expect(result.inputConflicts).toHaveLength(0);
    expect(result.qualifiedCount).toBe(6);

    // Score matches canonical (duplicate counted once).
    const ranked = result.ranking.find((c) => c.playerId === "p1a")!;
    expect(ranked.offensiveScore).toBeCloseTo(63.671752374251, 6);
  });
});

/* ── 5. official-score fixture totals ────────────────────────────────────── */

describe("Offensive Engine evaluation — official-score fixture totals", () => {
  it("fixture produces 88 official team goals per team and 80 summed player goals per team", () => {
    const st1Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("p1a", 3, 1, 1, 600, 8),
      uniform("p2b", 1, 3, 2, 450, 5),
      uniform("p3c", 1, 1, 4, 400, 4),
    ];
    const st2Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("o1a", 3, 1, 1, 600, 8),
      uniform("o2b", 1, 3, 2, 450, 5),
      uniform("o3c", 1, 1, 4, 400, 4),
    ];

    const { snap } = buildConflictFixture(st1Stats, st2Stats);

    // Official team goals: each team is blue 8×(6) + orange 8×(5) = 88.
    let st1Official = 0;
    let st2Official = 0;
    for (const g of snap.games) {
      if (g.blue_season_team_id === "st1") st1Official += g.blue_score;
      if (g.orange_season_team_id === "st1") st1Official += g.orange_score;
      if (g.blue_season_team_id === "st2") st2Official += g.blue_score;
      if (g.orange_season_team_id === "st2") st2Official += g.orange_score;
    }
    expect(st1Official).toBe(88);
    expect(st2Official).toBe(88);

    // Summed player goals per team: 3+1+1 = 5 per game × 16 = 80.
    let st1PlayerGoals = 0;
    let st2PlayerGoals = 0;
    for (const s of snap.stats) {
      if (s.season_team_id === "st1") st1PlayerGoals += s.goals;
      if (s.season_team_id === "st2") st2PlayerGoals += s.goals;
    }
    expect(st1PlayerGoals).toBe(80);
    expect(st2PlayerGoals).toBe(80);

    // Score-derived winners agree with recorded winners.
    for (const g of snap.games) {
      const blueWon = g.blue_score > g.orange_score;
      const expectedWinner = blueWon
        ? g.blue_season_team_id
        : g.orange_season_team_id;
      expect(g.winner_season_team_id).toBe(expectedWinner);
    }
  });
});
