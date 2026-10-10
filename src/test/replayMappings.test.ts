/**
 * Focused tests for the 0.3.0 per-game player_mappings + excluded_parser_players
 * payload structure produced by buildReplayImportPayload.
 */
import { describe, it, expect } from "vitest";
import {
  type ReplayPlayer,
  type ReplayGame,
  type ParseSeriesResponse,
} from "@/lib/replay/types";
import { buildReplayImportPayload } from "@/lib/supabase/replayImport";
import type { GameReviewState } from "@/components/admin/replay/reviewHelpers";
import type { ReplayFileEntry } from "@/lib/replay/validation";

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

const fileEntry = (name: string): ReplayFileEntry =>
  ({
    id: "f1",
    name,
    file: new File(["x"], name),
    size: 1,
    hash: "a".repeat(64),
    status: "ready",
    error: null,
  }) as never;

describe("buildReplayImportPayload — 0.3.0 player_mappings + excluded_parser_players", () => {
  it("emits per-game player_mappings (six included) and excluded_parser_players for unresolved entries", () => {
    const bluePlayers = [1, 2, 3].map((n) =>
      mkPlayer({
        replay_name: `B${n}`,
        team_color: "blue",
        mapped_player_id: `p-b${n}`,
        platform_user_id: `acct-b${n}`,
        participation: { status: "car_observed" },
        advanced_statistics: { demolitions_inflicted: n, demolitions_taken: 0 },
        metric_availability: { demolitions: { status: "verified" } },
      }),
    );
    const orangePlayers = [1, 2, 3].map((n) =>
      mkPlayer({
        replay_name: `O${n}`,
        team_color: "orange",
        mapped_player_id: `p-o${n}`,
        platform_user_id: `acct-o${n}`,
        participation: { status: "car_observed" },
        advanced_statistics: { demolitions_inflicted: n, demolitions_taken: 0 },
        metric_availability: { demolitions: { status: "verified" } },
      }),
    );
    // Unresolved header entry: no platform_user_id, no car observed.
    const leby = mkPlayer({
      replay_name: "Lebyrinnn",
      team_color: "spectator" as never,
      mapped_player_id: null,
      platform_user_id: null,
      participation: { status: "spectator" },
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
        excludeReason: "Unassigned header — no observed participating car",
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

    const payload = buildReplayImportPayload({
      matchId: "m1",
      response,
      gameStates,
      files: [fileEntry("g1.replay")],
      seriesWarnings: [],
      contractVersion: "0.3.0",
    });

    const g0 = payload.games[0];
    // Advanced game: both arrays present.
    expect(g0.player_mappings).toBeDefined();
    expect(g0.excluded_parser_players).toBeDefined();
    const mappings = g0.player_mappings!;
    const included = mappings.filter((m) => !m.excluded);
    // Six included participants, 3 per team.
    expect(included.length).toBe(6);
    expect(included.filter((m) => m.season_team_id === "st-blue").length).toBe(
      3,
    );
    expect(
      included.filter((m) => m.season_team_id === "st-orange").length,
    ).toBe(3);
    // Account IDs preserved as strings.
    for (const m of mappings) {
      expect(typeof m.platform_user_id).toBe("string");
      expect(m.platform_user_id.length).toBeGreaterThan(0);
    }
    // Excluded_parser_players retains the complete raw unresolved object + reason.
    const epp = g0.excluded_parser_players!;
    const lebyEpp = epp.find(
      (e) => e.parser_player.replay_name === "Lebyrinnn",
    );
    expect(lebyEpp).toBeDefined();
    expect((lebyEpp?.reason ?? "").length).toBeGreaterThan(0);
    expect(lebyEpp?.parser_player.team_color).toBe("spectator");
    // sha256 matches parser_result.replay_hash_sha256.
    expect(g0.sha256).toBe(g0.parser_result.replay_hash_sha256);
    // No stat row for the excluded/unresolved header.
    expect(g0.player_statistics.length).toBe(6);
    expect(g0.player_statistics.some((r) => r.player_id === "")).toBe(false);
    // Legacy 0.2.0 game must NOT get player_mappings (would wrongly activate validation).
    const legacyPayload = buildReplayImportPayload({
      matchId: "m2",
      response: {
        ...response,
        contract_version: "0.2.0",
        games: [
          mkGame({
            game_number: 1,
            players: [1, 2, 3].map((n) =>
              mkPlayer({
                replay_name: `B${n}`,
                team_color: "blue",
                mapped_player_id: `p-b${n}`,
                platform_user_id: `acct-b${n}`,
              }),
            ),
          }),
        ],
      },
      gameStates: mkGameState({}),
      files: [fileEntry("g1.replay")],
      seriesWarnings: [],
      contractVersion: "0.2.0",
    });
    expect(legacyPayload.games[0].player_mappings).toBeUndefined();
    expect(legacyPayload.games[0].excluded_parser_players).toBeUndefined();
  });

  it("rejects a SHA-256 mismatch between the uploaded-file hash and parser_result.replay_hash_sha256 (does not overwrite the file hash with the parser hash)", () => {
    const bluePlayers = [1, 2, 3].map((n) =>
      mkPlayer({
        replay_name: `B${n}`,
        team_color: "blue",
        mapped_player_id: `p-b${n}`,
        platform_user_id: `acct-b${n}`,
        participation: { status: "car_observed" },
      }),
    );
    const orangePlayers = [1, 2, 3].map((n) =>
      mkPlayer({
        replay_name: `O${n}`,
        team_color: "orange",
        mapped_player_id: `p-o${n}`,
        platform_user_id: `acct-o${n}`,
        participation: { status: "car_observed" },
      }),
    );
    const game = mkGame({
      game_number: 1,
      // parser-retained hash differs from the uploaded-file hash
      replay_hash_sha256: "b".repeat(64),
      players: [...bluePlayers, ...orangePlayers],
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
    // The uploaded file carries a DIFFERENT hash than the parser retained.
    const fileWithDifferentHash = (name: string): ReplayFileEntry =>
      ({
        id: "f1",
        name,
        file: new File(["x"], name),
        size: 1,
        hash: "a".repeat(64), // uploaded-file hash ≠ parser hash ("b"*64)
        status: "ready",
        error: null,
      }) as never;
    expect(() =>
      buildReplayImportPayload({
        matchId: "m1",
        response,
        gameStates,
        files: [fileWithDifferentHash("g1.replay")],
        seriesWarnings: [],
        contractVersion: "0.3.0",
      }),
    ).toThrow();

    // Matching hashes (case-insensitive, format normalization) still pass and
    // submit the uploaded-file hash — never the parser hash to force a pass.
    const matching = buildReplayImportPayload({
      matchId: "m1",
      response,
      gameStates,
      files: [
        {
          id: "f1",
          name: "g1.replay",
          file: new File(["x"], "g1.replay"),
          size: 1,
          hash: "B".repeat(64), // uppercase normalization of parser hash
          status: "ready",
          error: null,
        } as never,
      ],
      seriesWarnings: [],
      contractVersion: "0.3.0",
    });
    expect(matching.games[0].sha256).toBe("B".repeat(64));
    expect(matching.games[0].sha256.toLowerCase()).toBe(
      matching.games[0].parser_result.replay_hash_sha256.toLowerCase(),
    );
  });
});
