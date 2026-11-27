/**
 * Substitute QA adapter integration + boundary tests.
 *
 * QA-only: synthetic fixtures; no production records changed. Expected
 * values are independently hand-calculated.
 */

import { describe, it, expect } from "vitest";
import {
  buildMvpFixture,
  uniform,
  resetGid,
  type GameSpec,
} from "./mvpEvaluationFixtures";
import { evaluateSubstitute } from "@/lib/league/substituteEvaluation";
import type { SubstituteRoleEvidence } from "@/lib/league/substituteEvaluationTypes";
import { buildIndexes } from "@/lib/supabase/publicSnapshotTypes";

const ST1 = "st1";
const ST2 = "st2";

type Uni = ReturnType<typeof uniform>;

/** Two teams, two series (m1, m2), two games each (4 games total). Two
 *  substitutes (sub1, sub2) each appear in both games of their own series as
 *  verified substitutes, with identical statistics. The third starter slot is
 *  filled by starters (start1, start2) so lineups stay complete 3v3. */
function buildTwoSubFixture(): {
  snap: ReturnType<typeof buildMvpFixture>["snap"];
  indexes: ReturnType<typeof buildMvpFixture>["indexes"];
  sub1Games: Set<string>;
  sub2Games: Set<string>;
} {
  resetGid();

  const subStats = (subId: string): [Uni, Uni, Uni] => [
    uniform(subId, 1, 1, 1, 100, 2),
    uniform("start1", 1, 1, 1, 100, 2),
    uniform("start2", 1, 1, 1, 100, 2),
  ];
  const oppStats: [Uni, Uni, Uni] = [
    uniform("q1", 1, 1, 1, 100, 2),
    uniform("q2", 1, 1, 1, 100, 2),
    uniform("q3", 1, 1, 1, 100, 2),
  ];

  // sub1 plays both games of m1; sub2 plays both games of m2.
  const games: GameSpec[] = [
    {
      blue: { team: ST1, stats: subStats("sub1") },
      orange: { team: ST2, stats: oppStats },
      matchId: "m1",
      winner: "blue",
      blueScore: 3,
      orangeScore: 2,
    },
    {
      blue: { team: ST1, stats: subStats("sub1") },
      orange: { team: ST2, stats: oppStats },
      matchId: "m1",
      winner: "blue",
      blueScore: 3,
      orangeScore: 2,
    },
    {
      blue: { team: ST1, stats: subStats("sub2") },
      orange: { team: ST2, stats: oppStats },
      matchId: "m2",
      winner: "blue",
      blueScore: 3,
      orangeScore: 2,
    },
    {
      blue: { team: ST1, stats: subStats("sub2") },
      orange: { team: ST2, stats: oppStats },
      matchId: "m2",
      winner: "blue",
      blueScore: 3,
      orangeScore: 2,
    },
  ];

  const { snap, indexes } = buildMvpFixture({
    games,
    players: ["sub1", "sub2", "start1", "start2", "q1", "q2", "q3"],
    teams: [ST1, ST2],
  });

  const sub1Games = new Set<string>([snap.games[0].id, snap.games[1].id]);
  const sub2Games = new Set<string>([snap.games[2].id, snap.games[3].id]);

  return { snap, indexes, sub1Games, sub2Games };
}

