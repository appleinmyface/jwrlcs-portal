/**
 * Focused tests for the Statistics page competition-week scope (weekScope.ts).
 *
 * Verifies the spec's week-attribution and statistics requirements:
 *  1. Week 1 excludes Week 2 results.
 *  2. A late-played Week 1 match remains in Week 1 (round_number is
 *     authoritative, not scheduled_at / completed_at / played_at).
 *  3. All Weeks reproduces existing season totals exactly.
 *  4. Team/player totals, denominators, and percentages use the selected scope.
 *  5. Demo null/zero and independent coverage remain correct under a week scope.
 *  6. Manual/corrected results count normally (they are normalized into the
 *     same games/stats rows).
 *  7. Season/phase changes handle invalid selections (resolveWeekValue clamps).
 *  8. Weeks with no results are detectable (weekScopeHasCompletedGames).
 *  9. Playoff round_number is never treated as a regular-season week.
 *
 * These exercise the pure selector through the production submission path
 * (scopeSnapshotByWeek → buildIndexes → computePlayerLeaderboard /
 * computeTeamLeaderRow), the same functions the live Stats page uses.
 */
import { describe, it, expect } from "vitest";
import {
  buildIndexes,
  type PublicSnapshot,
  type PubMatch,
  type PubGame,
  type PubStat,
} from "@/lib/supabase/publicSnapshotTypes";
import {
  buildWeekOptions,
  buildScopeLabel,
  resolveWeekValue,
  scopeSnapshotByWeek,
  weekScopeHasCompletedGames,
} from "@/lib/league/weekScope";
import { computePlayerLeaderboard } from "@/lib/league/matchAndDisplay";
import { computeTeamLeaderRow } from "@/lib/league/teamStats";

const SEASON_ID = "season-8";
const SEASON_TEAM_A = "st-a";
const SEASON_TEAM_B = "st-b";
const TEAM_A = "team-a";
const TEAM_B = "team-b";
const PLAYER_1 = "p1";
const PLAYER_2 = "p2";

function mkMatch(
  id: string,
  round: number | null,
  opts: Partial<PubMatch> = {},
): PubMatch {
  return {
    id,
    season_id: SEASON_ID,
    match_code: id,
    phase: "regular",
    group_code: "A",
    round_number: round,
    round_name: round != null ? `Week ${round}` : null,
    bracket_side: null,
    bracket_position: null,
    home_season_team_id: SEASON_TEAM_A,
    away_season_team_id: SEASON_TEAM_B,
    home_source_match_id: null,
    away_source_match_id: null,
    home_source_outcome: null,
    away_source_outcome: null,
    is_bracket_reset: false,
    best_of: 5,
    scheduled_at: null,
    status: "completed",
    home_series_wins: 3,
    away_series_wins: 0,
    winner_season_team_id: SEASON_TEAM_A,
    completed_at: "2026-01-01T00:00:00Z",
    publication_state: "published",
    notes: null,
    ...opts,
  };
}

function mkGame(
  id: string,
  matchId: string,
  blueScore: number,
  orangeScore: number,
  winner: string,
  opts: Partial<PubGame> = {},
): PubGame {
  return {
    id,
    match_id: matchId,
    game_number: 1,
    blue_season_team_id: SEASON_TEAM_A,
    orange_season_team_id: SEASON_TEAM_B,
    blue_score: blueScore,
    orange_score: orangeScore,
    winner_season_team_id: winner,
    status: "completed",
    played_at: "2026-01-01T00:00:00Z",
    duration_seconds: 300,
    overtime_seconds: 0,
    publication_state: "published",
    ...opts,
  };
}

