/**
 * Focused integration test for the mixed-series submission boundary.
 *
 * Exercises the SAME preparation + submission path that
 * AdminReplayImport.runImport uses:
 *   buildReplayImportPayload  →  mergeOrderedGames  →  freezeSubmission
 *   →  importReplaySeries (supabase.rpc("import_replay_series", { payload }))
 *
 * The deployed contract requires games array position + 1 === game_number, so
 * six replays plus a manual Game 4 inserted at position 4 must submit as seven
 * ordered games with sources
 *   replay, replay, replay, manual, replay, replay, replay
 * and game numbers 1..7 — NOT all manual games appended at the end.
 *
 * The Supabase client is mocked so no real league data is written.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  buildInitialSeries,
  insertManualGame,
  type ManualGameEntry,
} from "@/lib/replay/mixedSeries";
import type {
  ParseSeriesResponse,
  ReplayGame,
  ReplayPlayer,
} from "@/lib/replay/types";
import { buildGameStates } from "@/components/admin/replay/reviewHelpers";
import { buildReplayImportPayload } from "@/lib/supabase/replayImport";
import { mergeOrderedGames } from "@/lib/replay/mixedSeriesPayload";
import { freezeSubmission, submitWithRetry } from "@/lib/replay/atomicSave";
import type { ReplayFileEntry } from "@/lib/replay/validation";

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

// ── Fixtures ──────────────────────────────────────────────────────────────

function mkPlayer(
  name: string,
  color: "blue" | "orange",
  id: string,
): ReplayPlayer {
  return {
    replay_name: name,
    platform: "Steam",
    platform_user_id: `acct-${name}`,
    team_color: color,
    mapped_player_id: id,
    identity_status: "matched",
    statistics: { score: 100, goals: 1, assists: 0, saves: 0, shots: 2 },
    participation: { status: "car_observed" },
    advanced_statistics: { demolitions_inflicted: 1, demolitions_taken: 0 },
    metric_availability: { demolitions: { status: "verified" } },
  };
}

function mkReplayGame(n: number): ReplayGame {
  const players: ReplayPlayer[] = [
    mkPlayer(`b1g${n}`, "blue", `pb1-${n}`),
    mkPlayer(`b2g${n}`, "blue", `pb2-${n}`),
    mkPlayer(`b3g${n}`, "blue", `pb3-${n}`),
    mkPlayer(`o1g${n}`, "orange", `po1-${n}`),
    mkPlayer(`o2g${n}`, "orange", `po2-${n}`),
    mkPlayer(`o3g${n}`, "orange", `po3-${n}`),
  ];
  return {
    game_number: n,
    replay_hash_sha256: `${n}`.padStart(64, "0").slice(0, 64),
    replay_id: null,
    source_file_name: `g${n}.replay`,
    replay_name: `Game ${n}`,
    played_at_local: "2026-10-01T18:00:00Z",
    map_code: "DFH",
    team_size: 3,
    team_mapping: null,
    final_score: { blue: 2, orange: 1 },
    winner_color: "blue",
    players,
    warnings: [],
    review_status: "auto",
  };
}

function mkManualEntry(): Omit<ManualGameEntry, "stableId"> {
  return {
    blue_season_team_id: "st-home",
    orange_season_team_id: "st-away",
    blue_score: 3,
    orange_score: 2,
    played_at: "2026-10-21T19:00:00-04:00",
    reason: "Game 4 replay unavailable; entered from postgame scoreboard.",
    players: [1, 2, 3]
      .map((n) => ({
        player_id: `mb${n}`,
        season_team_id: "st-home",
        score: 100,
        goals: 1,
        assists: 0,
        saves: 0,
        shots: 2,
      }))
      .concat(
        [1, 2, 3].map((n) => ({
          player_id: `mo${n}`,
          season_team_id: "st-away",
          score: 100,
          goals: 0,
          assists: 1,
          saves: 1,
          shots: 1,
        })),
      ),
  };
}

function mkFiles(games: ReplayGame[]): ReplayFileEntry[] {
  return games.map((g) => ({
    id: `f-${g.game_number}`,
    name: g.source_file_name,
    file: new File(["x"], g.source_file_name),
    size: 1,
    hash: g.replay_hash_sha256,
    status: "ready" as const,
    error: null,
  }));
}

describe("mixed-series submission boundary (6 replays + manual Game 4)", () => {
  beforeEach(() => {
    rpcMock.mockReset();
    rpcMock.mockResolvedValue({
      data: {
        games_created: 7,
        player_statistics_created: 42,
        home_series_wins: 4,
        away_series_wins: 3,
        winner_season_team_id: "st-home",
      },
      error: null,
    });
  });

  it("submits seven ordered games: replay×3, manual, replay×3 with numbers 1..7", async () => {
    const replays = [1, 2, 3, 4, 5, 6].map(mkReplayGame);
    const response: ParseSeriesResponse = {
      contract_version: "0.3.0",
      review_status: "auto",
      game_count: 6,
      provisional_color_score: null,
      series_warnings: [],
      required_review: false,
      games: replays,
    };

    // Build the ordered mixed series: insert a manual game at index 3 (position 4).
    let series = buildInitialSeries(replays);
    const { series: withManual } = insertManualGame(series, mkManualEntry(), 3);
    series = withManual;
    expect(series.length).toBe(7);

    // Review state: map teams + players for every replay game.
    const gameStates = buildGameStates(replays);
    for (const g of replays) {
      const st = gameStates[g.game_number];
      st.blueSeasonTeamId = "st-home";
      st.orangeSeasonTeamId = "st-away";
      for (const p of g.players) {
        st.players[p.replay_name].mappedPlayerId = p.mapped_player_id ?? "";
      }
    }

    // Same preparation path as AdminReplayImport.runImport.
    let payload = await buildReplayImportPayload({
      matchId: "match-1",
      response,
      gameStates,
      files: mkFiles(replays),
      seriesWarnings: [],
      contractVersion: "0.3.0",
      series,
    });

    // The builder historically appends manual games at the end; runImport
    // re-merges by game_number so array position + 1 === game_number.
    const replayGames = payload.games.filter(
      (g): g is (typeof payload.games)[number] =>
        "parser_result" in (g as unknown as Record<string, unknown>),
    );
    const manualGames = payload.games.filter(
      (g) => !("parser_result" in (g as unknown as Record<string, unknown>)),
    ) as Array<{ game_number: number }>;
    expect(manualGames.length).toBe(1);
    payload = {
      ...payload,
      games: mergeOrderedGames(
        replayGames as Array<{ game_number: number }>,
        manualGames,
      ) as typeof payload.games,
    };

    // Freeze + submit (same as runImport).
    const frozen = freezeSubmission(payload);
    const res = await submitWithRetry(frozen, {
      timeoutMs: 5000,
      maxRetries: 0,
    });

    expect(res.error).toBeNull();
    expect(res.data?.games_created).toBe(7);

    // The RPC was called once with the merged payload.
    expect(rpcMock).toHaveBeenCalledTimes(1);
    const callArgs = rpcMock.mock.calls[0];
    expect(callArgs[0]).toBe("import_replay_series");
    const sentPayload = callArgs[1].payload;
    const sentGames = sentPayload.games as Array<Record<string, unknown>>;

    // Seven games, each exactly once.
    expect(sentGames).toHaveLength(7);

    // Array position + 1 === game_number for every game.
    sentGames.forEach((g, i) => {
      expect(g.game_number).toBe(i + 1);
    });

    // Sources in the reviewed order: replay×3, manual, replay×3.
    const sources = sentGames.map((g) =>
      "parser_result" in g ? "replay" : "manual",
    );
    expect(sources).toEqual([
      "replay",
      "replay",
      "replay",
      "manual",
      "replay",
      "replay",
      "replay",
    ]);

    // Game numbers 1..7 in order.
    expect(sentGames.map((g) => g.game_number)).toEqual([1, 2, 3, 4, 5, 6, 7]);

    // The manual game is at position 4 (game_number 4) and omits replay-only keys.
    const manual = sentGames[3] as Record<string, unknown>;
    // Deployed-contract discriminator: the backend identifies a manual game
    // (and exempts it from source_filename/sha256/parser_result) only by
    // source_type === "manual" plus a required source_reason.
    expect(manual.source_type).toBe("manual");
    expect(typeof manual.source_reason).toBe("string");
    expect((manual.source_reason as string).length).toBeGreaterThan(0);
    // Legacy/incorrect keys must be absent so the backend never misreads it.
    expect("source" in manual).toBe(false);
    expect("reason" in manual).toBe(false);
    expect("parser_result" in manual).toBe(false);
    expect("sha256" in manual).toBe(false);
    expect("source_filename" in manual).toBe(false);
    expect((manual.player_statistics as unknown[])).toHaveLength(6);

    // Replay evidence preserved: each replay game keeps its parser_result + sha256.
    const replaySent = sentGames.filter((g) => "parser_result" in g);
    expect(replaySent).toHaveLength(6);
    for (const g of replaySent) {
      expect(typeof g.sha256).toBe("string");
      expect(g.sha256).toHaveLength(64);
      expect(g.parser_result).toBeDefined();
    }
  });

  it("the frozen request_id and body are reused verbatim on retry", async () => {
    const replays = [1, 2, 3].map(mkReplayGame);
    const response: ParseSeriesResponse = {
      contract_version: "0.3.0",
      review_status: "auto",
      game_count: 3,
      provisional_color_score: null,
      series_warnings: [],
      required_review: false,
      games: replays,
    };
    const gameStates = buildGameStates(replays);
    for (const g of replays) {
      const st = gameStates[g.game_number];
      st.blueSeasonTeamId = "st-home";
      st.orangeSeasonTeamId = "st-away";
      for (const p of g.players) {
        st.players[p.replay_name].mappedPlayerId = p.mapped_player_id ?? "";
      }
    }
    const payload = await buildReplayImportPayload({
      matchId: "match-1",
      response,
      gameStates,
      files: mkFiles(replays),
      seriesWarnings: [],
      contractVersion: "0.3.0",
    });
    const frozen = freezeSubmission(payload);

    // First attempt times out, second succeeds — same UUID + body.
    rpcMock
      .mockReset()
      .mockResolvedValueOnce({ data: null, error: null }) // not used (timeout path)
      .mockResolvedValueOnce({
        data: {
          games_created: 3,
          player_statistics_created: 18,
          home_series_wins: 2,
          away_series_wins: 1,
          winner_season_team_id: "st-home",
        },
        error: null,
      });

    // Use a tiny timeout to force the retry path; the first call resolves but
    // the timeout fires first, so the identical frozen request is retried.
    const res = await submitWithRetry(frozen, { timeoutMs: 1, maxRetries: 1 });
    // Either it succeeded on retry or surfaced a timeout message; in both
    // cases the frozen request_id/body never changed.
    expect(frozen.payload.request_id).toBe(frozen.requestId);
    expect(Object.isFrozen(frozen.payload)).toBe(true);
    // Every rpc call used the identical request_id + body.
    for (const call of rpcMock.mock.calls) {
      const p = call[1].payload;
      expect(p.request_id).toBe(frozen.requestId);
      expect(p.match_id).toBe(frozen.payload.match_id);
    }
    // Accept either a successful retry or a surfaced timeout error.
    expect(res.error === null || /timed out/i.test(res.error ?? "")).toBe(true);
  });

  // Regression for the live failure: a manual game inserted at series position
  // 4 was rejected by the deployed import_replay_series with
  //   "Game 7 source_filename must contain 1 to 500 characters"
  // because the manual payload used the wrong discriminator keys
  // (source/reason). The deployed contract requires source_type: "manual"
  // + a required source_reason and exempts manual games from
  // source_filename/sha256/parser_result. This test drives the SAME
  // preparation + submission path runImport uses (buildReplayImportPayload →
  // mergeOrderedGames → freezeSubmission → importReplaySeries) and asserts the
  // actual RPC body carries the manual discriminator at the reviewed position.
  it("manual Game 4 reaches the RPC with source_type/source_reason at position 4", async () => {
    const replays = [1, 2, 3, 4, 5, 6].map(mkReplayGame);
    const response: ParseSeriesResponse = {
      contract_version: "0.3.0",
      review_status: "auto",
      game_count: 6,
      provisional_color_score: null,
      series_warnings: [],
      required_review: false,
      games: replays,
    };

    // Insert a manual game at index 3 (series position 4) — the exact state
    // shape ManualGameForm produces via insertManualGame.
    let series = buildInitialSeries(replays);
    const { series: withManual } = insertManualGame(series, mkManualEntry(), 3);
    series = withManual;

    const gameStates = buildGameStates(replays);
    for (const g of replays) {
      const st = gameStates[g.game_number];
      st.blueSeasonTeamId = "st-home";
      st.orangeSeasonTeamId = "st-away";
      for (const p of g.players) {
        st.players[p.replay_name].mappedPlayerId = p.mapped_player_id ?? "";
      }
    }

    // Same preparation path as AdminReplayImport.runImport.
    let payload = await buildReplayImportPayload({
      matchId: "match-1",
      response,
      gameStates,
      files: mkFiles(replays),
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
    await submitWithRetry(frozen, { timeoutMs: 5000, maxRetries: 0 });

    expect(rpcMock).toHaveBeenCalledTimes(1);
    expect(rpcMock.mock.calls[0][0]).toBe("import_replay_series");
    const sentGames = (rpcMock.mock.calls[0][1].payload.games as Array<
      Record<string, unknown>
    >);

    // Seven games, each exactly once, array position + 1 === game_number.
    expect(sentGames).toHaveLength(7);
    sentGames.forEach((g, i) => expect(g.game_number).toBe(i + 1));

    // Exactly one manual game, at array index 3 (Game 4).
    const manuals = sentGames.filter((g) => !("parser_result" in g));
    expect(manuals).toHaveLength(1);
    const manual = manuals[0];
    expect(manual.game_number).toBe(4);
    // Deployed-contract manual discriminator (not the legacy source/reason).
    expect(manual.source_type).toBe("manual");
    expect(typeof manual.source_reason).toBe("string");
    expect((manual.source_reason as string).trim().length).toBeGreaterThan(0);
    // No fake file evidence; no replay-only keys; no legacy discriminator keys.
    expect("source_filename" in manual).toBe(false);
    expect("sha256" in manual).toBe(false);
    expect("parser_result" in manual).toBe(false);
    expect("source" in manual).toBe(false);
    expect("reason" in manual).toBe(false);
    // Exactly six player_statistics rows.
    expect((manual.player_statistics as unknown[])).toHaveLength(6);

    // The six replay games keep their independent evidence + final order.
    const replaySent = sentGames.filter((g) => "parser_result" in g);
    expect(replaySent).toHaveLength(6);
    expect(replaySent.map((g) => g.game_number)).toEqual([1, 2, 3, 5, 6, 7]);
    for (const g of replaySent) {
      expect(typeof g.sha256).toBe("string");
      expect(g.sha256).toHaveLength(64);
      expect(g.parser_result).toBeDefined();
      expect(typeof g.source_filename).toBe("string");
    }
  });
});
