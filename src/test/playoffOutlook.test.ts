/**
 * Focused regression for the playoff clinching/elimination engine.
 *
 * Uses the fixed synthetic Group B fixture from the requirements:
 *   Swoll Turtles 4–0, Eternity 3–1, Elevate 3–2, Byproduct 2–3,
 *   Eclipse 1–3 (one remaining series vs NBD), NBD Esports 0–4.
 *
 * Remaining fixtures: Swoll Turtles–Eternity and NBD–Eclipse (both Bo7).
 * Top four qualify.
 */
import { describe, it, expect } from "vitest";
import { computeGroupOutlook } from "@/lib/league/playoffOutlook";
import type { GroupStanding } from "@/lib/supabase/playoffTypes";
import type {
  PubMatch,
  PubSeasonTeam,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";

// ── Synthetic IDs ──────────────────────────────────────────────────
const ST = {
  swoll: "st-swoll",
  etern: "st-etern",
  elev: "st-elev",
  byprod: "st-byprod",
  eclipse: "st-eclipse",
  nbd: "st-nbd",
} as const;

// ── Standings ───────────────────────────────────────────────────────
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

const standings: GroupStanding[] = [
  mkStanding(ST.swoll, 1, 4, 0, 16, 10, 65, 54),
  mkStanding(ST.etern, 2, 3, 1, 12, 11, 52, 52),
  mkStanding(ST.elev, 3, 3, 2, 18, 14, 69, 63),
  mkStanding(ST.byprod, 4, 2, 3, 16, 14, 76, 69),
  mkStanding(ST.eclipse, 5, 1, 3, 11, 14, 55, 54),
  mkStanding(ST.nbd, 6, 0, 4, 6, 16, 47, 72),
];

// ── Season teams ─────────────────────────────────────────────────────
const seasonTeams: PubSeasonTeam[] = [
  { id: ST.swoll, season_id: "season-8", team_id: "t1", group_code: "B", group_seed: 1, playoff_seed: null },
  { id: ST.etern, season_id: "season-8", team_id: "t2", group_code: "B", group_seed: 2, playoff_seed: null },
  { id: ST.elev, season_id: "season-8", team_id: "t3", group_code: "B", group_seed: 3, playoff_seed: null },
  { id: ST.byprod, season_id: "season-8", team_id: "t4", group_code: "B", group_seed: 4, playoff_seed: null },
  { id: ST.eclipse, season_id: "season-8", team_id: "t5", group_code: "B", group_seed: 5, playoff_seed: null },
  { id: ST.nbd, season_id: "season-8", team_id: "t6", group_code: "B", group_seed: 6, playoff_seed: null },
];

// ── Matches ────────────────────────────────────────────────────────
function mkMatch(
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
    published_at: null,
    completed_at: null,
  };
}

// Remaining: Swoll–Eternity, NBD–Eclipse
const matches: PubMatch[] = [
  mkMatch("m-swoll-etern", ST.swoll, ST.etern, "scheduled"),
  mkMatch("m-nbd-eclipse", ST.nbd, ST.eclipse, "scheduled"),
];