function mkStat(
  gameId: string,
  playerId: string,
  seasonTeamId: string,
  stats: {
    score: number;
    goals: number;
    assists: number;
    saves: number;
    shots: number;
    isMvp?: boolean;
    demosInf?: number | null;
    demosTaken?: number | null;
  },
): PubStat {
  return {
    id: `${gameId}-${playerId}`,
    game_id: gameId,
    player_id: playerId,
    season_team_id: seasonTeamId,
    score: stats.score,
    goals: stats.goals,
    assists: stats.assists,
    saves: stats.saves,
    shots: stats.shots,
    is_mvp: stats.isMvp ?? false,
    demolitions_inflicted: stats.demosInf ?? undefined,
    demolitions_taken: stats.demosTaken ?? undefined,
  };
}

function buildSnapshot(
  matches: PubMatch[],
  games: PubGame[],
  stats: PubStat[],
): PublicSnapshot {
  return {
    seasons: [
      { id: SEASON_ID, name: "Season 8", season_number: 8, status: "active" },
    ],
    selectedSeasonId: SEASON_ID,
    teams: [
      {
        id: TEAM_A,
        name: "Alpha",
        slug: "alpha",
        abbreviation: "ALP",
        logo_url: null,
        primary_color: null,
        secondary_color: null,
      },
      {
        id: TEAM_B,
        name: "Bravo",
        slug: "bravo",
        abbreviation: "BRA",
        logo_url: null,
        primary_color: null,
        secondary_color: null,
      },
    ],
    seasonTeams: [
      {
        id: SEASON_TEAM_A,
        season_id: SEASON_ID,
        team_id: TEAM_A,
        group_code: "A",
        group_seed: null,
        playoff_seed: null,
      },
      {
        id: SEASON_TEAM_B,
        season_id: SEASON_ID,
        team_id: TEAM_B,
        group_code: "A",
        group_seed: null,
        playoff_seed: null,
      },
    ],
    players: [
      {
        id: PLAYER_1,
        display_name: "Player One",
        slug: "p1",
        discord_username: null,
        official_jwrl_rating: 1000,
        country_code: null,
      },
      {
        id: PLAYER_2,
        display_name: "Player Two",
        slug: "p2",
        discord_username: null,
        official_jwrl_rating: 1000,
        country_code: null,
      },
    ],
    accounts: [],
    memberships: [],
    matches,
    games,
    stats,
    transactions: [],
  };
}

// Two weeks: Week 1 has one completed game; Week 2 has one completed game.
// Player 1 scores in both; Player 2 only in Week 2.
function twoWeekSnapshot(): PublicSnapshot {
  const matches = [
    mkMatch("m-w1", 1),
    // Late-played Week 1 match: completed_at is in March but round_number = 1.
    mkMatch("m-w1-late", 1, { completed_at: "2026-03-15T00:00:00Z" }),
    mkMatch("m-w2", 2),
  ];
  const games = [
    mkGame("g-w1", "m-w1", 2, 1, SEASON_TEAM_A),
    mkGame("g-w1-late", "m-w1-late", 3, 0, SEASON_TEAM_A, {
      played_at: "2026-03-15T00:00:00Z",
    }),
    mkGame("g-w2", "m-w2", 1, 2, SEASON_TEAM_B),
  ];
  const stats = [
    mkStat("g-w1", PLAYER_1, SEASON_TEAM_A, {
      score: 100,
      goals: 2,
      assists: 1,
      saves: 0,
      shots: 4,
    }),
    mkStat("g-w1-late", PLAYER_1, SEASON_TEAM_A, {
      score: 150,
      goals: 3,
      assists: 0,
      saves: 1,
      shots: 5,
    }),
    mkStat("g-w2", PLAYER_1, SEASON_TEAM_A, {
      score: 200,
      goals: 1,
      assists: 2,
      saves: 2,
      shots: 3,
    }),
    mkStat("g-w2", PLAYER_2, SEASON_TEAM_B, {
      score: 250,
      goals: 2,
      assists: 1,
      saves: 3,
      shots: 6,
    }),
  ];
  return buildSnapshot(matches, games, stats);
}