describe("evaluateSubstitute — integration", () => {
  it("two identical qualified substitutes score 47.5 with shared rank", () => {
    const { snap, indexes, sub1Games, sub2Games } = buildTwoSubFixture();
    const roleEvidence: SubstituteRoleEvidence = {
      byPlayer: new Map([
        ["sub1", sub1Games],
        ["sub2", sub2Games],
      ]),
    };

    const result = evaluateSubstitute({ snap, indexes, roleEvidence });
    expect(result.kind).toBe("ok");
    if (result.kind !== "ok") return;

    expect(result.populationSize).toBe(2);
    expect(result.ranking).toHaveLength(2);

    // Both candidates have identical stats → identical scores, shared rank.
    const [a, b] = result.ranking;
    expect(a.substituteScore).toBeCloseTo(47.5, 6);
    expect(b.substituteScore).toBeCloseTo(47.5, 6);
    expect(a.rank).toBe(b.rank);

    // Confidence = 100 × 2 / (2 + 6) = 25.
    expect(a.confidence).toBeCloseTo(25, 8);
    expect(b.confidence).toBeCloseTo(25, 8);

    // Identical populations → Performance 50, TotalProduction 50.
    expect(a.performance).toBeCloseTo(50, 6);
    expect(a.totalProduction).toBeCloseTo(50, 6);
    expect(b.performance).toBeCloseTo(50, 6);
    expect(b.totalProduction).toBeCloseTo(50, 6);

    // 0.65×50 + 0.25×50 + 0.10×25 = 32.5 + 12.5 + 2.5 = 47.5.
    expect(a.substituteScore).toBeCloseTo(0.65 * 50 + 0.25 * 50 + 0.1 * 25, 6);

    // Winner tie is unresolved (shared rank, no tiebreak).
    expect(a.rank).toBe(1);
    expect(b.rank).toBe(1);
  });

  it("one substitute game fails eligibility", () => {
    const { snap, indexes, sub2Games } = buildTwoSubFixture();
    // sub1 gets only 1 game (fails ≥2); sub2 gets 2 games (qualifies).
    const roleEvidence: SubstituteRoleEvidence = {
      byPlayer: new Map([
        ["sub1", new Set<string>([snap.games[0].id])],
        ["sub2", sub2Games],
      ]),
    };

    const result = evaluateSubstitute({ snap, indexes, roleEvidence });
    // Only sub2 qualifies (2 games), sub1 has 1 → insufficient race (< 2 qualified).
    expect(result.kind).toBe("insufficient");
    if (result.kind !== "insufficient") return;
    expect(result.populationSize).toBe(1);

    const sub1Diag = result.diagnostics.find((d) => d.playerId === "sub1");
    expect(sub1Diag).toBeDefined();
    expect(sub1Diag?.eligibility.eligible).toBe(false);
    expect(sub1Diag?.eligibility.meetsGameRequirement).toBe(false);
    expect(sub1Diag?.eligibility.subGames).toBe(1);
  });

  it("two substitute games within one series qualify", () => {
    resetGid();
    const subStats = (): [Uni, Uni, Uni] => [
      uniform("sub1", 1, 1, 1, 100, 2),
      uniform("start1", 1, 1, 1, 100, 2),
      uniform("start2", 1, 1, 1, 100, 2),
    ];
    const oppStats: [Uni, Uni, Uni] = [
      uniform("q1", 1, 1, 1, 100, 2),
      uniform("q2", 1, 1, 1, 100, 2),
      uniform("q3", 1, 1, 1, 100, 2),
    ];
    const games: GameSpec[] = [
      {
        blue: { team: ST1, stats: subStats() },
        orange: { team: ST2, stats: oppStats },
        matchId: "m1",
        winner: "blue",
        blueScore: 3,
        orangeScore: 2,
      },
      {
        blue: { team: ST1, stats: subStats() },
        orange: { team: ST2, stats: oppStats },
        matchId: "m1",
        winner: "blue",
        blueScore: 3,
        orangeScore: 2,
      },
    ];
    const { snap: s2, indexes: i2 } = buildMvpFixture({
      games,
      players: ["sub1", "start1", "start2", "q1", "q2", "q3"],
      teams: [ST1, ST2],
    });
    const sub1Games2 = new Set([s2.games[0].id, s2.games[1].id]);
    const roleEvidence: SubstituteRoleEvidence = {
      byPlayer: new Map([
        ["sub1", sub1Games2],
        ["start1", new Set([s2.games[0].id, s2.games[1].id])],
      ]),
    };
    const result = evaluateSubstitute({ snap: s2, indexes: i2, roleEvidence });
    // Both sub1 and start1 have 2 sub games → 2 qualified → ok.
    expect(result.kind).toBe("ok");
    if (result.kind !== "ok") return;
    expect(result.populationSize).toBe(2);
  });

  it("starter appearances do not enter substitute totals", () => {
    // sub1 subs in 2 games with low stats; start1 starts 2 other games with
    // high stats. start1's high stats must not inflate sub1's totals.
    resetGid();
    const subStats = (): [Uni, Uni, Uni] => [
      uniform("sub1", 0, 0, 0, 50, 1),
      uniform("start1", 5, 5, 5, 500, 10),
      uniform("start2", 5, 5, 5, 500, 10),
    ];
    const oppStats: [Uni, Uni, Uni] = [
      uniform("q1", 1, 1, 1, 100, 2),
      uniform("q2", 1, 1, 1, 100, 2),
      uniform("q3", 1, 1, 1, 100, 2),
    ];
    // 4 games: sub1 plays games 0,1; start1 plays games 2,3 (as a "sub" too,
    // but with starter-level stats). We mark sub1's games 0,1 and start1's
    // games 2,3 as substitute appearances.
    const games: GameSpec[] = [];
    for (let i = 0; i < 4; i++) {
      const isSubGame = i < 2;
      const blueStats = isSubGame
        ? subStats()
        : ([
            uniform("start1", 5, 5, 5, 500, 10),
            uniform("start2", 5, 5, 5, 500, 10),
            uniform("start3", 5, 5, 5, 500, 10),
          ] as [Uni, Uni, Uni]);
      games.push({
        blue: { team: ST1, stats: blueStats },
        orange: { team: ST2, stats: oppStats },
        matchId: `m${Math.floor(i / 2) + 1}`,
        winner: "blue",
        blueScore: 3,
        orangeScore: 2,
      });
    }
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ["sub1", "start1", "start2", "start3", "q1", "q2", "q3"],
      teams: [ST1, ST2],
    });
    const sub1Games = new Set([snap.games[0].id, snap.games[1].id]);
    const start1Games = new Set([snap.games[2].id, snap.games[3].id]);
    const roleEvidence: SubstituteRoleEvidence = {
      byPlayer: new Map([
        ["sub1", sub1Games],
        ["start1", start1Games],
      ]),
    };
    const result = evaluateSubstitute({ snap, indexes, roleEvidence });
    expect(result.kind).toBe("ok");
    if (result.kind !== "ok") return;

    const sub1Diag = result.diagnostics.find((d) => d.playerId === "sub1");
    expect(sub1Diag?.rawTotals?.goals).toBe(0);
    expect(sub1Diag?.rawTotals?.score).toBe(100); // 50 × 2
    expect(sub1Diag?.rawTotals?.shots).toBe(2); // 1 × 2
    expect(sub1Diag?.eligibility.subGames).toBe(2);
  });

  it("missing role evidence produces no qualified candidates", () => {
    const { snap, indexes } = buildTwoSubFixture();
    const roleEvidence: SubstituteRoleEvidence = { byPlayer: new Map() };
    const result = evaluateSubstitute({ snap, indexes, roleEvidence });
    expect(result.kind).toBe("insufficient");
    if (result.kind !== "insufficient") return;
    expect(result.populationSize).toBe(0);
    expect(result.limitations.length).toBeGreaterThan(0);
  });

  it("conflicting duplicate stat rows produce unavailable (conflict-first order)", () => {
    const { snap, indexes, sub1Games, sub2Games } = buildTwoSubFixture();
    // Inject a conflicting duplicate row for sub1 in game 0 (different goals).
    const conflictRow = {
      ...snap.stats[0],
      id: `${snap.games[0].id}-sub1-conflict`,
      goals: 99,
    };
    snap.stats.push(conflictRow);
    const newIndexes = buildIndexes(snap);
    const roleEvidence: SubstituteRoleEvidence = {
      byPlayer: new Map([
        ["sub1", sub1Games],
        ["sub2", sub2Games],
      ]),
    };
    const result = evaluateSubstitute({
      snap,
      indexes: newIndexes,
      roleEvidence,
    });
    expect(result.kind).toBe("unavailable");
    if (result.kind !== "unavailable") return;
    expect(result.reason).toContain("conflicting");
  });

  it("conflicting duplicate stat rows produce unavailable (original-first order)", () => {
    const { snap, indexes, sub1Games, sub2Games } = buildTwoSubFixture();
    // Insert the conflicting row BEFORE the original (reverse array order).
    const conflictRow = {
      ...snap.stats[0],
      id: `${snap.games[0].id}-sub1-conflict-first`,
      goals: 99,
    };
    snap.stats.unshift(conflictRow);
    const newIndexes = buildIndexes(snap);
    const roleEvidence: SubstituteRoleEvidence = {
      byPlayer: new Map([
        ["sub1", sub1Games],
        ["sub2", sub2Games],
      ]),
    };
    const result = evaluateSubstitute({
      snap,
      indexes: newIndexes,
      roleEvidence,
    });
    expect(result.kind).toBe("unavailable");
    if (result.kind !== "unavailable") return;
    expect(result.reason).toContain("conflicting");
  });

  it("conflicts in noncandidate records contributing to league priors produce unavailable", () => {
    const { snap, indexes, sub1Games, sub2Games } = buildTwoSubFixture();
    // q1 is an opponent (noncandidate) whose stats feed the league priors.
    // Inject a conflicting duplicate for q1 in game 0 (different goals).
    const q1Row = snap.stats.find(
      (s) => s.player_id === "q1" && s.game_id === snap.games[0].id,
    );
    expect(q1Row).toBeDefined();
    const conflictRow = {
      ...q1Row!,
      id: `${snap.games[0].id}-q1-conflict`,
      goals: 99,
    };
    snap.stats.push(conflictRow);
    const newIndexes = buildIndexes(snap);
    const roleEvidence: SubstituteRoleEvidence = {
      byPlayer: new Map([
        ["sub1", sub1Games],
        ["sub2", sub2Games],
      ]),
    };
    const result = evaluateSubstitute({
      snap,
      indexes: newIndexes,
      roleEvidence,
    });
    expect(result.kind).toBe("unavailable");
    if (result.kind !== "unavailable") return;
    expect(result.reason).toContain("conflicting");
  });

  it("exact duplicate rows are counted once", () => {
    const { snap, indexes, sub1Games, sub2Games } = buildTwoSubFixture();
    // Inject an exact duplicate of sub1's game-0 row. The total should not
    // change: sub1 plays 2 games × 1 goal each = 2 goals.
    const dupRow = { ...snap.stats[0], id: `${snap.games[0].id}-sub1-dup` };
    snap.stats.push(dupRow);
    const newIndexes = buildIndexes(snap);
    const roleEvidence: SubstituteRoleEvidence = {
      byPlayer: new Map([
        ["sub1", sub1Games],
        ["sub2", sub2Games],
      ]),
    };
    // Compute a baseline without the duplicate for comparison.
    const baselineResult = evaluateSubstitute({
      snap: { ...snap, stats: snap.stats.filter((s) => s.id !== dupRow.id) },
      indexes,
      roleEvidence,
    });
    const baselineSub1 = (
      baselineResult.kind === "ok" || baselineResult.kind === "insufficient"
        ? baselineResult.diagnostics
        : []
    ).find((d) => d.playerId === "sub1");

    const result = evaluateSubstitute({
      snap,
      indexes: newIndexes,
      roleEvidence,
    });
    expect(result.kind).toBe("ok");
    if (result.kind !== "ok") return;
    // sub1's totals should not be inflated by the duplicate row.
    const sub1Diag = result.diagnostics.find((d) => d.playerId === "sub1");
    expect(sub1Diag?.rawTotals?.goals).toBe(baselineSub1?.rawTotals?.goals);
  });

  it("verified zero shots remain eligible with league baseline shooting", () => {
    resetGid();
    const subStats = (): [Uni, Uni, Uni] => [
      uniform("sub1", 0, 1, 1, 100, 0), // zero goals, zero shots
      uniform("start1", 1, 1, 1, 100, 2),
      uniform("start2", 1, 1, 1, 100, 2),
    ];
    const oppStats: [Uni, Uni, Uni] = [
      uniform("q1", 1, 1, 1, 100, 2),
      uniform("q2", 1, 1, 1, 100, 2),
      uniform("q3", 1, 1, 1, 100, 2),
    ];
    const games: GameSpec[] = [];
    for (let i = 0; i < 2; i++) {
      games.push({
        blue: { team: ST1, stats: subStats() },
        orange: { team: ST2, stats: oppStats },
        matchId: "m1",
        winner: "blue",
        blueScore: 3,
        orangeScore: 2,
      });
    }
    // Need a second qualified sub. sub2 also plays 2 games with zero shots.
    const sub2Stats = (): [Uni, Uni, Uni] => [
      uniform("sub2", 0, 1, 1, 100, 0),
      uniform("start1", 1, 1, 1, 100, 2),
      uniform("start2", 1, 1, 1, 100, 2),
    ];
    const games2: GameSpec[] = [];
    for (let i = 0; i < 2; i++) {
      games2.push({
        blue: { team: ST1, stats: sub2Stats() },
        orange: { team: ST2, stats: oppStats },
        matchId: "m2",
        winner: "blue",
        blueScore: 3,
        orangeScore: 2,
      });
    }
    const allGames = [...games, ...games2];
    const { snap, indexes } = buildMvpFixture({
      games: allGames,
      players: ["sub1", "sub2", "start1", "start2", "q1", "q2", "q3"],
      teams: [ST1, ST2],
    });
    const sub1Games = new Set([snap.games[0].id, snap.games[1].id]);
    const sub2Games = new Set([snap.games[2].id, snap.games[3].id]);
    const roleEvidence: SubstituteRoleEvidence = {
      byPlayer: new Map([
        ["sub1", sub1Games],
        ["sub2", sub2Games],
      ]),
    };
    const result = evaluateSubstitute({ snap, indexes, roleEvidence });
    expect(result.kind).toBe("ok");
    if (result.kind !== "ok") return;
    const sub1Diag = result.diagnostics.find((d) => d.playerId === "sub1");
    expect(sub1Diag?.eligibility.eligible).toBe(true);
    expect(sub1Diag?.eligibility.shootingAvailable).toBe(true);
  });

  it("playoff filtering excludes eliminated candidates from winner ranking", () => {
    const { snap, indexes, sub1Games, sub2Games } = buildTwoSubFixture();
    const roleEvidence: SubstituteRoleEvidence = {
      byPlayer: new Map([
        ["sub1", sub1Games],
        ["sub2", sub2Games],
      ]),
    };
    const outlookByTeam = new Map([[ST1, "eliminated" as const]]);
    const teamIdResolver = (_playerId: string) => ST1;
    const result = evaluateSubstitute({
      snap,
      indexes,
      roleEvidence,
      outlookByTeam,
      teamIdResolver,
    });
    expect(result.kind).toBe("ok");
    if (result.kind !== "ok") return;
    // Both subs are on eliminated ST1 → winnerEligibleRanking is empty.
    expect(result.winnerEligibleRanking).toHaveLength(0);
    // But full ranking still has both.
    expect(result.ranking).toHaveLength(2);
    // Projection eligible is false (eliminated).
    expect(result.projectionEligibleRanking).toHaveLength(0);
  });

  it("contention candidates remain in projection ranking", () => {
    const { snap, indexes, sub1Games, sub2Games } = buildTwoSubFixture();
    const roleEvidence: SubstituteRoleEvidence = {
      byPlayer: new Map([
        ["sub1", sub1Games],
        ["sub2", sub2Games],
      ]),
    };
    const outlookByTeam = new Map([[ST1, "contention" as const]]);
    const teamIdResolver = (_playerId: string) => ST1;
    const result = evaluateSubstitute({
      snap,
      indexes,
      roleEvidence,
      outlookByTeam,
      teamIdResolver,
    });
    expect(result.kind).toBe("ok");
    if (result.kind !== "ok") return;
    expect(result.projectionEligibleRanking).toHaveLength(2);
    expect(result.winnerEligibleRanking).toHaveLength(0);
  });

  it("missing qualification evidence preserves statistical scoring", () => {
    const { snap, indexes, sub1Games, sub2Games } = buildTwoSubFixture();
    const roleEvidence: SubstituteRoleEvidence = {
      byPlayer: new Map([
        ["sub1", sub1Games],
        ["sub2", sub2Games],
      ]),
    };
    // No outlookByTeam → qualification unavailable.
    const result = evaluateSubstitute({ snap, indexes, roleEvidence });
    expect(result.kind).toBe("ok");
    if (result.kind !== "ok") return;
    expect(result.ranking).toHaveLength(2);
    expect(result.winnerEligibleRanking).toHaveLength(0);
    expect(result.projectionEligibleRanking).toHaveLength(0);
    for (const q of result.qualifications) {
      expect(q.outlook).toBe("unavailable");
    }
  });
});
