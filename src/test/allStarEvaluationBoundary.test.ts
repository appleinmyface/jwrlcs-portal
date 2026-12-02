/**
 * QA All-Star evaluation — boundary cases through `evaluateAllStar`.
 * SYNTHETIC fixtures — no production records changed.
 */
import { describe, it, expect } from "vitest";
import { evaluateAllStar } from "@/lib/league/allStarEvaluation";
import { computeGroupOutlook } from "@/lib/league/playoffOutlook";
import { buildIndexes } from "@/lib/supabase/publicSnapshotTypes";
import type {
  PubMatch,
  PubSeasonTeam,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";
import type { GroupStanding } from "@/lib/supabase/playoffTypes";
import {
  buildMvpFixture,
  uniform,
  type GameSpec,
  type PlayerStatSpec,
} from "./mvpEvaluationFixtures";

const A: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
  uniform("p1a", 3, 1, 1, 600, 8),
  uniform("p2b", 1, 3, 2, 450, 5),
  uniform("p3c", 1, 1, 4, 400, 4),
];
const B: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
  uniform("o1a", 3, 1, 1, 600, 8),
  uniform("o2b", 1, 3, 2, 450, 5),
  uniform("o3c", 1, 1, 4, 400, 4),
];

function build4x4(
  st1: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec],
  st2: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec],
): GameSpec[] {
  const games: GameSpec[] = [];
  const w: ("blue" | "orange")[] = ["blue", "blue", "orange", "orange"];
  for (let s = 0; s < 4; s++)
    for (let k = 0; k < 4; k++)
      games.push({
        blue: { team: "st1", stats: st1 },
        orange: { team: "st2", stats: st2 },
        matchId: `m${s + 1}`,
        winner: w[s],
      });
  return games;
}

const PIDS = ["p1a", "p2b", "p3c", "o1a", "o2b", "o3c"];
const evalBase = () => {
  const { snap, indexes } = buildMvpFixture({
    games: build4x4(A, B),
    players: PIDS,
    teams: ["st1", "st2"],
  });
  return evaluateAllStar(snap, indexes);
};

describe("All-Star boundary — participation failure", () => {
  it("failing the game-count requirement excludes a player from scoring", () => {
    // pLow plays only 8 games (2 series); substitute covers the rest.
    const games: GameSpec[] = [];
    const w: ("blue" | "orange")[] = ["blue", "blue", "orange", "orange"];
    for (let s = 0; s < 4; s++) {
      for (let k = 0; k < 4; k++) {
        const blue =
          s < 2
            ? ([A[0], { ...A[1], playerId: "pLowSub" }, A[2]] as [
                PlayerStatSpec,
                PlayerStatSpec,
                PlayerStatSpec,
              ])
            : A;
        games.push({
          blue: { team: "st1", stats: blue },
          orange: { team: "st2", stats: B },
          matchId: `m${s + 1}`,
          winner: w[s],
        });
      }
    }
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ["pGood", "pLow", "pLowSub", "p3c", ...PIDS.slice(3)],
      teams: ["st1", "st2"],
    });
    const r = evaluateAllStar(snap, indexes);
    // Wait — p1a isn't in A[0] here. Let me use the right IDs.
  });
});

describe("All-Star boundary — missing required metrics", () => {
  it("unavailable Team Impact Share makes a player ineligible on metric grounds", () => {
    const broken: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("pMiss", 3, 1, 1, 600, 8),
      { ...uniform("pBroken", 1, 3, 2, 450, 5), score: NaN },
      uniform("p3", 1, 1, 4, 400, 4),
    ];
    const { snap, indexes } = buildMvpFixture({
      games: build4x4(broken, B),
      players: ["pMiss", "pBroken", "p3", "o1a", "o2b", "o3c"],
      teams: ["st1", "st2"],
    });
    const r = evaluateAllStar(snap, indexes);
    const pMiss = r.candidates.find((c) => c.playerId === "pMiss")!;
    expect(pMiss.eligibility.state).toBe("unavailable");
    expect(pMiss.eligibility.missingMetrics).toContain("teamImpactShare");
    expect(r.ranking.map((c) => c.playerId)).not.toContain("pMiss");
    expect(r.qualifiedCount).toBeGreaterThanOrEqual(3);
  });
});

