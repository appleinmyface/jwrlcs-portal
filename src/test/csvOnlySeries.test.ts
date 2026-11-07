/**
 * CSV-only series regression test.
 *
 * Reproduces the live failure: a six-game CSV with ZERO replay files and ZERO
 * existing games. The parser response is a stub with an empty games array; the
 * ordered mixed series carries six manual games.
 *
 * Verifies the mounted review + submission path end to end:
 *   - computeImportReadiness enables Import once the manual series is valid
 *     (it does NOT require a parsed replay or a non-empty parser response).
 *   - computeMixedSeriesScore attributes wins by season_team_id so the
 *     NBD-vs-Eternity series shows 2–4 (not 0–0).
 *   - buildReplayImportPayload builds six ordered manual payloads (1..6) with
 *     36 player-statistics rows, then mergeOrderedGames + freezeSubmission +
 *     submitWithRetry send ONE mocked RPC whose games carry consecutive
 *     game_numbers 1..6, source_type "manual", and NO replay-only keys.
 *
 * The Supabase client is mocked so no real league data is written.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  insertManualGame,
  computeMixedSeriesScore,
  validateManualGame,
  validateSeriesOrder,
  forbiddenKeysPresent,
  buildOrderedGameNumbers,
  type ManualGameEntry,
  type SeriesGame,
} from "@/lib/replay/mixedSeries";
import type { ParseSeriesResponse } from "@/lib/replay/types";
import type { GameReviewState } from "@/components/admin/replay/reviewHelpers";
import { computeImportReadiness } from "@/components/admin/replay/replayImportReadiness";
import { buildReplayImportPayload } from "@/lib/supabase/replayImport";
import { mergeOrderedGames } from "@/lib/replay/mixedSeriesPayload";
import { freezeSubmission, submitWithRetry } from "@/lib/replay/atomicSave";

// ── Mock the Supabase client so importReplaySeries never hits the network. ──
const rpcMock = vi.fn();
vi.mock("@/lib/supabase/config", () => ({
  isSupabaseConfigured: true,
  supabaseUrl: "https://test.supabase.co",
  supabasePublishableKey: "test-key",
}));
vi.mock("@/lib/supabase/client", () => ({
  getSupabaseClient: () => ({
    rpc: rpcMock,
  }),
}));

// ── Fixtures ───────────────────────────────────────────────────────────────
// Home = NBD Esports, Away = Eternity. Six manual games whose scores yield
// NBD 2–4 Eternity.
const HOME = "st-nbd";
const AWAY = "st-eternity";

// Six distinct eligible roster ids, three per team.
const NBD_PLAYERS = ["nbd-1", "nbd-2", "nbd-3"];
const ETRN_PLAYERS = ["etrn-1", "etrn-2", "etrn-3"];
const eligiblePlayerIds = new Set<string>([...NBD_PLAYERS, ...ETRN_PLAYERS]);

const gameStates: Record<number, GameReviewState> = {};

// Per-game blue(NBD) / orange(Eternity) scores. orange wins games 1,2,4,6;
// blue wins games 3,5 → NBD 2, Eternity 4.
const SCORES: Array<[number, number]> = [
  [1, 2],
  [1, 2],
  [2, 1],
  [1, 2],
  [2, 1],
  [1, 2],
];

function mkPlayers(): ManualGameEntry["players"] {
  return [
    ...NBD_PLAYERS.map((pid) => ({
      player_id: pid,
      season_team_id: HOME,
      raw_name: `nbd:${pid}`,
      score: 300,
      goals: 1,
      assists: 0,
      saves: 1,
      shots: 3,
    })),
    ...ETRN_PLAYERS.map((pid) => ({
      player_id: pid,
      season_team_id: AWAY,
      raw_name: `eternity:${pid}`,
      score: 250,
      goals: 0,
      assists: 1,
      saves: 0,
      shots: 2,
    })),
  ];
}

function mkManualGame(
  blue: number,
  orange: number,
): Omit<ManualGameEntry, "stableId"> {
  return {
    blue_season_team_id: HOME,
    orange_season_team_id: AWAY,
    blue_score: blue,
    orange_score: orange,
    played_at: "2026-11-07T19:00:00-05:00",
    reason: "Replay unavailable; entered from postgame scoreboard screenshots.",
    players: mkPlayers(),
  };
}

const REPLAY_ONLY_KEYS = [
  "sha256",
  "source_filename",
  "parser_result",
  "parser_name",
  "parser_version",
  "storage_path",
  "duration_seconds",
  "overtime_seconds",
  "unresolved_aliases",
  "player_mappings",
  "excluded_parser_players",
];

describe("CSV-only six-game series (zero replays)", () => {
  beforeEach(() => {
    rpcMock.mockReset();
    rpcMock.mockResolvedValue({
      data: {
        games_created: 6,
        player_statistics_created: 36,
        home_series_wins: 2,
        away_series_wins: 4,
        winner_season_team_id: AWAY,
      },
      error: null,
    });
  });

  it("builds a six-game manual series from the CSV", () => {
    let series: SeriesGame[] = [];
    for (const [blue, orange] of SCORES) {
      const { series: next } = insertManualGame(
        series,
        mkManualGame(blue, orange),
        series.length,
      );
      series = next;
    }
    expect(series).toHaveLength(6);
    expect(series.every((sg) => sg.kind === "manual")).toBe(true);
  });

  it("maps the series score as NBD 2–4 Eternity (by season_team_id)", () => {
    let series: SeriesGame[] = [];
    for (const [blue, orange] of SCORES) {
      const { series: next } = insertManualGame(
        series,
        mkManualGame(blue, orange),
        series.length,
      );
      series = next;
    }
    const score = computeMixedSeriesScore(series, gameStates, HOME, AWAY);
    expect(score).toEqual({ home: 2, away: 4 });
  });

  it("passes per-game validation with valid manual fields", () => {
    let series: SeriesGame[] = [];
    for (const [blue, orange] of SCORES) {
      const { series: next } = insertManualGame(
        series,
        mkManualGame(blue, orange),
        series.length,
      );
      series = next;
    }
    series.forEach((sg) => {
      if (sg.kind !== "manual") return;
      const probs = validateManualGame(sg.manual, eligiblePlayerIds, {
        blue: sg.manual.blue_season_team_id,
        orange: sg.manual.orange_season_team_id,
      });
      expect(probs).toHaveLength(0);
    });
    const orderProblems = validateSeriesOrder(
      series,
      gameStates,
      7,
      HOME,
      AWAY,
    );
    expect(orderProblems).toHaveLength(0);
  });

  it("enables import with zero replays once the manual series is valid", () => {
    let series: SeriesGame[] = [];
    for (const [blue, orange] of SCORES) {
      const { series: next } = insertManualGame(
        series,
        mkManualGame(blue, orange),
        series.length,
      );
      series = next;
    }
    // Stub parser response: CSV-only, zero replay games.
    const response: ParseSeriesResponse = {
      contract_version: "0.3.0",
      review_status: "review",
      game_count: 0,
      provisional_color_score: null,
      series_warnings: [],
      required_review: true,
      games: [],
    };
    const readiness = computeImportReadiness({
      response,
      selectedMatch: { best_of: 7 },
      gameStates,
      seriesWarnings: [],
      isImporting: false,
      phase: "review",
      series,
      eligiblePlayerIds,
      homeSeasonTeamId: HOME,
      awaySeasonTeamId: AWAY,
    });
    expect(readiness.canImport).toBe(true);
    expect(readiness.blockers).toHaveLength(0);
  });

  it("submits one RPC with six ordered manual games and 36 stat rows", async () => {
    let series: SeriesGame[] = [];
    for (const [blue, orange] of SCORES) {
      const { series: next } = insertManualGame(
        series,
        mkManualGame(blue, orange),
        series.length,
      );
      series = next;
    }
    const response: ParseSeriesResponse = {
      contract_version: "0.3.0",
      review_status: "review",
      game_count: 0,
      provisional_color_score: null,
      series_warnings: [],
      required_review: true,
      games: [],
    };

    // Same preparation path as AdminReplayImport.runImport (no replay files).
    let payload = await buildReplayImportPayload({
      matchId: "match-csv",
      response,
      gameStates,
      files: [],
      seriesWarnings: [],
      contractVersion: "0.3.0",
      series,
    });

    // runImport re-merges by game_number so array position + 1 === game_number.
    const replayGames = payload.games.filter(
      (g): g is (typeof payload.games)[number] =>
        "parser_result" in (g as unknown as Record<string, unknown>),
    );
    const manualGames = payload.games.filter(
      (g) => !("parser_result" in (g as unknown as Record<string, unknown>)),
    ) as Array<{ game_number: number }>;
    payload = {
      ...payload,
      games: mergeOrderedGames(
        replayGames as Array<{ game_number: number }>,
        manualGames,
      ) as typeof payload.games,
    };

    const frozen = freezeSubmission(payload);
    const res = await submitWithRetry(frozen, {
      timeoutMs: 5000,
      maxRetries: 0,
    });

    expect(res.error).toBeNull();
    expect(res.data?.games_created).toBe(6);
    expect(rpcMock).toHaveBeenCalledTimes(1);
    expect(rpcMock.mock.calls[0][0]).toBe("import_replay_series");
    const sentGames = rpcMock.mock.calls[0][1].payload.games as Array<
      Record<string, unknown>
    >;

    // Six ordered manual games, array position + 1 === game_number.
    expect(sentGames).toHaveLength(6);
    sentGames.forEach((g, i) => expect(g.game_number).toBe(i + 1));

    // Every game is manual and omits replay-only keys.
    sentGames.forEach((g, i) => {
      expect("parser_result" in g).toBe(false);
      expect(g.source_type).toBe("manual");
      expect(typeof g.source_reason).toBe("string");
      expect((g.source_reason as string).trim().length).toBeGreaterThan(0);
      const statRows = g.player_statistics as unknown[];
      expect(statRows).toHaveLength(6);
      // No replay-only keys present.
      REPLAY_ONLY_KEYS.forEach((k) => {
        expect(k in g).toBe(false);
      });
      // No legacy discriminator keys.
      expect("source" in g).toBe(false);
      expect("reason" in g).toBe(false);
      // Frozen retry identity preserved.
      expect(g.game_number).toBe(i + 1);
    });

    // Six games × six players = 36 player_statistics rows total.
    const totalStatRows = sentGames.reduce(
      (n, g) => n + (g.player_statistics as unknown[]).length,
      0,
    );
    expect(totalStatRows).toBe(36);

    // buildOrderedGameNumbers is the single source of truth for numbering.
    const { manualPayloads } = buildOrderedGameNumbers(series);
    expect(manualPayloads.map((p) => p.game_number)).toEqual([
      1, 2, 3, 4, 5, 6,
    ]);
    manualPayloads.forEach((p) => {
      expect(
        forbiddenKeysPresent(p as unknown as Record<string, unknown>),
      ).toHaveLength(0);
    });

    // Frozen request_id/body identity preserved for retries.
    expect(frozen.payload.request_id).toBe(frozen.requestId);
    expect(Object.isFrozen(frozen.payload)).toBe(true);
  });

  it("remains blocked while a manual game has invalid fields", () => {
    let series: SeriesGame[] = [];
    // First five valid games.
    for (let i = 0; i < 5; i++) {
      const [blue, orange] = SCORES[i];
      const { series: next } = insertManualGame(
        series,
        mkManualGame(blue, orange),
        series.length,
      );
      series = next;
    }
    // Sixth game: blank scores (NaN) and blank required stats.
    const { series: withBad } = insertManualGame(
      series,
      {
        ...mkManualGame(NaN, NaN),
        players: mkPlayers().map((p) => ({
          ...p,
          score: NaN,
          goals: NaN,
          assists: NaN,
          saves: NaN,
          shots: NaN,
        })),
      },
      series.length,
    );
    series = withBad;

    const response: ParseSeriesResponse = {
      contract_version: "0.3.0",
      review_status: "review",
      game_count: 0,
      provisional_color_score: null,
      series_warnings: [],
      required_review: true,
      games: [],
    };
    const readiness = computeImportReadiness({
      response,
      selectedMatch: { best_of: 7 },
      gameStates,
      seriesWarnings: [],
      isImporting: false,
      phase: "review",
      series,
      eligiblePlayerIds,
      homeSeasonTeamId: HOME,
      awaySeasonTeamId: AWAY,
    });
    expect(readiness.canImport).toBe(false);
    expect(readiness.blockers.length).toBeGreaterThan(0);
    // The blocker is about the invalid game, NOT "No games were parsed."
    expect(readiness.blockers.some((b) => /Game 6/i.test(b))).toBe(true);
    expect(readiness.blockers.some((b) => /No games/i.test(b))).toBe(false);
  });
});