describe("buildWeekOptions", () => {
  it("derives weeks from regular-season round_number, All Weeks first", () => {
    const snap = twoWeekSnapshot();
    const options = buildWeekOptions(snap.matches);
    expect(options.map((o) => o.value)).toEqual(["all", "1", "2"]);
    expect(options.map((o) => o.label)).toEqual([
      "All Weeks",
      "Week 1",
      "Week 2",
    ]);
  });

  it("excludes playoff round_number from week options", () => {
    const snap = twoWeekSnapshot();
    // Add a playoff match with round_number 3 (a bracket round, not a week).
    const withPlayoff = [
      ...snap.matches,
      mkMatch("m-po", 3, { phase: "playoff", group_code: null }),
    ];
    const options = buildWeekOptions(withPlayoff);
    expect(options.map((o) => o.value)).toEqual(["all", "1", "2"]);
  });

  it("ignores matches without a round_number", () => {
    const snap = twoWeekSnapshot();
    const withUnassigned = [
      ...snap.matches,
      mkMatch("m-none", null, { round_number: null }),
    ];
    const options = buildWeekOptions(withUnassigned);
    expect(options.map((o) => o.value)).toEqual(["all", "1", "2"]);
  });
});

describe("scopeSnapshotByWeek — week isolation", () => {
  it("Week 1 excludes Week 2 results", () => {
    const snap = twoWeekSnapshot();
    const indexes = buildIndexes(snap);
    const scoped = scopeSnapshotByWeek(snap, indexes, "1");
    expect(scoped.isAllWeeks).toBe(false);
    // Only Week 1 matches/games survive.
    expect(scoped.snapshot.matches.map((m) => m.id).sort()).toEqual([
      "m-w1",
      "m-w1-late",
    ]);
    expect(scoped.snapshot.games.map((g) => g.id).sort()).toEqual([
      "g-w1",
      "g-w1-late",
    ]);
    // Player 2 only appears in Week 2 → no games in the Week 1 scope.
    const leaders = computePlayerLeaderboard(scoped.snapshot, scoped.indexes);
    const p1 = leaders.find((l) => l.playerId === PLAYER_1)!;
    const p2 = leaders.find((l) => l.playerId === PLAYER_2)!;
    expect(p1.gamesPlayed).toBe(2);
    expect(p1.goals).toBe(5); // 2 + 3
    expect(p2.gamesPlayed).toBe(0);
    expect(p2.goals).toBe(0);
  });

  it("a late-played Week 1 match remains in Week 1", () => {
    const snap = twoWeekSnapshot();
    const indexes = buildIndexes(snap);
    const scoped = scopeSnapshotByWeek(snap, indexes, "1");
    // The late match (completed_at March) is in Week 1 because round_number = 1.
    expect(scoped.snapshot.matches.some((m) => m.id === "m-w1-late")).toBe(
      true,
    );
    const leaders = computePlayerLeaderboard(scoped.snapshot, scoped.indexes);
    const p1 = leaders.find((l) => l.playerId === PLAYER_1)!;
    // Includes the late game's goals (3).
    expect(p1.goals).toBe(5);
  });

  it("Week 2 excludes Week 1 results", () => {
    const snap = twoWeekSnapshot();
    const indexes = buildIndexes(snap);
    const scoped = scopeSnapshotByWeek(snap, indexes, "2");
    const leaders = computePlayerLeaderboard(scoped.snapshot, scoped.indexes);
    const p1 = leaders.find((l) => l.playerId === PLAYER_1)!;
    const p2 = leaders.find((l) => l.playerId === PLAYER_2)!;
    expect(p1.gamesPlayed).toBe(1);
    expect(p1.goals).toBe(1);
    expect(p2.gamesPlayed).toBe(1);
    expect(p2.goals).toBe(2);
  });

  it("All Weeks reproduces existing season totals exactly", () => {
    const snap = twoWeekSnapshot();
    const indexes = buildIndexes(snap);
    const all = scopeSnapshotByWeek(snap, indexes, "all");
    expect(all.isAllWeeks).toBe(true);
    // All Weeks returns the original snapshot/indexes unchanged.
    expect(all.snapshot).toBe(snap);
    expect(all.indexes).toBe(indexes);
    const leadersAll = computePlayerLeaderboard(all.snapshot, all.indexes);
    const leadersRaw = computePlayerLeaderboard(snap, indexes);
    expect(leadersAll).toEqual(leadersRaw);
    const p1 = leadersAll.find((l) => l.playerId === PLAYER_1)!;
    expect(p1.gamesPlayed).toBe(3);
    expect(p1.goals).toBe(6); // 2 + 3 + 1
  });

  it("team totals and percentages use the selected scope", () => {
    const snap = twoWeekSnapshot();
    const indexes = buildIndexes(snap);
    // Week 1: two games, both won by Team A. Goals for = 2 + 3 = 5; against = 1 + 0 = 1.
    const scopedW1 = scopeSnapshotByWeek(snap, indexes, "1");
    const teamA_W1 = computeTeamLeaderRow(
      SEASON_TEAM_A,
      scopedW1.snapshot,
      scopedW1.indexes,
    );
    expect(teamA_W1.gamesPlayed).toBe(2);
    expect(teamA_W1.goals).toBe(5);
    expect(teamA_W1.goalsAgainst).toBe(1);
    expect(teamA_W1.avgGoals).toBe(2.5);
    // Shooting % = summed player goals / summed player shots over covered games.
    // Player 1 Week 1: goals 5, shots 9 → 55.555...%
    expect(teamA_W1.shootingPercentage).toBeCloseTo((5 / 9) * 100, 5);
    // Week 2: one game, Team B won. Team A goals for = 1, against = 2.
    const scopedW2 = scopeSnapshotByWeek(snap, indexes, "2");
    const teamA_W2 = computeTeamLeaderRow(
      SEASON_TEAM_A,
      scopedW2.snapshot,
      scopedW2.indexes,
    );
    expect(teamA_W2.gamesPlayed).toBe(1);
    expect(teamA_W2.goals).toBe(1);
    expect(teamA_W2.goalsAgainst).toBe(2);
  });

  it("manual/corrected results count normally (result_source is irrelevant)", () => {
    const snap = twoWeekSnapshot();
    // Mark the Week 1 game as a manual result and the late game as corrected.
    snap.games = snap.games.map((g) =>
      g.id === "g-w1"
        ? { ...g, result_source: "manual" }
        : g.id === "g-w1-late"
          ? { ...g, result_source: "corrected" }
          : g,
    );
    const indexes = buildIndexes(snap);
    const scoped = scopeSnapshotByWeek(snap, indexes, "1");
    const leaders = computePlayerLeaderboard(scoped.snapshot, scoped.indexes);
    const p1 = leaders.find((l) => l.playerId === PLAYER_1)!;
    // Both manual and corrected games count — they are normalized stat rows.
    expect(p1.gamesPlayed).toBe(2);
    expect(p1.goals).toBe(5);
  });
});

