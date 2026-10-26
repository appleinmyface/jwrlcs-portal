/**
 * Focused regression tests for player statistical averages + demolition
 * coverage, per the audit spec.
 *
 * Verifies the centralized formatting helpers (fmtDemo / fmtDemoAvg / fmtNum)
 * and the pure demolition aggregate selectors reproduce the reported Gamerbye
 * case (20 inflicted / 14 known games → 1.43; 11 taken / 14 known games →
 * 0.79) with correct per-metric denominators and null/zero semantics.
 */
import { describe, it, expect } from "vitest";
import {
  computePlayerDemolitionAggregates,
  computeTeamDemolitionAggregates,
} from "@/lib/league/demolitionStats";
import { fmtDemo, fmtDemoAvg } from "@/lib/league/statDisplay";
import { fmtNum, fmtPct } from "@/lib/league/publicStatsHelpers";
import { buildIndexes } from "@/lib/supabase/publicSnapshotTypes";
import type {
  PublicSnapshot,
  PubStat,
  PubGame,
} from "@/lib/supabase/publicSnapshotTypes";

/* ── fixtures ── */

function st(
  over: Partial<PubStat> & { id: string; game_id: string; player_id: string },
): PubStat {
  return {
    season_team_id: "st-blue",
    score: 400,
    goals: 2,
    assists: 1,
    saves: 3,
    shots: 5,
    is_mvp: false,
    ...over,
  };
}

function mkGame(id: string, status = "completed"): PubGame {
  return {
    id,
    match_id: "m1",
    game_number: 1,
    blue_season_team_id: "st-blue",
    orange_season_team_id: "st-orange",
    blue_score: 2,
    orange_score: 1,
    winner_season_team_id: "st-blue",
    status,
    played_at: "2026-10-01T00:00:00Z",
    duration_seconds: 300,
    overtime_seconds: null,
    publication_state: "published",
  } as PubGame;
}

function snapshotWith(games: PubGame[], stats: PubStat[]): PublicSnapshot {
  return {
    seasons: [
      { id: "s1", name: "Season 8", season_number: 8, status: "active" },
    ],
    selectedSeasonId: "s1",
    teams: [
      {
        id: "t-blue",
        name: "Blue Team",
        slug: "blue",
        abbreviation: "BLU",
        logo_url: null,
        primary_color: "#000",
        secondary_color: "#fff",
      },
    ],
    seasonTeams: [
      {
        id: "st-blue",
        season_id: "s1",
        team_id: "t-blue",
        group_code: "A",
        group_seed: 1,
        playoff_seed: null,
      },
    ],
    players: [
      {
        id: "p-1",
        display_name: "Gamerbye",
        slug: "gamerbye",
        discord_username: null,
        official_jwrl_rating: 1500,
        country_code: "US",
      },
    ],
    accounts: [],
    memberships: [],
    matches: [
      {
        id: "m1",
        season_id: "s1",
        match_code: "M1",
        phase: "group",
        group_code: "A",
        round_number: 1,
        round_name: "W1",
        bracket_side: null,
        bracket_position: null,
        home_source_match_id: null,
        away_source_match_id: null,
        home_source_outcome: null,
        away_source_outcome: null,
        is_bracket_reset: false,
        best_of: 7,
        scheduled_at: null,
        status: "completed",
        home_series_wins: 1,
        away_series_wins: 0,
        winner_season_team_id: "st-blue",
        completed_at: "2026-10-01T00:00:00Z",
        publication_state: "published",
        notes: null,
      },
    ],
    games,
    stats,
    transactions: [],
  } as PublicSnapshot;
}

/** Build N completed games for one player with given demo values. */
function buildPlayerRows(
  n: number,
  inf: (number | null)[],
  taken: (number | null)[],
): { games: PubGame[]; stats: PubStat[] } {
  const games: PubGame[] = [];
  const stats: PubStat[] = [];
  for (let i = 0; i < n; i++) {
    const gid = `g${i + 1}`;
    games.push({ ...mkGame(gid), game_number: i + 1 });
    stats.push(
      st({
        id: `s${i + 1}`,
        game_id: gid,
        player_id: "p-1",
        demolitions_inflicted: inf[i] ?? null,
        demolitions_taken: taken[i] ?? null,
      }),
    );
  }
  return { games, stats };
}

