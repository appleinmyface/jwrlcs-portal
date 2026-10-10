/**
 * Focused tests for demolition persistence + public aggregates.
 *
 * Pure functions only — no network, no database writes. Exercises the
 * normalizePlayerDemolitions normalizer (mirrors the server SQL helper), the
 * public player/team aggregate selectors with null/zero/coverage semantics,
 * and the payload inclusion that saves demolitions atomically with the
 * existing five-stat import.
 */
import { describe, it, expect } from "vitest";
import {
  normalizePlayerDemolitions,
  type ReplayPlayer,
  type ReplayGame,
  type ParseSeriesResponse,
  type MetricAvailability,
} from "@/lib/replay/types";
import { buildReplayImportPayload } from "@/lib/supabase/replayImport";
import type { GameReviewState } from "@/components/admin/replay/reviewHelpers";
import type { ReplayFileEntry } from "@/lib/replay/validation";
import {
  computePlayerDemolitionAggregates,
  computeTeamDemolitionAggregates,
  computeAllPlayerDemolitionAggregates,
} from "@/lib/league/demolitionStats";
import { buildIndexes } from "@/lib/supabase/publicSnapshotTypes";
import type {
  PublicSnapshot,
  PubStat,
  PubGame,
} from "@/lib/supabase/publicSnapshotTypes";

/* ── helpers ────────────────────────────────────────────────────────────── */

const dem = (value: number | null, status: string): MetricAvailability => ({
  status,
});

function mkPlayer(
  over: Partial<ReplayPlayer> & { replay_name: string },
): ReplayPlayer {
  return {
    platform: "Steam",
    platform_user_id: "7654321",
    team_color: "blue",
    mapped_player_id: "p-uuid-1",
    identity_status: "matched",
    statistics: { score: 400, goals: 2, assists: 1, saves: 3, shots: 5 },
    ...over,
  } as ReplayPlayer;
}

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

function mkGame1(over: Partial<PubGame> & { id: string }): PubGame {
  return {
    match_id: "m1",
    game_number: 1,
    blue_season_team_id: "st-blue",
    orange_season_team_id: "st-orange",
    blue_score: 2,
    orange_score: 1,
    winner_season_team_id: "st-blue",
    status: "completed",
    played_at: "2026-10-01T00:00:00Z",
    duration_seconds: 300,
    overtime_seconds: null,
    publication_state: "published",
    ...over,
  };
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
        display_name: "Alice",
        slug: "alice",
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
        home_season_team_id: "st-blue",
        away_season_team_id: "st-orange",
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
  };
}

/* ── normalizePlayerDemolitions (the 6 required shapes) ──────────────────── */

describe("normalizePlayerDemolitions — verified/unavailable/zero/absent", () => {
  const opt = { availabilityKey: "demolitions" } as const;

  it("verified zero stays 0", () => {
    const p = mkPlayer({
      replay_name: "A",
      advanced_statistics: { demolitions_inflicted: 0, demolitions_taken: 0 },
      metric_availability: { demolitions: dem(0, "verified") },
    });
    expect(normalizePlayerDemolitions(p)).toEqual({
      demolitions_inflicted: 0,
      demolitions_taken: 0,
    });
  });

  it("verified positive counts are stored", () => {
    const p = mkPlayer({
      replay_name: "A",
      advanced_statistics: { demolitions_inflicted: 3, demolitions_taken: 1 },
      metric_availability: { demolitions: dem(3, "verified") },
    });
    expect(normalizePlayerDemolitions(p)).toEqual({
      demolitions_inflicted: 3,
      demolitions_taken: 1,
    });
  });

  it("unavailable metric with a numeric raw value reports null (raw retained in parser_result)", () => {
    const p = mkPlayer({
      replay_name: "A",
      advanced_statistics: { demolitions_inflicted: 5, demolitions_taken: 2 },
      metric_availability: { demolitions: dem(5, "unavailable") },
    });
    expect(normalizePlayerDemolitions(p)).toEqual({
      demolitions_inflicted: null,
      demolitions_taken: null,
    });
    // raw value still present on the player object
    expect(p.advanced_statistics?.demolitions_inflicted).toBe(5);
  });

  it("unsupported status reports null (never verified)", () => {
    const p = mkPlayer({
      replay_name: "A",
      advanced_statistics: { demolitions_inflicted: 9 },
      metric_availability: { demolitions: dem(9, "unsupported") },
    });
    expect(normalizePlayerDemolitions(p).demolitions_inflicted).toBeNull();
  });

  it("unknown status reports null", () => {
    const p = mkPlayer({
      replay_name: "A",
      advanced_statistics: { demolitions_inflicted: 9 },
      metric_availability: { demolitions: dem(9, "experimental") },
    });
    expect(normalizePlayerDemolitions(p).demolitions_inflicted).toBeNull();
  });

  it("0.2.0 response without advanced fields reports null", () => {
    const p = mkPlayer({
      replay_name: "A",
      advanced_statistics: undefined,
      metric_availability: undefined,
    });
    expect(normalizePlayerDemolitions(p)).toEqual({
      demolitions_inflicted: null,
      demolitions_taken: null,
    });
  });

  it("verified availability but non-integer / negative raw value reports null", () => {
    const pFrac = mkPlayer({
      replay_name: "A",
      advanced_statistics: { demolitions_inflicted: 2.5 },
      metric_availability: { demolitions: dem(0, "verified") },
    });
    expect(normalizePlayerDemolitions(pFrac).demolitions_inflicted).toBeNull();
    const pNeg = mkPlayer({
      replay_name: "A",
      advanced_statistics: { demolitions_inflicted: -1 },
      metric_availability: { demolitions: dem(0, "verified") },
    });
    expect(normalizePlayerDemolitions(pNeg).demolitions_inflicted).toBeNull();
  });
});

