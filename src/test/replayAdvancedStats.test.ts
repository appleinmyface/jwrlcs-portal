/**
 * Focused tests for the 0.3.0 parser advanced-statistics availability
 * contract and the exclusion-reason import payload — pure functions only, no
 * network and no database writes.
 *
 * These exercise the exact structured availability shape the deployed 0.3.0
 * parser returns: `players[].metric_availability.demolitions.status`. Only
 * `status === "verified"` exposes a value as a verified statistic; any other
 * status (unavailable / unsupported / experimental / unrecognized) keeps the
 * raw value in `parser_result` but reports the metric as `null` (unavailable).
 * Per-player availability is authoritative for that player, so a game-level
 * "partial" status never blanket-disables a player's own verified metric.
 */
import { describe, it, expect } from "vitest";
import {
  readAdvancedStat,
  readPlayerAdvancedStat,
  isMetricVerified,
  type ParseSeriesResponse,
  type ReplayGame,
  type ReplayPlayer,
  type MetricAvailability,
} from "@/lib/replay/types";
import { validateParseResponse } from "@/lib/replay/client";
import { buildReplayImportPayload } from "@/lib/supabase/replayImport";
import type { GameReviewState } from "@/components/admin/replay/reviewHelpers";
import type { SeriesWarningItem } from "@/lib/replay/types";
import type { ReplayFileEntry } from "@/lib/replay/validation";

/* ── Helpers ───────────────────────────────────────────────────────────── */

function mkPlayer(over: Partial<ReplayPlayer>): ReplayPlayer {
  return {
    replay_name: over.replay_name ?? "Player1",
    platform: over.platform ?? "Steam",
    platform_user_id: over.platform_user_id ?? "7654321",
    team_color: over.team_color ?? "blue",
    mapped_player_id: over.mapped_player_id ?? "p-uuid-1",
    identity_status: over.identity_status ?? "matched",
    statistics: over.statistics ?? {
      score: 400,
      goals: 2,
      assists: 1,
      saves: 3,
      shots: 5,
    },
    advanced_statistics: over.advanced_statistics,
    metric_availability: over.metric_availability,
  };
}

function mkGame(over: Partial<ReplayGame>): ReplayGame {
  return {
    game_number: over.game_number ?? 1,
    replay_hash_sha256: over.replay_hash_sha256 ?? "a".repeat(64),
    replay_id: over.replay_id ?? null,
    source_file_name: over.source_file_name ?? "g1.replay",
    replay_name: over.replay_name ?? "Game 1",
    played_at_local: over.played_at_local ?? "2026-10-01T18:00:00Z",
    map_code: over.map_code ?? "DFH",
    team_size: over.team_size ?? 3,
    team_mapping: over.team_mapping ?? null,
    final_score: over.final_score ?? { blue: 2, orange: 1 },
    winner_color: over.winner_color ?? "blue",
    players: over.players ?? [],
    warnings: over.warnings ?? [],
    review_status: over.review_status ?? "auto",
    duration_seconds: over.duration_seconds ?? 300,
    overtime_seconds: over.overtime_seconds ?? null,
    advanced_metrics: over.advanced_metrics,
  };
}

