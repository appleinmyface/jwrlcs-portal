/**
 * QA Offensive Engine evaluation — boundary cases.
 *
 * SYNTHETIC fixtures. No production records are changed.
 *
 * Covers:
 *  1. Zero player goals with positive official denominator → valid zero share.
 *  2. Zero official team goals → unavailable candidate.
 *  3. Missing official scores → unavailable candidate.
 *  4. Qualified population excludes unavailable candidates.
 *  5. Fewer than three qualified candidates → insufficient race.
 *  6. Asymmetric official totals and mirrored-color equivalence.
 */

import { describe, it, expect } from "vitest";
import { evaluateOffensive } from "@/lib/league/offensiveEvaluation";
import {
  buildMvpFixture,
  uniform,
  type GameSpec,
  type PlayerStatSpec,
} from "./mvpEvaluationFixtures";

/* ── shared builders ────────────────────────────────────────────────────── */

/**
 * Build 16 games across 4 series (m1–m4), 4 games each, with alternating
 * blue/orange sides so each team is blue 8 times and orange 8 times. The
 * winner and official scores are configurable per game.
 */
function buildFixture(
  st1Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec],
  st2Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec],
  opts: {
    /** Function returning [blueScore, orangeScore] for game index gi. */
    scores?: (gi: number) => [number, number | null];
    /** Function returning the winner for game index gi. */
    winner?: (gi: number) => "blue" | "orange";
  } = {},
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
      const winner = opts.winner ? opts.winner(gi) : defaultWinners[s];
      const [blueScore, orangeScore] = opts.scores
        ? opts.scores(gi)
        : [winner === "blue" ? 6 : 5, winner === "blue" ? 5 : 6];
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

const STD_ST1: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
  uniform("p1a", 3, 1, 1, 600, 8),
  uniform("p2b", 1, 3, 2, 450, 5),
  uniform("p3c", 1, 1, 4, 400, 4),
];
const STD_ST2: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
  uniform("o1a", 3, 1, 1, 600, 8),
  uniform("o2b", 1, 3, 2, 450, 5),
  uniform("o3c", 1, 1, 4, 400, 4),
];
const STD_PLAYERS = ["p1a", "p2b", "p3c", "o1a", "o2b", "o3c"];
const STD_TEAMS = ["st1", "st2"];

/* ── 1. zero numerator, positive denominator → valid zero ────────────────── */

describe("Offensive Engine boundary — zero vs unavailable share", () => {
  it("zero player goals with positive official team goals is a valid zero share", () => {
    // p1a scores 0 goals but the team's official score is positive (6 or 5).
    const st1Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("p1a", 0, 1, 1, 600, 8),
      uniform("p2b", 1, 3, 2, 450, 5),
      uniform("p3c", 1, 1, 4, 400, 4),
    ];
    const games = buildFixture(st1Stats, STD_ST2);
    const { snap, indexes } = buildMvpFixture({
      games,
      players: STD_PLAYERS,
      teams: STD_TEAMS,
    });

    const result = evaluateOffensive(snap, indexes);
    const entry = result.candidates.find((c) => c.playerId === "p1a")!;

    // p1a is eligible (zero goals is valid; other metrics available).
    expect(entry.eligibility.state).toBe("eligible");
    // Share = 0 / 88 = 0 (valid zero, not null).
    expect(entry.raw.teamGoalShare).toBe(0);
    expect(entry.raw.teamGoalShare).not.toBeNull();
  });

  it("zero official team goals makes the share unavailable (null), not zero", () => {
    // A team with zero official goals cannot have positive player goals or
    // recorded game victories. Use 0–0 scores with no winner for st1's games.
    // st2 gets normal 6–5 scores against itself... but both teams play each
    // other, so we need a coherent fixture: all games are 0–0 draws (no
    // winner). This is unusual but coherent — no one scored.
    const st1Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("p1a", 0, 0, 1, 600, 8),
      uniform("p2b", 0, 0, 2, 450, 5),
      uniform("p3c", 0, 0, 4, 400, 4),
    ];
    const st2Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("o1a", 0, 0, 1, 600, 8),
      uniform("o2b", 0, 0, 2, 450, 5),
      uniform("o3c", 0, 0, 4, 400, 4),
    ];
    const games = buildFixture(st1Stats, st2Stats, {
      scores: () => [0, 0],
      winner: () => "blue", // winner doesn't matter for 0–0; but GameSpec requires non-null
    });
    const { snap, indexes } = buildMvpFixture({
      games,
      players: STD_PLAYERS,
      teams: STD_TEAMS,
    });

    // Verify official team goals are zero for both teams.
    let st1Official = 0;
    let st2Official = 0;
    for (const g of snap.games) {
      if (g.blue_season_team_id === "st1") st1Official += g.blue_score;
      if (g.orange_season_team_id === "st1") st1Official += g.orange_score;
      if (g.blue_season_team_id === "st2") st2Official += g.blue_score;
      if (g.orange_season_team_id === "st2") st2Official += g.orange_score;
    }
    expect(st1Official).toBe(0);
    expect(st2Official).toBe(0);

    const result = evaluateOffensive(snap, indexes);
    const entry = result.candidates.find((c) => c.playerId === "p1a")!;

    // teamGoalShare is null (zero aggregate denominator), not zero.
    expect(entry.raw.teamGoalShare).toBeNull();
    // Player is unavailable due to missing required metric.
    expect(entry.eligibility.state).toBe("unavailable");
    expect(entry.eligibility.missingMetrics).toContain("teamGoalShare");
    // Excluded from the qualified population.
    expect(result.qualifiedCount).toBe(0);
    expect(result.ranking).toHaveLength(0);
  });

  it("missing official scores make the share unavailable (null)", () => {
    // Set official scores to null for all games. The games are still
    // "completed" (status check), but the authoritative score is missing.
    // We must set null AFTER buildMvpFixture because mkGame uses `?? 0`.
    const games = buildFixture(STD_ST1, STD_ST2, {
      scores: () => [6, 5],
    });
    const { snap, indexes } = buildMvpFixture({
      games,
      players: STD_PLAYERS,
      teams: STD_TEAMS,
    });

    // Null out all official scores after snapshot construction.
    for (const g of snap.games) {
      g.blue_score = null;
      g.orange_score = null;
    }

    // Verify at least one game has a null score.
    expect(snap.games.some((g) => g.orange_score === null)).toBe(true);

    const result = evaluateOffensive(snap, indexes);
    const entry = result.candidates.find((c) => c.playerId === "p1a")!;

    // teamGoalShare is null because official scores are missing.
    expect(entry.raw.teamGoalShare).toBeNull();
    expect(entry.eligibility.state).toBe("unavailable");
    expect(entry.eligibility.missingMetrics).toContain("teamGoalShare");
    expect(result.qualifiedCount).toBe(0);
  });
});

