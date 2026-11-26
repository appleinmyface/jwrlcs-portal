/**
 * MVP evaluation integration tests — strengthened.
 *
 * 1. Corrected-record equivalence: proves authoritative-correction handling
 *    is independent of row order, and documents the actual correction
 *    authority mechanism (or its absence).
 * 2. Eliminated-team population retention: proves mathematical elimination
 *    through the existing playoff-outlook engine BEFORE testing MVP retention.
 * 3. Playoff winner-eligibility overlay: proves qualification affects winner
 *    eligibility only — never scores, normalization values, or statistical
 *    ranks.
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
import { buildIndexes } from "@/lib/supabase/publicSnapshotTypes";
import { computeGroupOutlook } from "@/lib/league/playoffOutlook";
import type { GroupStanding } from "@/lib/supabase/playoffTypes";
import type {
  PubMatch,
  PubSeasonTeam,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";

/* ──────────────────────────────────────────────────────────────────── *
 * 1. CORRECTED-RECORD EQUIVALENCE
 * ──────────────────────────────────────────────────────────────────── */

/**
 * Correction-authority mechanism (established by source inspection):
 *
 * The canonical snapshot pipeline (`collectParticipation`, `computeTeamImpactShare`,
 * `computeAdjustedShooting`, `computePlayerAwardMetrics`) collapses duplicate
 * (game, player) stat rows by keeping the FIRST occurrence encountered while
 * iterating `snap.stats`. There is NO per-stat-row provenance field on `PubStat`
 * — `result_source` is a game-level field on `PubGame`, not a per-row field.
 * Authoritative correction is therefore established at the GAME level (a
 * corrected game's stat rows replace the original game's rows entirely during
 * the upstream correction process), NOT by resolving conflicting stat rows
 * within the same game at the selector level.
 *
 * The QA MVP evaluation path now validates applicable input BEFORE
 * deduplication. When two applicable rows for the same (game, player) have
 * different MVP-relevant values (goals, assists, saves, score, shots,
 * season_team_id), the evaluation is explicitly UNAVAILABLE — array order is
 * never treated as authoritative. Exact duplicates (identical relevant values)
 * remain valid and are counted once.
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
      });
    }
  }
  return games;
}

describe("MVP evaluation — corrected-record equivalence", () => {
  it("exact duplicates produce identical results regardless of row order", () => {
    const st1Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("p1", 3, 1, 3, 100, 5),
      uniform("p2", 2, 1, 3, 100, 5),
      uniform("p3", 2, 1, 3, 100, 5),
    ];
    const st2Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("o1", 2, 1, 3, 100, 5),
      uniform("o2", 2, 1, 3, 100, 5),
      uniform("o3", 2, 1, 3, 100, 5),
    ];

    const games = buildBaseFixture(st1Stats, st2Stats);
    const { snap: baseSnap, indexes: baseIdx } = buildMvpFixture({
      games,
      players: ["p1", "p2", "p3", "o1", "o2", "o3"],
      teams: ["st1", "st2"],
    });

    // Exact duplicate: insert an identical copy of every p1 row AFTER the
    // original. Dedup collapses it → identical results.
    const exactDupStats = [];
    for (const s of baseSnap.stats) {
      exactDupStats.push(s);
      if (s.player_id === "p1") {
        exactDupStats.push({ ...s, id: `${s.id}-dup` });
      }
    }
    const exactDupSnap = { ...baseSnap, stats: exactDupStats };
    const exactDupIdx = buildIndexes(exactDupSnap);

    const baseResult = evaluateMvp(baseSnap, baseIdx);
    const dupResult = evaluateMvp(exactDupSnap, exactDupIdx);

    expect(dupResult.qualifiedCount).toBe(baseResult.qualifiedCount);
    expect(dupResult.ranking.length).toBe(baseResult.ranking.length);
    for (let i = 0; i < baseResult.ranking.length; i++) {
      expect(dupResult.ranking[i].playerId).toBe(
        baseResult.ranking[i].playerId,
      );
      expect(dupResult.ranking[i].mvpScore).toBeCloseTo(
        baseResult.ranking[i].mvpScore!,
        10,
      );
    }
    // p1's raw goals are unchanged (3, not 6).
    const dupP1 = dupResult.candidates.find((c) => c.playerId === "p1")!;
    expect(dupP1.raw.goalsPerGame).toBeCloseTo(3, 10);
  });

  it("conflicting duplicate records produce unavailable results regardless of row order", () => {
    // The snapshot has no per-row provenance field to distinguish a corrected
    // record from an original. When two applicable rows for the same
    // (game, player) have different MVP-relevant values, the evaluation is
    // explicitly unavailable — neither array order is treated as authoritative.

    const st1Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("p1", 3, 1, 3, 100, 5), // "corrected" value: 3 goals
      uniform("p2", 2, 1, 3, 100, 5),
      uniform("p3", 2, 1, 3, 100, 5),
    ];
    const st2Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("o1", 2, 1, 3, 100, 5),
      uniform("o2", 2, 1, 3, 100, 5),
      uniform("o3", 2, 1, 3, 100, 5),
    ];

    const games = buildBaseFixture(st1Stats, st2Stats);
    const { snap: correctedOnly, indexes: correctedIdx } = buildMvpFixture({
      games,
      players: ["p1", "p2", "p3", "o1", "o2", "o3"],
      teams: ["st1", "st2"],
    });

    // Canonical corrected-only snapshot → valid calculation using corrected values.
    const correctedResult = evaluateMvp(correctedOnly, correctedIdx);
    expect(correctedResult.inputValid).toBe(true);
    expect(correctedResult.inputConflicts).toEqual([]);
    expect(correctedResult.ranking.length).toBeGreaterThan(0);
    const correctedP1 = correctedResult.candidates.find(
      (c) => c.playerId === "p1",
    )!;
    expect(correctedP1.raw.goalsPerGame).toBeCloseTo(3, 10);

    // Case A: corrected (goals=3) BEFORE original (goals=2).
    const correctedFirstStats = [];
    for (const s of correctedOnly.stats) {
      if (s.player_id === "p1") {
        correctedFirstStats.push(s); // goals=3
        correctedFirstStats.push({ ...s, id: `${s.id}-orig`, goals: 2 });
      } else {
        correctedFirstStats.push(s);
      }
    }
    const correctedFirstSnap = { ...correctedOnly, stats: correctedFirstStats };
    const correctedFirstIdx = buildIndexes(correctedFirstSnap);
    const correctedFirstResult = evaluateMvp(
      correctedFirstSnap,
      correctedFirstIdx,
    );

    // Conflicting input → unavailable, regardless of order.
    expect(correctedFirstResult.inputValid).toBe(false);
    expect(correctedFirstResult.ranking).toEqual([]);
    expect(correctedFirstResult.qualifiedCount).toBe(0);
    expect(correctedFirstResult.inputConflicts.length).toBeGreaterThan(0);
    const cfConflict = correctedFirstResult.inputConflicts.find(
      (c) => c.playerId === "p1",
    );
    expect(cfConflict).toBeDefined();
    expect(cfConflict!.conflictingFields).toContain("goals");

    // Case B: original (goals=2) BEFORE corrected (goals=3).
    const originalFirstStats = [];
    for (const s of correctedOnly.stats) {
      if (s.player_id === "p1") {
        originalFirstStats.push({ ...s, id: `${s.id}-orig`, goals: 2 });
        originalFirstStats.push(s); // goals=3
      } else {
        originalFirstStats.push(s);
      }
    }
    const originalFirstSnap = { ...correctedOnly, stats: originalFirstStats };
    const originalFirstIdx = buildIndexes(originalFirstSnap);
    const originalFirstResult = evaluateMvp(
      originalFirstSnap,
      originalFirstIdx,
    );

    // Same unavailable outcome — array order does not determine authority.
    expect(originalFirstResult.inputValid).toBe(false);
    expect(originalFirstResult.ranking).toEqual([]);
    expect(originalFirstResult.qualifiedCount).toBe(0);
    expect(originalFirstResult.inputConflicts.length).toBeGreaterThan(0);
    const ofConflict = originalFirstResult.inputConflicts.find(
      (c) => c.playerId === "p1",
    );
    expect(ofConflict).toBeDefined();
    expect(ofConflict!.conflictingFields).toContain("goals");
  });
});

/* ──────────────────────────────────────────────────────────────────── *
 * 2. ELIMINATED-TEAM POPULATION RETENTION
 * ──────────────────────────────────────────────────────────────────── */