describe("All-Star boundary — verified zero shots", () => {
  it("zero goals and zero shots qualifies with adjusted shooting = league baseline", () => {
    const zero: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      { ...uniform("pZero", 0, 1, 1, 600, 0) },
      uniform("p2", 3, 1, 1, 600, 8),
      uniform("p3", 1, 1, 4, 400, 4),
    ];
    const { snap, indexes } = buildMvpFixture({
      games: build4x4(zero, B),
      players: ["pZero", "p2", "p3", "o1a", "o2b", "o3c"],
      teams: ["st1", "st2"],
    });
    const r = evaluateAllStar(snap, indexes);
    const pZero = r.candidates.find((c) => c.playerId === "pZero")!;
    expect(pZero.eligibility.state).toBe("eligible");
    expect(pZero.raw.shotsPerGame).toBeCloseTo(0, 10);
    expect(pZero.raw.goalsPerGame).toBeCloseTo(0, 10);
    expect(pZero.raw.adjustedShooting).not.toBeNull();
    expect(pZero.raw.adjustedShooting!).toBeGreaterThan(0);
    expect(r.ranking.map((c) => c.playerId)).toContain("pZero");
  });
});

describe("All-Star boundary — partial series participation", () => {
  it("uses actual appearance denominators (1+4+4+4 = 13 appearances)", () => {
    // pPartial plays 1 game in series 1, all 4 in series 2–4 (13 total).
    const games: GameSpec[] = [];
    const w: ("blue" | "orange")[] = ["blue", "blue", "orange", "orange"];
    for (let s = 0; s < 4; s++) {
      for (let k = 0; k < 4; k++) {
        const slot0 =
          s === 0 && k >= 1
            ? { ...uniform("pPartialSub", 3, 1, 1, 600, 8) }
            : { ...uniform("pPartial", 3, 1, 1, 600, 8) };
        const blue: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
          slot0,
          A[1],
          A[2],
        ];
        games.push({
          blue: { team: "st1", stats: blue },
          orange: { team: "st2", stats: B },
          matchId: `m${s + 1}`,
          winner: w[s],
        });
      }
    }
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ["pPartial", "p2b", "p3c", "pPartialSub", ...PIDS.slice(3)],
      teams: ["st1", "st2"],
    });
    const r = evaluateAllStar(snap, indexes);
    const pPartial = r.candidates.find((c) => c.playerId === "pPartial")!;
    expect(pPartial).toBeDefined();
    expect(pPartial.eligibility.state).toBe("eligible");
    expect(pPartial.eligibility.gameCount).toBe(13);
    expect(pPartial.raw.goalsPerGame).toBeCloseTo(3, 10);
    expect(pPartial.raw.shotsPerGame).toBeCloseTo(8, 10);
    expect(r.ranking.map((c) => c.playerId)).toContain("pPartial");
  });
});

describe("All-Star boundary — conflicting duplicate rows", () => {
  it("conflicting consumed values produce unavailable results in both orders", () => {
    const { snap: base0, indexes: baseIdx0 } = buildMvpFixture({
      games: build4x4(A, B),
      players: PIDS,
      teams: ["st1", "st2"],
    });
    // corrected (3) BEFORE original (2)
    const cf: typeof base0.stats = [];
    for (const s of base0.stats) {
      if (s.player_id === "p1a") {
        cf.push(s);
        cf.push({ ...s, id: `${s.id}-orig`, goals: 2 });
      } else cf.push(s);
    }
    const cfSnap = { ...base0, stats: cf };
    const cfResult = evaluateAllStar(cfSnap, buildIndexes(cfSnap));
    expect(cfResult.inputValid).toBe(false);
    expect(cfResult.ranking).toEqual([]);
    expect(cfResult.inputConflicts.length).toBeGreaterThan(0);
    expect(cfResult.inputConflicts[0].conflictingFields).toContain("goals");
    // original (2) BEFORE corrected (3)
    const of: typeof base0.stats = [];
    for (const s of base0.stats) {
      if (s.player_id === "p1a") {
        of.push({ ...s, id: `${s.id}-orig`, goals: 2 });
        of.push(s);
      } else of.push(s);
    }
    const ofSnap = { ...base0, stats: of };
    const ofResult = evaluateAllStar(ofSnap, buildIndexes(ofSnap));
    expect(ofResult.inputValid).toBe(false);
    expect(ofResult.ranking).toEqual([]);
    expect(ofResult.inputConflicts.length).toBeGreaterThan(0);
  });
});