/* ── formatting helpers ── */

describe("fmtDemo / fmtDemoAvg / fmtNum — display precision", () => {
  it("fmtDemo is a count (integer); fmtDemoAvg is a 2-decimal average", () => {
    expect(fmtDemo(20)).toBe("20");
    expect(fmtDemo(0)).toBe("0");
    expect(fmtDemo(null)).toBe("—");
    // The reported bug: fmtDemo(0.79) used to be "1" (truncated). fmtDemoAvg
    // is the correct helper for per-game averages.
    expect(fmtDemoAvg(1.43)).toBe("1.43");
    expect(fmtDemoAvg(0.79)).toBe("0.79");
    expect(fmtDemoAvg(0)).toBe("0.00");
    expect(fmtDemoAvg(null)).toBe("—");
  });

  it("fmtNum per-game averages display to two decimals", () => {
    expect(fmtNum(20 / 14, 2)).toBe("1.43");
    expect(fmtNum(11 / 14, 2)).toBe("0.79");
    expect(fmtNum(226, 2)).toBe("226.00");
  });

  it("fmtPct displays percentages to one decimal", () => {
    expect(fmtPct(57.142857)).toBe("57.1%");
    expect(fmtPct(50)).toBe("50.0%");
  });
});

/* ── the reported Gamerbye case ── */

describe("Gamerbye demolition averages — 20 inf / 14 games, 11 taken / 14 games", () => {
  it("inflicted/game = 1.43, taken/game = 0.79 (independent per-metric denominators)", () => {
    // 14 completed games, all with known inflicted (sum 20) and known taken
    // (sum 11).
    const inf = [2, 1, 1, 2, 1, 1, 2, 1, 1, 2, 1, 1, 2, 2]; // sum 20
    const taken = [1, 0, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 1, 2]; // sum 11
    const { games, stats } = buildPlayerRows(14, inf, taken);
    const idx = buildIndexes(snapshotWith(games, stats));
    const a = computePlayerDemolitionAggregates(
      "p-1",
      idx.statisticsByPlayerId.get("p-1") ?? [],
      idx.gamesById,
    );
    expect(a.demolitionsInflicted).toBe(20);
    expect(a.demolitionsTaken).toBe(11);
    expect(a.totalEligibleGames).toBe(14);
    expect(a.avgInflicted).toBeCloseTo(20 / 14, 10); // 1.4285...
    expect(a.avgTaken).toBeCloseTo(11 / 14, 10); // 0.7857...
    expect(fmtDemoAvg(a.avgInflicted)).toBe("1.43");
    expect(fmtDemoAvg(a.avgTaken)).toBe("0.79");
    expect(fmtDemo(a.demolitionsInflicted)).toBe("20");
    expect(fmtDemo(a.demolitionsTaken)).toBe("11");
  });
});

/* ── independent metric coverage ── */

describe("independent per-metric coverage — only 10 of 14 known for inflicted", () => {
  it("divides inflicted by 10 and taken by 14; shows coverage", () => {
    // 14 games; inflicted known in 10 (sum 20), taken known in all 14 (sum 11).
    const inf = [3, 2, 2, 3, 2, 2, 2, 1, 1, 2, null, null, null, null]; // 10 known, sum 20
    const taken = [1, 0, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 1, 2]; // 14 known, sum 11
    const { games, stats } = buildPlayerRows(14, inf, taken);
    const idx = buildIndexes(snapshotWith(games, stats));
    const a = computePlayerDemolitionAggregates(
      "p-1",
      idx.statisticsByPlayerId.get("p-1") ?? [],
      idx.gamesById,
    );
    expect(a.demolitionsInflicted).toBe(20);
    expect(a.demolitionsTaken).toBe(11);
    expect(a.avgInflicted).toBeCloseTo(20 / 10, 10); // 2.00 — divides by 10
    expect(a.avgTaken).toBeCloseTo(11 / 14, 10); // 0.79 — divides by 14
    expect(fmtDemoAvg(a.avgInflicted)).toBe("2.00");
    expect(fmtDemoAvg(a.avgTaken)).toBe("0.79");
  });
});