/**
 * Uses the existing Group B playoff-outlook fixture pattern (6 teams, top 4
 * qualify, 2 remaining BO7 matches) to PROVE mathematical elimination
 * through computeGroupOutlook BEFORE testing MVP retention.
 *
 * The eliminated team (NBD Esports) is demonstrably eliminated: even with a
 * 4–0 sweep of its remaining series, it cannot reach the top four. This is
 * verified by the outlook engine, not assumed from a losing record.
 */

const ELIM_ST = {
  swoll: "st-swoll",
  etern: "st-etern",
  elev: "st-elev",
  byprod: "st-byprod",
  eclipse: "st-eclipse",
  nbd: "st-nbd",
} as const;

function mkStanding(
  id: string,
  rank: number,
  sw: number,
  sl: number,
  gw: number,
  gl: number,
  gf: number,
  ga: number,
): GroupStanding {
  const seriesPlayed = sw + sl;
  const gamesPlayed = gw + gl;
  return {
    season_team_id: id,
    season_id: "season-8",
    group_code: "B",
    group_rank: rank,
    qualified_for_playoffs: rank <= 4,
    series_played: seriesPlayed,
    series_wins: sw,
    series_losses: sl,
    series_win_percentage: seriesPlayed > 0 ? sw / seriesPlayed : 0,
    games_played: gamesPlayed,
    game_wins: gw,
    game_losses: gl,
    game_differential: gw - gl,
    game_win_percentage: gamesPlayed > 0 ? gw / gamesPlayed : 0,
    goals_for: gf,
    goals_against: ga,
    goal_differential: gf - ga,
  };
}