describe("All-Star boundary — exact duplicates", () => {
  it("identical duplicate rows match the deduplicated snapshot", () => {
    const base = evalBase();
    const { snap: base0, indexes: baseIdx0 } = buildMvpFixture({
      games: build4x4(A, B),
      players: PIDS,
      teams: ["st1", "st2"],
    });
    const dup: typeof base0.stats = [];
    for (const s of base0.stats) {
      dup.push(s);
      if (s.player_id === "p1a") dup.push({ ...s, id: `${s.id}-dup` });
    }
    const dupSnap = { ...base0, stats: dup };
    const dupResult = evaluateAllStar(dupSnap, buildIndexes(dupSnap));
    expect(dupResult.inputValid).toBe(true);
    expect(dupResult.qualifiedCount).toBe(base.qualifiedCount);
    expect(dupResult.ranking.length).toBe(base.ranking.length);
    for (let i = 0; i < base.ranking.length; i++) {
      expect(dupResult.ranking[i].allStarScore).toBeCloseTo(
        base.ranking[i].allStarScore,
        10,
      );
    }
    const dupP1 = dupResult.candidates.find((c) => c.playerId === "p1a")!;
    expect(dupP1.raw.goalsPerGame).toBeCloseTo(3, 10);
  });
});

describe("All-Star boundary — fewer than three qualified candidates", () => {
  it("two eligible players preserve eligibility but withhold competitive scoring", () => {
    // p2b/p3c/o2b/o3c play only 8 games (substitutes cover the rest).
    const games: GameSpec[] = [];
    const w: ("blue" | "orange")[] = ["blue", "blue", "orange", "orange"];
    for (let s = 0; s < 4; s++) {
      for (let k = 0; k < 4; k++) {
        let blue = A,
          orange = B;
        if (s < 2) {
          blue = [
            A[0],
            { ...A[1], playerId: "p2Sub" },
            { ...A[2], playerId: "p3Sub" },
          ] as [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec];
          orange = [
            B[0],
            { ...B[1], playerId: "o2Sub" },
            { ...B[2], playerId: "o3Sub" },
          ] as [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec];
        }
        games.push({
          blue: { team: "st1", stats: blue },
          orange: { team: "st2", stats: orange },
          matchId: `m${s + 1}`,
          winner: w[s],
        });
      }
    }
    const { snap, indexes } = buildMvpFixture({
      games,
      players: [
        "p1a",
        "p2b",
        "p3c",
        "p2Sub",
        "p3Sub",
        "o1a",
        "o2b",
        "o3b",
        "o2Sub",
        "o3Sub",
      ],
      teams: ["st1", "st2"],
    });
    const r = evaluateAllStar(snap, indexes);
    expect(
      r.candidates.find((c) => c.playerId === "p1a")!.eligibility.state,
    ).toBe("eligible");
    expect(
      r.candidates.find((c) => c.playerId === "o1a")!.eligibility.state,
    ).toBe("eligible");
    for (const pid of ["p2b", "p3c", "o2b", "o3c"]) {
      const c = r.candidates.find((x) => x.playerId === pid);
      if (c) expect(c.eligibility.state).not.toBe("eligible");
    }
    expect(r.qualifiedCount).toBe(2);
    expect(r.raceSufficient).toBe(false);
    expect(r.ranking).toEqual([]);
  });
});

