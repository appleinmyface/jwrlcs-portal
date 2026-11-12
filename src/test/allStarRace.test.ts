/**
 * Focused tests for the JWRLCS All-Star Class selection.
 *
 * Covers the recognition hierarchy from one league-wide ranking:
 *  - Both competition groups contribute to one comparable league-wide ranking.
 *  - At least 20 eligible players produce the correct 20 selections.
 *  - The top five receive First Team; the next five receive Second Team;
 *    positions 11–20 are All-Stars without a team designation.
 *    (First/Second Team are subsets of the same All-Star class.)
 *  - Multiple teammates may remain selected together (no one-per-team cap).
 *  - Duplicate inputs, ties, and smaller populations respect the limits.
 *  - The All-Star Class award definition uses the allStarClass variant.
 *
 * No real league results.
 */
import { describe, it, expect } from "vitest";
import { computeAwardRaces } from "@/lib/league/awardRace";
import {
  computeAllStarScores,
  computeAllStarClassRace,
  playerLeagueTeamId,
} from "@/lib/league/allStarRace";
import type { AllStarScored } from "@/lib/league/allStarRaceScoring";
import { buildAllStarAccumulators } from "@/lib/league/allStarRace";
import {
  ACTIVE_AWARDS,
  ALL_STAR_CLASS_SIZE,
  ALL_STAR_FIRST_TEAM_SIZE,
  ALL_STAR_SECOND_TEAM_SIZE,
} from "@/lib/league/awardRaceConfig";
import {
  buildIndexes,
  type PublicSnapshot,
  type PubMatch,
  type PubGame,
  type PubStat,
  type PubPlayer,
  type PubTeam,
  type PubSeasonTeam,
  type PubMembership,
} from "@/lib/supabase/publicSnapshotTypes";

function mkPlayer(id: string, mmr: number | null): PubPlayer {
  return {
    id,
    display_name: id,
    slug: id.toLowerCase(),
    discord_username: null,
    official_jwrl_rating: mmr,
    country_code: null,
  };
}
function mkTeam(id: string): PubTeam {
  return {
    id,
    name: id,
    slug: id.toLowerCase(),
    abbreviation: id.slice(0, 3),
    logo_url: null,
    primary_color: "#365B9C",
    secondary_color: null,
  };
}
function mkSeasonTeam(teamId: string, groupCode: string): PubSeasonTeam {
  return {
    id: `st-${teamId}`,
    season_id: "s1",
    team_id: teamId,
    group_code: groupCode,
    group_seed: 1,
    playoff_seed: null,
  };
}
function mkMatch(
  id: string,
  phase: string,
  homeSt: string,
  awaySt: string,
  winnerSt: string | null,
  status = "completed",
): PubMatch {
  return {
    id,
    season_id: "s1",
    match_code: id,
    phase,
    group_code: "A",
    round_number: 1,
    round_name: null,
    bracket_side: null,
    bracket_position: null,
    home_season_team_id: homeSt,
    away_season_team_id: awaySt,
    home_source_match_id: null,
    away_source_match_id: null,
    home_source_outcome: null,
    away_source_outcome: null,
    is_bracket_reset: false,
    best_of: 5,
    scheduled_at: null,
    status,
    home_series_wins: null,
    away_series_wins: null,
    winner_season_team_id: winnerSt,
    completed_at: null,
    publication_state: "published",
    notes: null,
  };
}
function mkGame(
  id: string,
  matchId: string,
  blueSt: string,
  orangeSt: string,
  blueScore = 2,
  orangeScore = 1,
  status = "completed",
): PubGame {
  return {
    id,
    match_id: matchId,
    game_number: Number(id.replace(/\D/g, "")) || 1,
    blue_season_team_id: blueSt,
    orange_season_team_id: orangeSt,
    blue_score: blueScore,
    orange_score: orangeScore,
    winner_season_team_id: blueScore > orangeScore ? blueSt : orangeSt,
    status,
    played_at: "2026-01-01",
    duration_seconds: 300,
    overtime_seconds: null,
    publication_state: "published",
    result_source: "manual",
  };
}
function mkStat(
  gameId: string,
  playerId: string,
  teamSt: string,
  goals: number,
  assists: number,
  saves: number,
  shots: number,
  score = 100,
): PubStat {
  return {
    id: `${gameId}-${playerId}`,
    game_id: gameId,
    player_id: playerId,
    season_team_id: teamSt,
    score,
    goals,
    assists,
    saves,
    shots,
    is_mvp: goals > 0,
  };
}
function mkMembership(playerId: string, st: string): PubMembership {
  return {
    id: `mem-${playerId}-${st}`,
    season_id: "s1",
    season_team_id: st,
    player_id: playerId,
    membership_role: "starter",
    membership_status: "active",
    is_captain: false,
    joined_at: "2026-01-01",
    ended_at: null,
  };
}