const elimStandings: GroupStanding[] = [
  mkStanding(ELIM_ST.swoll, 1, 4, 0, 16, 10, 65, 54),
  mkStanding(ELIM_ST.etern, 2, 3, 1, 12, 11, 52, 52),
  mkStanding(ELIM_ST.elev, 3, 3, 2, 18, 14, 69, 63),
  mkStanding(ELIM_ST.byprod, 4, 2, 3, 16, 14, 76, 69),
  mkStanding(ELIM_ST.eclipse, 5, 1, 3, 11, 14, 55, 54),
  mkStanding(ELIM_ST.nbd, 6, 0, 4, 6, 16, 47, 72),
];

const elimSeasonTeams: PubSeasonTeam[] = [
  ELIM_ST.swoll,
  ELIM_ST.etern,
  ELIM_ST.elev,
  ELIM_ST.byprod,
  ELIM_ST.eclipse,
  ELIM_ST.nbd,
].map((id, i) => ({
  id,
  season_id: "season-8",
  team_id: `t${i + 1}`,
  group_code: "B",
  group_seed: i + 1,
  playoff_seed: null,
}));

function mkElimMatch(
  id: string,
  home: string,
  away: string,
  status: string,
): PubMatch {
  return {
    id,
    season_id: "season-8",
    match_code: id,
    phase: "regular",
    group_code: "B",
    round_number: 1,
    round_name: null,
    bracket_side: null,
    bracket_position: null,
    home_season_team_id: home,
    away_season_team_id: away,
    home_source_match_id: null,
    away_source_match_id: null,
    home_source_outcome: null,
    away_source_outcome: null,
    is_bracket_reset: false,
    best_of: 7,
    scheduled_at: null,
    status,
    home_series_wins: null,
    away_series_wins: null,
    winner_season_team_id: null,
    publication_state: "published",
    completed_at: null,
    notes: null,
  };
}

// Remaining: Swoll–Eternity, NBD–Eclipse (both BO7).
const elimMatches: PubMatch[] = [
  mkElimMatch("m-swoll-etern", ELIM_ST.swoll, ELIM_ST.etern, "scheduled"),
  mkElimMatch("m-nbd-eclipse", ELIM_ST.nbd, ELIM_ST.eclipse, "scheduled"),
];

