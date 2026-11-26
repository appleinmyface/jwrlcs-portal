/**
 * QA Playmaker evaluation integration tests.
 *
 * SYNTHETIC fixtures — no production records are changed. Values are
 * hand-calculated to exercise the complete snapshot-to-Playmaker-score path.
 */

import { describe, it, expect } from "vitest";
import { evaluatePlaymaker } from "@/lib/league/playmakerEvaluation";
import {
  buildMvpFixture,
  uniform,
  type GameSpec,
  type PlayerStatSpec,
} from "./mvpEvaluationFixtures";

/* ── helpers ─────────────────────────────────────────────────────────────── */

/**
 * Build 16 games across 4 distinct series (m1–m4), 4 games each.
 * Series 1–2: st1 wins (blue winner). Series 3–4: st2 wins (orange winner).
 * Each team wins 2 series / 8 games. Official scores are 6–5 in every game.
 * Winner scores 6; loser scores 5. Each team therefore records 88 official
 * goals (8×6 + 8×5).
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
      const st1Wins = winners[s] === "blue";
      games.push({
        blue: { team: "st1", stats: st1Stats },
        orange: { team: "st2", stats: st2Stats },
        matchId,
        winner: winners[s],
        blueScore: st1Wins ? 6 : 5,
        orangeScore: st1Wins ? 5 : 6,
      });
    }
  }
  return games;
}

/** Playmaker profiles: assists/game, verified demos/game.
 *  A: assists 1, demos 1
 *  B: assists 3, demos 2
 *  C: assists 1, demos 3
 *  (goals/saves/score/shots are filler — Playmaker does not consume them.) */
function playmakerProfiles(): {
  st1: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec];
  st2: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec];
} {
  const A = (id: string) => uniform(id, 0, 1, 0, 0, 0, 1, "manual");
  const B = (id: string) => uniform(id, 0, 3, 0, 0, 0, 2, "manual");
  const C = (id: string) => uniform(id, 0, 1, 0, 0, 0, 3, "manual");
  return {
    st1: [A("p1a"), B("p2b"), C("p3c")],
    st2: [A("o1a"), B("o2b"), C("o3c")],
  };
}

/* ── 1. differentiated end-to-end fixture ────────────────────────────────── */