describe("scopeSnapshotByWeek — demolition null/zero & coverage", () => {
  it("preserves null vs zero and independent per-metric coverage under a week scope", () => {
    // Week 1, two games. Game 1: P1 has inflicted=2, taken=null (partial).
    // Game 2: P1 has inflicted=0 (real zero), taken=1.
    const matches = [mkMatch("m-w1", 1)];
    const games = [
      mkGame("g1", "m-w1", 2, 1, SEASON_TEAM_A),
      mkGame("g2", "m-w1", 1, 0, SEASON_TEAM_A),
    ];
    const stats = [
      mkStat("g1", PLAYER_1, SEASON_TEAM_A, {
        score: 100,
        goals: 1,
        assists: 0,
        saves: 0,
        shots: 2,
        demosInf: 2,
        demosTaken: null,
      }),
      mkStat("g2", PLAYER_1, SEASON_TEAM_A, {
        score: 100,
        goals: 1,
        assists: 0,
        saves: 0,
        shots: 2,
        demosInf: 0,
        demosTaken: 1,
      }),
    ];
    const snap = buildSnapshot(matches, games, stats);
    const indexes = buildIndexes(snap);
    const scoped = scopeSnapshotByWeek(snap, indexes, "1");
    const leaders = computePlayerLeaderboard(scoped.snapshot, scoped.indexes);
    const p1 = leaders.find((l) => l.playerId === PLAYER_1)!;
    // Inflicted: 2 + 0 = 2 (real zero counts); average over 2 verified samples = 1.
    expect(p1.demolitionsInflicted).toBe(2);
    expect(p1.avgDemosInflicted).toBe(1);
    // Taken: only 1 verified sample (game 2) → sum 1, average over 1 = 1.
    expect(p1.demolitionsTaken).toBe(1);
    expect(p1.avgDemosTaken).toBe(1);
    // gamesPlayed counts both completed games in the week scope.
    expect(p1.gamesPlayed).toBe(2);
  });
});