/* ── no samples / zero denominators ── */

describe("no verified samples → null (never 0)", () => {
  it("all-null demolition rows yield null totals and averages", () => {
    const inf = Array(14).fill(null);
    const taken = Array(14).fill(null);
    const { games, stats } = buildPlayerRows(14, inf, taken);
    const idx = buildIndexes(snapshotWith(games, stats));
    const a = computePlayerDemolitionAggregates(
      "p-1",
      idx.statisticsByPlayerId.get("p-1") ?? [],
      idx.gamesById,
    );
    expect(a.demolitionsInflicted).toBeNull();
    expect(a.demolitionsTaken).toBeNull();
    expect(a.avgInflicted).toBeNull();
    expect(a.avgTaken).toBeNull();
    expect(a.gamesWithVerifiedData).toBe(0);
    expect(a.totalEligibleGames).toBe(14);
    expect(fmtDemoAvg(a.avgInflicted)).toBe("—");
  });
});

/* ── mixed zero/null samples ── */

describe("verified zero counts as a real sample (0, not null)", () => {
  it("a zero is summed and divides the denominator; null is skipped", () => {
    // 3 games: g1 inf=0 (real zero), g2 inf=null, g3 inf=4
    const inf = [0, null, 4];
    const taken = [1, null, 2];
    const { games, stats } = buildPlayerRows(3, inf, taken);
    const idx = buildIndexes(snapshotWith(games, stats));
    const a = computePlayerDemolitionAggregates(
      "p-1",
      idx.statisticsByPlayerId.get("p-1") ?? [],
      idx.gamesById,
    );
    expect(a.demolitionsInflicted).toBe(4); // 0 + 4
    expect(a.avgInflicted).toBeCloseTo(4 / 2, 10); // 2 known samples (0 counts)
    expect(a.demolitionsTaken).toBe(3); // 1 + 2
    expect(a.avgTaken).toBeCloseTo(3 / 2, 10);
    // g2 has both metrics null → not a verified-data game; g1 and g3 are.
    expect(a.gamesWithVerifiedData).toBe(2);
  });
});

/* ── team complete-coverage rule ── */

describe("team demolition — complete participant coverage required", () => {
  it("a partial game (one participant missing) is skipped for that metric", () => {
    // Two participants per game; g1 complete, g2 partial for p-2.
    const games = [mkGame("g1"), { ...mkGame("g2"), id: "g2", game_number: 2 }];
    const stats = [
      st({
        id: "1",
        game_id: "g1",
        player_id: "p-1",
        demolitions_inflicted: 4,
        demolitions_taken: 1,
      }),
      st({
        id: "2",
        game_id: "g1",
        player_id: "p-2",
        demolitions_inflicted: 5,
        demolitions_taken: 0,
      }),
      st({
        id: "3",
        game_id: "g2",
        player_id: "p-1",
        demolitions_inflicted: 3,
        demolitions_taken: 2,
      }),
      st({
        id: "4",
        game_id: "g2",
        player_id: "p-2",
        demolitions_inflicted: null,
        demolitions_taken: null,
      }),
    ];
    const snap = snapshotWith(games, stats);
    const idx = buildIndexes(snap);
    const a = computeTeamDemolitionAggregates("st-blue", snap, idx);
    // g1 complete: 4+5=9 inf, 1+0=1 taken; g2 partial excluded from totals.
    expect(a.demolitionsInflicted).toBe(9);
    expect(a.demolitionsTaken).toBe(1);
    expect(a.avgInflicted).toBe(9); // one complete-coverage game
    expect(a.totalEligibleGames).toBe(2);
  });
});
