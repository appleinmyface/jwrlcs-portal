/**
 * Focused tests for the spectator / review-readiness flows.
 *
 * These exercise the deployed exclusion contract (pure functions only — no
 * network, no database writes):
 *   - Six participants plus one stable-account spectator.
 *   - An unresolved-account spectator (no platform_user_id).
 *   - Spectator exclusion creates no official stat row and preserves its
 *     audit reason.
 *   - Restore reruns validation (an entry with no observed car restored to a
 *     participant still blocks the lineup).
 *   - Excluding a real participant leaves an incomplete lineup blocked.
 *   - Unreviewed unassigned entries block import even when their account is
 *     mapped.
 *   - Verified demo zero renders as 0; unavailable renders as null (—).
 *   - Summary counts distinguish participants and spectators.
 *
 * The harness is told never to import or publish these test replays.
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
import { SPECTATOR_REASON } from "@/components/admin/replay/reviewCategorization";
import {
  categorizeEntry,
  countReviewCategories,
  hasObservedCar,
} from "@/components/admin/replay/reviewCategorization";
import {
  computeReadiness,
  buildGameStates,
  type GameReviewState,
  type ReviewSummaryInput,
} from "@/components/admin/replay/reviewHelpers";
import type { ReplayFileEntry } from "@/lib/replay/validation";
import type { ParseSeriesResponse as PSR } from "@/lib/replay/types";

/* ── helpers ────────────────────────────────────────────────────────────── */

const dem = (status: string): MetricAvailability => ({ status });

function mkPlayer(
  over: Partial<ReplayPlayer> & { replay_name: string },
): ReplayPlayer {
  return {
    platform: "Steam",
    platform_user_id: "7654321",
    team_color: "blue",
    mapped_player_id: "p-1",
    identity_status: "matched",
    statistics: { score: 400, goals: 2, assists: 1, saves: 3, shots: 5 },
    participation: { status: "car_observed" },
    ...over,
  } as ReplayPlayer;
}