describe("resolveWeekValue — invalid selection handling", () => {
  it("clamps an invalid week back to all", () => {
    const options = buildWeekOptions(twoWeekSnapshot().matches);
    expect(resolveWeekValue("9", options)).toBe("all");
    expect(resolveWeekValue("", options)).toBe("all");
  });

  it("keeps a valid week selection", () => {
    const options = buildWeekOptions(twoWeekSnapshot().matches);
    expect(resolveWeekValue("1", options)).toBe("1");
    expect(resolveWeekValue("2", options)).toBe("2");
    expect(resolveWeekValue("all", options)).toBe("all");
  });

  it("a week that disappears after a season change resets to all", () => {
    // Simulate a new season with only Week 1.
    const newSnap = twoWeekSnapshot();
    newSnap.matches = newSnap.matches.filter((m) => m.round_number !== 2);
    const newOptions = buildWeekOptions(newSnap.matches);
    // A previously-stored "2" is no longer valid → resets to all.
    expect(resolveWeekValue("2", newOptions)).toBe("all");
  });
});

describe("weekScopeHasCompletedGames — empty week state", () => {
  it("detects a week with no completed games", () => {
    const snap = twoWeekSnapshot();
    const indexes = buildIndexes(snap);
    // Week 3 exists as an option-less value; scope to "3" yields no games.
    // Build a snapshot where Week 3 has only a scheduled (not completed) match.
    const matches = [
      ...snap.matches,
      mkMatch("m-w3", 3, {
        status: "scheduled",
        completed_at: null,
        winner_season_team_id: null,
      }),
    ];
    const games = [...snap.games]; // no games for m-w3
    const snap3 = buildSnapshot(matches, games, snap.stats);
    const idx3 = buildIndexes(snap3);
    const scoped = scopeSnapshotByWeek(snap3, idx3, "3");
    expect(weekScopeHasCompletedGames(scoped)).toBe(false);
  });

  it("returns true for a week with completed games", () => {
    const snap = twoWeekSnapshot();
    const indexes = buildIndexes(snap);
    const scoped = scopeSnapshotByWeek(snap, indexes, "1");
    expect(weekScopeHasCompletedGames(scoped)).toBe(true);
  });

  it("returns true for All Weeks", () => {
    const snap = twoWeekSnapshot();
    const indexes = buildIndexes(snap);
    const scoped = scopeSnapshotByWeek(snap, indexes, "all");
    expect(weekScopeHasCompletedGames(scoped)).toBe(true);
  });
});

describe("buildScopeLabel", () => {
  it("builds a Season · Regular Season · Week label", () => {
    const snap = twoWeekSnapshot();
    expect(buildScopeLabel(snap, "2")).toBe(
      "Season 8 · Regular Season · Week 2",
    );
    expect(buildScopeLabel(snap, "all")).toBe(
      "Season 8 · Regular Season · All Weeks",
    );
  });
});
