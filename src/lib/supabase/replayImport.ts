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
import {
  normalizePlayerDemolitions,
  isCarObserved,
  isAdvancedGame,
  type ParseSeriesResponse,
  type ReplayGame,
  type ReplayPlayer,
  type SeriesWarningItem,
  type PlayerMappingEntry,
  type ExcludedParserPlayer,
} from "@/lib/replay/types";
import type { ReplayFileEntry } from "@/lib/replay/validation";
import { sha256Hex } from "@/lib/replay/hash";
import type { GameReviewState } from "@/components/admin/replay/reviewHelpers";
import { SPECTATOR_REASON } from "@/components/admin/replay/reviewCategorization";
import type {
  PlayerDemoOverrides,
  DemolitionOverrideEntry as DemoOverrideEntry,
} from "@/lib/replay/demoOverrides";
import {
  serializeDemoOverrides,
  applyDemoOverridesToStatRow,
} from "@/lib/replay/demoOverrides";
import {
  type ManualGamePayload,
  type SeriesGame,
  buildOrderedGameNumbers,
} from "@/lib/replay/mixedSeries";

/** Valid 64-character lowercase-hex SHA-256. */
const HEX64 = /^[0-9a-f]{64}$/;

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
   * the existing player_game_statistics row.
   */
  demolitions_inflicted: number | null;
  /** Verified demolitions taken (0.3.0). Same null/zero semantics as inflicted. */
  demolitions_taken: number | null;
  /**
   * Administrator demolition overrides (import contract). For an overridden
   * field, the ordinary effective demo field above is OMITTED and the server
   * resolves the action. Each entry carries a required reason. Present only
   * when the admin chose an explicit Set/Clear/Reset action for this player.
   */
  demolition_overrides?: DemolitionOverrideEntry[];
}

/** A serialized demolition override entry (see demoOverrides). */
export interface DemolitionOverrideEntry {
  player_id: string;
  field: "demolitions_inflicted" | "demolitions_taken";
  action: "set" | "clear" | "reset";
  reason: string;
  /** Present only for `set`. */
  value?: number;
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
  /**
   * Per-game stable-account mappings (0.3.0 advanced import). Present only on
   * advanced games — adding it to a legacy 0.2.0 game would wrongly activate
   * backend validation. One entry per stable parser account (non-null
   * `platform_user_id`): included participants carry reviewed UUIDs; excluded
   * accounts carry null ids + an explicit `exclusion_reason`. Account IDs stay
   * exact strings (never numeric-converted).
   */
  player_mappings?: PlayerMappingEntry[];
  /**
   * Per-game excluded parser players without a stable identity (no
   * `platform_user_id`). Each retains the complete raw parser player object +
   * an explicit exclusion reason. Present only on advanced games.
   */
  excluded_parser_players?: ExcludedParserPlayer[];
}

