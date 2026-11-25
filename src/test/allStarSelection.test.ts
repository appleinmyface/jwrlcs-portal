/**
 * QA All-Star recognition selector — focused tests.
 *
 * SYNTHETIC fixtures — no production records changed. Tests exercise the
 * selector through prepared inputs (ordering tests) and the real snapshot
 * adapter (integration test).
 */

import { describe, it, expect } from "vitest";
import {
  selectAllStarRecognition,
  compareEntries,
  type AllStarSelectionResult,
  type SortEntryLike,
} from "@/lib/league/allStarSelection";
import type {
  AllStarEvaluationResult,
  AllStarCandidateEntry,
} from "@/lib/league/allStarEvaluation";
import type {
  AllStarCandidateResult,
  AllStarComponentScore,
} from "@/lib/league/allStarScoringCore";
import type { AwardEligibility } from "@/lib/league/awardEligibility";
import { evaluateAllStar } from "@/lib/league/allStarEvaluation";
import {
  buildMvpFixture,
  uniform,
  type GameSpec,
  type PlayerStatSpec,
} from "./mvpEvaluationFixtures";

/* ── helpers to build prepared inputs ────────────────────────────────────── */

function mkComponent(
  key: string,
  weightedContribution: number,
  hybridScore = 50,
  weight = 10,
): AllStarComponentScore {
  return {
    key: key as AllStarComponentScore["key"],
    rawValue: 0,
    populationSize: 1,
    populationMean: 0,
    percentile: 50,
    magnitude: 50,
    hybridScore,
    weight,
    weightedContribution,
  };
}

function mkResult(
  playerId: string,
  allStarScore: number,
  statSum: number,
  tisContribution: number,
  games: number,
  series: number,
): { result: AllStarCandidateResult; entry: AllStarCandidateEntry } {
  const components: AllStarComponentScore[] = [
    mkComponent("goalsPerGame", statSum * 0.3),
    mkComponent("assistsPerGame", statSum * 0.2),
    mkComponent("savesPerGame", statSum * 0.15),
    mkComponent("scorePerGame", statSum * 0.1),
    mkComponent("shotsPerGame", statSum * 0.1),
    mkComponent("adjustedShooting", statSum * 0.15),
    mkComponent("teamImpactShare", tisContribution),
    mkComponent("teamSeriesWinPct", 2.5),
    mkComponent("teamGameWinPct", 2.5),
    mkComponent("consistency", 5),
  ];

  const eligibility: AwardEligibility = {
    playerId,
    category: "allStar",
    state: "eligible",
    gameCount: games,
    seriesCount: series,
    minGames: 12,
    minSeries: 4,
    participationFraction: 1,
    minTeamGameFraction: 0.6,
    denominatorResolved: true,
    missingMetrics: [],
    checks: { games: true, series: true, participation: true, metrics: true },
    reason: "eligible",
  };

  const result: AllStarCandidateResult = {
    playerId,
    components,
    allStarScore,
    rank: null,
  };
  const entry: AllStarCandidateEntry = {
    playerId,
    eligibility,
    raw: {
      appearances: games,
      seriesCount: series,
      goalsPerGame: 0,
      assistsPerGame: 0,
      savesPerGame: 0,
      scorePerGame: 0,
      shotsPerGame: 0,
      adjustedShooting: 0,
      teamImpactShare: 0,
      teamSeriesWinPct: 0,
      teamGameWinPct: 0,
    },
  };
  return { result, entry };
}

/** Build a SortEntryLike from an mkResult result. */
function sortEntryFor(
  r: { result: AllStarCandidateResult; entry: AllStarCandidateEntry },
): SortEntryLike {
  return {
    playerId: r.result.playerId,
    allStarScore: r.result.allStarScore,
    components: r.result.components,
    gamesPlayed: r.entry.eligibility.gameCount,
    seriesPlayed: r.entry.eligibility.seriesCount,
  };
}

function mkEvaluation(
  pairs: { result: AllStarCandidateResult; entry: AllStarCandidateEntry }[],
  opts: { inputValid?: boolean; raceSufficient?: boolean } = {},
): AllStarEvaluationResult {
  const inputValid = opts.inputValid ?? true;
  const raceSufficient = opts.raceSufficient ?? true;
  return {
    candidates: pairs.map((p) => p.entry),
    ranking: pairs.map((p) => p.result),
    qualifiedCount: pairs.length,
    raceSufficient,
    limitations: [],
    inputConflicts: [],
    inputValid,
  };
}