function mkElimIndexes(teams: PubSeasonTeam[]): SnapshotIndexes {
  return {
    seasonsById: new Map(),
    teamsById: new Map(),
    seasonTeamsById: new Map(teams.map((t) => [t.id, t])),
    playersById: new Map(),
    accountsByPlayerId: new Map(),
    membershipsByPlayerId: new Map(),
    membershipsBySeasonTeamId: new Map(),
    matchesById: new Map(),
    matchesBySeasonTeamId: new Map(),
    gamesById: new Map(),
    gamesByMatchId: new Map(),
    statisticsByGameId: new Map(),
    statisticsByPlayerId: new Map(),
    statisticsBySeasonTeamId: new Map(),
  };
}

describe("MVP evaluation — eliminated-team population retention", () => {
  // First: prove elimination through the outlook engine.
  const elimIndexes = mkElimIndexes(elimSeasonTeams);
  const outlook = computeGroupOutlook(
    "B",
    elimStandings,
    elimMatches,
    elimIndexes,
    4, // top 4 qualify
  );
  const outlookById = new Map(outlook.teams.map((t) => [t.seasonTeamId, t]));

  it("playoff outlook proves NBD Esports is mathematically eliminated", () => {
    const nbd = outlookById.get(ELIM_ST.nbd);
    expect(nbd).toBeDefined();
    expect(nbd!.outlook).toBe("eliminated");
    // Even a 4–0 sweep cannot reach top four.
    expect(nbd!.bestFinish).not.toBeNull();
    expect(nbd!.bestFinish!).toBeGreaterThan(4);
  });

  it("playoff outlook proves Eclipse is mathematically eliminated", () => {
    const eclipse = outlookById.get(ELIM_ST.eclipse);
    expect(eclipse).toBeDefined();
    expect(eclipse!.outlook).toBe("eliminated");
    expect(eclipse!.bestFinish).not.toBeNull();
    expect(eclipse!.bestFinish!).toBeGreaterThan(4);
  });

  it("players from the eliminated team remain in the MVP statistical population", () => {
    // Build an MVP fixture where the eliminated team (NBD) has 3 players who
    // meet statistical participation and metric requirements. The fixture
    // uses the SAME group structure: 6 teams, but we only need the MVP
    // snapshot (games + stats) — the outlook was already proven above.
    //
    // NBD players (e1, e2, e3) play 4 series × 4 games = 16 games, all against
    // opponents. They have complete 3v3 lineups and valid statistics.
    const nbdStats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("e1", 2, 1, 3, 100, 5),
      uniform("e2", 2, 1, 3, 100, 5),
      uniform("e3", 2, 1, 3, 100, 5),
    ];
    const oppStats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("o1", 2, 1, 3, 100, 5),
      uniform("o2", 2, 1, 3, 100, 5),
      uniform("o3", 2, 1, 3, 100, 5),
    ];

    // NBD loses all 4 series (0–4), consistent with the outlook fixture.
    const games: GameSpec[] = [];
    for (let s = 0; s < 4; s++) {
      const matchId = `m${s + 1}`;
      for (let k = 0; k < 4; k++) {
        games.push({
          blue: { team: ELIM_ST.nbd, stats: nbdStats },
          orange: { team: ELIM_ST.swoll, stats: oppStats },
          matchId,
          winner: "orange", // NBD loses every game
        });
      }
    }

    const { snap, indexes } = buildMvpFixture({
      games,
      players: ["e1", "e2", "e3", "o1", "o2", "o3"],
      teams: [ELIM_ST.nbd, ELIM_ST.swoll],
    });

    const result = evaluateMvp(snap, indexes);

    // NBD players meet statistical participation and metric requirements.
    for (const pid of ["e1", "e2", "e3"]) {
      const c = result.candidates.find((c) => c.playerId === pid)!;
      expect(c.eligibility.state).toBe("eligible");
      expect(c.eligibility.gameCount).toBe(16);
      expect(c.eligibility.seriesCount).toBe(4);
      // Team game-win percentage is 0 (lost every game).
      expect(c.raw.teamGameWinPct).toBeCloseTo(0, 10);
      expect(c.raw.teamWins).toBe(0);
    }

    // All 6 players qualify and remain in the population.
    expect(result.qualifiedCount).toBe(6);
    expect(result.raceSufficient).toBe(true);

    // Eliminated-team players remain in the full ranking with valid scores.
    const eliminatedIds = result.ranking
      .filter((c) => c.playerId.startsWith("e"))
      .map((c) => c.playerId)
      .sort();
    expect(eliminatedIds).toEqual(["e1", "e2", "e3"]);

    for (const c of result.ranking) {
      expect(c.mvpScore).not.toBeNull();
      expect(isFinite(c.mvpScore!)).toBe(true);
    }

    // The QA scorer produces a statistical ranking, NOT a winner selection.
    // Eliminated-team players receive scores but are not "selected" — there
    // is no winner-selection logic in this QA entry point.
    expect(result.ranking.length).toBe(6);
  });
});