export interface ReplayImportPayload {
  match_id: string;
  /**
   * Stable request UUID for idempotent retries. The atomic-save layer freezes
   * the complete body + UUID before sending and retries the identical request
   * (same UUID) after a timeout. A deliberate input change gets a new UUID.
   */
  request_id?: string;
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
  /**
   * Optional per-game demolition overrides keyed by replay_name (within a game
   * keyed by its parser game_number). For an overridden field, the ordinary
   * effective demo field is omitted and the override is serialized into
   * `player_statistics[].demolition_overrides`. The original parser value is
   * kept visible separately and never mutated.
   */
  demoOverrides?: Record<number, Record<string, PlayerDemoOverrides>>;
  /**
   * The ordered mixed series (replay + manual games) with stable local ids.
   * When provided, the builder renumbers the games consecutively from 1 in
   * this order — replay games keep their parser game_number internally but
   * receive the final display number from the ordered position; manual games
   * are serialized (omitting every replay-only key) and inserted at their
   * ordered position. When omitted, the builder falls back to the parser
   * order (replay games only) with no manual games.
   */
  series?: SeriesGame[];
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
/**
 * Resolve the independently computed uploaded-file SHA-256 for one game.
 *
 * The uploaded-file hash is authoritative — it is the hash of the file we are
 * importing, never `parser_result.replay_hash_sha256` substituted to force a
 * pass. Resolution order:
 *
 *   1. A valid 64-char lowercase-hex hash already present on the queue entry
 *      (computed client-side when the file was selected).
 *   2. Otherwise, recompute `await sha256Hex(file)` from the original uploaded
 *      `File` on the matching queue entry.
 *   3. Otherwise (no matching file at all), throw — the replay must be
 *      re-uploaded so its file hash can be verified.
 *
 * `parserResultHash`, when present, is compared case-insensitively (format
 * normalization only) and a mismatch throws. A malformed hash (wrong length or
 * non-hex) also throws. The parser hash is NEVER returned as the uploaded-file
 * hash.
 */
async function resolveUploadedHash(
  sourceFileName: string | null,
  gameNumber: number,
  hashByName: Map<string, { hash: string | null; file: File | null }>,
  parserResultHash: string | null | undefined,
): Promise<string> {
  const entry = sourceFileName ? hashByName.get(sourceFileName) : undefined;
  const queuedHash = entry?.hash ?? null;
  const file = entry?.file ?? null;
  let uploadedHash: string | null = null;
  if (queuedHash != null && queuedHash.length === 64) {
    uploadedHash = queuedHash.toLowerCase();
  } else if (file) {
    // No usable queue hash — recompute independently from the original File.
    uploadedHash = (await sha256Hex(file)).toLowerCase();
  } else {
    throw new Error(
      `Replay ${sourceFileName ?? gameNumber}: no uploaded-file SHA-256 is available. Re-upload this replay to verify its file hash.`,
    );
  }
  if (!HEX64.test(uploadedHash)) {
    throw new Error(
      `Replay ${sourceFileName ?? gameNumber}: uploaded-file SHA-256 "${uploadedHash}" is not a valid 64-character hexadecimal hash. Re-upload this replay to verify its file hash.`,
    );
  }
  if (
    parserResultHash != null &&
    parserResultHash.length === 64 &&
    parserResultHash.toLowerCase() !== uploadedHash
  ) {
    throw new Error(
      `Replay ${sourceFileName ?? gameNumber}: uploaded-file SHA-256 does not match the parser-retained replay hash. Refusing import.`,
    );
  }
  return uploadedHash;
}

export async function buildReplayImportPayload(
  input: BuildPayloadInput,
): Promise<ReplayImportPayload> {
  const {
    matchId,
    response,
    gameStates,
    files,
    seriesWarnings,
    contractVersion,
    demoOverrides,
    series,
  } = input;

  // source filename -> queue entry (hash + original File) for hash resolution.
  // The File is retained so the uploaded-file hash can be recomputed from it
  // when the queue hash is missing; the parser hash is never substituted.
  const hashByName = new Map<
    string,
    { hash: string | null; file: File | null }
  >();
  for (const f of files) {
    hashByName.set(f.name, { hash: f.hash ?? null, file: f.file ?? null });
  }

  // Mixed-series ordering: when a `series` is provided, the ordered games are
  // renumbered consecutively from 1 by position. Replay games keep their parser
  // game_number internally (for gameStates/demoOverrides lookups) but receive
  // the final display number from the ordered position; manual games are
  // serialized (omitting every replay-only key) and inserted at their ordered
  // position. When no series is provided, fall back to parser order with no
  // manual games (legacy behavior).
  const { finalNumberByParser, manualPayloads } = series
    ? buildOrderedGameNumbers(series)
    : {
        finalNumberByParser: new Map<number, number>(),
        manualPayloads: [] as ManualGamePayload[],
      };
  const finalNumberFor = (parserNumber: number): number =>
    finalNumberByParser.size > 0
      ? (finalNumberByParser.get(parserNumber) ?? parserNumber)
      : parserNumber;

  // Resolve each game's independently computed uploaded-file SHA-256. The map
  // is awaited before the sync payload assembly so the per-game hash is the
  // verified uploaded-file hash (recomputed from the File when the queue hash is
  // missing), never parser_result.replay_hash_sha256. A missing/malformed hash
  // or a parser-hash mismatch throws and is surfaced by the caller's try/catch,
  // preserving the review.
  const gameHashes = await Promise.all(
    response.games.map((g) =>
      resolveUploadedHash(
        g.source_file_name,
        g.game_number,
        hashByName,
        g.replay_hash_sha256,
      ),
    ),
  );

  const games: ImportGamePayload[] = response.games.map(
    (g, gi): ImportGamePayload => {
      const st = gameStates[g.game_number];
      const blue = st?.blueSeasonTeamId ?? "";
      const orange = st?.orangeSeasonTeamId ?? "";
      const submittedHash = gameHashes[gi];

      // MVP = highest reviewed score on the winning team (3v3), among real
      // participants only (valid team color, not admin-excluded, not a
      // spectator). Deterministic from the reviewed data — never fabricated.
      // No MVP when the winner is null. Excluded/spectator/header entries never
      // become MVP.
      const winnerColor = g.winner_color;
      let mvpScore = -1;
      let mvpName: string | null = null;
      for (const p of g.players) {
        const ps = st?.players[p.replay_name];
        if (ps?.excludedFromGame || ps?.spectator) continue;
        if (p.team_color !== winnerColor) continue;
        const s = ps?.edited.score ?? p.statistics.score;
        if (s > mvpScore) {
          mvpScore = s;
          mvpName = p.replay_name;
        }
      }

      // Only real participants create a player_game_statistics row. A real
      // participant has a valid team color (blue/orange), is not admin-excluded,
      // not a spectator, and (for 0.3.0) has participation.status ===
      // "car_observed". Excluded, spectator, and unassigned header entries are
      // skipped here but remain preserved in parser_result. Verified
      // demolitions are normalized from the parser's advanced_statistics +
      // per-player demolitions availability and included in the same row, so
      // they save atomically with the five stats; the raw parser_result is also
      // retained verbatim.
      const isParticipantRow = (p: ReplayPlayer): boolean => {
        const ps = st?.players[p.replay_name];
        if (ps?.excludedFromGame || ps?.spectator) return false;
        if (p.team_color !== "blue" && p.team_color !== "orange") return false;
        if (!isCarObserved(p)) return false;
        return true;
      };

      const gameDemoOverrides = demoOverrides?.[g.game_number];
      const player_statistics: PlayerStatRow[] = g.players
        .filter(isParticipantRow)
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
          const demos = normalizePlayerDemolitions(p);
          const playerId = ps?.mappedPlayerId ?? "";
          const overrides = gameDemoOverrides?.[p.replay_name];
          // If the admin chose an explicit override for one/both demo fields,
          // serialize it into demolition_overrides and OMIT the ordinary
          // effective field for that field (the server resolves the action).
          // The original parser value stays visible separately and is never
          // mutated.
          let demolition_overrides: DemoOverrideEntry[] | undefined;
          let inf = demos.demolitions_inflicted;
          let taken = demos.demolitions_taken;
          if (overrides && playerId) {
            demolition_overrides = serializeDemoOverrides(
              playerId,
              overrides,
              inf,
              taken,
            );
            const withOmits = applyDemoOverridesToStatRow(
              {
                demolitions_inflicted: inf,
                demolitions_taken: taken,
              },
              overrides,
              inf,
              taken,
            );
            inf = withOmits.demolitions_inflicted ?? null;
            taken = withOmits.demolitions_taken ?? null;
            if (demolition_overrides.length === 0)
              demolition_overrides = undefined;
          }
          return {
            player_id: playerId,
            season_team_id: seasonTeamId,
            score: edited.score,
            goals: edited.goals,
            assists: edited.assists,
            saves: edited.saves,
            shots: edited.shots,
            is_mvp: winnerColor ? p.replay_name === mvpName : false,
            demolitions_inflicted: inf,
            demolitions_taken: taken,
            demolition_overrides,
          };
        });

      // Per-game stable-account mappings (advanced games only). One entry per
      // stable parser account (non-null platform_user_id). Included
      // participants: excluded=false, reviewed player_id + season_team_id, team
      // UUID matches the game's color mapping, status === "car_observed".
      // Excluded stable accounts (spectator or other exclusion): excluded=true,
      // null ids, explicit reason (1–2000 trimmed chars). A spectator uses the
      // fixed audit reason. Account IDs stay exact strings.
      // Excluded_parser_players: entries WITHOUT a stable identity (no
      // platform_user_id) — including spectators without a stable account —
      // retain their complete raw parser object + an explicit reason; no stat
      // row created. parser_result is never mutated to pretend the parser
      // identified a spectator.
      const advanced = isAdvancedGame(g, contractVersion);
      let player_mappings: PlayerMappingEntry[] | undefined;
      let excluded_parser_players: ExcludedParserPlayer[] | undefined;
      if (advanced) {
        player_mappings = [];
        excluded_parser_players = [];
        for (const p of g.players) {
          const ps = st?.players[p.replay_name];
          const isSpectator = ps?.spectator ?? false;
          const excluded = ps?.excludedFromGame ?? false;
          const reason = (ps?.excludeReason ?? "").trim();
          // Stable identity (platform_user_id) → player_mappings entry.
          if (p.platform_user_id) {
            const mappedColorOk =
              p.team_color === "blue" || p.team_color === "orange";
            const carOk = isCarObserved(p);
            if (
              !excluded &&
              !isSpectator &&
              mappedColorOk &&
              carOk &&
              ps?.mappedPlayerId
            ) {
              const teamId =
                p.team_color === "blue"
                  ? blue
                  : p.team_color === "orange"
                    ? orange
                    : "";
              player_mappings.push({
                platform: p.platform,
                platform_user_id: p.platform_user_id,
                player_id: ps.mappedPlayerId,
                season_team_id: teamId || null,
                excluded: false,
                exclusion_reason: null,
              });
            } else {
              // Excluded stable account (spectator or other exclusion): null
              // ids + explicit reason. A spectator uses the fixed audit reason.
              player_mappings.push({
                platform: p.platform,
                platform_user_id: p.platform_user_id,
                player_id: null,
                season_team_id: null,
                excluded: true,
                exclusion_reason: isSpectator
                  ? SPECTATOR_REASON
                  : reason ||
                    "Excluded from this game — no observed participating car or unresolved mapping",
              });
            }
          } else {
            // No stable identity → excluded_parser_players (raw object + reason).
            // A spectator without a stable account uses the fixed spectator
            // reason; otherwise the explicit/ fallback reason.
            excluded_parser_players.push({
              parser_player: p,
              reason: isSpectator
                ? SPECTATOR_REASON
                : reason ||
                  "Unresolved account identity — no platform_user_id; excluded from official statistics",
            });
          }
        }
        // Keep excluded_parser_players as [] to signal "reviewed, none
        // unresolved" when applicable — the backend accepts an empty array.
      }

      // Optional duration/overtime live on the raw parser object (not in the TS
      // type); read them defensively so the authoritative copy stays in
      // parser_result. null is an accepted value for both.
      const raw = g as unknown as Record<string, unknown>;

      return {
        game_number: finalNumberFor(g.game_number),
        source_filename: g.source_file_name,
        sha256: submittedHash,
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
        player_mappings,
        excluded_parser_players,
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
        acknowledgements.push(`game:${finalNumberFor(g.game_number)}:${key}`);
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
            game_number: finalNumberFor(g.game_number),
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
  // (spectators and other exclusions) are recorded here with their reason so
  // the audit payload retains *why* an entry was kept out of a game — the raw
  // entry alone stays in `parser_result` but would otherwise lose its
  // exclusion rationale. A spectator uses the fixed audit reason.
  const exclusions: Array<Record<string, unknown>> = [];
  for (const g of response.games) {
    const st = gameStates[g.game_number];
    if (!st) continue;
    for (const p of g.players) {
      const ps = st.players[p.replay_name];
      if (!ps) continue;
      const isSpectator = !!ps.spectator;
      if (!ps.excludedFromGame && !isSpectator) continue;
      exclusions.push({
        game_number: finalNumberFor(g.game_number),
        replay_name: p.replay_name,
        team_color: p.team_color,
        is_participant: p.team_color === "blue" || p.team_color === "orange",
        spectator: isSpectator,
        player_id: ps.mappedPlayerId ?? "",
        reason: isSpectator ? SPECTATOR_REASON : ps.excludeReason,
      });
    }
  }
  const mappings: Record<string, unknown> = {
    teams: response.games.map((g) => ({
      game_number: finalNumberFor(g.game_number),
      blue_season_team_id: gameStates[g.game_number]?.blueSeasonTeamId ?? "",
      orange_season_team_id:
        gameStates[g.game_number]?.orangeSeasonTeamId ?? "",
    })),
    players: response.games.flatMap((g) =>
      g.players.map((p) => ({
        game_number: finalNumberFor(g.game_number),
        replay_name: p.replay_name,
        player_id:
          gameStates[g.game_number]?.players[p.replay_name]?.mappedPlayerId ??
          "",
        excluded_from_game:
          gameStates[g.game_number]?.players[p.replay_name]?.excludedFromGame ??
          false,
        spectator:
          gameStates[g.game_number]?.players[p.replay_name]?.spectator ?? false,
      })),
    ),
    exclusions,
  };

  // Merge the ordered games: replay games (already renumbered) followed by the
  // manual payloads (each carrying its final display number). The backend
  // re-orders by game_number. Manual games intentionally omit the replay-only
  // keys of ImportGamePayload, so the mixed array is typed as unknown[].
  const allGames: unknown[] =
    manualPayloads.length > 0 ? [...games, ...manualPayloads] : games;

  return {
    match_id: matchId,
    games: allGames as ImportGamePayload[],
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