/* ── player aggregates: null/zero/coverage ──────────────────────────────── */

describe("computePlayerDemolitionAggregates — null/zero/coverage", () => {
  it("no verified samples => null (not 0)", () => {
    const snap = snapshotWith(
      [mkGame1({ id: "g1" })],
      [
        st({
          id: "s1",
          game_id: "g1",
          player_id: "p-1",
          demolitions_inflicted: null,
          demolitions_taken: null,
        }),
      ],
    );
    const idx = buildIndexes(snap);
    const a = computePlayerDemolitionAggregates(
      "p-1",
      idx.statisticsByPlayerId.get("p-1") ?? [],
      idx.gamesById,
    );
    expect(a.demolitionsInflicted).toBeNull();
    expect(a.avgInflicted).toBeNull();
    expect(a.avgTaken).toBeNull();
    expect(a.demolitionDifferential).toBeNull();
    expect(a.gamesWithVerifiedData).toBe(0);
    expect(a.totalEligibleGames).toBe(1);
  });

  it("verified zero counts as a real zero (average 0, not null)", () => {
    const snap = snapshotWith(
      [mkGame1({ id: "g1" })],
      [
        st({
          id: "s1",
          game_id: "g1",
          player_id: "p-1",
          demolitions_inflicted: 0,
          demolitions_taken: 0,
        }),
      ],
    );
    const idx = buildIndexes(snap);
    const a = computePlayerDemolitionAggregates(
      "p-1",
      idx.statisticsByPlayerId.get("p-1") ?? [],
      idx.gamesById,
    );
    expect(a.demolitionsInflicted).toBe(0);
    expect(a.avgInflicted).toBe(0);
    expect(a.demolitionDifferential).toBe(0);
    expect(a.gamesWithVerifiedData).toBe(1);
  });

  it("averages use per-metric denominators; differential uses both-available games", () => {
    const snap = snapshotWith(
      [mkGame1({ id: "g1" }), mkGame1({ id: "g2" })],
      [
        st({
          id: "s1",
          game_id: "g1",
          player_id: "p-1",
          demolitions_inflicted: 4,
          demolitions_taken: 2,
        }),
        st({
          id: "s2",
          game_id: "g2",
          player_id: "p-1",
          demolitions_inflicted: 6,
          demolitions_taken: null,
        }),
      ],
    );
    const idx = buildIndexes(snap);
    const a = computePlayerDemolitionAggregates(
      "p-1",
      idx.statisticsByPlayerId.get("p-1") ?? [],
      idx.gamesById,
    );
    expect(a.demolitionsInflicted).toBe(10);
    expect(a.demolitionsTaken).toBe(2);
    expect(a.avgInflicted).toBe(5); // (4+6)/2
    expect(a.avgTaken).toBe(2); // (2)/1
    expect(a.demolitionDifferential).toBe(2); // only g1 had both: 4-2
    expect(a.gamesWithVerifiedData).toBe(2);
    expect(a.totalEligibleGames).toBe(2);
  });

  it("excludes non-completed games from eligibility", () => {
    const snap = snapshotWith(
      [mkGame1({ id: "g1", status: "scheduled" })],
      [
        st({
          id: "s1",
          game_id: "g1",
          player_id: "p-1",
          demolitions_inflicted: 4,
        }),
      ],
    );
    const idx = buildIndexes(snap);
    const a = computePlayerDemolitionAggregates(
      "p-1",
      idx.statisticsByPlayerId.get("p-1") ?? [],
      idx.gamesById,
    );
    expect(a.totalEligibleGames).toBe(0);
    expect(a.demolitionsInflicted).toBeNull();
  });
});