/* ── 2. qualified population excludes unavailable candidates ─────────────── */

describe("Offensive Engine boundary — qualified population", () => {
  it("unavailable teamGoalShare excludes the candidate before normalization", () => {
    // Make only p1a's team have null official scores (missing), while st2 is
    // normal. p1a should be unavailable; the other 5 should also be
    // unavailable because their team (st1 or st2) also has null scores in
    // some games. Instead, make a clean split: st1 games have null scores,
    // st2 games have normal scores. But both teams play each other, so we
    // can't split cleanly. Instead, verify that when ALL candidates have
    // unavailable teamGoalShare, the qualified count is 0 and no ranking
    // is produced.
    const games = buildFixture(STD_ST1, STD_ST2, {
      scores: () => [null, null],
    });
    const { snap, indexes } = buildMvpFixture({
      games,
      players: STD_PLAYERS,
      teams: STD_TEAMS,
    });

    const result = evaluateOffensive(snap, indexes);
    // All candidates have null teamGoalShare → none qualified.
    expect(result.qualifiedCount).toBe(0);
    expect(result.ranking).toHaveLength(0);
    // All candidates are unavailable.
    for (const c of result.candidates) {
      expect(c.eligibility.state).toBe("unavailable");
      expect(c.eligibility.missingMetrics).toContain("teamGoalShare");
    }
  });
});

/* ── 3. fewer than three qualified candidates ────────────────────────────── */