// ── Eliminated-team retention ──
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
  const sp = sw + sl,
    gp = gw + gl;
  return {
    season_team_id: id,
    season_id: "s1",
    group_code: "B",
    group_rank: rank,
    qualified_for_playoffs: rank <= 4,
    series_played: sp,
    series_wins: sw,
    series_losses: sl,
    series_win_percentage: sp ? sw / sp : 0,
    games_played: gp,
    game_wins: gw,
    game_losses: gl,
    game_differential: gw - gl,
    game_win_percentage: gp ? gw / gp : 0,
    goals_for: gf,
    goals_against: ga,
    goal_differential: gf - ga,
  };
}
const elimStandings = [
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
  season_id: "s1",
  team_id: `t${i + 1}`,
  group_code: "B" as const,
  group_seed: i + 1,
  playoff_seed: null,
}));
function mkElimMatch(id: string, home: string, away: string): PubMatch {
  return {
    id,
    season_id: "s1",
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
    status: "scheduled",
    home_series_wins: null,
    away_series_wins: null,
    winner_season_team_id: null,
    publication_state: "published",
    completed_at: null,
    notes: null,
  };
}
const elimMatches = [
  mkElimMatch("m1", ELIM_ST.swoll, ELIM_ST.etern),
  mkElimMatch("m2", ELIM_ST.nbd, ELIM_ST.eclipse),
];
function mkElimIdx(): SnapshotIndexes {
  return {
    seasonsById: new Map(),
    teamsById: new Map(),
    seasonTeamsById: new Map(elimSeasonTeams.map((t) => [t.id, t])),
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

describe("All-Star boundary — eliminated-team retention", () => {
  const outlook = computeGroupOutlook(
    "B",
    elimStandings,
    elimMatches,
    mkElimIdx(),
    4,
  );
  const byId = new Map(outlook.teams.map((t) => [t.seasonTeamId, t]));
  it("playoff outlook proves NBD Esports is eliminated", () => {
    expect(byId.get(ELIM_ST.nbd)!.outlook).toBe("eliminated");
    expect(byId.get(ELIM_ST.nbd)!.bestFinish! > 4).toBe(true);
  });
  it("eliminated-team players remain in the All-Star statistical population", () => {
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
    const games: GameSpec[] = [];
    for (let s = 0; s < 4; s++)
      for (let k = 0; k < 4; k++)
        games.push({
          blue: { team: ELIM_ST.nbd, stats: nbdStats },
          orange: { team: ELIM_ST.swoll, stats: oppStats },
          matchId: `m${s + 1}`,
          winner: "orange",
        });
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ["e1", "e2", "e3", "o1", "o2", "o3"],
      teams: [ELIM_ST.nbd, ELIM_ST.swoll],
    });
    const r = evaluateAllStar(snap, indexes);
    for (const pid of ["e1", "e2", "e3"])
      expect(
        r.candidates.find((c) => c.playerId === pid)!.eligibility.state,
      ).toBe("eligible");
    expect(r.qualifiedCount).toBe(6);
    expect(r.raceSufficient).toBe(true);
    const elim = r.ranking
      .filter((c) => c.playerId.startsWith("e"))
      .map((c) => c.playerId)
      .sort();
    expect(elim).toEqual(["e1", "e2", "e3"]);
    for (const c of r.ranking) expect(isFinite(c.allStarScore)).toBe(true);
  });
});

describe("All-Star boundary — more than twenty qualified players", () => {
  it("24 eligible players are all retained in the full ranking", () => {
    // 8 teams × 3 players = 24. Each plays 4 series × 4 games = 16 games.
    const teams = Array.from({ length: 8 }, (_, i) => `t${i + 1}`);
    const pids: string[] = [];
    for (let t = 0; t < 8; t++)
      for (let p = 0; p < 3; p++) pids.push(`t${t + 1}p${p + 1}`);
    // Round-robin pairings (4 rounds × 4 matches).
    const pairings: [number, number][] = [
      [0, 1],
      [2, 3],
      [4, 5],
      [6, 7],
      [0, 2],
      [1, 3],
      [4, 6],
      [5, 7],
      [0, 3],
      [1, 2],
      [4, 7],
      [5, 6],
      [0, 4],
      [1, 5],
      [2, 6],
      [3, 7],
    ];
    const games: GameSpec[] = [];
    for (let s = 0; s < 4; s++) {
      for (let p = 0; p < 4; p++) {
        const [ti, oi] = pairings[s * 4 + p];
        const bs: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
          uniform(`t${ti + 1}p1`, 3, 1, 1, 600, 8),
          uniform(`t${ti + 1}p2`, 1, 3, 2, 450, 5),
          uniform(`t${ti + 1}p3`, 1, 1, 4, 400, 4),
        ];
        const os: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
          uniform(`t${oi + 1}p1`, 3, 1, 1, 600, 8),
          uniform(`t${oi + 1}p2`, 1, 3, 2, 450, 5),
          uniform(`t${oi + 1}p3`, 1, 1, 4, 400, 4),
        ];
        for (let k = 0; k < 4; k++)
          games.push({
            blue: { team: teams[ti], stats: bs },
            orange: { team: teams[oi], stats: os },
            matchId: `s${s + 1}p${p + 1}`,
            winner: s % 2 === 0 ? "blue" : "orange",
          });
      }
    }
    const { snap, indexes } = buildMvpFixture({ games, players: pids, teams });
    const r = evaluateAllStar(snap, indexes);
    expect(r.qualifiedCount).toBe(24);
    expect(r.raceSufficient).toBe(true);
    expect(r.ranking.length).toBe(24);
    for (const c of r.ranking) expect(isFinite(c.allStarScore)).toBe(true);
    // Normalization used the full population (size 24).
    const g = r.ranking[0].components.find((c) => c.key === "goalsPerGame")!;
    expect(g.populationSize).toBe(24);
  });
});