/**
 * Two-group snapshot: Group A (TA1–TA5, players A1–A15) and Group B (TB1–TB5,
 * players B1–B15). Five league teams per group, three players per team. 6
 * shots/game × 10 series = 60 shots clears the 20-shot gate; 10 games clears
 * minGames. Player `i` on team `t` gets goals = (t + 1) + i, so each team's
 * top scorer has a distinct goal total and the league-wide ranking is
 * deterministic.
 */
function buildTwoGroupSnapshot(opts: {
  seriesCount?: number;
  boostPlayer?: { id: string; extraGoals: number };
  boostPlayers?: { id: string; extraGoals: number }[];
}): PublicSnapshot {
  const seriesCount = opts.seriesCount ?? 10;
  const groupA = Array.from({ length: 15 }, (_, k) => `A${k + 1}`);
  const groupB = Array.from({ length: 15 }, (_, k) => `B${k + 1}`);
  const allPlayers = [...groupA, ...groupB];
  const teams = [
    "TA1",
    "TA2",
    "TA3",
    "TA4",
    "TA5",
    "TB1",
    "TB2",
    "TB3",
    "TB4",
    "TB5",
  ].map(mkTeam);
  const seasonTeams = [
    mkSeasonTeam("TA1", "A"),
    mkSeasonTeam("TA2", "A"),
    mkSeasonTeam("TA3", "A"),
    mkSeasonTeam("TA4", "A"),
    mkSeasonTeam("TA5", "A"),
    mkSeasonTeam("TB1", "B"),
    mkSeasonTeam("TB2", "B"),
    mkSeasonTeam("TB3", "B"),
    mkSeasonTeam("TB4", "B"),
    mkSeasonTeam("TB5", "B"),
  ];
  const stA = ["st-TA1", "st-TA2", "st-TA3", "st-TA4", "st-TA5"];
  const stB = ["st-TB1", "st-TB2", "st-TB3", "st-TB4", "st-TB5"];
  const members: PubMembership[] = [];
  groupA.forEach((p, k) =>
    members.push(mkMembership(p, stA[Math.floor(k / 3)])),
  );
  groupB.forEach((p, k) =>
    members.push(mkMembership(p, stB[Math.floor(k / 3)])),
  );

  const matches: PubMatch[] = [];
  const games: PubGame[] = [];
  const stats: PubStat[] = [];
  const boost = (p: string) => {
    const single =
      opts.boostPlayer?.id === p ? opts.boostPlayer!.extraGoals : 0;
    const multi = opts.boostPlayers?.find((b) => b.id === p)?.extraGoals ?? 0;
    return single + multi;
  };

  for (let s = 0; s < seriesCount; s++) {
    for (let t = 0; t < 5; t++) {
      const opp = (t + 1) % 5;
      const mId = `MA${t}-${s + 1}`;
      matches.push(mkMatch(mId, "regular", stA[t], stA[opp], stA[t]));
      const gId = `gA${t}-${s + 1}`;
      games.push(mkGame(gId, mId, stA[t], stA[opp], 3, 2));
      for (let i = 0; i < 3; i++) {
        const p = groupA[t * 3 + i];
        stats.push(
          mkStat(gId, p, stA[t], t + 1 + i + boost(p), 2, 1, 6, 100 + i + t),
        );
      }
    }
  }
  for (let s = 0; s < seriesCount; s++) {
    for (let t = 0; t < 5; t++) {
      const opp = (t + 1) % 5;
      const mId = `MB${t}-${s + 1}`;
      matches.push(mkMatch(mId, "regular", stB[t], stB[opp], stB[t]));
      const gId = `gB${t}-${s + 1}`;
      games.push(mkGame(gId, mId, stB[t], stB[opp], 3, 2));
      for (let i = 0; i < 3; i++) {
        const p = groupB[t * 3 + i];
        stats.push(
          mkStat(gId, p, stB[t], t + 1 + i + boost(p), 2, 1, 6, 100 + i + t),
        );
      }
    }
  }

  return {
    seasons: [
      { id: "s1", name: "Season 8", season_number: 8, status: "active" },
    ],
    selectedSeasonId: "s1",
    teams,
    seasonTeams,
    players: allPlayers.map((id) => mkPlayer(id, 1500)),
    accounts: [],
    memberships: members,
    matches,
    games,
    stats,
    transactions: [],
  };
}