describe("Offensive Engine boundary — insufficient race population", () => {
  it("two qualified candidates preserve eligibility but withhold competitive scoring", () => {
    // Build a fixture with only 2 teams but make 4 of the 6 players fail
    // participation (too few games). Use a 3-team setup: st1, st2, st3.
    // st1 vs st2: 4 series, 4 games each (16 games). st3 only plays 2 games.
    // Actually simpler: use the standard 2-team fixture but make 4 players
    // appear in only 2 series (8 games < 12 minimum).
    //
    // Instead: build a fixture where only 2 players meet the 12-game / 4-series
    // / 60% requirement. Use a small team (st3) with 2 qualifying players and
    // a third who doesn't qualify.
    //
    // Simplest: use the standard fixture but reduce 4 players to 8 games
    // (2 series). They fail the 12-game and 4-series requirements.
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

    // Build only 2 series (8 games). All 6 players appear in all 8 games.
    // 8 games < 12 → fails game requirement. 2 series < 4 → fails series.
    // So ALL 6 fail. That gives 0 qualified, not 2.
    //
    // To get exactly 2 qualified, we need a 3-team fixture. Let's build
    // a separate fixture with 3 teams where only 2 players qualify.
    const games: GameSpec[] = [];
    // Series 1-4: st1 vs st2 (16 games, all 6 players participate).
    // This makes all 6 st1/st2 players have 16 games / 4 series.
    // But we want only 2 to qualify. So instead, make st1 have 3 players
    // but only 2 of them play enough games.
    //
    // Actually, the simplest approach: use a 4-series, 16-game fixture
    // but substitute 4 of the 6 players out of enough games to fail.
    // p2b, p3c, o2b, o3c each miss 9 games (appear in 7 < 12).
    // p1a and o1a appear in all 16.
    const sub2b = uniform("sub2b", 1, 3, 2, 450, 5);
    const sub3c = uniform("sub3c", 1, 1, 4, 400, 4);
    const subO2b = uniform("subo2b", 1, 3, 2, 450, 5);
    const subO3c = uniform("subo3c", 1, 1, 4, 400, 4);

    const skipP2b = new Set([1, 2, 3, 5, 6, 7, 9, 10, 11]); // 9 skipped → 7 played
    const skipP3c = new Set([1, 2, 3, 5, 6, 7, 9, 10, 11]);
    const skipO2b = new Set([1, 2, 3, 5, 6, 7, 9, 10, 11]);
    const skipO3c = new Set([1, 2, 3, 5, 6, 7, 9, 10, 11]);

    for (let s = 0; s < 4; s++) {
      const matchId = `m${s + 1}`;
      for (let k = 0; k < 4; k++) {
        const gi = s * 4 + k;
        const st1IsBlue = gi % 2 === 0;
        const winner = s < 2 ? "blue" : "orange";
        const blueScore = winner === "blue" ? 6 : 5;
        const orangeScore = winner === "blue" ? 5 : 6;

        const st1Actual: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
          st1Stats[0],
          skipP2b.has(gi) ? sub2b : st1Stats[1],
          skipP3c.has(gi) ? sub3c : st1Stats[2],
        ];
        const st2Actual: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
          st2Stats[0],
          skipO2b.has(gi) ? subO2b : st2Stats[1],
          skipO3c.has(gi) ? subO3c : st2Stats[2],
        ];

        if (st1IsBlue) {
          games.push({
            blue: { team: "st1", stats: st1Actual },
            orange: { team: "st2", stats: st2Actual },
            matchId,
            winner,
            blueScore,
            orangeScore,
          });
        } else {
          games.push({
            blue: { team: "st2", stats: st2Actual },
            orange: { team: "st1", stats: st1Actual },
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
      players: [
        "p1a",
        "p2b",
        "p3c",
        "o1a",
        "o2b",
        "o3c",
        "sub2b",
        "sub3c",
        "subo2b",
        "subo3c",
      ],
      teams: STD_TEAMS,
    });

    const result = evaluateOffensive(snap, indexes);

    // p1a and o1a are eligible (16 games, 4 series, 100% participation).
    const p1a = result.candidates.find((c) => c.playerId === "p1a")!;
    expect(p1a.eligibility.state).toBe("eligible");
    const o1a = result.candidates.find((c) => c.playerId === "o1a")!;
    expect(o1a.eligibility.state).toBe("eligible");

    // p2b, p3c, o2b, o3c fail (7 games < 12, and likely < 4 series).
    for (const pid of ["p2b", "p3c", "o2b", "o3c"]) {
      const c = result.candidates.find((x) => x.playerId === pid)!;
      expect(c.eligibility.state).not.toBe("eligible");
    }

    // Exactly 2 qualified → race is insufficient.
    expect(result.qualifiedCount).toBe(2);
    expect(result.raceSufficient).toBe(false);
    expect(result.ranking).toHaveLength(0);
    expect(result.limitations).toContainEqual(
      expect.stringContaining("insufficient qualified candidates"),
    );
  });
});

/* ── 4. asymmetric totals and mirrored-color equivalence ─────────────────── */

describe("Offensive Engine boundary — asymmetric official totals", () => {
  it("unequal official goal totals produce correct shares, and mirrored colors preserve them", () => {
    // Target team wins 8 games 7–5, loses 8 games 5–6.
    // Official totals: target team = 8×7 + 8×5 = 56 + 40 = 96.
    // Opponent = 8×5 + 8×6 = 40 + 48 = 88.
    // A target player with 48 goals (3/game × 16) has share 48/96 = 1/2.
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

    // st1 wins 8 games (7–5), st2 wins 8 games (6–5).
    // When st1 is blue and wins: blueScore=7, orangeScore=5.
    // When st1 is orange and wins: blueScore=5 (st2 blue), orangeScore=7.
    // When st2 is blue and wins: blueScore=6, orangeScore=5.
    // When st2 is orange and wins: blueScore=5, orangeScore=6.
    function buildAsymmetric(st1IsBlueStart: boolean): GameSpec[] {
      const games: GameSpec[] = [];
      for (let s = 0; s < 4; s++) {
        const matchId = `m${s + 1}`;
        for (let k = 0; k < 4; k++) {
          const gi = s * 4 + k;
          // Alternate sides, but allow a color-swap variant.
          const st1IsBlue = st1IsBlueStart ? gi % 2 === 0 : gi % 2 === 1;
          // st1 wins the first 8 games, st2 wins the last 8.
          const st1Wins = gi < 8;
          if (st1IsBlue) {
            games.push({
              blue: { team: "st1", stats: st1Stats },
              orange: { team: "st2", stats: st2Stats },
              matchId,
              winner: st1Wins ? "blue" : "orange",
              blueScore: st1Wins ? 7 : 5,
              orangeScore: st1Wins ? 5 : 6,
            });
          } else {
            games.push({
              blue: { team: "st2", stats: st2Stats },
              orange: { team: "st1", stats: st1Stats },
              matchId,
              winner: st1Wins ? "orange" : "blue",
              blueScore: st1Wins ? 5 : 6,
              orangeScore: st1Wins ? 7 : 5,
            });
          }
        }
      }
      return games;
    }

    // Variant A: st1 starts as blue.
    const gamesA = buildAsymmetric(true);
    const { snap: snapA, indexes: indexesA } = buildMvpFixture({
      games: gamesA,
      players: STD_PLAYERS,
      teams: STD_TEAMS,
    });

    // Verify official totals.
    let st1OfficialA = 0;
    let st2OfficialA = 0;
    for (const g of snapA.games) {
      if (g.blue_season_team_id === "st1") st1OfficialA += g.blue_score;
      if (g.orange_season_team_id === "st1") st1OfficialA += g.orange_score;
      if (g.blue_season_team_id === "st2") st2OfficialA += g.blue_score;
      if (g.orange_season_team_id === "st2") st2OfficialA += g.orange_score;
    }
    expect(st1OfficialA).toBe(96);
    expect(st2OfficialA).toBe(88);

    const resultA = evaluateOffensive(snapA, indexesA);
    const entryA = resultA.candidates.find((c) => c.playerId === "p1a")!;
    // Share = 48 / 96 = 0.5.
    expect(entryA.raw.teamGoalShare).toBeCloseTo(0.5, 10);
    expect(entryA.eligibility.state).toBe("eligible");

    const scoreA = resultA.ranking.find(
      (c) => c.playerId === "p1a",
    )!.offensiveScore;

    // Variant B: mirror the color assignments (swap which team starts blue).
    const gamesB = buildAsymmetric(false);
    const { snap: snapB, indexes: indexesB } = buildMvpFixture({
      games: gamesB,
      players: STD_PLAYERS,
      teams: STD_TEAMS,
    });

    // Verify the same official totals.
    let st1OfficialB = 0;
    let st2OfficialB = 0;
    for (const g of snapB.games) {
      if (g.blue_season_team_id === "st1") st1OfficialB += g.blue_score;
      if (g.orange_season_team_id === "st1") st1OfficialB += g.orange_score;
      if (g.blue_season_team_id === "st2") st2OfficialB += g.blue_score;
      if (g.orange_season_team_id === "st2") st2OfficialB += g.orange_score;
    }
    expect(st1OfficialB).toBe(96);
    expect(st2OfficialB).toBe(88);

    const resultB = evaluateOffensive(snapB, indexesB);
    const entryB = resultB.candidates.find((c) => c.playerId === "p1a")!;
    expect(entryB.raw.teamGoalShare).toBeCloseTo(0.5, 10);

    // Same scores and ranks despite mirrored colors.
    const scoreB = resultB.ranking.find(
      (c) => c.playerId === "p1a",
    )!.offensiveScore;
    expect(scoreB).toBeCloseTo(scoreA, 10);

    // All six players have identical scores in both variants.
    for (const pid of STD_PLAYERS) {
      const ra = resultA.ranking.find((c) => c.playerId === pid)!;
      const rb = resultB.ranking.find((c) => c.playerId === pid)!;
      expect(rb.offensiveScore).toBeCloseTo(ra.offensiveScore, 10);
      expect(rb.rank).toBe(ra.rank);
    }
  });
});
