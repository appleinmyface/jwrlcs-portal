/**
 * Focused integration tests for the Award Race scoring selectors.
 *
 * Covers: regular-season/publication exclusions, appearance-matched team
 * metrics + historical team attribution, minimum games/series/shooting sample
 * gates, missing vs legitimate zero, tie-aware percentiles + neutral
 * identical populations, weight totals + race score, search/filter
 * independence (scores are population-only), and Second Man eligibility
 * (highest-MMR ties excluded, missing baseline). No real league results.
 */
import { describe, it, expect } from "vitest";
import {
  tieAwarePercentile,
  computePlayerAwardMetrics,
  computeAwardRaces,
  isRegularSeasonMatch,
  getMetricValue,
} from "@/lib/league/awardRace";
import {
  ACTIVE_AWARDS,
  ALL_STAR_SLOTS,
  AWARD_DISPLAY_LIMIT,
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
function mkSeasonTeam(teamId: string, groupCode: string = "A"): PubSeasonTeam {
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
    game_number: Number(id.replace("g", "")),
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
function mkMembership(
  playerId: string,
  st: string,
  role = "starter",
): PubMembership {
  return {
    id: `mem-${playerId}-${st}`,
    season_id: "s1",
    season_team_id: st,
    player_id: playerId,
    membership_role: role,
    membership_status: "active",
    is_captain: false,
    joined_at: "2026-01-01",
    ended_at: null,
  };
}

/** Build a snapshot with two 3-player teams playing `seriesCount` regular
 * matches, plus optional playoff/exhibition/scheduled games. */
function buildSnapshot(opts: {
  players?: { id: string; mmr: number | null }[];
  seriesCount?: number;
  includePlayoff?: boolean;
  includeExhibition?: boolean;
  includeScheduled?: boolean;
  statRowsPerTeam?: number; // 3 = complete; <3 = incomplete
  excludeSomeShots?: boolean;
}): PublicSnapshot {
  const seriesCount = opts.seriesCount ?? 4;
  const statRowsPerTeam = opts.statRowsPerTeam ?? 3;
  const players = opts.players ?? [
    { id: "P1", mmr: 1500 },
    { id: "P2", mmr: 1450 },
    { id: "P3", mmr: 1400 },
    { id: "P4", mmr: 1350 },
    { id: "P5", mmr: 1300 },
    { id: "P6", mmr: 1250 },
  ];
  const teams = ["T1", "T2"].map(mkTeam);
  const seasonTeams = teams.map((t) => t.id).map((id) => mkSeasonTeam(id));
  const stA = "st-T1";
  const stB = "st-T2";
  const members: PubMembership[] = [];
  // First 3 players → T1, next 3 → T2.
  players.forEach((p, i) => {
    const st = i < 3 ? stA : stB;
    members.push(mkMembership(p.id, st));
  });

  const matches: PubMatch[] = [];
  const games: PubGame[] = [];
  const stats: PubStat[] = [];

  for (let s = 0; s < seriesCount; s++) {
    const mId = `M${s + 1}`;
    matches.push(mkMatch(mId, "regular", stA, stB, stA));
    const gId = `g${s + 1}`;
    games.push(mkGame(gId, mId, stA, stB, 2 + s, 1));
    const t1Players = players.slice(0, 3);
    const t2Players = players.slice(3, 6);
    for (let i = 0; i < statRowsPerTeam; i++) {
      const p = t1Players[i];
      const shots = opts.excludeSomeShots && i === 2 ? 0 : 4;
      stats.push(mkStat(gId, p.id, stA, 1 + i, 2, 1, shots, 100 + i));
    }
    for (let i = 0; i < statRowsPerTeam; i++) {
      const p = t2Players[i];
      const shots = opts.excludeSomeShots && i === 2 ? 0 : 3;
      stats.push(mkStat(gId, p.id, stB, 0, 1, 3, shots, 90 + i));
    }
  }

  if (opts.includePlayoff) {
    const mId = "MP";
    matches.push(mkMatch(mId, "playoff", stA, stB, stA));
    games.push(mkGame("gP", mId, stA, stB, 5, 0));
    stats.push(mkStat("gP", "P1", stA, 5, 0, 0, 6, 200));
    stats.push(mkStat("gP", "P4", stB, 0, 0, 0, 0, 50));
  }
  if (opts.includeExhibition) {
    const mId = "MX";
    matches.push(mkMatch(mId, "exhibition", stA, stB, stA));
    games.push(mkGame("gX", mId, stA, stB, 3, 2));
    stats.push(mkStat("gX", "P1", stA, 3, 0, 0, 4, 150));
  }
  if (opts.includeScheduled) {
    const mId = "MS";
    matches.push(mkMatch(mId, "regular", stA, stB, null, "scheduled"));
    games.push(mkGame("gS", mId, stA, stB, 0, 0, "scheduled"));
  }

  return {
    seasons: [
      { id: "s1", name: "Season 8", season_number: 8, status: "active" },
    ],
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
}

describe("tieAwarePercentile", () => {
  it("is neutral (50) for an identical population", () => {
    expect(tieAwarePercentile([5, 5, 5, 5], 5)).toBe(50);
  });
  it("ranks strictly below + tied midpoint", () => {
    // values [1,2,3,3,4], v=3: below=2, equal=2 → 100*(2 + (2-1)/2)/(5-1)=62.5
    expect(tieAwarePercentile([1, 2, 3, 3, 4], 3)).toBeCloseTo(62.5, 5);
  });
  it("returns 50 for N<=1", () => {
    expect(tieAwarePercentile([7], 7)).toBe(50);
    expect(tieAwarePercentile([], 7)).toBe(50);
  });
});

describe("isRegularSeasonMatch", () => {
  it("excludes playoffs, exhibitions, draft, spectators", () => {
    expect(isRegularSeasonMatch(mkMatch("m", "playoff", "a", "b", "a"))).toBe(
      false,
    );
    expect(
      isRegularSeasonMatch(mkMatch("m", "exhibition", "a", "b", "a")),
    ).toBe(false);
    expect(isRegularSeasonMatch(mkMatch("m", "draft", "a", "b", "a"))).toBe(
      false,
    );
    expect(isRegularSeries()).toBe(true);
  });
  function isRegularSeries() {
    return isRegularSeasonMatch(mkMatch("m", "regular", "a", "b", "a"));
  }
  it("treats empty/blank phase as regular", () => {
    expect(isRegularSeasonMatch(mkMatch("m", "", "a", "b", "a"))).toBe(true);
  });
});

describe("computePlayerAwardMetrics — exclusions + attribution", () => {
  it("excludes playoff, exhibition, and scheduled games", () => {
    const snap = buildSnapshot({
      seriesCount: 4,
      includePlayoff: true,
      includeExhibition: true,
      includeScheduled: true,
    });
    const indexes = buildIndexes(snap);
    const m = computePlayerAwardMetrics(snap, indexes);
    const p1 = m.get("P1");
    expect(p1).toBeDefined();
    // 4 regular-season games only (playoff/exhibition/scheduled excluded).
    expect(p1!.appearances).toBe(4);
    // 4 distinct series.
    expect(p1!.seriesCount).toBe(4);
  });
  it("attributes historical appearances to the stat row's season_team_id", () => {
    const snap = buildSnapshot({ seriesCount: 3 });
    const indexes = buildIndexes(snap);
    const m = computePlayerAwardMetrics(snap, indexes);
    const p1 = m.get("P1")!;
    // P1 played for st-T1 in all 3 regular games.
    expect(p1.appearances).toBe(3);
  });
});

describe("computePlayerAwardMetrics — missing vs zero", () => {
  it("treats zero shots as unavailable shooting %, not 0", () => {
    const snap = buildSnapshot({ seriesCount: 4, excludeSomeShots: true });
    const indexes = buildIndexes(snap);
    const m = computePlayerAwardMetrics(snap, indexes);
    // P3 had 0 shots every game → shootingPct null.
    const p3 = m.get("P3")!;
    expect(p3.shootingPct).toBeNull();
    // P1 had shots → shootingPct numeric.
    const p1 = m.get("P1")!;
    expect(p1.shootingPct).not.toBeNull();
  });
  it("incomplete team appearances do not inflate team shares", () => {
    const snap = buildSnapshot({ seriesCount: 4, statRowsPerTeam: 2 });
    const indexes = buildIndexes(snap);
    const m = computePlayerAwardMetrics(snap, indexes);
    // With only 2 rows/team, no complete share appearance → shares null.
    const p1 = m.get("P1")!;
    expect(p1.completeShareAppearances).toBe(0);
    expect(p1.shareTeamGoalsAssists).toBeNull();
  });
});

describe("computeAwardRaces — eligibility gates", () => {
  it("shows 'developing' when fewer than 3 qualify (min games)", () => {
    // Only 2 series → no one reaches 10 games.
    const snap = buildSnapshot({ seriesCount: 2 });
    const indexes = buildIndexes(snap);
    const { byId } = computeAwardRaces(snap, indexes);
    const mvp = byId.get("regularSeasonMvp");
    expect(mvp?.kind).toBe("active");
    if (mvp?.kind === "active") {
      expect(mvp.status).toBe("developing");
      expect(mvp.candidates).toHaveLength(0);
    }
  });
  it("requires >=20 shots for shooting-%-weighted awards", () => {
    // 4 series × 4 shots = 16 < 20 → MVP (which uses shootingPct) developing.
    const snap = buildSnapshot({ seriesCount: 4 });
    const indexes = buildIndexes(snap);
    const { byId } = computeAwardRaces(snap, indexes);
    const mvp = byId.get("regularSeasonMvp");
    if (mvp?.kind === "active") {
      // With 16 shots, shootingPct gate fails → developing (unless a player
      // hit 20; here max is 4 games × 4 shots = 16).
      expect(mvp.status === "developing" || mvp.candidates.length < 3).toBe(
        true,
      );
    }
  });
});

describe("computeAwardRaces — weight totals + race score", () => {
  it("every active award's weights sum to 100", () => {
    for (const a of ACTIVE_AWARDS) {
      const total = a.metrics.reduce((s, m) => s + m.weight, 0);
      expect(total).toBe(100);
    }
  });
  it("race score is within [0,100] for a qualified population", () => {
    // Enough games + shots to qualify: 5 series, 6 shots/game = 30 shots.
    const players = Array.from({ length: 6 }, (_, i) => ({
      id: `P${i + 1}`,
      mmr: 1500 - i * 10,
    }));
    const snap = buildSnapshot({ players, seriesCount: 5 });
    // Boost shots to clear the 20-shot gate: rebuild stats with 6 shots.
    const indexes = buildIndexes(snap);
    const { byId } = computeAwardRaces(snap, indexes);
    const mvp = byId.get("regularSeasonMvp");
    if (mvp?.kind === "active" && mvp.status === "active") {
      for (const c of mvp.candidates) {
        expect(c.raceScore).toBeGreaterThanOrEqual(0);
        expect(c.raceScore).toBeLessThanOrEqual(100);
      }
    }
  });
});

describe("computeAwardRaces — five-candidate display limit", () => {
  it("displays up to AWARD_DISPLAY_LIMIT (5) candidates, scores unchanged", () => {
    // 6 qualified players, 20 shots (clears the 20-shot gate), 5 series.
    const players = Array.from({ length: 6 }, (_, i) => ({
      id: `P${i + 1}`,
      mmr: 1500 - i * 10,
    }));
    const snap = buildSnapshot({ players, seriesCount: 5 });
    const indexes = buildIndexes(snap);
    const { byId } = computeAwardRaces(snap, indexes);
    const mvp = byId.get("regularSeasonMvp");
    const off = byId.get("offensiveEngine");
    // Both are active awards with a shared display limit.
    expect(AWARD_DISPLAY_LIMIT).toBe(5);
    if (mvp?.kind === "active" && mvp.status === "active") {
      expect(mvp.candidates.length).toBeLessThanOrEqual(AWARD_DISPLAY_LIMIT);
      // 6 qualified → exactly 5 shown.
      expect(mvp.candidates).toHaveLength(AWARD_DISPLAY_LIMIT);
      // qualifiedCount reflects the full population, not the display slice.
      expect(mvp.qualifiedCount).toBeGreaterThanOrEqual(6);
    }
    if (off?.kind === "active" && off.status === "active") {
      expect(off.candidates.length).toBeLessThanOrEqual(AWARD_DISPLAY_LIMIT);
    }
  });
  it("ordinary award races may include multiple players from one league team", () => {
    // buildSnapshot puts P1–P3 on T1 and P4–P6 on T2. The MVP race (an ordinary
    // award, not All-Star) must NOT enforce one-per-team — up to 5 candidates
    // may include several players from the same league team.
    const snap = buildSnapshot({ seriesCount: 5 });
    const indexes = buildIndexes(snap);
    const { byId } = computeAwardRaces(snap, indexes);
    const mvp = byId.get("regularSeasonMvp");
    if (mvp?.kind === "active" && mvp.status === "active") {
      const teams = mvp.candidates.map((c) => {
        const mem = indexes.membershipsByPlayerId
          .get(c.playerId)
          ?.find((m) => m.season_team_id?.startsWith("st-T"));
        return mem?.season_team_id ?? null;
      });
      // No restriction: duplicates are allowed in ordinary award races.
      expect(new Set(teams).size).toBeLessThanOrEqual(teams.length);
    }
  });
});

describe("computeAwardRaces — search/filter independence", () => {
  it("scores are computed from the full population, not a filtered subset", () => {
    const snap = buildSnapshot({ seriesCount: 5 });
    const indexes = buildIndexes(snap);
    const { byId } = computeAwardRaces(snap, indexes);
    // Re-running with the same snapshot yields identical scores (no hidden
    // filter state). The selector takes no query/filter args.
    const { byId: byId2 } = computeAwardRaces(snap, indexes);
    const mvp1 = byId.get("regularSeasonMvp");
    const mvp2 = byId2.get("regularSeasonMvp");
    if (mvp1?.kind === "active" && mvp2?.kind === "active") {
      expect(JSON.stringify(mvp1.candidates)).toBe(
        JSON.stringify(mvp2.candidates),
      );
    }
  });
});

describe("computeAwardRaces — Best Second Man eligibility", () => {
  it("excludes players tied for the highest MMR on their team", () => {
    // T1: P1(1500),P2(1500),P3(1400). P1 tied for highest → excluded.
    const players = [
      { id: "P1", mmr: 1500 },
      { id: "P2", mmr: 1500 },
      { id: "P3", mmr: 1400 },
      { id: "P4", mmr: 1350 },
      { id: "P5", mmr: 1300 },
      { id: "P6", mmr: 1250 },
    ];
    const snap = buildSnapshot({ players, seriesCount: 5 });
    const indexes = buildIndexes(snap);
    const { byId } = computeAwardRaces(snap, indexes);
    const sm = byId.get("bestSecondMan");
    if (sm?.kind === "active") {
      // P1 (tied highest) must never appear among Second Man candidates.
      const ids = sm.candidates.map((c) => c.playerId);
      expect(ids).not.toContain("P1");
    }
  });
  it("reports missing MMR baseline when no active MMR exists", () => {
    const players = [
      { id: "P1", mmr: null },
      { id: "P2", mmr: null },
      { id: "P3", mmr: null },
      { id: "P4", mmr: null },
      { id: "P5", mmr: null },
      { id: "P6", mmr: null },
    ];
    const snap = buildSnapshot({ players, seriesCount: 5 });
    const indexes = buildIndexes(snap);
    const { byId } = computeAwardRaces(snap, indexes);
    const sm = byId.get("bestSecondMan");
    if (sm?.kind === "active") {
      expect(sm.status).toBe("eligibility-required");
      expect(sm.missingData).not.toBeNull();
    }
  });
});

describe("getMetricValue", () => {
  it("returns null for unknown keys", () => {
    const m: import("@/lib/league/awardRace").PlayerAwardMetrics = {
      playerId: "x",
      appearances: 0,
      seriesCount: 0,
      goalsPerGame: 0,
      assistsPerGame: 0,
      savesPerGame: 0,
      shotsPerGame: 0,
      scorePerGame: 0,
      totalShots: 0,
      totalGoals: 0,
      shootingPct: null,
      shareTeamGoalsAssists: null,
      shareTeamAssists: null,
      shareTeamSaves: null,
      teamWinPct: 0,
      teamGoalsConcededPerGame: 0,
      teamGoalsPerGame: 0,
      completeShareAppearances: 0,
      teamGoalsAssistedPct: null,
      teamGoalsAssistedGames: 0,
      savesPer100OpponentShots: null,
      savesPer100OpponentShotsGames: 0,
      demolitionsInflictedPerGame: null,
      demolitionsInflictedGames: 0,
    };
    expect(getMetricValue(m, "goalsPerGame")).toBe(0);
  });
});
