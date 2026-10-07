/**
 * Normalized replay-parser response contract — version 0.2.0.
 *
 * These types mirror the shape the deployed parser service returns from
 * `POST {REPLAY_PARSER_URL}/parse-series`. The parser returns each warning as a
 * structured object (`code`, `severity`, `message`, `replay_player_name`), not a
 * plain string — so the contract types model warnings as `ReplayWarning`. The
 * frontend never renders the raw warning object as a React child; it always
 * reads `message` (see `warningMessage`). No response is ever fabricated.
 */

export const SUPPORTED_CONTRACT_VERSION = "0.2.0";

export type ReviewStatus = "auto" | "review" | "rejected";

export type TeamColor = "blue" | "orange";

export type IdentityStatus =
  "matched" | "suggested" | "unmatched" | "ambiguous" | "new";

/**
 * A structured warning returned by the parser. The parser emits objects with
 * `code`, `severity`, `message`, and (when relevant) `replay_player_name`. The
 * frontend never renders the raw object as a React child — it always reads
 * `message` (see `warningMessage`).
 */
export interface ReplayWarning {
  code: string;
  severity: string;
  message: string;
  replay_player_name?: string | null;
}

/** Back-compat: a warning may occasionally arrive as a plain string. */
export type WarningLike = string | ReplayWarning;

export interface ReplayPlayerStats {
  score: number;
  goals: number;
  assists: number;
  saves: number;
  shots: number;
}

export interface ReplayPlayer {
  replay_name: string;
  platform: string;
  platform_user_id: string | null;
  team_color: TeamColor;
  /** Stable JWRLCS player UUID when the parser resolved one, else null. */
  mapped_player_id: string | null;
  identity_status: IdentityStatus;
  statistics: ReplayPlayerStats;
}

export interface ReplayGame {
  game_number: number;
  replay_hash_sha256: string;
  replay_id: string | null;
  source_file_name: string;
  replay_name: string;
  played_at_local: string | null;
  map_code: string | null;
  team_size: number | null;
  /** Parser-inferred color-to-side mapping, if any. Admin overrides per game. */
  team_mapping: Record<string, unknown> | null;
  final_score: { blue: number; orange: number };
  winner_color: TeamColor | null;
  players: ReplayPlayer[];
  warnings: ReplayWarning[];
  review_status: ReviewStatus;
}

export interface ParseSeriesResponse {
  contract_version: string;
  review_status: ReviewStatus;
  game_count: number;
  provisional_color_score: { blue: number; orange: number } | null;
  series_warnings: ReplayWarning[];
  required_review: boolean;
  games: ReplayGame[];
}

/** A warning the administrator must explicitly acknowledge before importing. */
export interface SeriesWarningItem {
  message: string;
  acknowledged: boolean;
}

/**
 * Stable key for a warning, used to key acknowledge-state. Uses `code` (plus
 * the replay player name when present) so repeated warnings stay distinct;
 * falls back to the message or the index so it never returns an empty key.
 */
export function warningKey(w: WarningLike, index: number): string {
  if (typeof w === "string") return w || `warn-${index}`;
  const code = w.code || `warn-${index}`;
  const name = w.replay_player_name ?? "";
  return name ? `${code}:${name}` : code;
}

/** Human-readable message for a warning, whether string or structured object. */
export function warningMessage(w: WarningLike): string {
  if (typeof w === "string") return w;
  return w.message || w.code || "Warning";
}