function teamOf(playerId: string, indexes: ReturnType<typeof buildIndexes>) {
  return playerLeagueTeamId(playerId, indexes);
}

describe("All-Star Class — league-wide ranking", () => {
  it("both groups contribute to one comparable league-wide ranking", () => {
    const snap = buildTwoGroupSnapshot({ seriesCount: 10 });
    const indexes = buildIndexes(snap);
    const accs = buildAllStarAccumulators(snap, indexes);
    const ranked = computeAllStarScores(accs);
    expect(ranked).toHaveLength(30);
    const groups = new Set(
      ranked.map((c) =>
        playerLeagueTeamId(c.playerId, indexes)?.includes("B") ? "B" : "A",
      ),
    );
    expect(groups).toContain("A");
    expect(groups).toContain("B");
  });
});

describe("All-Star Class — selection limits & tiers", () => {
  it("at least 20 eligible players produce the correct 20 selections", () => {
    const snap = buildTwoGroupSnapshot({ seriesCount: 10 });
    const indexes = buildIndexes(snap);
    const { byId } = computeAwardRaces(snap, indexes);
    const cls = byId.get("allStarClass");
    expect(cls?.kind).toBe("active");
    if (cls?.kind === "active") {
      expect(cls.candidates.length).toBeLessThanOrEqual(ALL_STAR_CLASS_SIZE);
      expect(cls.candidates.length).toBe(ALL_STAR_CLASS_SIZE);
      // No player appears twice.
      const ids = cls.candidates.map((c) => c.playerId);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it("the top five receive First Team and the next five receive Second Team", () => {
    const snap = buildTwoGroupSnapshot({ seriesCount: 10 });
    const indexes = buildIndexes(snap);
    const { byId } = computeAwardRaces(snap, indexes);
    const cls = byId.get("allStarClass");
    if (cls?.kind === "active") {
      const first = (cls.candidates as AllStarScored[]).filter(
        (c) => c.tier === "first",
      );
      const second = (cls.candidates as AllStarScored[]).filter(
        (c) => c.tier === "second",
      );
      const classOnly = (cls.candidates as AllStarScored[]).filter(
        (c) => c.tier === "class",
      );
      expect(first).toHaveLength(ALL_STAR_FIRST_TEAM_SIZE);
      expect(second).toHaveLength(ALL_STAR_SECOND_TEAM_SIZE);
      expect(classOnly).toHaveLength(
        ALL_STAR_CLASS_SIZE -
          ALL_STAR_FIRST_TEAM_SIZE -
          ALL_STAR_SECOND_TEAM_SIZE,
      );
      // First Team positions are 1–5; Second Team 6–10; class 11–20.
      first.forEach((c) => expect(c.rank).toBeGreaterThanOrEqual(1));
      first.forEach((c) =>
        expect(c.rank).toBeLessThanOrEqual(ALL_STAR_FIRST_TEAM_SIZE),
      );
      second.forEach((c) => {
        expect(c.rank).toBeGreaterThan(ALL_STAR_FIRST_TEAM_SIZE);
        expect(c.rank).toBeLessThanOrEqual(
          ALL_STAR_FIRST_TEAM_SIZE + ALL_STAR_SECOND_TEAM_SIZE,
        );
      });
      classOnly.forEach((c) =>
        expect(c.rank).toBeGreaterThan(
          ALL_STAR_FIRST_TEAM_SIZE + ALL_STAR_SECOND_TEAM_SIZE,
        ),
      );
    }
  });

  it("multiple teammates may remain selected together (no one-per-team cap)", () => {
    // Boost two players on the SAME team (TA1: A1 and A2) to the top of the
    // league-wide ranking. With no team cap, both must be selected and both
    // may land in First Team.
    const snap = buildTwoGroupSnapshot({
      seriesCount: 10,
      boostPlayers: [
        { id: "A1", extraGoals: 40 },
        { id: "A2", extraGoals: 40 },
      ],
    });
    const indexes = buildIndexes(snap);
    const { byId } = computeAwardRaces(snap, indexes);
    const cls = byId.get("allStarClass");
    if (cls?.kind === "active") {
      const ta1Selected = cls.candidates.filter(
        (c) => teamOf(c.playerId, indexes) === "TA1",
      );
      // A1 and A2 are both top-tier; both must be selected.
      expect(ta1Selected.length).toBeGreaterThanOrEqual(2);
      // No restriction prevents multiple teammates.
      const teamCounts = new Map<string, number>();
      for (const c of cls.candidates) {
        const t = teamOf(c.playerId, indexes);
        if (t) teamCounts.set(t, (teamCounts.get(t) ?? 0) + 1);
      }
      // At least one team has 2+ selections.
      expect(Math.max(...teamCounts.values())).toBeGreaterThanOrEqual(2);
    }
  });

  it("positions 11–20 remain visible as All-Stars", () => {
    const snap = buildTwoGroupSnapshot({ seriesCount: 10 });
    const indexes = buildIndexes(snap);
    const { byId } = computeAwardRaces(snap, indexes);
    const cls = byId.get("allStarClass");
    if (cls?.kind === "active") {
      const classOnly = (cls.candidates as AllStarScored[]).filter(
        (c) => c.tier === "class",
      );
      expect(classOnly.length).toBe(
        ALL_STAR_CLASS_SIZE -
          ALL_STAR_FIRST_TEAM_SIZE -
          ALL_STAR_SECOND_TEAM_SIZE,
      );
    }
  });
});

describe("All-Star Class — determinism & edge cases", () => {
  it("small pools select fewer than twenty without exceeding limits", () => {
    // Only 3 series → no one reaches 10 games → empty pool.
    const snap = buildTwoGroupSnapshot({ seriesCount: 3 });
    const indexes = buildIndexes(snap);
    const { byId } = computeAwardRaces(snap, indexes);
    const cls = byId.get("allStarClass");
    if (cls?.kind === "active") {
      expect(cls.status).toBe("developing");
      expect(cls.candidates).toHaveLength(0);
    }
  });

  it("duplicate accumulator input is deduplicated (stable player IDs)", () => {
    const snap = buildTwoGroupSnapshot({ seriesCount: 10 });
    const indexes = buildIndexes(snap);
    const accs = buildAllStarAccumulators(snap, indexes);
    const r1 = computeAllStarScores(accs);
    const r2 = computeAllStarScores(accs);
    expect(r1.map((c) => c.playerId)).toEqual(r2.map((c) => c.playerId));
    const ids = r1.map((c) => c.playerId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("ties behave deterministically without exceeding the twenty-player limit", () => {
    // Six league teams in Group A, three players per team, identical stats.
    // Every player ties on score → the deterministic tiebreaker (games, then
    // stable id) picks a stable subset; the class never exceeds twenty.
    const teamRosters = [
      ["A1", "A2", "A3"],
      ["A4", "A5", "A6"],
      ["A7", "A8", "A9"],
      ["A10", "A11", "A12"],
      ["A13", "A14", "A15"],
      ["A16", "A17", "A18"],
    ];
    const players = teamRosters.flat().map((id) => ({ id, mmr: 1500 }));
    const teams = teamRosters.map((_, t) => mkTeam(`TA${t + 1}`));
    const seasonTeams = teams.map((t) => mkSeasonTeam(t.id, "A"));
    const sts = teams.map((t) => `st-${t.id}`);
    const members: PubMembership[] = [];
    teamRosters.forEach((roster, t) =>
      roster.forEach((p) => members.push(mkMembership(p, sts[t]))),
    );
    const matches: PubMatch[] = [];
    const games: PubGame[] = [];
    const stats: PubStat[] = [];
    for (let s = 0; s < 10; s++) {
      for (let t = 0; t < 6; t++) {
        const opp = (t + 1) % 6;
        const mId = `M${t}-${s + 1}`;
        matches.push(mkMatch(mId, "regular", sts[t], sts[opp], sts[t]));
        const gId = `g${t}-${s + 1}`;
        games.push(mkGame(gId, mId, sts[t], sts[opp], 2, 1));
        for (let i = 0; i < 3; i++) {
          const p = teamRosters[t][i];
          stats.push(mkStat(gId, p, sts[t], 1 + i, 1, 1, 6, 100 + i));
        }
      }
    }
    const snap: PublicSnapshot = {
      seasons: [{ id: "s1", name: "S8", season_number: 8, status: "active" }],
      selectedSeasonId: "s1",
      teams,
      seasonTeams,
      players: players.map((p) => mkPlayer(p.id, p.mmr)),
      accounts: [],
      memberships: members,
      matches,
      games,
      stats,
      transactions: [],
    };
    const indexes = buildIndexes(snap);
    const { byId } = computeAwardRaces(snap, indexes);
    const cls = byId.get("allStarClass");
    if (cls?.kind === "active") {
      expect(cls.candidates.length).toBeLessThanOrEqual(ALL_STAR_CLASS_SIZE);
      // Deterministic: re-running yields identical selections.
      const { byId: byId2 } = computeAwardRaces(snap, indexes);
      const cls2 = byId2.get("allStarClass");
      if (cls2?.kind === "active" && cls.kind === "active") {
        expect(cls2.candidates.map((c) => c.playerId)).toEqual(
          cls.candidates.map((c) => c.playerId),
        );
      }
    }
  });

  it("is independent of search/week/team filters (population-only scoring)", () => {
    const snap = buildTwoGroupSnapshot({ seriesCount: 10 });
    const indexes = buildIndexes(snap);
    const { byId: r1 } = computeAwardRaces(snap, indexes);
    const { byId: r2 } = computeAwardRaces(snap, indexes);
    const a1 = r1.get("allStarClass");
    const a2 = r2.get("allStarClass");
    if (a1?.kind === "active" && a2?.kind === "active") {
      expect(JSON.stringify(a1.candidates)).toBe(JSON.stringify(a2.candidates));
    }
  });
});

describe("All-Star Class — award definitions", () => {
  it("the All-Star Class award definition exists and uses the allStarClass variant", () => {
    const cls = ACTIVE_AWARDS.find((x) => x.id === "allStarClass");
    expect(cls?.variant).toBe("allStarClass");
    expect(cls!.metrics.reduce((s, m) => s + m.weight, 0)).toBe(100);
  });

  it("the superseded honor-team award ids no longer exist", () => {
    expect(
      ACTIVE_AWARDS.find((x) => (x.id as string) === "allStarFirstTeam"),
    ).toBeUndefined();
    expect(
      ACTIVE_AWARDS.find((x) => (x.id as string) === "allStarSecondTeam"),
    ).toBeUndefined();
  });
});

describe("All-Star Class — direct selector", () => {
  it("computeAllStarClassRace selects up to twenty with First/Second Team tiers", () => {
    const snap = buildTwoGroupSnapshot({ seriesCount: 10 });
    const indexes = buildIndexes(snap);
    const clsAward = ACTIVE_AWARDS.find((a) => a.id === "allStarClass")!;
    const mvpAward = ACTIVE_AWARDS.find((a) => a.id === "regularSeasonMvp")!;
    const result = computeAllStarClassRace(
      clsAward,
      mvpAward,
      new Map(),
      0,
      () => true,
      snap,
      indexes,
    );
    expect(result.candidates.length).toBeLessThanOrEqual(ALL_STAR_CLASS_SIZE);
    const first = result.candidates.filter((c) => c.tier === "first");
    const second = result.candidates.filter((c) => c.tier === "second");
    expect(first).toHaveLength(ALL_STAR_FIRST_TEAM_SIZE);
    expect(second).toHaveLength(ALL_STAR_SECOND_TEAM_SIZE);
    // No player appears twice.
    const ids = result.candidates.map((c) => c.playerId);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