describe("Playmaker evaluation — differentiated fixture", () => {
  it("produces the expected six-player ranking with correct scores and ranks", () => {
    const { st1, st2 } = playmakerProfiles();
    const games = buildBaseFixture(st1, st2);
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ["p1a", "p2b", "p3c", "o1a", "o2b", "o3c"],
      teams: ["st1", "st2"],
    });

    // ── independent fixture assertions ──────────────────────────────────
    // Official team goals: 8 wins × 6 + 8 losses × 5 = 88 each.
    let st1Goals = 0;
    let st2Goals = 0;
    for (const g of snap.games) {
      if (g.blue_season_team_id === "st1") st1Goals += g.blue_score;
      if (g.orange_season_team_id === "st2") st2Goals += g.orange_score;
    }
    expect(st1Goals).toBe(88);
    expect(st2Goals).toBe(88);

    // Player assists: A 16, B 48, C 16 (1/3/1 per game × 16 games).
    const assists = (pid: string) =>
      snap.stats
        .filter((r) => r.player_id === pid)
        .reduce((s, r) => s + r.assists, 0);
    expect(assists("p1a")).toBe(16);
    expect(assists("p2b")).toBe(48);
    expect(assists("p3c")).toBe(16);
    expect(assists("o1a")).toBe(16);
    expect(assists("o2b")).toBe(48);
    expect(assists("o3c")).toBe(16);

    // Assisted shares: A/C 16/88 = 2/11; B 48/88 = 6/11.
    expect(16 / 88).toBeCloseTo(2 / 11, 10);
    expect(48 / 88).toBeCloseTo(6 / 11, 10);

    // Verified demolition exposure: 192 demolitions across 96 player appearances.
    // Per game: A=1, B=2, C=3 → 6 demos × 2 teams = 12 demos/game × 16 games = 192.
    // 6 players × 16 appearances = 96 verified appearances.
    let totalDemos = 0;
    let verifiedApps = 0;
    for (const r of snap.stats) {
      if (
        r.demolitions_inflicted != null &&
        r.demolitions_inflicted_source === "manual"
      ) {
        totalDemos += r.demolitions_inflicted;
        verifiedApps++;
      }
    }
    expect(totalDemos).toBe(192);
    expect(verifiedApps).toBe(96);
    // Baseline = 192/96 = 2.
    expect(192 / 96).toBe(2);

    // Adjusted demos: (verifiedDemos + 6 × 2) / (verifiedGames + 6)
    // A: (16 + 12) / (16 + 6) = 28/22 = 14/11
    // B: (32 + 12) / (16 + 6) = 44/22 = 2
    // C: (48 + 12) / (16 + 6) = 60/22 = 30/11
    expect((16 + 12) / (16 + 6)).toBeCloseTo(14 / 11, 10);
    expect((32 + 12) / (16 + 6)).toBeCloseTo(2, 10);
    expect((48 + 12) / (16 + 6)).toBeCloseTo(30 / 11, 10);

    // ── evaluation ──────────────────────────────────────────────────────
    const result = evaluatePlaymaker(snap, indexes);

    // All six candidates qualify and remain in the full ranking.
    expect(result.qualifiedCount).toBe(6);
    expect(result.ranking.length).toBe(6);
    expect(result.raceSufficient).toBe(true);

    const ids = result.ranking.map((c) => c.playerId).sort();
    expect(ids).toEqual(["o1a", "o2b", "o3c", "p1a", "p2b", "p3c"]);

    // All six are eligible with 16 games, 4 series, 100% participation.
    for (const c of result.candidates) {
      if (c.eligibility.state === "eligible") {
        expect(c.eligibility.gameCount).toBe(16);
        expect(c.eligibility.seriesCount).toBe(4);
      }
    }

    const find = (pid: string) =>
      result.ranking.find((r) => r.playerId === pid)!;

    const pB = find("p2b");
    const pC = find("p3c");
    const pA = find("p1a");

    // Expected scores: B = 68.476..., C = 38.722..., A = 35.3125
    expect(pB.playmakerScore).toBeCloseTo(68.47619047619, 4);
    expect(pC.playmakerScore).toBeCloseTo(38.722756410256, 4);
    expect(pA.playmakerScore).toBeCloseTo(35.3125, 6);

    // Shared ranks: B = 1, C = 3, A = 5
    expect(pB.rank).toBe(1);
    expect(pC.rank).toBe(3);
    expect(pA.rank).toBe(5);

    // Both copies of each profile share the same score and rank.
    expect(find("o2b").playmakerScore).toBeCloseTo(pB.playmakerScore, 6);
    expect(find("o2b").rank).toBe(pB.rank);
    expect(find("o3c").playmakerScore).toBeCloseTo(pC.playmakerScore, 6);
    expect(find("o3c").rank).toBe(pC.rank);
    expect(find("o1a").playmakerScore).toBeCloseTo(pA.playmakerScore, 6);
    expect(find("o1a").rank).toBe(pA.rank);

    // Consistency scores: B = 69.047..., C = 36.458..., A = 36.458...
    if (pB.consistency.kind === "ok") {
      expect(pB.consistency.consistencyScore).toBeCloseTo(69.047619047619, 4);
    }
    if (pC.consistency.kind === "ok") {
      expect(pC.consistency.consistencyScore).toBeCloseTo(36.458333333333, 4);
    }
    if (pA.consistency.kind === "ok") {
      expect(pA.consistency.consistencyScore).toBeCloseTo(36.458333333333, 4);
    }

    // ── component reconciliation ─────────────────────────────────────────
    // Profile A's contributions:
    // Assists/Game: 17.8125
    // Team Goals Assisted: 10.6875
    // Adjusted Demolitions: 3.166666666667
    // Consistency: 3.645833333333
    // Total: 35.3125
    const assistsComp = pA.components.find((c) => c.key === "assistsPerGame")!;
    const tgaComp = pA.components.find((c) => c.key === "teamGoalsAssisted")!;
    const demoComp = pA.components.find(
      (c) => c.key === "adjustedDemolitionsPerGame",
    )!;
    const consistencyComp = pA.components.find((c) => c.key === "consistency")!;

    expect(assistsComp.weightedContribution).toBeCloseTo(17.8125, 6);
    expect(tgaComp.weightedContribution).toBeCloseTo(10.6875, 6);
    expect(demoComp.weightedContribution).toBeCloseTo(3.166666666667, 4);
    expect(consistencyComp.weightedContribution).toBeCloseTo(3.645833333333, 4);

    // Sum of contributions equals the final score for every candidate.
    const sumContribs = (r: {
      components: { weightedContribution: number }[];
    }) => r.components.reduce((s, c) => s + c.weightedContribution, 0);
    expect(sumContribs(pA)).toBeCloseTo(pA.playmakerScore, 6);
    expect(sumContribs(pB)).toBeCloseTo(pB.playmakerScore, 6);
    expect(sumContribs(pC)).toBeCloseTo(pC.playmakerScore, 6);

    // Consistency contributes exactly once at 10%.
    for (const c of result.ranking) {
      const consistencyComps = c.components.filter(
        (comp) => comp.key === "consistency",
      );
      expect(consistencyComps).toHaveLength(1);
      expect(consistencyComps[0].weight).toBe(10);
    }
  });
});
