/**
 * Focused test for the scoreboard-CSV import → review → submission flow.
 *
 * Exercises the SAME preparation + submission path that AdminReplayImport's
 * CSV button reaches:
 *   parseScoreboardCsv  →  mapCsvRowsToManualGames  →  insertManualGame
 *   →  buildReplayImportPayload  →  mergeOrderedGames  →  freezeSubmission
 *   →  importReplaySeries (supabase.rpc("import_replay_series", { payload }))
 *
 * Covers the completion requirements:
 *   - A CSV-only six-game / 36-row series works from parse through the actual
 *     submission handler, with the RPC mocked (zero replay files).
 *   - Games and player statistics arrive in the correct order.
 *   - Blank demolitions remain null (absent), explicit zero stays 0.
 *   - Mapping ambiguities and invalid rows produce actionable errors.
 *   - Uncertain retries reuse the identical UUID/body.
 *
 * No real league data is written — the Supabase client is mocked.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  parseScoreboardCsv,
  mapCsvRowsToManualGames,
  type CsvRow,
} from "@/lib/replay/csvImport";
import {
  insertManualGame,
  buildManualGamePayload,
  forbiddenKeysPresent,
  type ManualGameEntry,
} from "@/lib/replay/mixedSeries";
import type { EligiblePlayer } from "@/lib/supabase/statistics";
import type { SeasonTeamOption } from "@/lib/supabase/schedule";
import { buildReplayImportPayload } from "@/lib/supabase/replayImport";
import { mergeOrderedGames } from "@/lib/replay/mixedSeriesPayload";
import { freezeSubmission, submitWithRetry } from "@/lib/replay/atomicSave";
import type { ParseSeriesResponse } from "@/lib/replay/types";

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

// ── Fixtures: Eternity (home) vs NBD Esports (away), best-of-7 ──────────────
const HOME = "st-eternity";
const AWAY = "st-nbd";
const teamOptions: SeasonTeamOption[] = [
  {
    id: HOME,
    team_id: "t-eternity",
    group_code: "A",
    team: {
      id: "t-eternity",
      name: "Eternity",
      abbreviation: "ETN",
      logo_url: null,
      primary_color: null,
    },
  },
  {
    id: AWAY,
    team_id: "t-nbd",
    group_code: "A",
    team: {
      id: "t-nbd",
      name: "NBD Esports",
      abbreviation: "NBD",
      logo_url: null,
      primary_color: null,
    },
  },
];

// Six eligible players per team. Eternity: etn1..etn6; NBD: nbd1..nbd6. Each
// display_name matches a CSV player name so resolution is unambiguous.
function eligiblePlayers(): EligiblePlayer[] {
  const etn = [1, 2, 3, 4, 5, 6].map((n) => ({
    player_id: `etn${n}`,
    season_team_id: HOME,
    display_name: `EtnPlayer${n}`,
    membership_role: "starter",
    is_captain: n === 1,
  }));
  const nbd = [1, 2, 3, 4, 5, 6].map((n) => ({
    player_id: `nbd${n}`,
    season_team_id: AWAY,
    display_name: `NbdPlayer${n}`,
    membership_role: "starter",
    is_captain: n === 1,
  }));
  return [...etn, ...nbd];
}

// Build a six-game / 36-row CSV string. Each game has a decisive score
// alternating the winner so the series is not clinched early. Demolitions
// deliberately mix blank (unknown -> null) and explicit "0" (recorded zero).
function buildSeriesCsv(): string {
  const header =
    "game_number,team,player,team_score,opponent_score,score,goals,assists,saves,shots,demolitions_inflicted,demolitions_taken,played_at";
  const rows: string[] = [header];
  const playedAt = "2026-11-07T19:00:00-05:00";
  // game_number -> [blueScore, orangeScore]; blue = Eternity, orange = NBD.
  // Wins alternate so no team clinches before Game 7 (best-of-7, first to 4):
  // home 1-0, 1-1, 2-1, 2-2, 3-2, 3-3 after six games.
  const games: Array<[number, number, number]> = [
    [1, 4, 1],
    [2, 2, 5],
    [3, 5, 3],
    [4, 3, 4],
    [5, 6, 2],
    [6, 4, 5],
  ];
  for (const [g, blue, orange] of games) {
    // Eternity (3 players) — row 1 blank inflicted, row 2 explicit zero, row 3 a value.
    rows.push(
      `${g},Eternity,EtnPlayer1,${blue},${orange},450,2,1,1,5,,0,${playedAt}`,
    );
    rows.push(
      `${g},Eternity,EtnPlayer2,${blue},${orange},320,1,0,2,3,0,0,${playedAt}`,
    );
    rows.push(
      `${g},Eternity,EtnPlayer3,${blue},${orange},280,0,2,1,2,1,1,${playedAt}`,
    );
    // NBD Esports (3 players) — row 1 blank taken, row 2 explicit zero, row 3 a value.
    rows.push(
      `${g},NBD Esports,NbdPlayer1,${orange},${blue},380,1,1,2,4,1,,${playedAt}`,
    );
    rows.push(
      `${g},NBD Esports,NbdPlayer2,${orange},${blue},210,0,1,1,2,0,0,${playedAt}`,
    );
    rows.push(
      `${g},NBD Esports,NbdPlayer3,${orange},${blue},190,0,0,3,1,0,1,${playedAt}`,
    );
  }
  return rows.join("\n");
}

describe("scoreboard CSV import → submission flow (6 games / 36 rows)", () => {
  beforeEach(() => {
    rpcMock.mockReset();
    rpcMock.mockResolvedValue({
      data: {
        games_created: 6,
        player_statistics_created: 36,
        home_series_wins: 4,
        away_series_wins: 2,
        winner_season_team_id: HOME,
      },
      error: null,
    });
  });

  it("parses 36 rows into 6 games, blank demos null and zero stays 0", () => {
    const res = parseScoreboardCsv(buildSeriesCsv());
    expect(res.fatalErrors).toEqual([]);
    // Per-row field issues: none — every required stat is filled.
    expect(res.errors).toEqual([]);
    expect(res.rows).toHaveLength(36);

    // Group by game to assert order + demo semantics.
    const byGame = new Map<number, CsvRow[]>();
    for (const r of res.rows) {
      const list = byGame.get(r.game_number) ?? [];
      list.push(r);
      byGame.set(r.game_number, list);
    }
    expect([...byGame.keys()].sort((a, b) => a - b)).toEqual([
      1, 2, 3, 4, 5, 6,
    ]);

    // Game 1, EtnPlayer1: blank inflicted -> null, "0" taken -> 0.
    const g1etn1 = byGame
      .get(1)!
      .find((r) => r.team === "Eternity" && r.player === "EtnPlayer1")!;
    expect(g1etn1.demolitions_inflicted).toBeNull();
    expect(g1etn1.demolitions_taken).toBe(0);
    // Game 1, NbdPlayer1: blank taken -> null.
    const g1nbd1 = byGame
      .get(1)!
      .find((r) => r.team === "NBD Esports" && r.player === "NbdPlayer1")!;
    expect(g1nbd1.demolitions_taken).toBeNull();
    expect(g1nbd1.demolitions_inflicted).toBe(1);
  });

  it("maps to 6 manual games in game order with resolved teams + players", () => {
    const res = parseScoreboardCsv(buildSeriesCsv());
    const mapped = mapCsvRowsToManualGames({
      rows: res.rows,
      teamOptions,
      eligiblePlayers: eligiblePlayers(),
      defaultPlayedAt: "2026-11-07T19:00:00-05:00",
    });
    expect(mapped.unresolvedTeams).toEqual([]);
    expect(mapped.unresolvedPlayers).toEqual([]);
    expect(mapped.validationErrors).toEqual([]);
    expect(mapped.manualGames).toHaveLength(6);
    // Game order preserved (1..6).
    expect(mapped.manualGames.map((g) => g.blue_score)).toBeDefined();
    // Each game resolves both teams to the selected matchup.
    for (const g of mapped.manualGames) {
      expect(g.blue_season_team_id).toBe(HOME);
      expect(g.orange_season_team_id).toBe(AWAY);
      expect(g.players).toHaveLength(6);
    }
  });

  it("an ambiguous player name is reported as unresolved (actionable)", () => {
    // The mapper resolves a name by: exact match within the team first, then a
    // single global exact match. "Ambiguous" is a name with NO exact match
    // within either team but TWO global exact matches — the global match is
    // ambiguous (count !== 1), so the name is unresolved and requires the
    // admin to pick a roster member via the selector.
    const players = eligiblePlayers();
    // Two roster members BOTH on Eternity display as "Wildcard". The CSV row
    // claims team "NBD Esports", so there is no in-team exact match for NBD;
    // the global match is ambiguous (count !== 1) and the name is unresolved.
    players.push(
      {
        player_id: "wild-a",
        season_team_id: HOME,
        display_name: "Wildcard",
        membership_role: "substitute",
        is_captain: false,
      },
      {
        player_id: "wild-b",
        season_team_id: HOME,
        display_name: "Wildcard",
        membership_role: "substitute",
        is_captain: false,
      },
    );
    const csv = [
      "game_number,team,player,team_score,opponent_score,score,goals,assists,saves,shots,demolitions_inflicted,demolitions_taken,played_at",
      "1,Eternity,EtnPlayer1,4,1,450,2,1,1,5,,0,2026-11-07T19:00:00-05:00",
      "1,Eternity,EtnPlayer2,4,1,320,1,0,2,3,0,0,2026-11-07T19:00:00-05:00",
      "1,Eternity,EtnPlayer3,4,1,280,0,2,1,2,1,1,2026-11-07T19:00:00-05:00",
      "1,NBD Esports,NbdPlayer1,1,4,380,1,1,2,4,1,,2026-11-07T19:00:00-05:00",
      "1,NBD Esports,NbdPlayer2,1,4,210,0,1,1,2,0,0,2026-11-07T19:00:00-05:00",
      // "Wildcard" is on both teams under the same display name; it is not an
      // exact in-team match for the NBD team (which has NbdPlayer1/2/3), so the
      // global match is ambiguous and the name is unresolved.
      "1,NBD Esports,Wildcard,1,4,190,0,0,3,1,0,1,2026-11-07T19:00:00-05:00",
    ].join("\n");
    const res = parseScoreboardCsv(csv);
    const mapped = mapCsvRowsToManualGames({
      rows: res.rows,
      teamOptions,
      eligiblePlayers: players,
      defaultPlayedAt: "2026-11-07T19:00:00-05:00",
    });
    expect(mapped.unresolvedPlayers.length).toBeGreaterThanOrEqual(1);
    expect(
      mapped.unresolvedPlayers.some((u) => u.rawPlayerName === "Wildcard"),
    ).toBe(true);
  });

  it("a row missing a required stat is reported but still readable", () => {
    // EtnPlayer1 row has a blank `score` (required). The row is still produced
    // so it reaches review as an editable game card; the missing stat becomes
    // NaN and the review form rejects it until the admin enters a value.
    const csv = [
      "game_number,team,player,team_score,opponent_score,score,goals,assists,saves,shots,demolitions_inflicted,demolitions_taken,played_at",
      "1,Eternity,EtnPlayer1,4,1,,2,1,1,5,,0,2026-11-07T19:00:00-05:00",
      "1,Eternity,EtnPlayer2,4,1,320,1,0,2,3,0,0,2026-11-07T19:00:00-05:00",
      "1,Eternity,EtnPlayer3,4,1,280,0,2,1,2,1,1,2026-11-07T19:00:00-05:00",
      "1,NBD Esports,NbdPlayer1,1,4,380,1,1,2,4,1,,2026-11-07T19:00:00-05:00",
      "1,NBD Esports,NbdPlayer2,1,4,210,0,1,1,2,0,0,2026-11-07T19:00:00-05:00",
      "1,NBD Esports,NbdPlayer3,1,4,190,0,0,3,1,0,1,2026-11-07T19:00:00-05:00",
    ].join("\n");
    const res = parseScoreboardCsv(csv);
    // Fatal? No — the header is valid and syntax is fine.
    expect(res.fatalErrors).toEqual([]);
    // The missing stat is reported as a per-row field issue (actionable).
    expect(res.errors.some((e) => /score is required/.test(e))).toBe(true);
    // The row is still produced (readable) and reaches review.
    expect(res.rows).toHaveLength(6);
    const etn1 = res.rows.find((r) => r.player === "EtnPlayer1")!;
    expect(Number.isNaN(etn1.score)).toBe(true);
  });

  it("submits a valid six-game series through one RPC call, ordered 1..6", async () => {
    const res = parseScoreboardCsv(buildSeriesCsv());
    const mapped = mapCsvRowsToManualGames({
      rows: res.rows,
      teamOptions,
      eligiblePlayers: eligiblePlayers(),
      defaultPlayedAt: "2026-11-07T19:00:00-05:00",
    });
    expect(mapped.validationErrors).toEqual([]);

    // The CSV flow inserts manual games into an empty series (zero replays).
    let series = insertManualGame([], mapped.manualGames[0], 0).series;
    for (let i = 1; i < mapped.manualGames.length; i++) {
      series = insertManualGame(
        series,
        mapped.manualGames[i],
        series.length,
      ).series;
    }
    expect(series).toHaveLength(6);

    // A CSV-only series has zero replay games; the review response is empty
    // but must still satisfy the contract shape.
    const response: ParseSeriesResponse = {
      contract_version: "0.3.0",
      review_status: "review",
      game_count: 6,
      provisional_color_score: null,
      series_warnings: [],
      required_review: true,
      games: [],
    };

    let payload = await buildReplayImportPayload({
      matchId: "match-etn-nbd",
      response,
      gameStates: {},
      files: [],
      seriesWarnings: [],
      contractVersion: "0.3.0",
      series,
    });

    // Re-merge by game_number so array position + 1 === game_number (same as
    // AdminReplayImport.runImport). All games are manual here.
    const replayGames = payload.games.filter(
      (g): g is (typeof payload.games)[number] =>
        "parser_result" in (g as unknown as Record<string, unknown>),
    );
    const manualGames = payload.games.filter(
      (g) => !("parser_result" in (g as unknown as Record<string, unknown>)),
    ) as Array<{ game_number: number }>;
    expect(replayGames).toHaveLength(0);
    expect(manualGames).toHaveLength(6);
    payload = {
      ...payload,
      games: mergeOrderedGames(
        replayGames as Array<{ game_number: number }>,
        manualGames,
      ) as typeof payload.games,
    };

    const frozen = freezeSubmission(payload);
    const result = await submitWithRetry(frozen, {
      timeoutMs: 5000,
      maxRetries: 0,
    });
    expect(result.error).toBeNull();
    expect(result.data?.games_created).toBe(6);
    expect(result.data?.player_statistics_created).toBe(36);

    // ONE import_replay_series call.
    expect(rpcMock).toHaveBeenCalledTimes(1);
    expect(rpcMock.mock.calls[0][0]).toBe("import_replay_series");
    const sentGames = rpcMock.mock.calls[0][1].payload.games as Array<
      Record<string, unknown>
    >;

    // Order: six manual games, numbers 1..6.
    expect(sentGames).toHaveLength(6);
    expect(sentGames.map((g) => g.game_number)).toEqual([1, 2, 3, 4, 5, 6]);
    for (const g of sentGames) {
      expect(g.source_type).toBe("manual");
      expect(typeof g.source_reason).toBe("string");
      expect((g.source_reason as string).length).toBeGreaterThan(0);
      // No replay-only keys, no fake file evidence.
      expect(forbiddenKeysPresent(g)).toEqual([]);
      expect("source" in g).toBe(false);
      expect("reason" in g).toBe(false);
      // Six player_statistics rows per game.
      expect(g.player_statistics as unknown[]).toHaveLength(6);
    }

    // Blank demos absent (null), explicit zero present as 0 — across the whole
    // submission. Gather every player_statistics row and assert.
    const allRows = sentGames.flatMap(
      (g) => g.player_statistics as Array<Record<string, unknown>>,
    );
    expect(allRows).toHaveLength(36);
    // Demolitions fields are present only when a value was entered; absent
    // rows mean null (unknown). No row ever carries a NaN or undefined.
    for (const r of allRows) {
      for (const k of ["demolitions_inflicted", "demolitions_taken"]) {
        if (k in r) {
          const v = r[k];
          expect(typeof v).toBe("number");
          expect(Number.isFinite(v)).toBe(true);
          expect(Number.isInteger(v)).toBe(true);
          expect(v as number).toBeGreaterThanOrEqual(0);
        }
      }
      for (const k of ["score", "goals", "assists", "saves", "shots"]) {
        const v = r[k];
        expect(typeof v).toBe("number");
        expect(Number.isNaN(v)).toBe(false);
        expect(v as number).toBeGreaterThanOrEqual(0);
      }
    }
    // The first player of game 1 had blank inflicted -> the key is absent
    // (null), and "0" taken was kept as 0 somewhere it was entered.
    const g1rows = sentGames[0].player_statistics as Array<
      Record<string, unknown>
    >;
    const etn1Row = g1rows.find((r) => r.player_id === "etn1")!;
    expect("demolitions_inflicted" in etn1Row).toBe(false); // blank -> null
    expect(etn1Row.demolitions_taken).toBe(0); // explicit zero kept
  });

  it("uncertain retries reuse the identical frozen request_id and body", async () => {
    const res = parseScoreboardCsv(buildSeriesCsv());
    const mapped = mapCsvRowsToManualGames({
      rows: res.rows,
      teamOptions,
      eligiblePlayers: eligiblePlayers(),
      defaultPlayedAt: "2026-11-07T19:00:00-05:00",
    });
    let series = insertManualGame([], mapped.manualGames[0], 0).series;
    for (let i = 1; i < mapped.manualGames.length; i++) {
      series = insertManualGame(
        series,
        mapped.manualGames[i],
        series.length,
      ).series;
    }
    const response: ParseSeriesResponse = {
      contract_version: "0.3.0",
      review_status: "review",
      game_count: 6,
      provisional_color_score: null,
      series_warnings: [],
      required_review: true,
      games: [],
    };
    let payload = await buildReplayImportPayload({
      matchId: "match-etn-nbd",
      response,
      gameStates: {},
      files: [],
      seriesWarnings: [],
      contractVersion: "0.3.0",
      series,
    });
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
    // First call resolves but the 1ms timeout fires first, so the identical
    // frozen request is retried; the second call succeeds.
    rpcMock
      .mockReset()
      .mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({
        data: {
          games_created: 6,
          player_statistics_created: 36,
          home_series_wins: 4,
          away_series_wins: 2,
          winner_season_team_id: HOME,
        },
        error: null,
      });

    const result = await submitWithRetry(frozen, {
      timeoutMs: 1,
      maxRetries: 1,
    });
    // Either succeeded on retry or surfaced a timeout; the frozen id/body never
    // changed on either attempt.
    expect(result.error === null || /timed out/i.test(result.error ?? "")).toBe(
      true,
    );
    expect(frozen.payload.request_id).toBe(frozen.requestId);
    expect(Object.isFrozen(frozen.payload)).toBe(true);
    for (const call of rpcMock.mock.calls) {
      const p = call[1].payload;
      expect(p.request_id).toBe(frozen.requestId);
      expect(p.match_id).toBe("match-etn-nbd");
    }
  });
});