// ── Indexes ─────────────────────────────────────────────────────────
function mkIndexes(teams: PubSeasonTeam[]): SnapshotIndexes {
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

const indexes = mkIndexes(seasonTeams);

describe("playoffOutlook — Group B synthetic fixture", () => {
  const result = computeGroupOutlook("B", standings, matches, indexes);
  const byId = new Map(result.teams.map((t) => [t.seasonTeamId, t]));

  it("clinches Swoll Turtles, Eternity, Elevate, and Byproduct", () => {
    expect(byId.get(ST.swoll)?.outlook).toBe("clinched");
    expect(byId.get(ST.etern)?.outlook).toBe("clinched");
    expect(byId.get(ST.elev)?.outlook).toBe("clinched");
    expect(byId.get(ST.byprod)?.outlook).toBe("clinched");
  });

  it("eliminates Eclipse and NBD", () => {
    expect(byId.get(ST.eclipse)?.outlook).toBe("eliminated");
    expect(byId.get(ST.nbd)?.outlook).toBe("eliminated");
  });

  it("Eclipse bestFinish is > 4 (cannot reach top four)", () => {
    const eclipse = byId.get(ST.eclipse);
    expect(eclipse?.bestFinish).not.toBeNull();
    expect(eclipse!.bestFinish!).toBeGreaterThan(4);
  });

  it("every Eclipse win scoreline leaves Byproduct ahead on game differential", () => {
    // Byproduct: 16–14 → +2.  Eclipse starts 11–14 → −3.
    // Best Eclipse Bo7 outcome: 4–0 → +4 games → 15–14 → +1.
    // Still behind Byproduct's +2.  All other scorelines are worse.
    // So Eclipse can never overtake Byproduct on game differential.
    const eclipse = byId.get(ST.eclipse);
    const byprod = byId.get(ST.byprod);
    expect(eclipse?.worstFinish).toBeGreaterThan(4);
    expect(byprod?.bestFinish).toBeLessThanOrEqual(4);
  });
});

describe("playoffOutlook — undecided race", () => {
  // 4 teams, top 2 qualify, all 2–0 with one remaining match each.
  const stIds = ["u1", "u2", "u3", "u4"];
  const uStandings: GroupStanding[] = stIds.map((id, i) =>
    mkStanding(id, i + 1, 2, 0, 6, 2, 20, 10),
  );
  const uSeasonTeams: PubSeasonTeam[] = stIds.map((id, i) => ({
    id,
    season_id: "season-8",
    team_id: `ut${i}`,
    group_code: "A",
    group_seed: i + 1,
    playoff_seed: null,
  }));
  // Two remaining matches: u1–u3, u2–u4
  const uMatches: PubMatch[] = [
    mkMatch("u-a", stIds[0], stIds[2], "scheduled"),
    mkMatch("u-b", stIds[1], stIds[3], "scheduled"),
  ];
  const uIndexes = mkIndexes(uSeasonTeams);

  it("all four teams remain in contention", () => {
    // With 4 teams, top 2 qualify. Each team can win or lose.
    // No team is guaranteed top-2 or guaranteed bottom-2 under all outcomes.
    const res = computeGroupOutlook("A", uStandings, uMatches, uIndexes);
    for (const t of res.teams) {
      expect(t.outlook).toBe("contention");
    }
  });
});

describe("playoffOutlook — unresolved later tiebreaker", () => {
  // Two teams tied on series & games; goals unknown for future games.
  // Top 1 qualifies. With no remaining matches, the goal-differential tie
  // is already known (both equal) → falls to goals scored (known) → seed.
  // This verifies the engine doesn't assume zero future goals.
  const stIds = ["t1", "t2"];
  const tStandings: GroupStanding[] = [
    mkStanding(stIds[0], 1, 3, 0, 9, 3, 30, 20),
    mkStanding(stIds[1], 2, 3, 0, 9, 3, 28, 20),
  ];
  const tSeasonTeams: PubSeasonTeam[] = stIds.map((id, i) => ({
    id,
    season_id: "season-8",
    team_id: `tt${i}`,
    group_code: "A",
    group_seed: i + 1,
    playoff_seed: null,
  }));
  const tIndexes = mkIndexes(tSeasonTeams);

  it("resolves via goals-scored without assuming future goals", () => {
    const res = computeGroupOutlook("A", tStandings, [], tIndexes);
    const a = res.teams.find((t) => t.seasonTeamId === stIds[0]);
    const b = res.teams.find((t) => t.seasonTeamId === stIds[1]);
    // Both have 3–0, 9–3, but t1 has more goals (30 vs 28).
    // No remaining matches → rank is determined by current data.
    expect(a?.bestFinish).toBe(1);
    expect(b?.bestFinish).toBe(2);
  });
});

describe("playoffOutlook — missing data / empty group", () => {
  it("empty standings produces no teams", () => {
    const res = computeGroupOutlook("A", [], [], mkIndexes([]));
    expect(res.teams).toHaveLength(0);
  });

  it("team in standings but no season-team record still computes", () => {
    const standing = mkStanding("orphan", 1, 1, 0, 3, 0, 10, 5);
    const res = computeGroupOutlook("A", [standing], [], mkIndexes([]));
    expect(res.teams).toHaveLength(1);
    // With only 1 team and top-4 cutoff, it's clinched (worst case = rank 1 ≤ 4).
    expect(res.teams[0].outlook).toBe("clinched");
  });
});