/* ── team aggregates: complete-coverage rule ──────────────────────────────── */

describe("computeTeamDemolitionAggregates — complete coverage", () => {
  it("a partial game (one of two participants missing the metric) is skipped for the total", () => {
    const snap2 = {
      ...snapshotWith(
        [mkGame1({ id: "g1" })],
        [
          st({
            id: "s1",
            game_id: "g1",
            player_id: "p-1",
            season_team_id: "st-blue",
            demolitions_inflicted: 4,
            demolitions_taken: 1,
          }),
          st({
            id: "s2",
            game_id: "g1",
            player_id: "p-2",
            season_team_id: "st-blue",
            demolitions_inflicted: null,
            demolitions_taken: null,
          }),
        ],
      ),
    };
    const idx = buildIndexes(snap2);
    const a = computeTeamDemolitionAggregates("st-blue", snap2, idx);
    // incomplete coverage => not presented as a complete total
    expect(a.demolitionsInflicted).toBeNull();
    expect(a.demolitionsTaken).toBeNull();
    expect(a.avgInflicted).toBeNull();
    expect(a.totalEligibleGames).toBe(1);
    expect(a.gamesWithVerifiedData).toBe(1);
  });

  it("complete coverage sums all participants; partial game is excluded from that metric", () => {
    const snap3 = {
      ...snapshotWith(
        [mkGame1({ id: "g1" }), mkGame1({ id: "g2" })],
        [
          st({
            id: "1",
            game_id: "g1",
            player_id: "p-1",
            season_team_id: "st-blue",
            demolitions_inflicted: 4,
            demolitions_taken: 1,
          }),
          st({
            id: "2",
            game_id: "g1",
            player_id: "p-2",
            season_team_id: "st-blue",
            demolitions_inflicted: 5,
            demolitions_taken: 0,
          }),
          // g2 partial: p-1 has it, p-2 missing
          st({
            id: "3",
            game_id: "g2",
            player_id: "p-1",
            season_team_id: "st-blue",
            demolitions_inflicted: 3,
            demolitions_taken: 2,
          }),
          st({
            id: "4",
            game_id: "g2",
            player_id: "p-2",
            season_team_id: "st-blue",
            demolitions_inflicted: null,
            demolitions_taken: null,
          }),
        ],
      ),
    };
    const idx = buildIndexes(snap3);
    const a = computeTeamDemolitionAggregates("st-blue", snap3, idx);
    // g1 complete: 4+5=9 inf, 1+0=1 taken; g2 partial excluded from totals
    expect(a.demolitionsInflicted).toBe(9);
    expect(a.demolitionsTaken).toBe(1);
    expect(a.avgInflicted).toBe(9); // one complete-coverage game
    expect(a.demolitionDifferential).toBe(8); // 9-1 from g1
    expect(a.totalEligibleGames).toBe(2);
  });

  it("no verified samples => null (not 0)", () => {
    const snap4 = snapshotWith(
      [mkGame1({ id: "g1" })],
      [
        st({
          id: "s1",
          game_id: "g1",
          player_id: "p-1",
          season_team_id: "st-blue",
          demolitions_inflicted: null,
          demolitions_taken: null,
        }),
      ],
    );
    const idx = buildIndexes(snap4);
    const a = computeTeamDemolitionAggregates("st-blue", snap4, idx);
    expect(a.demolitionsInflicted).toBeNull();
    expect(a.avgInflicted).toBeNull();
    expect(a.demolitionDifferential).toBeNull();
  });
});

/* ── batch player aggregates ──────────────────────────────────────────────── */

