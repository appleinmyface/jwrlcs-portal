/**
 * Replay-import Supabase RPC client.
 *
 * Calls the deployed transactional Postgres function:
 *   public.import_replay_series(payload jsonb)
 *
 * The function is SECURITY INVOKER, restricted to authenticated users, and
 * performs its own verified administrator/owner authorization check. The
 * frontend makes exactly ONE rpc() call using the existing browser Supabase
 * client (the logged-in administrator's session). No service-role key, no
 * second Supabase client, no direct table inserts into games /
 * player_game_statistics / replay_imports / matches, and no separate
 * multi-request write sequence. RLS is never weakened and the RPC is never
 * altered from the frontend.
 *
 * The payload is built from the reviewed frontend state (team mapping, player
 * mapping, reviewed statistics, warning acknowledgments). Nothing is fabricated:
 * edited statistics already begin with the parser values; goals may exceed shots.
 */
import { getSupabaseClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import type {
  ParseSeriesResponse,
  ReplayGame,
  SeriesWarningItem,
} from "@/lib/replay/types";
import { normalizePlayerDemolitions } from "@/lib/replay/types";
import type { ReplayFileEntry } from "@/lib/replay/validation";
import type { GameReviewState } from "@/components/admin/replay/reviewHelpers";

const PARSER_NAME = "jwrlcs-replay-parser";

export interface PlayerStatRow {
  player_id: string;
  season_team_id: string;
  score: number;
  goals: number;
  assists: number;
  saves: number;
  shots: number;
  is_mvp: boolean;
  /**
   * Verified demolitions inflicted (0.3.0). `null` = unavailable/unsupported/
   * unknown/absent (never defaulted to 0); `0` = a verified real zero. Sent in
   * the same atomic import as the five-stat fields; the backend stores them on
   * the existing player_game_statistics row only after migration 004 is
   * applied. Until then the backend ignores these keys harmlessly.
   */
  demolitions_inflicted: number | null;
  /** Verified demolitions taken (0.3.0). Same null/zero semantics as inflicted. */
  demolitions_taken: number | null;
}

export interface ImportGamePayload {
  game_number: number;
  source_filename: string;
  sha256: string;
  parser_result: ReplayGame;
  blue_season_team_id: string;
  orange_season_team_id: string;
  blue_score: number;
  orange_score: number;
  played_at: string;
  duration_seconds: number | null;
  overtime_seconds: number | null;
  storage_path: null;
  parser_name: string;
  parser_version: string;
  unresolved_aliases: unknown[];
  player_statistics: PlayerStatRow[];
}

export interface ReplayImportPayload {
  match_id: string;
  games: ImportGamePayload[];
  warnings: unknown[];
  acknowledgements: string[];
  mappings: Record<string, unknown>;
  manual_corrections: Array<Record<string, unknown>>;
  metadata: Record<string, unknown>;
}

/** Counts reported by the RPC after a successful atomic import. */
export interface ReplayImportResultData {
  games_created: number;
  player_statistics_created: number;
  home_series_wins: number;
  away_series_wins: number;
  winner_season_team_id: string | null;
}

export interface BuildPayloadInput {
  matchId: string;
  response: ParseSeriesResponse;
  gameStates: Record<number, GameReviewState>;
  files: ReplayFileEntry[];
  seriesWarnings: SeriesWarningItem[];
  contractVersion: string;
}

/**
 * Build the exact payload expected by import_replay_series from the reviewed
 * frontend state. Each game maps three participants to each team (six rows),
 * resolves each participant's season_team_id from that game's blue/orange
 * mapping and the player's replay color, sends the current (reviewed)
 * statistics, and preserves the complete original parser game inside
 * parser_result — including advanced statistics, availability, timing,
 * replay-format metadata, and warnings.
 *
 * Entries the admin excluded from a game ("Exclude from this game") and
 * unassigned header entries (no observed participating car) do NOT create a
 * player_game_statistics row, but remain in the original parser_result. This is
 * how an unassigned header (Lebyrinnn) with null demos is preserved for review
 * without being auto-assigned to a side or counted as a participant.
 *
 * The full 64-character SHA-256 is sent (matched by source filename from the
 * client-hashed file queue, falling back to the parser's hash). The 12-character
 * fingerprint is display-only. Goals may exceed shots — that is never "corrected".
 *
 * Verified demolitions (0.3.0) are normalized from each participant's
 * advanced_statistics + per-player demolitions availability and sent in the
 * SAME atomic player_statistics rows as the five stats, so they save with the
 * existing import (after backend migration 004). A value is sent only when the
 * player's demolitions availability is "verified" AND the raw value is a
 * nonnegative integer; everything else is `null` (never 0). The complete raw
 * parser_result — advanced_statistics, availability, warnings, timing — is
 * ALSO retained verbatim regardless, so unavailable/experimental values stay
 * for review even when not stored as queryable statistics. Excluded/header
 * entries never create a stat row and so never create demolition statistics.
 */
export function buildReplayImportPayload(
  input: BuildPayloadInput,
): ReplayImportPayload {
  const {
    matchId,
    response,
    gameStates,
    files,
    seriesWarnings,
    contractVersion,
  } = input;

  // source filename -> full 64-char SHA-256 from the client-hashed file queue.
  const hashByName = new Map<string, string>();
  for (const f of files) {
    if (f.hash && f.hash.length === 64) hashByName.set(f.name, f.hash);
  }

  const games: ImportGamePayload[] = response.games.map(
    (g): ImportGamePayload => {
      const st = gameStates[g.game_number];
      const blue = st?.blueSeasonTeamId ?? "";
      const orange = st?.orangeSeasonTeamId ?? "";

      const fullHash =
        (g.source_file_name && hashByName.get(g.source_file_name)) ||
        (g.replay_hash_sha256 && g.replay_hash_sha256.length === 64
          ? g.replay_hash_sha256
          : g.replay_hash_sha256) ||
        "";

      // MVP = highest reviewed score on the winning team (3v3), among real
      // participants only (valid team color, not admin-excluded). Deterministic
      // from the reviewed data — never fabricated. No MVP when the winner is
      // null. Excluded/header entries never become MVP.
      const winnerColor = g.winner_color;
      let mvpScore = -1;
      let mvpName: string | null = null;
      for (const p of g.players) {
        const ps = st?.players[p.replay_name];
        if (ps?.excludedFromGame) continue;
        if (p.team_color !== winnerColor) continue;
        const s = ps?.edited.score ?? p.statistics.score;
        if (s > mvpScore) {
          mvpScore = s;
          mvpName = p.replay_name;
        }
      }

      // Only real participants create a player_game_statistics row. Entries the
      // admin excluded ("Exclude from this game") and unassigned header entries
      // (team_color neither blue nor orange) are skipped here, but remain
      // preserved in parser_result. Verified demolitions are normalized from the
      // parser's advanced_statistics + per-player demolitions availability and
      // included in the same row, so they save atomically with the five stats
      // (after backend migration 004); the raw parser_result is also retained.
      const player_statistics: PlayerStatRow[] = g.players
        .filter((p) => {
          const ps = st?.players[p.replay_name];
          if (ps?.excludedFromGame) return false;
          // Only blue/orange entries are participants; others are header entries.
          return p.team_color === "blue" || p.team_color === "orange";
        })
        .map((p): PlayerStatRow => {
          const ps = st?.players[p.replay_name];
          const edited = ps?.edited ?? {
            score: p.statistics.score,
            goals: p.statistics.goals,
            assists: p.statistics.assists,
            saves: p.statistics.saves,
            shots: p.statistics.shots,
          };
          const seasonTeamId =
            p.team_color === "blue"
              ? blue
              : p.team_color === "orange"
                ? orange
                : "";
          // Normalize verified demolitions from the parser result (not from the
          // edited five-stat fields — demos are not manually editable). `null`
          // for unavailable/unsupported/unknown/absent; `0` for a verified zero.
          const demos = normalizePlayerDemolitions(p);
          return {
            player_id: ps?.mappedPlayerId ?? "",
            season_team_id: seasonTeamId,
            score: edited.score,
            goals: edited.goals,
            assists: edited.assists,
            saves: edited.saves,
            shots: edited.shots,
            is_mvp: winnerColor ? p.replay_name === mvpName : false,
            demolitions_inflicted: demos.demolitions_inflicted,
            demolitions_taken: demos.demolitions_taken,
          };
        });

      // Optional duration/overtime live on the raw parser object (not in the TS
      // type); read them defensively so the authoritative copy stays in
      // parser_result. null is an accepted value for both.
      const raw = g as unknown as Record<string, unknown>;

      return {
        game_number: g.game_number,
        source_filename: g.source_file_name,
        sha256: fullHash,
        parser_result: g,
        blue_season_team_id: blue,
        orange_season_team_id: orange,
        blue_score: g.final_score.blue,
        orange_score: g.final_score.orange,
        played_at: g.played_at_local ?? new Date().toISOString(),
        duration_seconds:
          typeof raw.duration_seconds === "number"
            ? raw.duration_seconds
            : null,
        overtime_seconds:
          typeof raw.overtime_seconds === "number"
            ? raw.overtime_seconds
            : null,
        storage_path: null,
        parser_name: PARSER_NAME,
        parser_version: contractVersion,
        unresolved_aliases: [],
        player_statistics,
      };
    },
  );

  // Acknowledged warning keys — series-level + per-game.
  const acknowledgements: string[] = [];
  seriesWarnings.forEach((w, i) => {
    if (w.acknowledged) acknowledgements.push(`series:${i}:${w.message}`);
  });
  for (const g of response.games) {
    const st = gameStates[g.game_number];
    if (!st) continue;
    for (const key of Object.keys(st.warningsAcknowledged)) {
      if (st.warningsAcknowledged[key])
        acknowledgements.push(`game:${g.game_number}:${key}`);
    }
  }

  // Manual stat corrections (edited != original). Goals > shots is allowed and
  // is never treated as a correction.
  const manual_corrections: Array<Record<string, unknown>> = [];
  for (const g of response.games) {
    const st = gameStates[g.game_number];
    if (!st) continue;
    for (const p of g.players) {
      const ps = st.players[p.replay_name];
      if (!ps) continue;
      const e = ps.edited;
      const o = ps.original;
      for (const field of [
        "score",
        "goals",
        "assists",
        "saves",
        "shots",
      ] as const) {
        if (e[field] !== o[field]) {
          manual_corrections.push({
            game_number: g.game_number,
            player_id: ps.mappedPlayerId,
            field,
            original: o[field],
            corrected: e[field],
          });
        }
      }
    }
  }

  // Team + player mappings (stable UUIDs, not display names). Excluded entries
  // are recorded here with their reason so the audit payload retains *why* an
  // unassigned header entry was kept out of a game — the raw entry alone stays
  // in `parser_result` but would otherwise lose its exclusion rationale.
  const exclusions: Array<Record<string, unknown>> = [];
  for (const g of response.games) {
    const st = gameStates[g.game_number];
    if (!st) continue;
    for (const p of g.players) {
      const ps = st.players[p.replay_name];
      if (!ps || !ps.excludedFromGame) continue;
      exclusions.push({
        game_number: g.game_number,
        replay_name: p.replay_name,
        team_color: p.team_color,
        is_participant: p.team_color === "blue" || p.team_color === "orange",
        player_id: ps.mappedPlayerId ?? "",
        reason: ps.excludeReason,
      });
    }
  }
  const mappings: Record<string, unknown> = {
    teams: response.games.map((g) => ({
      game_number: g.game_number,
      blue_season_team_id: gameStates[g.game_number]?.blueSeasonTeamId ?? "",
      orange_season_team_id:
        gameStates[g.game_number]?.orangeSeasonTeamId ?? "",
    })),
    players: response.games.flatMap((g) =>
      g.players.map((p) => ({
        game_number: g.game_number,
        replay_name: p.replay_name,
        player_id:
          gameStates[g.game_number]?.players[p.replay_name]?.mappedPlayerId ??
          "",
        excluded_from_game:
          gameStates[g.game_number]?.players[p.replay_name]?.excludedFromGame ??
          false,
      })),
    ),
    exclusions,
  };

  return {
    match_id: matchId,
    games,
    warnings: response.series_warnings,
    acknowledgements,
    mappings,
    manual_corrections,
    metadata: {
      contract_version: contractVersion,
      parser_name: PARSER_NAME,
      source: "replay-import",
    },
  };
}

/**
 * Make the single atomic Supabase RPC call. Uses the existing authenticated
 * browser Supabase client — the administrator's Bearer session is sent
 * automatically. No service-role key, no second client, no direct inserts.
 * On error the reviewed data is preserved (the caller keeps the review).
 */
export async function importReplaySeries(
  payload: ReplayImportPayload,
): Promise<{ data: ReplayImportResultData | null; error: string | null }> {
  if (!isSupabaseConfigured)
    return { data: null, error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase) return { data: null, error: "Database is not configured." };

  const { data, error } = await supabase.rpc("import_replay_series", {
    payload,
  });
  if (error) {
    return { data: null, error: translateRpcError(error) };
  }
  return { data: (data as ReplayImportResultData) ?? null, error: null };
}

/** Translate common Postgres/PostgREST failures into administrator-facing text. */
function translateRpcError(error: { code?: string; message?: string }): string {
  const code = error.code ?? "";
  const msg = error.message ?? "";
  if (code === "42501")
    return "Your administrator session is not authorized. Sign in again.";
  if (code === "23505")
    return "This match or one of these replay files has already been imported.";
  if (code === "23514" || code === "22023")
    return msg || "The import payload failed validation.";
  if (code === "P0002") return "The selected match no longer exists.";
  if (code === "55P03" || /lock/i.test(msg))
    return "The import could not obtain the match lock. Wait briefly and retry.";
  return msg || "The import failed.";
}