function mkResponse(over: Partial<ParseSeriesResponse>): ParseSeriesResponse {
  return {
    contract_version: over.contract_version ?? "0.3.0",
    review_status: over.review_status ?? "auto",
    game_count: over.game_count ?? 1,
    provisional_color_score: over.provisional_color_score ?? null,
    series_warnings: over.series_warnings ?? [],
    required_review: over.required_review ?? false,
    games: over.games ?? [],
  };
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

const dem = (value: number | null, status: string): MetricAvailability => ({
  status,
});

/* ── isMetricVerified (0.3.0 structured status) ────────────────────────── */

describe("isMetricVerified (structured availability status)", () => {
  it('exposes the value only when status === "verified"', () => {
    expect(isMetricVerified({ status: "verified" })).toBe(true);
  });

  it('rejects "unavailable", "unsupported", "experimental"', () => {
    expect(isMetricVerified({ status: "unavailable" })).toBe(false);
    expect(isMetricVerified({ status: "unsupported" })).toBe(false);
    expect(isMetricVerified({ status: "experimental" })).toBe(false);
  });

  it("rejects an unrecognized status string", () => {
    expect(isMetricVerified({ status: "partial_replay" })).toBe(false);
    expect(isMetricVerified({ status: "weird-unknown" })).toBe(false);
  });

  it("rejects missing/unknown availability without defaulting to verified", () => {
    expect(isMetricVerified({})).toBe(false);
    expect(isMetricVerified(undefined)).toBe(false);
    expect(isMetricVerified(null)).toBe(false);
  });

  it("tolerates legacy bare booleans", () => {
    expect(isMetricVerified(true)).toBe(true);
    expect(isMetricVerified(false)).toBe(false);
  });
});

/* ── readAdvancedStat (null / zero / absent fidelity) ───────────────────── */

describe("readAdvancedStat", () => {
  it("preserves a real zero as 0", () => {
    expect(readAdvancedStat(0)).toBe(0);
  });
  it("preserves a positive count", () => {
    expect(readAdvancedStat(4)).toBe(4);
  });
  it("preserves null as unavailable", () => {
    expect(readAdvancedStat(null)).toBeNull();
  });
  it("preserves absent as undefined", () => {
    expect(readAdvancedStat(undefined)).toBeUndefined();
  });
});

/* ── readPlayerAdvancedStat (the 6 required cases) ──────────────────────── */

describe("readPlayerAdvancedStat — 0.3.0 structured availability", () => {
  const opts = { availabilityKey: "demolitions" };

  // 1. Verified zero — a real zero with verified status stays 0.
  it("verified zero stays 0 (not coerced to unavailable)", () => {
    const p = mkPlayer({
      advanced_statistics: { demolitions_inflicted: 0 },
      metric_availability: { demolitions: dem(0, "verified") },
    });
    expect(readPlayerAdvancedStat(p, "demolitions_inflicted", opts)).toBe(0);
  });

  // 2. Verified positive — an observed count with verified status is returned.
  it("verified positive count is returned", () => {
    const p = mkPlayer({
      advanced_statistics: { demolitions_inflicted: 3 },
      metric_availability: { demolitions: dem(3, "verified") },
    });
    expect(readPlayerAdvancedStat(p, "demolitions_inflicted", opts)).toBe(3);
  });

  // 3. Unavailable metric with a numeric raw value — the stale number is NOT
  //    exposed; it stays only in advanced_statistics/parser_result.
  it("unavailable metric with a numeric raw value reports null", () => {
    const p = mkPlayer({
      advanced_statistics: { demolitions_inflicted: 2 },
      metric_availability: { demolitions: dem(2, "unavailable") },
    });
    expect(readPlayerAdvancedStat(p, "demolitions_inflicted", opts)).toBeNull();
    // raw value is still present on the retained object
    expect(p.advanced_statistics?.demolitions_inflicted).toBe(2);
  });

  // 4. Unsupported / unknown status — never silently becomes verified.
  it("unsupported status reports null (never verified)", () => {
    const pUnsupported = mkPlayer({
      advanced_statistics: { demolitions_inflicted: 5 },
      metric_availability: { demolitions: dem(5, "unsupported") },
    });
    expect(
      readPlayerAdvancedStat(pUnsupported, "demolitions_inflicted", opts),
    ).toBeNull();

    const pUnknown = mkPlayer({
      advanced_statistics: { demolitions_inflicted: 5 },
      metric_availability: { demolitions: dem(5, "not_a_real_status") },
    });
    expect(
      readPlayerAdvancedStat(pUnknown, "demolitions_inflicted", opts),
    ).toBeNull();
  });

  // 5. Partial game with valid player demos — a game-level "partial" status
  //    does NOT erase a player's own verified metric.
  it("partial game with a player's verified metric keeps that player's value", () => {
    const gameAvailability = { demolitions: { status: "partial_replay" } };
    const p1 = mkPlayer({
      replay_name: "VerifiedOne",
      advanced_statistics: { demolitions_inflicted: 1 },
      metric_availability: { demolitions: dem(1, "verified") },
    });
    const p2 = mkPlayer({
      replay_name: "UnavailableOne",
      advanced_statistics: { demolitions_inflicted: 7 },
      metric_availability: { demolitions: dem(7, "unavailable") },
    });
    // Per-player availability governs each player; the game "partial" status
    // does not override a player's own verified/unavailable status.
    expect(
      readPlayerAdvancedStat(p1, "demolitions_inflicted", {
        availabilityKey: "demolitions",
        gameAvailability,
      }),
    ).toBe(1);
    expect(
      readPlayerAdvancedStat(p2, "demolitions_inflicted", {
        availabilityKey: "demolitions",
        gameAvailability,
      }),
    ).toBeNull();
  });

  // 6. A 0.2.0 response without advanced fields — no advanced_statistics and
  //    no metric_availability; the metric is absent (undefined), never zero.
  it("0.2.0 response without advanced fields reports undefined", () => {
    const p = mkPlayer({
      advanced_statistics: undefined,
      metric_availability: undefined,
    });
    expect(
      readPlayerAdvancedStat(p, "demolitions_inflicted", opts),
    ).toBeUndefined();
  });
});

/* ── validateParseResponse still accepts 0.2.0/0.3.0 and rejects others ── */

describe("validateParseResponse", () => {
  it("accepts 0.2.0 and 0.3.0", () => {
    expect(
      validateParseResponse(
        mkResponse({ contract_version: "0.2.0", games: [mkGame({})] }),
      ),
    ).toBeNull();
    expect(
      validateParseResponse(
        mkResponse({ contract_version: "0.3.0", games: [mkGame({})] }),
      ),
    ).toBeNull();
  });
  it("rejects an unsupported version", () => {
    const err = validateParseResponse(
      mkResponse({ contract_version: "0.4.0", games: [mkGame({})] }),
    );
    expect(err).toMatch(/Unsupported parser contract version/);
  });
});

/* ── Exclusion reason retained in the import payload ───────────────────── */

describe("buildReplayImportPayload exclusion reason", () => {
  it("records the excluded entry's reason without creating a stat row", async () => {
    const leby = mkPlayer({
      replay_name: "Lebyrinnn",
      team_color: "spectator" as never, // unassigned header — not a participant
      mapped_player_id: null,
      advanced_statistics: {
        demolitions_inflicted: null,
        demolitions_taken: null,
      },
      metric_availability: { demolitions: { status: "unavailable" } },
      statistics: { score: 0, goals: 0, assists: 0, saves: 0, shots: 0 },
    });
    const blue1 = mkPlayer({ replay_name: "Blue1", team_color: "blue" });
    const blue2 = mkPlayer({
      replay_name: "Blue2",
      team_color: "blue",
      mapped_player_id: "p-2",
    });
    const blue3 = mkPlayer({
      replay_name: "Blue3",
      team_color: "blue",
      mapped_player_id: "p-3",
    });
    const orange1 = mkPlayer({
      replay_name: "Orange1",
      team_color: "orange",
      mapped_player_id: "p-4",
    });
    const orange2 = mkPlayer({
      replay_name: "Orange2",
      team_color: "orange",
      mapped_player_id: "p-5",
    });
    const orange3 = mkPlayer({
      replay_name: "Orange3",
      team_color: "orange",
      mapped_player_id: "p-6",
    });
    const game = mkGame({
      game_number: 1,
      players: [leby, blue1, blue2, blue3, orange1, orange2, orange3],
      warnings: [
        {
          code: "TEAM_SIZE",
          severity: "warning",
          message: "Team size four observed",
        },
      ],
    });
    const response = mkResponse({
      contract_version: "0.3.0",
      games: [game],
      game_count: 1,
    });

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
      Blue1: {
        mappedPlayerId: "p-1",
        rememberAlias: false,
        edited: { score: 400, goals: 2, assists: 1, saves: 3, shots: 5 },
        original: { score: 400, goals: 2, assists: 1, saves: 3, shots: 5 },
        excludedFromGame: false,
        excludeReason: null,
      },
      Blue2: {
        mappedPlayerId: "p-2",
        rememberAlias: false,
        edited: { score: 0, goals: 0, assists: 0, saves: 0, shots: 0 },
        original: { score: 0, goals: 0, assists: 0, saves: 0, shots: 0 },
        excludedFromGame: false,
        excludeReason: null,
      },
      Blue3: {
        mappedPlayerId: "p-3",
        rememberAlias: false,
        edited: { score: 0, goals: 0, assists: 0, saves: 0, shots: 0 },
        original: { score: 0, goals: 0, assists: 0, saves: 0, shots: 0 },
        excludedFromGame: false,
        excludeReason: null,
      },
      Orange1: {
        mappedPlayerId: "p-4",
        rememberAlias: false,
        edited: { score: 0, goals: 0, assists: 0, saves: 0, shots: 0 },
        original: { score: 0, goals: 0, assists: 0, saves: 0, shots: 0 },
        excludedFromGame: false,
        excludeReason: null,
      },
      Orange2: {
        mappedPlayerId: "p-5",
        rememberAlias: false,
        edited: { score: 0, goals: 0, assists: 0, saves: 0, shots: 0 },
        original: { score: 0, goals: 0, assists: 0, saves: 0, shots: 0 },
        excludedFromGame: false,
        excludeReason: null,
      },
      Orange3: {
        mappedPlayerId: "p-6",
        rememberAlias: false,
        edited: { score: 0, goals: 0, assists: 0, saves: 0, shots: 0 },
        original: { score: 0, goals: 0, assists: 0, saves: 0, shots: 0 },
        excludedFromGame: false,
        excludeReason: null,
      },
    });

    const files: ReplayFileEntry[] = [
      {
        id: "f1",
        name: "g1.replay",
        file: new File(["x"], "g1.replay"),
        size: 1,
        hash: "a".repeat(64),
        status: "ready",
        error: null,
      },
    ];
    const seriesWarnings: SeriesWarningItem[] = [
      { message: "Team size four observed", acknowledged: true },
    ];

    const payload = await buildReplayImportPayload({
      matchId: "m1",
      response,
      gameStates,
      files,
      seriesWarnings,
      contractVersion: "0.3.0",
    });

    // Six real participants create stat rows; the excluded header does not.
    const rows = payload.games[0].player_statistics;
    expect(rows.length).toBe(6);
    expect(rows.some((r) => r.player_id === "")).toBe(false);
    expect(rows.map((r) => r.player_id).sort()).toEqual(
      ["p-1", "p-2", "p-3", "p-4", "p-5", "p-6"].sort(),
    );

    // The excluded entry is retained in the original parser result.
    const retained = (
      payload.games[0].parser_result as ReplayGame
    ).players.find((p) => p.replay_name === "Lebyrinnn");
    expect(retained).toBeDefined();
    expect(retained?.team_color).toBe("spectator");

    // The exclusion reason is recorded in the mappings, not lost.
    const map = payload.mappings as Record<string, unknown>;
    const exclusions = map.exclusions as Array<Record<string, unknown>>;
    expect(exclusions.length).toBe(1);
    expect(exclusions[0].replay_name).toBe("Lebyrinnn");
    expect(exclusions[0].reason).toBe(
      "Unassigned header entry — no observed participating car",
    );

    // The players mapping also flags the exclusion for audit.
    const mappedPlayers = map.players as Array<Record<string, unknown>>;
    const lebyMap = mappedPlayers.find((m) => m.replay_name === "Lebyrinnn");
    expect(lebyMap?.excluded_from_game).toBe(true);
  });
});