describe("computeAllPlayerDemolitionAggregates — batch", () => {
  it("returns one row per player", () => {
    const snap = {
      ...snapshotWith(
        [mkGame1({ id: "g1" })],
        [
          st({
            id: "s1",
            game_id: "g1",
            player_id: "p-1",
            demolitions_inflicted: 2,
            demolitions_taken: 1,
          }),
        ],
      ),
      players: [
        {
          id: "p-1",
          display_name: "Alice",
          slug: "alice",
          discord_username: null,
          official_jwrl_rating: 1500,
          country_code: "US",
        },
        {
          id: "p-2",
          display_name: "Bob",
          slug: "bob",
          discord_username: null,
          official_jwrl_rating: 1500,
          country_code: "US",
        },
      ],
    };
    const idx = buildIndexes(snap);
    const all = computeAllPlayerDemolitionAggregates(snap, idx);
    expect(all.length).toBe(2);
    const alice = all.find((x) => x.playerId === "p-1");
    expect(alice?.demolitionsInflicted).toBe(2);
  });
});

/* ── payload inclusion: atomic save with five-stat rows ─────────────────── */

describe("buildReplayImportPayload — demolitions saved atomically with five-stat rows", () => {
  function mkGameState(
    players: Record<string, GameReviewState["players"][string]>,
  ): Record<number, GameReviewState> {
    return {
      1: {
        blueSeasonTeamId: "st-blue",
        orangeSeasonTeamId: "st-orange",
        players,
        warningsAcknowledged: {},
      },
    };
  }

  function mkGame(
    over: Partial<ReplayGame> & {
      game_number?: number;
      players?: ReplayPlayer[];
    },
  ): ReplayGame {
    return {
      replay_hash_sha256: "a".repeat(64),
      replay_id: null,
      source_file_name: "g1.replay",
      replay_name: "Game 1",
      played_at_local: "2026-10-01T18:00:00Z",
      map_code: "DFH",
      team_size: 3,
      team_mapping: null,
      final_score: { blue: 2, orange: 1 },
      winner_color: "blue",
      warnings: [],
      review_status: "auto",
      ...over,
    } as ReplayGame;
  }

  it("verified demolitions are included in the same player_statistics row as the five stats", async () => {
    const bluePlayers = [1, 2, 3].map((n) =>
      mkPlayer({
        replay_name: `B${n}`,
        team_color: "blue",
        mapped_player_id: `p-b${n}`,
        advanced_statistics: {
          demolitions_inflicted: n,
          demolitions_taken: n - 1,
        },
        metric_availability: { demolitions: { status: "verified" } },
      }),
    );
    const orangePlayers = [1, 2, 3].map((n) =>
      mkPlayer({
        replay_name: `O${n}`,
        team_color: "orange",
        mapped_player_id: `p-o${n}`,
        advanced_statistics: { demolitions_inflicted: n, demolitions_taken: 0 },
        metric_availability: { demolitions: { status: "verified" } },
      }),
    );
    const leby = mkPlayer({
      replay_name: "Lebyrinnn",
      team_color: "spectator" as never,
      mapped_player_id: null,
      advanced_statistics: {
        demolitions_inflicted: null,
        demolitions_taken: null,
      },
      metric_availability: { demolitions: { status: "unavailable" } },
      statistics: { score: 0, goals: 0, assists: 0, saves: 0, shots: 0 },
    });

    const game = mkGame({
      game_number: 1,
      players: [leby, ...bluePlayers, ...orangePlayers],
    });
    const response: ParseSeriesResponse = {
      contract_version: "0.3.0",
      review_status: "auto",
      game_count: 1,
      provisional_color_score: null,
      series_warnings: [],
      required_review: false,
      games: [game],
    };

    const gameStates = mkGameState({
      Lebyrinnn: {
        mappedPlayerId: "",
        rememberAlias: false,
        edited: { score: 0, goals: 0, assists: 0, saves: 0, shots: 0 },
        original: { score: 0, goals: 0, assists: 0, saves: 0, shots: 0 },
        excludedFromGame: true,
        excludeReason:
          "Unassigned header entry — no observed participating car",
      },
    });
    for (const p of [...bluePlayers, ...orangePlayers]) {
      (gameStates[1].players as Record<string, unknown>)[p.replay_name] = {
        mappedPlayerId: p.mapped_player_id ?? "",
        rememberAlias: false,
        edited: { ...p.statistics },
        original: { ...p.statistics },
        excludedFromGame: false,
        excludeReason: null,
      };
    }

    const payload = await buildReplayImportPayload({
      matchId: "m1",
      response,
      gameStates,
      files: [
        {
          id: "f1",
          name: "g1.replay",
          file: new File(["x"], "g1.replay"),
          size: 1,
          hash: "a".repeat(64),
          status: "ready",
          error: null,
        } as never,
      ],
      seriesWarnings: [],
      contractVersion: "0.3.0",
    });

    const rows = payload.games[0].player_statistics;
    // six real participants, no excluded header row
    expect(rows.length).toBe(6);
    expect(rows.some((r) => r.player_id === "")).toBe(false);
    // verified demolitions included on each row
    const b1 = rows.find((r) => r.player_id === "p-b1");
    expect(b1?.demolitions_inflicted).toBe(1);
    expect(b1?.demolitions_taken).toBe(0);
    // raw parser result still retains the unassigned header + its raw values
    const retained = (
      payload.games[0].parser_result as ReplayGame
    ).players.find((p) => p.replay_name === "Lebyrinnn");
    expect(retained).toBeDefined();
    expect(retained?.team_color).toBe("spectator");
    expect(retained?.advanced_statistics?.demolitions_inflicted).toBeNull();
    // exclusion reason retained
    const exclusions = (payload.mappings as Record<string, unknown>)
      .exclusions as Array<Record<string, unknown>>;
    expect(exclusions.length).toBe(1);
    expect(exclusions[0].replay_name).toBe("Lebyrinnn");
  });

  it("unverified demolitions are null in the row but retained in parser_result", async () => {
    const p = mkPlayer({
      replay_name: "B1",
      team_color: "blue",
      mapped_player_id: "p-b1",
      advanced_statistics: { demolitions_inflicted: 7, demolitions_taken: 3 },
      metric_availability: { demolitions: { status: "unavailable" } },
    });
    const game = mkGame({
      game_number: 1,
      players: [
        p,
        ...[2, 3].map((n) =>
          mkPlayer({ replay_name: `B${n}`, mapped_player_id: `p-b${n}` }),
        ),
      ],
    });
    const response: ParseSeriesResponse = {
      contract_version: "0.3.0",
      review_status: "auto",
      game_count: 1,
      provisional_color_score: null,
      series_warnings: [],
      required_review: false,
      games: [game],
    };
    const gameStates = mkGameState({});
    for (const pp of game.players) {
      (gameStates[1].players as Record<string, unknown>)[pp.replay_name] = {
        mappedPlayerId: pp.mapped_player_id ?? "",
        rememberAlias: false,
        edited: { ...pp.statistics },
        original: { ...pp.statistics },
        excludedFromGame: false,
        excludeReason: null,
      };
    }
    const payload = await buildReplayImportPayload({
      matchId: "m1",
      response,
      gameStates,
      files: [
        {
          id: "f1",
          name: "g1.replay",
          file: new File(["x"], "g1.replay"),
          size: 1,
          hash: "a".repeat(64),
          status: "ready",
          error: null,
        } as never,
      ],
      seriesWarnings: [],
      contractVersion: "0.3.0",
    });
    const b1 = payload.games[0].player_statistics.find(
      (r) => r.player_id === "p-b1",
    );
    expect(b1?.demolitions_inflicted).toBeNull();
    // raw 7 still in parser_result
    expect(
      (payload.games[0].parser_result as ReplayGame).players[0]
        .advanced_statistics?.demolitions_inflicted,
    ).toBe(7);
  });

  it("0.2.0 response without advanced fields sends null demolitions and does not break", async () => {
    const p = mkPlayer({
      replay_name: "B1",
      team_color: "blue",
      mapped_player_id: "p-b1",
      advanced_statistics: undefined,
      metric_availability: undefined,
    });
    const game = mkGame({ game_number: 1, players: [p] });
    const response: ParseSeriesResponse = {
      contract_version: "0.2.0",
      review_status: "auto",
      game_count: 1,
      provisional_color_score: null,
      series_warnings: [],
      required_review: false,
      games: [game],
    };
    const gameStates = mkGameState({});
    (gameStates[1].players as Record<string, unknown>)["B1"] = {
      mappedPlayerId: "p-b1",
      rememberAlias: false,
      edited: { ...p.statistics },
      original: { ...p.statistics },
      excludedFromGame: false,
      excludeReason: null,
    };
    const payload = await buildReplayImportPayload({
      matchId: "m1",
      response,
      gameStates,
      files: [
        {
          id: "f1",
          name: "g1.replay",
          file: new File(["x"], "g1.replay"),
          size: 1,
          hash: "a".repeat(64),
          status: "ready",
          error: null,
        } as never,
      ],
      seriesWarnings: [],
      contractVersion: "0.2.0",
    });
    const b1 = payload.games[0].player_statistics[0];
    expect(b1.demolitions_inflicted).toBeNull();
    expect(b1.demolitions_taken).toBeNull();
  });
});