/* ──────────────────────────────────────────────────────────────────── *
 * 3. PLAYOFF WINNER-ELIGIBILITY OVERLAY
 * ──────────────────────────────────────────────────────────────────── */

/**
 * Proves that playoff qualification affects winner eligibility ONLY — never
 * statistical scores, normalization values, or shared statistical ranks.
 * Eliminated players remain in the full statistical ranking but are excluded
 * from the winner-eligible view. Missing qualification evidence preserves
 * valid statistical scoring while marking winner eligibility unavailable.
 */

describe("MVP evaluation — playoff winner-eligibility overlay", () => {
  function buildSixPlayerFixture() {
    const st1Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("p1", 3, 1, 1, 600, 8),
      uniform("p2", 1, 3, 2, 450, 5),
      uniform("p3", 1, 1, 4, 400, 4),
    ];
    const st2Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("o1", 3, 1, 1, 600, 8),
      uniform("o2", 1, 3, 2, 450, 5),
      uniform("o3", 1, 1, 4, 400, 4),
    ];
    const games = buildBaseFixture(st1Stats, st2Stats);
    return buildMvpFixture({
      games,
      players: ["p1", "p2", "p3", "o1", "o2", "o3"],
      teams: ["st1", "st2"],
    });
  }

  it("omitting playoff outlooks preserves statistical scores and marks winner eligibility unavailable", () => {
    const { snap, indexes } = buildSixPlayerFixture();
    const result = evaluateMvp(snap, indexes);

    // Statistical scores remain valid.
    expect(result.qualifiedCount).toBe(6);
    for (const c of result.ranking) {
      expect(c.mvpScore).not.toBeNull();
      // No outlook supplied → winner eligibility unavailable.
      expect(c.winnerEligibility.playoff.status).toBe("unavailable");
      expect(c.winnerEligibility.winnerEligible).toBe(false);
    }
    // winnerEligibleRanking is empty (nobody has proven qualification).
    expect(result.winnerEligibleRanking).toEqual([]);
  });

  it("clinched teams are winner-eligible; eliminated teams are excluded from winnerEligibleRanking but retain statistical rank", () => {
    const { snap, indexes } = buildSixPlayerFixture();
    const outlooks = new Map<string, PlayoffOutlook>([
      ["st1", "clinched"],
      ["st2", "eliminated"],
    ]);
    const result = evaluateMvp(snap, indexes, undefined, undefined, outlooks);

    // Full statistical ranking unchanged: all six retained.
    expect(result.ranking.length).toBe(6);

    // st1 players: clinched → qualified → winner-eligible.
    for (const pid of ["p1", "p2", "p3"]) {
      const c = result.candidates.find((c) => c.playerId === pid)!;
      expect(c.winnerEligibility.playoff.status).toBe("qualified");
      expect(c.winnerEligibility.winnerEligible).toBe(true);
    }
    // st2 players: eliminated → not winner-eligible.
    for (const pid of ["o1", "o2", "o3"]) {
      const c = result.candidates.find((c) => c.playerId === pid)!;
      expect(c.winnerEligibility.playoff.status).toBe("eliminated");
      expect(c.winnerEligibility.winnerEligible).toBe(false);
    }

    // winnerEligibleRanking contains only the 3 st1 players.
    expect(result.winnerEligibleRanking.length).toBe(3);
    const winnerIds = result.winnerEligibleRanking
      .map((c) => c.playerId)
      .sort();
    expect(winnerIds).toEqual(["p1", "p2", "p3"]);

    // Eliminated players retain their statistical scores and ranks in the
    // full ranking (no rescoring or renormalization).
    const o1Full = result.ranking.find((c) => c.playerId === "o1")!;
    expect(o1Full.mvpScore).not.toBeNull();
    expect(o1Full.rank).not.toBeNull();
  });

  it("contention teams are provisional winner candidates", () => {
    const { snap, indexes } = buildSixPlayerFixture();
    const outlooks = new Map<string, PlayoffOutlook>([
      ["st1", "contention"],
      ["st2", "contention"],
    ]);
    const result = evaluateMvp(snap, indexes, undefined, undefined, outlooks);

    for (const c of result.ranking) {
      expect(c.winnerEligibility.playoff.status).toBe("contention");
      // Contention is provisional → still winner-eligible (pending).
      expect(c.winnerEligibility.winnerEligible).toBe(true);
    }
    // All six in the winner-eligible ranking (provisional).
    expect(result.winnerEligibleRanking.length).toBe(6);
  });

  it("changing only playoff qualification changes winner eligibility, not scores or statistical ranks", () => {
    const { snap, indexes } = buildSixPlayerFixture();

    const noOutlook = evaluateMvp(snap, indexes);
    const clinched = evaluateMvp(
      snap,
      indexes,
      undefined,
      undefined,
      new Map<string, PlayoffOutlook>([
        ["st1", "clinched"],
        ["st2", "clinched"],
      ]),
    );

    // Statistical scores and ranks identical regardless of qualification.
    for (let i = 0; i < noOutlook.ranking.length; i++) {
      expect(noOutlook.ranking[i].mvpScore).toBeCloseTo(
        clinched.ranking[i].mvpScore!,
        10,
      );
      expect(noOutlook.ranking[i].rank).toBe(clinched.ranking[i].rank);
    }
    // But winner eligibility differs.
    expect(noOutlook.winnerEligibleRanking).toEqual([]);
    expect(clinched.winnerEligibleRanking.length).toBe(6);
  });

  it("unresolved transfer attribution cannot inherit qualification from a current team", () => {
    // p1 plays 8 games for st1 and 8 for st2 → multi-team history.
    const st1Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("p1", 2, 1, 3, 100, 5),
      uniform("p2", 2, 1, 3, 100, 5),
      uniform("p3", 2, 1, 3, 100, 5),
    ];
    const st2Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("p1", 2, 1, 3, 100, 5),
      uniform("o2", 2, 1, 3, 100, 5),
      uniform("o3", 2, 1, 3, 100, 5),
    ];
    const games: GameSpec[] = [];
    const winners: ("blue" | "orange")[] = ["blue", "blue", "orange", "orange"];
    for (let s = 0; s < 4; s++) {
      const matchId = `m${s + 1}`;
      for (let k = 0; k < 4; k++) {
        const blue =
          s < 2
            ? st1Stats
            : ([
                uniform("p4", 2, 1, 3, 100, 5),
                uniform("p2", 2, 1, 3, 100, 5),
                uniform("p3", 2, 1, 3, 100, 5),
              ] as [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec]);
        const orange =
          s < 2
            ? ([
                uniform("o1", 2, 1, 3, 100, 5),
                uniform("o2", 2, 1, 3, 100, 5),
                uniform("o3", 2, 1, 3, 100, 5),
              ] as [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec])
            : st2Stats;
        games.push({
          blue: { team: "st1", stats: blue },
          orange: { team: "st2", stats: orange },
          matchId,
          winner: winners[s],
        });
      }
    }
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ["p1", "p2", "p3", "p4", "o1", "o2", "o3"],
      teams: ["st1", "st2"],
    });

    const outlooks = new Map<string, PlayoffOutlook>([
      ["st1", "clinched"],
      ["st2", "clinched"],
    ]);
    const result = evaluateMvp(snap, indexes, undefined, undefined, outlooks);

    const p1 = result.candidates.find((c) => c.playerId === "p1")!;
    // Multi-team history → statistical eligibility unavailable (ambiguous
    // denominator). Playoff qualification also unavailable — cannot inherit
    // from either current team.
    expect(p1.eligibility.state).toBe("unavailable");
    expect(p1.winnerEligibility.playoff.status).toBe("unavailable");
    expect(p1.winnerEligibility.winnerEligible).toBe(false);
  });
});
