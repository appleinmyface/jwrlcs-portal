/**
 * Normalized replay-parser response contract — versions 0.2.0 and 0.3.0.
 *
 * These types mirror the shape the deployed parser service returns from
 * `POST {REPLAY_PARSER_URL}/parse-series`. The parser returns each warning as a
 * structured object (`code`, `severity`, `message`, `replay_player_name`), not a
 * plain string — so the contract types model warnings as `ReplayWarning`. The
 * frontend never renders the raw warning object as a React child; it always
 * reads `message` (see `warningMessage`). No response is ever fabricated.
 *
 * Contract versions:
 *   - 0.2.0 — score, goals, assists, saves, shots only.
 *   - 0.3.0 — adds `advanced_statistics` (demolitions) and `metric_availability`
 *     on both the game and each player. Existing five-stat fields are unchanged.
 *
 * Availability is read per metric and per player. A game marked partial must NOT
 * automatically invalidate every player's demo values — each player's own
 * `metric_availability` governs whether its `advanced_statistics` are present.
 *
 * null, zero, and "absent" are three distinct states and are never coerced:
 *   - `null`  → the parser reported the metric as unavailable for this player.
 *   - `0`     → the parser observed the game and counted zero (a real zero).
 *   - absent  → the metric is not in the 0.2.0 contract (or the field was
 *               omitted); `advancedStatistics` returns it as `undefined`, which
 *               the importer preserves in `parser_result` and never stores as a
 *               queryable statistic or defaults to zero.
 */

/** Contract versions this importer accepts. 0.2.0 and 0.3.0 are supported. */
export const SUPPORTED_CONTRACT_VERSIONS = ["0.2.0", "0.3.0"] as const;

/** The latest contract version this importer understands. */
export const LATEST_CONTRACT_VERSION = "0.3.0" as const;

/** Back-compat: the highest supported version, for default payloads/tests. */
export const SUPPORTED_CONTRACT_VERSION = LATEST_CONTRACT_VERSION;

export type ReviewStatus = "auto" | "review" | "rejected";

export type TeamColor = "blue" | "orange";

/**
 * The team_color a participating car was observed on. In 0.3.0 a header entry
 * with no observed car may carry a `team_color` that is neither "blue" nor
 * "orange" (or null) — such an entry is an unassigned header and must never be
 * auto-assigned to a side or counted as a participant.
 */
export type ObservedTeamColor = TeamColor | (string & {});

export type IdentityStatus =
  | "matched"
  | "suggested"
  | "unmatched"
  | "ambiguous"
  | "new";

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

/**
 * A metric-availability flag. `true` means the parser confirmed the metric is
 * available for this scope; `false` means the parser confirmed it is not; an
 * absent field means availability was not reported (treated as unknown). The
 * importer never defaults an unavailable advanced metric to zero.
 */
export type MetricAvailability = boolean | null | undefined;

/** Per-metric availability map, keyed by metric name (e.g. "demolitions"). */
export type MetricAvailabilityMap = Record<string, MetricAvailability> | null;

/** Advanced (0.3.0) per-player scouting statistics. */
export interface ReplayAdvancedStatistics {
  /** Demolitions this player inflicted. `null` = unavailable; `0` = real zero. */
  demolitions_inflicted?: number | null;
  /** Demolitions this player took. `null` = unavailable; `0` = real zero. */
  demolitions_taken?: number | null;
  /** Allows additional metrics without breaking the importer. */
  [key: string]: number | null | undefined;
}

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
  team_color: ObservedTeamColor;
  /** Stable JWRLCS player UUID when the parser resolved one, else null. */
  mapped_player_id: string | null;
  identity_status: IdentityStatus;
  statistics: ReplayPlayerStats;
  /**
   * Advanced scouting statistics (0.3.0). Absent on 0.2.0. Each value is `null`
   * when the parser reports the metric unavailable for this player, `0` for a
   * real zero, or omitted when the metric does not exist. Never defaulted to
   * zero by the importer.
   */
  advanced_statistics?: ReplayAdvancedStatistics | null;
  /**
   * Per-player metric availability (0.3.0). Reports, per metric, whether the
   * parser could compute it for this specific player. A partial game does not
   * erase valid per-player metrics.
   */
  metric_availability?: MetricAvailabilityMap;
}

/**
 * Game-level advanced metrics (0.3.0): aggregate timing, replay-format metadata,
 * and per-game metric availability. Absent on 0.2.0. Preserved verbatim inside
 * `parser_result`; not extracted into queryable columns until the backend
 * supports them.
 */
export interface ReplayAdvancedMetrics {
  [key: string]: unknown;
  /** Per-metric availability for the game as a whole (e.g. "partial"). */
  metric_availability?: MetricAvailabilityMap;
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
  /**
   * Game duration in seconds (0.3.0). Read defensively off the raw parser object
   * elsewhere; present here so it survives normalization and is preserved in
   * `parser_result`. `null` when the parser did not report it.
   */
  duration_seconds?: number | null;
  /**
   * Overtime duration in seconds (0.3.0). `0` = a game that reached but ended
   * regulation time with no overtime; `null` = not reported.
   */
  overtime_seconds?: number | null;
  /** Advanced game-level metrics + per-game availability (0.3.0). */
  advanced_metrics?: ReplayAdvancedMetrics | null;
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

/**
 * Read an advanced-statistic value with full null/zero/absent fidelity.
 *
 * Returns the raw value when it is a finite number; `null` when the parser
 * explicitly marked it unavailable; `undefined` when the field is absent (the
 * 0.2.0 contract, or the 0.3.0 metric simply was not emitted). The importer
 * never coerces `undefined`/`null` to `0` — a real zero stays zero, an
 * unavailable value stays unavailable, and an absent field stays absent.
 */
export function readAdvancedStat(
  value: number | null | undefined,
): number | null | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (value === null) return null;
  return undefined;
}

/**
 * Read a specific player advanced metric, respecting per-player availability.
 *
 * `games[i].players[j].metric_availability[metric] === false` means the parser
 * confirmed the metric is unavailable for this player → returns `null`
 * (unavailable), even if `advanced_statistics` carries a stale number. A
 * partial game (game-level `metric_availability`) does NOT erase a player's own
 * valid metric — only that player's per-player availability is authoritative
 * for that player.
 */
export function readPlayerAdvancedStat(
  player: Pick<ReplayPlayer, "advanced_statistics" | "metric_availability">,
  metric: keyof ReplayAdvancedStatistics,
): number | null | undefined {
  const perPlayer = player.metric_availability?.[metric];
  if (perPlayer === false) return null; // explicitly unavailable for this player
  if (perPlayer === undefined) {
    // Per-player availability not reported for this metric. If the game-level
    // availability explicitly marks it unavailable, treat as unavailable.
    // (Game-level availability is consulted by the caller when needed; a partial
    // game does not by itself erase the value here.)
  }
  return readAdvancedStat(player.advanced_statistics?.[metric]);
}