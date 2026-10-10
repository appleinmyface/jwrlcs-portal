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
  it("emits per-game player_mappings (six included) and excluded_parser_players for unresolved entries", async () => {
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

    const payload = await buildReplayImportPayload({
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
    const legacyPayload = await buildReplayImportPayload({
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

  it("rejects a SHA-256 mismatch between the uploaded-file hash and parser_result.replay_hash_sha256 (does not overwrite the file hash with the parser hash)", async () => {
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
    await expect(
      buildReplayImportPayload({
        matchId: "m1",
        response,
        gameStates,
        files: [fileWithDifferentHash("g1.replay")],
        seriesWarnings: [],
        contractVersion: "0.3.0",
      }),
    ).rejects.toThrow();

    // Matching hashes (case-insensitive, format normalization) still pass and
    // submit the uploaded-file hash — never the parser hash to force a pass.
    const matching = await buildReplayImportPayload({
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
    // The submitted hash is the uploaded-file hash, lowercased (hex format
    // normalization); it is never the parser hash substituted to force a pass.
    expect(matching.games[0].sha256).toBe("b".repeat(64));
    expect(matching.games[0].sha256.toLowerCase()).toBe(
      matching.games[0].parser_result.replay_hash_sha256.toLowerCase(),
    );
  });

  // Shared six-participant game (3 per team) with car_observed + verified demos,
  // used by the SHA-256 provenance tests below. The parser-retained hash is the
  // real SHA-256 of the bytes the uploaded File carries, so the queue hash, the
  // recomputed-from-File hash, and the parser hash all agree by construction.
  function mkSixPlayerGame(replayHash: string): {
    response: ParseSeriesResponse;
    gameStates: Record<number, GameReviewState>;
  } {
    const mk = (replay_name: string, team_color: "blue" | "orange") =>
      mkPlayer({
        replay_name,
        team_color,
        mapped_player_id: `p-${replay_name.toLowerCase()}`,
        platform_user_id: `acct-${replay_name.toLowerCase()}`,
        participation: { status: "car_observed" },
        advanced_statistics: { demolitions_inflicted: 1, demolitions_taken: 0 },
        metric_availability: { demolitions: { status: "verified" } },
      });
    const bluePlayers = ["B1", "B2", "B3"].map((n) => mk(n, "blue"));
    const orangePlayers = ["O1", "O2", "O3"].map((n) => mk(n, "orange"));
    const game = mkGame({
      game_number: 1,
      replay_hash_sha256: replayHash,
      source_file_name: "g1.replay",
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
    return { response, gameStates };
  }

  // jsdom's File lacks arrayBuffer(); give the recompute path a File whose
  // arrayBuffer() resolves to the supplied bytes so sha256Hex can run.
  function fileWithArrayBuffer(name: string, bytes: Uint8Array): File {
    const f = new File([bytes as BlobPart], name);
    Object.defineProperty(f, "arrayBuffer", {
      value: async () => bytes.buffer.slice(0),
      configurable: true,
    });
    return f;
  }

  it("recomputes the uploaded-file SHA-256 from the original File when the queue hash is missing (never substitutes the parser hash)", async () => {
    // bytes whose real SHA-256 is "a"*64 is impossible — instead use a known
    // pair: build the File from a fixed payload and set the parser hash to the
    // real hash of those bytes by computing it here.
    const bytes = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    const realHex = Array.from(new Uint8Array(digest), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("");
    const { response, gameStates } = mkSixPlayerGame(realHex);
    // Queue entry has NO hash (null) but carries the original File — the
    // builder must recompute the hash from that File, not fall back to the
    // parser hash.
    const payload = await buildReplayImportPayload({
      matchId: "m1",
      response,
      gameStates,
      files: [
        {
          id: "f1",
          name: "g1.replay",
          file: fileWithArrayBuffer("g1.replay", bytes),
          size: bytes.length,
          hash: null, // missing queue hash → recompute from File
          status: "hashing",
          error: null,
        } as never,
      ],
      seriesWarnings: [],
      contractVersion: "0.3.0",
    });
    expect(payload.games[0].sha256).toBe(realHex);
    expect(payload.games[0].sha256).toBe(
      payload.games[0].parser_result.replay_hash_sha256,
    );
  });

  it("blocks import when no uploaded-file hash is available and there is no File to recompute from (re-upload message)", async () => {
    const { response, gameStates } = mkSixPlayerGame("a".repeat(64));
    // No file at all for this game — the builder cannot compute a hash and
    // must refuse (it never substitutes the parser hash).
    await expect(
      buildReplayImportPayload({
        matchId: "m1",
        response,
        gameStates,
        files: [
          {
            id: "f1",
            name: "other.replay", // different name — no match for g1.replay
            file: new File(["x"], "other.replay"),
            size: 1,
            hash: "a".repeat(64),
            status: "ready",
            error: null,
          } as never,
        ],
        seriesWarnings: [],
        contractVersion: "0.3.0",
      }),
    ).rejects.toThrow(/Re-upload this replay to verify its file hash/);
  });

  it("blocks import when the uploaded-file hash is malformed (not 64-char hex)", async () => {
    const { response, gameStates } = mkSixPlayerGame("a".repeat(64));
    // The queue hash is present but malformed (length !== 64), so the builder
    // recomputes from the File. The File carries bytes whose real SHA-256 ≠
    // "a"*64, so the parser-hash mismatch blocks the import — never the
    // malformed value, and never the parser hash substituted.
    await expect(
      buildReplayImportPayload({
        matchId: "m1",
        response,
        gameStates,
        files: [
          {
            id: "f1",
            name: "g1.replay",
            file: fileWithArrayBuffer("g1.replay", new Uint8Array([9])),
            size: 1,
            hash: "not-a-valid-hex-hash", // wrong length + non-hex → recompute
            status: "ready",
            error: null,
          } as never,
        ],
        seriesWarnings: [],
        contractVersion: "0.3.0",
      }),
    ).rejects.toThrow(/does not match the parser-retained replay hash/);
  });
});