/* ── ordering tests ──────────────────────────────────────────────────────── */

describe("All-Star selection — 24 qualified players produce exactly 20 selections", () => {
  it("selects 5 First Team, 5 Second Team, 10 additional All-Stars", () => {
    const pairs: {
      result: AllStarCandidateResult;
      entry: AllStarCandidateEntry;
    }[] = [];
    for (let i = 0; i < 24; i++) {
      const score = 60 - i; // distinct scores
      pairs.push(mkResult(`p${i}`, score, score * 0.5, score * 0.1, 16, 4));
    }
    const ev = mkEvaluation(pairs);
    const groups = new Map<string, "A" | "B">();
    pairs.forEach((p, i) => groups.set(p.result.playerId, i < 12 ? "A" : "B"));

    const sel = selectAllStarRecognition(ev, groups);

    expect(sel.available).toBe(true);
    expect(sel.selections).toHaveLength(20);
    expect(sel.firstTeam).toHaveLength(5);
    expect(sel.secondTeam).toHaveLength(5);
    expect(sel.additionalAllStars).toHaveLength(10);
    expect(sel.unfilledPositions).toBe(0);

    // Every selected player receives All-Star recognition.
    for (const s of sel.selections) {
      expect(s.tier).toBeDefined();
    }

    // Selection positions are 1..20.
    expect(sel.selections.map((s) => s.selectionPosition)).toEqual(
      Array.from({ length: 20 }, (_, i) => i + 1),
    );

    // First Team = positions 1–5.
    expect(sel.firstTeam.map((s) => s.selectionPosition)).toEqual([
      1, 2, 3, 4, 5,
    ]);
    expect(sel.secondTeam.map((s) => s.selectionPosition)).toEqual([
      6, 7, 8, 9, 10,
    ]);

    // The full source ranking remains intact (24 entries preserved in evaluation).
    expect(ev.ranking).toHaveLength(24);
  });
});

describe("All-Star selection — fewer than 20 leaves vacancies", () => {
  it("6 qualified players fill 5 First Team + 1 Second Team", () => {
    const pairs: {
      result: AllStarCandidateResult;
      entry: AllStarCandidateEntry;
    }[] = [];
    for (let i = 0; i < 6; i++) {
      const score = 60 - i;
      pairs.push(mkResult(`p${i}`, score, score * 0.5, score * 0.1, 16, 4));
    }
    const ev = mkEvaluation(pairs);
    const groups = new Map<string, "A" | "B">();
    pairs.forEach((p, i) => groups.set(p.result.playerId, i < 3 ? "A" : "B"));

    const sel = selectAllStarRecognition(ev, groups);

    expect(sel.available).toBe(true);
    expect(sel.selections).toHaveLength(6);
    expect(sel.firstTeam).toHaveLength(5);
    expect(sel.secondTeam).toHaveLength(1);
    expect(sel.additionalAllStars).toHaveLength(0);
    expect(sel.unfilledPositions).toBe(14);
  });
});

describe("All-Star selection — tiebreak criteria exercised independently", () => {
  it("resolves by full-precision score first", () => {
    const a = mkResult("a", 55, 30, 8, 16, 4);
    const b = mkResult("b", 54, 40, 12, 16, 4);
    const cmp = compareEntries(sortEntryFor(a), sortEntryFor(b));
    expect(cmp).toBeLessThan(0); // a (55) before b (54)
  });

  it("resolves by statistical component when scores tie", () => {
    const a = mkResult("a", 50, 30, 8, 16, 4);
    const b = mkResult("b", 50, 35, 12, 16, 4);
    const cmp = compareEntries(sortEntryFor(a), sortEntryFor(b));
    expect(cmp).toBeGreaterThan(0); // b (35) before a (30)
  });

  it("resolves by Team Impact Share when stat sums tie", () => {
    const a = mkResult("a", 50, 30, 8, 16, 4);
    const b = mkResult("b", 50, 30, 12, 16, 4);
    const cmp = compareEntries(sortEntryFor(a), sortEntryFor(b));
    expect(cmp).toBeGreaterThan(0); // b (12) before a (8)
  });

  it("resolves by games played when TIS ties", () => {
    const a = mkResult("a", 50, 30, 10, 14, 4);
    const b = mkResult("b", 50, 30, 10, 16, 4);
    const cmp = compareEntries(sortEntryFor(a), sortEntryFor(b));
    expect(cmp).toBeGreaterThan(0); // b (16 games) before a (14)
  });

  it("resolves by series played when games tie", () => {
    const a = mkResult("a", 50, 30, 10, 16, 4);
    const b = mkResult("b", 50, 30, 10, 16, 5);
    const cmp = compareEntries(sortEntryFor(a), sortEntryFor(b));
    expect(cmp).toBeGreaterThan(0); // b (5 series) before a (4)
  });

  it("resolves by player identifier as final fallback", () => {
    const a = mkResult("zzz", 50, 30, 10, 16, 4);
    const b = mkResult("aaa", 50, 30, 10, 16, 4);
    const cmp = compareEntries(sortEntryFor(a), sortEntryFor(b));
    expect(cmp).toBeGreaterThan(0); // aaa before zzz
  });
});

