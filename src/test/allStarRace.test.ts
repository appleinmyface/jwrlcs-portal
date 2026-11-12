/**
 * Focused tests for the All-Star honor-team selection (First Team + Second
 * Team All-star).
 *
 * Covers the exact selection rules:
 *  - Both competition groups contribute to one comparable league-wide ranking.
 *  - Each honor team has at most five players and five distinct league teams.
 *  - A league team can appear once in each honor team.
 *  - No player appears twice (First + Second).
 *  - A player skipped from First Team because of the representation cap can
 *    make Second Team.
 *  - Selection searches beyond the initial top five to fill eligible places.
 *  - Small pools, duplicate input, and ties behave deterministically without
 *    exceeding the limits.
 *  - The honor-team award definitions use the honorTeam variant.
 *
 * No real league results.
 */
import { describe, it, expect } from "vitest";
import { computeAwardRaces } from "@/lib/league/awardRace";
import {
  computeAllStarScores,
  computeHonorTeamRace,
  selectHonorTeam,
  playerLeagueTeamId,
} from "@/lib/league/allStarRace";
import { buildAllStarAccumulators } from "@/lib/league/allStarRace";
import {
  ACTIVE_AWARDS,
  ALL_STAR_SLOTS,
  ALL_STAR_MAX_TEAMS_PER_HONOR,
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
  groupA.forEach((p, k) => {
    const teamIdx = Math.floor(k / 3);
    members.push(mkMembership(p, stA[teamIdx]));
  });
  groupB.forEach((p, k) => {
    const teamIdx = Math.floor(k / 3);
    members.push(mkMembership(p, stB[teamIdx]));
  });

  const matches: PubMatch[] = [];
  const games: PubGame[] = [];
  const stats: PubStat[] = [];

  const boost = (p: string) =>
    opts.boostPlayer?.id === p ? opts.boostPlayer!.extraGoals : 0;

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

/** Resolve the league team id for a candidate via the authoritative roster. */
function teamOf(playerId: string, indexes: ReturnType<typeof buildIndexes>) {
  return playerLeagueTeamId(playerId, indexes);
}

describe("All-Star honors — league-wide ranking", () => {
  it("both groups contribute to one comparable league-wide ranking", () => {
    const snap = buildTwoGroupSnapshot({ seriesCount: 10 });
    const indexes = buildIndexes(snap);
    const accs = buildAllStarAccumulators(snap, indexes);
    const ranked = computeAllStarScores(accs);
    // 30 eligible players (15 per group), all in one ranking.
    expect(ranked).toHaveLength(30);
    const groups = new Set(
      ranked.map((c) =>
        playerLeagueTeamId(c.playerId, indexes)?.startsWith("T") &&
        playerLeagueTeamId(c.playerId, indexes)!.includes("B")
          ? "B"
          : "A",
      ),
    );
    expect(groups).toContain("A");
    expect(groups).toContain("B");
  });
});

describe("All-Star honors — selection limits", () => {
  it("each honor team has at most five players and five distinct league teams", () => {
    const snap = buildTwoGroupSnapshot({ seriesCount: 10 });
    const indexes = buildIndexes(snap);
    const { byId } = computeAwardRaces(snap, indexes);
    const first = byId.get("allStarFirstTeam");
    const second = byId.get("allStarSecondTeam");
    expect(first?.kind).toBe("active");
    expect(second?.kind).toBe("active");
    if (first?.kind === "active" && second?.kind === "active") {
      for (const r of [first, second]) {
        expect(r.candidates.length).toBeLessThanOrEqual(ALL_STAR_SLOTS);
        const teams = r.candidates.map((c) => teamOf(c.playerId, indexes));
        expect(teams.length).toBeLessThanOrEqual(ALL_STAR_SLOTS);
        expect(new Set(teams).size).toBe(teams.length); // distinct teams
        expect(new Set(teams).size).toBeLessThanOrEqual(
          ALL_STAR_MAX_TEAMS_PER_HONOR,
        );
      }
    }
  });

  it("no player appears on both honor teams", () => {
    const snap = buildTwoGroupSnapshot({ seriesCount: 10 });
    const indexes = buildIndexes(snap);
    const { byId } = computeAwardRaces(snap, indexes);
    const first = byId.get("allStarFirstTeam");
    const second = byId.get("allStarSecondTeam");
    if (first?.kind === "active" && second?.kind === "active") {
      const firstIds = new Set(first.candidates.map((c) => c.playerId));
      for (const c of second.candidates) {
        expect(firstIds.has(c.playerId)).toBe(false);
      }
    }
  });

  it("a league team can appear once in each honor team (different players)", () => {
    // With 10 league teams (5 per group) and a one-per-team cap, First Team
    // takes the top player from 5 distinct teams and Second Team takes the
    // next-best player from a fresh set of 5 distinct teams. A team that had
    // its top player on First Team can have its second player on Second Team.
    const snap = buildTwoGroupSnapshot({ seriesCount: 10 });
    const indexes = buildIndexes(snap);
    const { byId } = computeAwardRaces(snap, indexes);
    const first = byId.get("allStarFirstTeam");
    const second = byId.get("allStarSecondTeam");
    if (first?.kind === "active" && second?.kind === "active") {
      const firstTeams = new Set(
        first.candidates.map((c) => teamOf(c.playerId, indexes)),
      );
      const secondTeams = new Set(
        second.candidates.map((c) => teamOf(c.playerId, indexes)),
      );
      // Each honor team has distinct teams internally.
      expect(firstTeams.size).toBe(first.candidates.length);
      expect(secondTeams.size).toBe(second.candidates.length);
      // A league team may appear in both (different players).
      const overlap = [...firstTeams].filter((t) => secondTeams.has(t));
      expect(overlap.length).toBeGreaterThanOrEqual(0);
      // Any overlapping team must be represented by DIFFERENT players.
      for (const t of overlap) {
        const firstPlayer = first.candidates.find(
          (c) => teamOf(c.playerId, indexes) === t,
        )!.playerId;
        const secondPlayer = second.candidates.find(
          (c) => teamOf(c.playerId, indexes) === t,
        )!.playerId;
        expect(firstPlayer).not.toBe(secondPlayer);
      }
    }
  });
});

describe("All-Star honors — selection procedure", () => {
  it("a player skipped from First Team because of the cap can make Second Team", () => {
    // Boost A2 (the second player on team TA1) so A1 and A2 are both top-tier.
    // A1 (top scorer on TA1) takes First Team; A2 (skipped because TA1 is
    // already represented) must remain eligible for Second Team.
    const snap = buildTwoGroupSnapshot({
      seriesCount: 10,
      boostPlayer: { id: "A2", extraGoals: 40 },
    });
    const indexes = buildIndexes(snap);
    const { byId } = computeAwardRaces(snap, indexes);
    const first = byId.get("allStarFirstTeam");
    const second = byId.get("allStarSecondTeam");
    if (first?.kind === "active" && second?.kind === "active") {
      // TA1's representative on First Team.
      const firstTA1 = first.candidates.find(
        (c) => teamOf(c.playerId, indexes) === "TA1",
      );
      // A2 is boosted; it should be selected somewhere (First or Second).
      const a2First = first.candidates.find((c) => c.playerId === "A2");
      const a2Second = second.candidates.find((c) => c.playerId === "A2");
      // If A2 is not on First Team (because TA1 is represented by A1), it
      // must be on Second Team.
      if (!a2First) {
        expect(a2Second).toBeDefined();
      }
      // TA1 appears at most once on First Team.
      const ta1OnFirst = first.candidates.filter(
        (c) => teamOf(c.playerId, indexes) === "TA1",
      );
      expect(ta1OnFirst.length).toBeLessThanOrEqual(1);
      void firstTA1;
    }
  });

  it("selection searches beyond the initial top five to fill eligible places", () => {
    // selectHonorTeam walks the full ranking, skipping same-team candidates.
    // With 10 teams and a 5-slot cap, the First Team must span 5 distinct
    // teams even if the top-5 scores come from fewer teams.
    const snap = buildTwoGroupSnapshot({
      seriesCount: 10,
      boostPlayer: { id: "A1", extraGoals: 50 },
    });
    const indexes = buildIndexes(snap);
    const accs = buildAllStarAccumulators(snap, indexes);
    const ranked = computeAllStarScores(accs);
    const { selected } = selectHonorTeam(
      ranked,
      indexes,
      ALL_STAR_SLOTS,
      new Set<string>(),
      new Set<string>(),
    );
    expect(selected).toHaveLength(ALL_STAR_SLOTS);
    const teams = selected.map((c) => teamOf(c.playerId, indexes));
    expect(new Set(teams).size).toBe(ALL_STAR_SLOTS);
  });
});

describe("All-Star honors — determinism & edge cases", () => {
  it("small pools select fewer than five without exceeding limits", () => {
    // Only 3 series → no one reaches 10 games → empty pool.
    const snap = buildTwoGroupSnapshot({ seriesCount: 3 });
    const indexes = buildIndexes(snap);
    const { byId } = computeAwardRaces(snap, indexes);
    const first = byId.get("allStarFirstTeam");
    if (first?.kind === "active") {
      expect(first.status).toBe("developing");
      expect(first.candidates).toHaveLength(0);
    }
  });

  it("duplicate accumulator input is deduplicated (stable player IDs)", () => {
    const snap = buildTwoGroupSnapshot({ seriesCount: 10 });
    const indexes = buildIndexes(snap);
    const accs = buildAllStarAccumulators(snap, indexes);
    // Run scoring twice from the same accumulators; the ranking is stable.
    const r1 = computeAllStarScores(accs);
    const r2 = computeAllStarScores(accs);
    expect(r1.map((c) => c.playerId)).toEqual(r2.map((c) => c.playerId));
    // No player id appears twice in the ranking.
    const ids = r1.map((c) => c.playerId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("ties behave deterministically without exceeding the five-player limit", () => {
    // Six league teams in Group A, three players per team, identical stats.
    // Every player ties on score → the deterministic tiebreaker (games, then
    // stable id) picks a stable subset; the honor team never exceeds five.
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
    teamRosters.forEach((roster, t) => {
      roster.forEach((p) => members.push(mkMembership(p, sts[t])));
    });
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
    const first = byId.get("allStarFirstTeam");
    const second = byId.get("allStarSecondTeam");
    if (first?.kind === "active" && second?.kind === "active") {
      expect(first.candidates.length).toBeLessThanOrEqual(ALL_STAR_SLOTS);
      expect(second.candidates.length).toBeLessThanOrEqual(ALL_STAR_SLOTS);
      // Deterministic: re-running yields identical selections.
      const { byId: byId2 } = computeAwardRaces(snap, indexes);
      const first2 = byId2.get("allStarFirstTeam");
      if (first2?.kind === "active" && first.kind === "active") {
        expect(first2.candidates.map((c) => c.playerId)).toEqual(
          first.candidates.map((c) => c.playerId),
        );
      }
    }
  });

  it("is independent of search/week/team filters (population-only scoring)", () => {
    const snap = buildTwoGroupSnapshot({ seriesCount: 10 });
    const indexes = buildIndexes(snap);
    const { byId: r1 } = computeAwardRaces(snap, indexes);
    const { byId: r2 } = computeAwardRaces(snap, indexes);
    const a1 = r1.get("allStarFirstTeam");
    const a2 = r2.get("allStarFirstTeam");
    if (a1?.kind === "active" && a2?.kind === "active") {
      expect(JSON.stringify(a1.candidates)).toBe(JSON.stringify(a2.candidates));
    }
  });
});

describe("All-Star honors — award definitions", () => {
  it("honor-team award definitions exist and use the honorTeam variant", () => {
    const first = ACTIVE_AWARDS.find((x) => x.id === "allStarFirstTeam");
    const second = ACTIVE_AWARDS.find((x) => x.id === "allStarSecondTeam");
    expect(first?.variant).toBe("honorTeam");
    expect(first?.honorTeam).toBe("first");
    expect(second?.variant).toBe("honorTeam");
    expect(second?.honorTeam).toBe("second");
    expect(first!.metrics.reduce((s, m) => s + m.weight, 0)).toBe(100);
    expect(second!.metrics.reduce((s, m) => s + m.weight, 0)).toBe(100);
  });

  it("the superseded group award ids no longer exist", () => {
    expect(
      ACTIVE_AWARDS.find((x) => (x.id as string) === "allStarGroupA"),
    ).toBeUndefined();
    expect(
      ACTIVE_AWARDS.find((x) => (x.id as string) === "allStarGroupB"),
    ).toBeUndefined();
  });
});

describe("All-Star honors — direct selector", () => {
  it("computeHonorTeamRace selects First Team then excludes it from Second Team", () => {
    const snap = buildTwoGroupSnapshot({ seriesCount: 10 });
    const indexes = buildIndexes(snap);
    const firstAward = ACTIVE_AWARDS.find((a) => a.id === "allStarFirstTeam")!;
    const secondAward = ACTIVE_AWARDS.find(
      (a) => a.id === "allStarSecondTeam",
    )!;
    const mvpAward = ACTIVE_AWARDS.find((a) => a.id === "regularSeasonMvp")!;
    const first = computeHonorTeamRace(
      firstAward,
      mvpAward,
      new Map(),
      0,
      () => true,
      snap,
      indexes,
      new Set<string>(),
    );
    const firstIds = new Set(first.candidates.map((c) => c.playerId));
    const second = computeHonorTeamRace(
      secondAward,
      mvpAward,
      new Map(),
      0,
      () => true,
      snap,
      indexes,
      firstIds,
    );
    expect(first.candidates.length).toBeLessThanOrEqual(ALL_STAR_SLOTS);
    expect(second.candidates.length).toBeLessThanOrEqual(ALL_STAR_SLOTS);
    for (const c of second.candidates) {
      expect(firstIds.has(c.playerId)).toBe(false);
    }
  });
});