function mkGame(
  over: Partial<ReplayGame> & { players: ReplayPlayer[] },
): ReplayGame {
  return {
    game_number: 1,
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

function fileEntry(name: string): ReplayFileEntry {
  return {
    id: "f1",
    name,
    file: new File(["x"], name),
    size: 1,
    hash: "a".repeat(64),
    status: "ready",
    error: null,
  } as never;
}

/** Six participants (3 blue / 3 orange) with verified demos, plus one extra. */
function sixParticipants(extra?: ReplayPlayer): ReplayPlayer[] {
  const mk = (
    name: string,
    team: "blue" | "orange",
    id: string,
    demos: { inf: number | null; taken: number | null; status: string },
  ): ReplayPlayer =>
    mkPlayer({
      replay_name: name,
      team_color: team,
      mapped_player_id: `p-${id}`,
      platform_user_id: `acct-${id}`,
      participation: { status: "car_observed" },
      advanced_statistics: {
        demolitions_inflicted: demos.inf,
        demolitions_taken: demos.taken,
      },
      metric_availability: { demolitions: dem(demos.status) },
    });
  const blue = [
    mk("Albert", "blue", "al", { inf: 2, taken: 2, status: "verified" }),
    mk("ttvCupboard", "blue", "tt", { inf: 2, taken: 1, status: "verified" }),
    mk("Sean", "blue", "se", { inf: 1, taken: 3, status: "verified" }),
  ];
  const orange = [
    mk("Heynamesjr", "orange", "he", { inf: 1, taken: 2, status: "verified" }),
    mk("zev", "orange", "ze", { inf: 2, taken: 0, status: "verified" }),
    mk("apple", "orange", "ap", { inf: 3, taken: 3, status: "verified" }),
  ];
  return extra ? [extra, ...blue, ...orange] : [...blue, ...orange];
}

function responseWith(
  game: ReplayGame,
  version = "0.3.0",
): ParseSeriesResponse {
  return {
    contract_version: version,
    review_status: "auto",
    game_count: 1,
    provisional_color_score: null,
    series_warnings: [],
    required_review: false,
    games: [game],
  };
}

function gameStateFor(
  game: ReplayGame,
  perPlayer: Record<string, Partial<GameReviewState["players"][string]>> = {},
): Record<number, GameReviewState> {
  const states = buildGameStates([game]);
  for (const p of game.players) {
    const base = states[1].players[p.replay_name];
    const patch = perPlayer[p.replay_name] ?? {};
    (states[1].players as Record<string, unknown>)[p.replay_name] = {
      ...base,
      ...patch,
      // keep a mapped player id unless the patch explicitly sets it
      mappedPlayerId:
        patch.mappedPlayerId !== undefined
          ? patch.mappedPlayerId
          : patch.mappedPlayerId === ""
            ? ""
            : base.mappedPlayerId,
    } as GameReviewState["players"][string];
  }
  states[1].blueSeasonTeamId = "st-blue";
  states[1].orangeSeasonTeamId = "st-orange";
  return states;
}

function readiness(
  response: PSR,
  gameStates: Record<number, GameReviewState>,
): { ready: boolean; blockers: string[] } {
  const input: ReviewSummaryInput = {
    files: [],
    response,
    games: response.games,
    gameStates,
    seriesWarnings: [],
    bestOf: 7,
    backendReady: true,
  };
  return computeReadiness(input);
}

async function payload(
  gameStates: Record<number, GameReviewState>,
  game: ReplayGame,
  response: ParseSeriesResponse,
) {
  return buildReplayImportPayload({
    matchId: "m1",
    response,
    gameStates,
    files: [fileEntry(game.source_file_name)],
    seriesWarnings: [],
    contractVersion: response.contract_version,
  });
}

/* ── 1. Six participants plus one stable-account spectator ─────────────────── */

describe("spectator with a stable account", () => {
  it("is categorized as a spectator, creates no stat row, and preserves the audit reason", async () => {
    // Lebyrinnn has a stable account (platform_user_id) but no observed car.
    const leby = mkPlayer({
      replay_name: "Lebyrinnn",
      team_color: "spectator" as never,
      mapped_player_id: null,
      platform_user_id: "acct-leby",
      participation: { status: "spectator" },
      advanced_statistics: {
        demolitions_inflicted: null,
        demolitions_taken: null,
      },
      metric_availability: { demolitions: dem("unavailable") },
      statistics: { score: 0, goals: 0, assists: 0, saves: 0, shots: 0 },
    });
    const game = mkGame({ players: sixParticipants(leby) });
    const response = responseWith(game);

    const states = gameStateFor(game, {
      Lebyrinnn: {
        spectator: true,
        excludedFromGame: false,
        excludeReason: null,
        mappedPlayerId: "",
      },
    });

    // Categorization marks Lebyrinnn a spectator — NOT a participant.
    const lebyPs = states[1].players["Lebyrinnn"];
    expect(categorizeEntry(leby, lebyPs)).toBe("spectator");
    expect(hasObservedCar(leby)).toBe(false);

    // Summary counts: 6 participants, 1 spectator, 0 other excluded.
    const cats = countReviewCategories([game], states);
    expect(cats.participants).toBe(6);
    expect(cats.spectators).toBe(1);
    expect(cats.otherExcluded).toBe(0);

    // The import payload creates exactly six stat rows — never a seventh.
    const pl = await payload(states, game, response);
    const rows = pl.games[0].player_statistics;
    expect(rows.length).toBe(6);
    expect(rows.some((r) => r.player_id === "")).toBe(false);

    // A stable-account spectator emits a player_mappings entry with the
    // fixed spectator reason, null ids, excluded: true.
    const mappings = pl.games[0].player_mappings!;
    const lebyMap = mappings.find((m) => m.platform_user_id === "acct-leby");
    expect(lebyMap).toBeDefined();
    expect(lebyMap?.excluded).toBe(true);
    expect(lebyMap?.player_id).toBeNull();
    expect(lebyMap?.season_team_id).toBeNull();
    expect(lebyMap?.exclusion_reason).toBe(SPECTATOR_REASON);

    // No excluded_parser_players entry for a stable account (it goes in
    // player_mappings), and the raw parser record is preserved verbatim.
    const epp = pl.games[0].excluded_parser_players!;
    expect(epp.some((e) => e.parser_player.replay_name === "Lebyrinnn")).toBe(
      false,
    );
    const retained = (pl.games[0].parser_result as ReplayGame).players.find(
      (p) => p.replay_name === "Lebyrinnn",
    );
    expect(retained?.team_color).toBe("spectator");

    // Top-level audit metadata retains the spectator flag + reason.
    const exclusions = (pl.mappings as Record<string, unknown>)
      .exclusions as Array<Record<string, unknown>>;
    const lebyExcl = exclusions.find((e) => e.replay_name === "Lebyrinnn");
    expect(lebyExcl?.spectator).toBe(true);
    expect(lebyExcl?.reason).toBe(SPECTATOR_REASON);

    // The game is ready: six participants, one spectator, no blockers.
    const { ready, blockers } = readiness(response, states);
    expect(ready).toBe(true);
    expect(blockers).toEqual([]);
  });
});

/* ── 2. An unresolved-account spectator (no platform_user_id) ─────────────── */

describe("spectator without a stable account", () => {
  it("uses excluded_parser_players with the fixed reason and creates no stat row", async () => {
    const leby = mkPlayer({
      replay_name: "Lebyrinnn",
      team_color: "spectator" as never,
      mapped_player_id: null,
      platform_user_id: null, // no stable account
      participation: { status: "spectator" },
      advanced_statistics: {
        demolitions_inflicted: null,
        demolitions_taken: null,
      },
      metric_availability: { demolitions: dem("unavailable") },
      statistics: { score: 0, goals: 0, assists: 0, saves: 0, shots: 0 },
    });
    const game = mkGame({ players: sixParticipants(leby) });
    const response = responseWith(game);

    const states = gameStateFor(game, {
      Lebyrinnn: {
        spectator: true,
        excludedFromGame: false,
        excludeReason: null,
        mappedPlayerId: "",
      },
    });

    const pl = await payload(states, game, response);
    expect(pl.games[0].player_statistics.length).toBe(6);

    // No stable account → excluded_parser_players entry with the fixed reason.
    const epp = pl.games[0].excluded_parser_players!;
    const lebyEpp = epp.find(
      (e) => e.parser_player.replay_name === "Lebyrinnn",
    );
    expect(lebyEpp).toBeDefined();
    expect(lebyEpp?.reason).toBe(SPECTATOR_REASON);
    expect(lebyEpp?.parser_player.platform_user_id).toBeNull();

    // And NO player_mappings entry (no stable account).
    const mappings = pl.games[0].player_mappings!;
    expect(mappings.some((m) => m.platform_user_id === "acct-leby")).toBe(
      false,
    );

    // Ready — the spectator does not block the six-participant lineup.
    const { ready, blockers } = readiness(response, states);
    expect(ready).toBe(true);
    expect(blockers).toEqual([]);
  });
});

/* ── 3. Restore reruns validation ──────────────────────────────────────────── */

describe("restore as participant reruns validation", () => {
  it("restoring an entry with no observed car leaves the lineup blocked (does not fabricate evidence)", () => {
    const leby = mkPlayer({
      replay_name: "Lebyrinnn",
      team_color: "spectator" as never,
      mapped_player_id: null,
      platform_user_id: "acct-leby",
      participation: { status: "spectator" }, // no observed car
      statistics: { score: 0, goals: 0, assists: 0, saves: 0, shots: 0 },
    });
    const game = mkGame({ players: sixParticipants(leby) });
    const response = responseWith(game);

    // While a spectator: ready (six participants carry the lineup).
    const spectatorStates = gameStateFor(game, {
      Lebyrinnn: { spectator: true, mappedPlayerId: "" },
    });
    expect(categorizeEntry(leby, spectatorStates[1].players["Lebyrinnn"])).toBe(
      "spectator",
    );
    const r1 = readiness(response, spectatorStates);
    expect(r1.ready).toBe(true);

    // Restore as participant: clears spectator. Now Lebyrinnn is unassigned
    // (no observed car) and the lineup count is unchanged, but an unassigned
    // entry blocks the review until resolved.
    const restoredStates = gameStateFor(game, {
      Lebyrinnn: {
        spectator: false,
        excludedFromGame: false,
        excludeReason: null,
        mappedPlayerId: "",
      },
    });
    expect(categorizeEntry(leby, restoredStates[1].players["Lebyrinnn"])).toBe(
      "unassigned",
    );
    const r2 = readiness(response, restoredStates);
    expect(r2.ready).toBe(false);
    expect(r2.blockers.some((b) => b.includes("unassigned entr"))).toBe(true);
  });
});

/* ── 4. Excluding a real participant leaves an incomplete lineup blocked ─── */

describe("excluding a real participant blocks the lineup", () => {
  it("marking an observed participant as a spectator drops below 3-per-team and blocks import", () => {
    const game = mkGame({ players: sixParticipants() });
    const response = responseWith(game);

    // All six mapped: ready.
    const readyStates = gameStateFor(game, {});
    expect(readiness(response, readyStates).ready).toBe(true);

    // Mark Albert (blue, car_observed) as a spectator — blue drops to 2.
    const exclStates = gameStateFor(game, {
      Albert: { spectator: true, mappedPlayerId: "" },
    });
    const r = readiness(response, exclStates);
    expect(r.ready).toBe(false);
    expect(r.blockers.some((b) => b.includes("lineup is 2 blue"))).toBe(true);
    expect(r.blockers.some((b) => b.includes("3 per team required"))).toBe(
      true,
    );
  });
});

/* ── 5. Unreviewed unassigned entries block import ────────────────────────── */

describe("unreviewed unassigned entries block import", () => {
  it("an unassigned entry blocks even when its account would be mapped; acknowledging warnings does not resolve it", () => {
    const leby = mkPlayer({
      replay_name: "Lebyrinnn",
      team_color: "spectator" as never,
      mapped_player_id: null,
      platform_user_id: "acct-leby",
      participation: { status: "spectator" },
      statistics: { score: 0, goals: 0, assists: 0, saves: 0, shots: 0 },
    });
    const game = mkGame({
      players: sixParticipants(leby),
      warnings: [
        {
          code: "TEAM_SIZE",
          severity: "warning",
          message: "Extra entry observed",
        },
      ],
    });
    const response = responseWith(game);

    // Account IS mapped, but the entry is still unassigned/unexcluded.
    const states = gameStateFor(game, {
      Lebyrinnn: {
        mappedPlayerId: "p-leby",
        spectator: false,
        excludedFromGame: false,
        excludeReason: null,
      },
    });
    // Acknowledge the warning so that is NOT the blocker.
    states[1].warningsAcknowledged = (() => {
      // warningKey for a structured warning is code:replay_player_name (no name
      // here) → just "TEAM_SIZE".
      return { TEAM_SIZE: true };
    })();

    const r = readiness(response, states);
    expect(r.ready).toBe(false);
    expect(
      r.blockers.some(
        (b) => b.includes("unassigned entr") && b.includes("review required"),
      ),
    ).toBe(true);
  });
});

/* ── 6. Verified demo zero renders as 0; unavailable renders as null ───────── */

describe("demolition null/zero fidelity", () => {
  it("verified zero stays 0; unavailable stays null — never coerced", () => {
    // zev: 2/0 (verified zero on taken)
    const zev = mkPlayer({
      replay_name: "zev",
      team_color: "orange",
      mapped_player_id: "p-ze",
      platform_user_id: "acct-ze",
      participation: { status: "car_observed" },
      advanced_statistics: { demolitions_inflicted: 2, demolitions_taken: 0 },
      metric_availability: { demolitions: dem("verified") },
    });
    // Lebyrinnn: unavailable → null
    const leby = mkPlayer({
      replay_name: "Lebyrinnn",
      team_color: "spectator" as never,
      participation: { status: "spectator" },
      advanced_statistics: { demolitions_inflicted: 5, demolitions_taken: 9 },
      metric_availability: { demolitions: dem("unavailable") },
      statistics: { score: 0, goals: 0, assists: 0, saves: 0, shots: 0 },
    });

    const normZev = normalizePlayerDemolitions(zev);
    expect(normZev).toEqual({ demolitions_inflicted: 2, demolitions_taken: 0 });

    const normLeby = normalizePlayerDemolitions(leby);
    expect(normLeby).toEqual({
      demolitions_inflicted: null,
      demolitions_taken: null,
    });
    // renderDemo parity: null → "—", 0 → "0"
    expect(normLeby.demolitions_inflicted === null).toBe(true);
    expect(normZev.demolitions_taken).toBe(0);
  });
});

/* ── 7. Summary counts distinguish participants and spectators ────────────── */

describe("summary counts distinguish participants and spectators", () => {
  it("counts six participants, one spectator, and zero other excluded for the B5 case", () => {
    const leby = mkPlayer({
      replay_name: "Lebyrinnn",
      team_color: "spectator" as never,
      platform_user_id: "acct-leby",
      participation: { status: "spectator" },
      statistics: { score: 0, goals: 0, assists: 0, saves: 0, shots: 0 },
    });
    const game = mkGame({ players: sixParticipants(leby) });
    const states = gameStateFor(game, {
      Lebyrinnn: { spectator: true, mappedPlayerId: "" },
    });
    const cats = countReviewCategories([game], states);
    expect(cats.participants).toBe(6);
    expect(cats.participantsMapped).toBe(6);
    expect(cats.spectators).toBe(1);
    expect(cats.otherExcluded).toBe(0);
    expect(cats.unassigned).toBe(0);
  });

  it("an excluded entry (not spectator) counts as other excluded, not spectator", () => {
    const leby = mkPlayer({
      replay_name: "Lebyrinnn",
      team_color: "spectator" as never,
      platform_user_id: "acct-leby",
      participation: { status: "spectator" },
      statistics: { score: 0, goals: 0, assists: 0, saves: 0, shots: 0 },
    });
    const game = mkGame({ players: sixParticipants(leby) });
    const states = gameStateFor(game, {
      Lebyrinnn: {
        spectator: false,
        excludedFromGame: true,
        excludeReason: "Other reason",
        mappedPlayerId: "",
      },
    });
    const cats = countReviewCategories([game], states);
    expect(cats.spectators).toBe(0);
    expect(cats.otherExcluded).toBe(1);
    expect(cats.unassigned).toBe(0);
  });
});

/* ── 8. Legacy 0.2.0 compatibility unchanged ───────────────────────────────── */

describe("legacy 0.2.0 compatibility", () => {
  it("does not emit player_mappings/excluded_parser_players for a 0.2.0 game", async () => {
    const players = [1, 2, 3].map((n) =>
      mkPlayer({
        replay_name: `B${n}`,
        team_color: "blue",
        mapped_player_id: `p-b${n}`,
        platform_user_id: `acct-b${n}`,
        participation: undefined,
      }),
    );
    const orange = [1, 2, 3].map((n) =>
      mkPlayer({
        replay_name: `O${n}`,
        team_color: "orange",
        mapped_player_id: `p-o${n}`,
        platform_user_id: `acct-o${n}`,
        participation: undefined,
      }),
    );
    const game = mkGame({ players: [...players, ...orange] });
    const response = responseWith(game, "0.2.0");
    const states = gameStateFor(game, {});
    const pl = await payload(states, game, response);
    expect(pl.games[0].player_mappings).toBeUndefined();
    expect(pl.games[0].excluded_parser_players).toBeUndefined();
    // Six stat rows still created; demolitions null (no 0.3.0 advanced data).
    expect(pl.games[0].player_statistics.length).toBe(6);
    expect(pl.games[0].player_statistics[0].demolitions_inflicted).toBeNull();
  });
});