describe("All-Star selection — different full-precision scores that display identically", () => {
  it("keeps correct order despite same rounded display", () => {
    const a = mkResult("a", 50.0000001, 30, 10, 16, 4);
    const b = mkResult("b", 50.0000002, 30, 10, 16, 4);
    const cmp = compareEntries(sortEntryFor(a), sortEntryFor(b));
    expect(cmp).toBeGreaterThan(0); // b (higher) before a
  });
});

describe("All-Star selection — input order independence", () => {
  it("reordering input ranking does not change selection results", () => {
    const pairs: {
      result: AllStarCandidateResult;
      entry: AllStarCandidateEntry;
    }[] = [];
    for (let i = 0; i < 10; i++) {
      const score = 60 - i;
      pairs.push(mkResult(`p${i}`, score, score * 0.5, score * 0.1, 16, 4));
    }
    const groups = new Map<string, "A" | "B">();
    pairs.forEach((p, i) => groups.set(p.result.playerId, i < 5 ? "A" : "B"));

    // Forward order.
    const ev1 = mkEvaluation(pairs);
    const sel1 = selectAllStarRecognition(ev1, groups);

    // Reverse order.
    const ev2 = mkEvaluation([...pairs].reverse());
    const sel2 = selectAllStarRecognition(ev2, groups);

    expect(sel1.selections.map((s) => s.playerId)).toEqual(
      sel2.selections.map((s) => s.playerId),
    );
  });
});

describe("All-Star selection — captains from selected pool and correct groups", () => {
  it("selects highest-ordered from each group", () => {
    const pairs: {
      result: AllStarCandidateResult;
      entry: AllStarCandidateEntry;
    }[] = [];
    for (let i = 0; i < 8; i++) {
      const score = 60 - i;
      pairs.push(mkResult(`p${i}`, score, score * 0.5, score * 0.1, 16, 4));
    }
    const groups = new Map<string, "A" | "B">();
    // p0, p2, p4, p6 → A; p1, p3, p5, p7 → B
    pairs.forEach((p, i) =>
      groups.set(p.result.playerId, i % 2 === 0 ? "A" : "B"),
    );

    const ev = mkEvaluation(pairs);
    const sel = selectAllStarRecognition(ev, groups);

    expect(sel.captains).toHaveLength(2);
    const capA = sel.captains.find((c) => c.group === "A")!;
    const capB = sel.captains.find((c) => c.group === "B")!;
    expect(capA.playerId).toBe("p0"); // highest in A
    expect(capB.playerId).toBe("p1"); // highest in B
  });

  it("missing group representation does not expand the pool", () => {
    const pairs: {
      result: AllStarCandidateResult;
      entry: AllStarCandidateEntry;
    }[] = [];
    for (let i = 0; i < 6; i++) {
      const score = 60 - i;
      pairs.push(mkResult(`p${i}`, score, score * 0.5, score * 0.1, 16, 4));
    }
    const groups = new Map<string, "A" | "B">();
    // All in group A — no group B representation.
    pairs.forEach((p) => groups.set(p.result.playerId, "A"));

    const ev = mkEvaluation(pairs);
    const sel = selectAllStarRecognition(ev, groups);

    expect(sel.selections).toHaveLength(6);
    const capB = sel.captains.find((c) => c.group === "B")!;
    expect(capB.playerId).toBeNull();
    expect(capB.reason).toContain("Group B");
  });
});

describe("All-Star selection — invalid or insufficient evaluations produce no selections", () => {
  it("invalid input produces no selections", () => {
    const ev = mkEvaluation([], { inputValid: false });
    const sel = selectAllStarRecognition(ev, new Map());
    expect(sel.available).toBe(false);
    expect(sel.selections).toEqual([]);
  });

  it("insufficient population produces no selections", () => {
    const pairs = [mkResult("p0", 60, 30, 6, 16, 4)];
    const ev = mkEvaluation(pairs, { raceSufficient: false });
    const sel = selectAllStarRecognition(ev, new Map());
    expect(sel.available).toBe(false);
    expect(sel.selections).toEqual([]);
  });
});

describe("All-Star selection — boundary tie crossing", () => {
  it("exact ties at the 5th/6th boundary are resolved by stat component", () => {
    const pairs: {
      result: AllStarCandidateResult;
      entry: AllStarCandidateEntry;
    }[] = [];
    // 6 players, all tied on score 50. Different stat sums.
    for (let i = 0; i < 6; i++) {
      pairs.push(mkResult(`p${i}`, 50, 40 - i, 10, 16, 4));
    }
    const ev = mkEvaluation(pairs);
    const groups = new Map<string, "A" | "B">();
    pairs.forEach((p, i) => groups.set(p.result.playerId, i < 3 ? "A" : "B"));

    const sel = selectAllStarRecognition(ev, groups);

    expect(sel.firstTeam).toHaveLength(5);
    // p0 (stat 40) through p4 (stat 36) are First Team; p5 (stat 35) is Second.
    expect(sel.firstTeam.map((s) => s.playerId)).toEqual([
      "p0",
      "p1",
      "p2",
      "p3",
      "p4",
    ]);
    expect(sel.secondTeam.map((s) => s.playerId)).toEqual(["p5"]);

    // Boundary tiebreak detected at position 5.
    const bt = sel.boundaryTiebreaks.find((b) => b.boundary === 5);
    expect(bt).toBeDefined();
    expect(bt!.resolvedBy).toBe("statistical component");
  });
});

/* ── integration test using the real snapshot adapter ────────────────────── */

describe("All-Star selection — six-player snapshot integration", () => {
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
        });
      }
    }
    return games;
  }

  it("five First Team, one Second Team; both Profile C share statistical rank 5", () => {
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

    const evaluation = evaluateAllStar(snap, indexes);

    // Group affiliation: st1 → A, st2 → A (fixture uses group A for all).
    // For captain testing, assign st1 players to A and st2 to B.
    const groups = new Map<string, "A" | "B">();
    groups.set("p1a", "A");
    groups.set("p2b", "A");
    groups.set("p3c", "A");
    groups.set("o1a", "B");
    groups.set("o2b", "B");
    groups.set("o3c", "B");

    const sel = selectAllStarRecognition(evaluation, groups);

    expect(sel.available).toBe(true);
    expect(sel.selections).toHaveLength(6);
    expect(sel.firstTeam).toHaveLength(5);
    expect(sel.secondTeam).toHaveLength(1);

    // Both Profile A players (p1a, o1a) share statistical rank 1.
    // Both Profile C players (p3c, o3c) share statistical rank 5.
    const p1a = sel.selections.find((s) => s.playerId === "p1a")!;
    const o1a = sel.selections.find((s) => s.playerId === "o1a")!;
    expect(p1a.statisticalRank).toBe(1);
    expect(o1a.statisticalRank).toBe(1);

    const p3c = sel.selections.find((s) => s.playerId === "p3c")!;
    const o3c = sel.selections.find((s) => s.playerId === "o3c")!;
    // Both Profile C share statistical rank 5, but receive different tiers
    // through selection order.
    expect(p3c.statisticalRank).toBe(5);
    expect(o3c.statisticalRank).toBe(5);

    // One Profile C is First Team (position 5), the other is Second Team (6).
    const cTiers = [p3c.tier, o3c.tier].sort();
    expect(cTiers).toEqual(["firstTeam", "secondTeam"]);

    // Captains: highest-ordered from each group.
    const capA = sel.captains.find((c) => c.group === "A")!;
    const capB = sel.captains.find((c) => c.group === "B")!;
    expect(capA.playerId).toBe("p1a");
    expect(capB.playerId).toBe("o1a");
  });
});
