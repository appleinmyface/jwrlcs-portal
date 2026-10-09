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

/**
 * Metric-availability status from the 0.3.0 parser. The parser reports each
 * metric's availability as a structured object with a `status` field, e.g.
 * `players[].metric_availability.demolitions.status`. Only `status === "verified"`
 * means the parser confirmed the metric is official/usable for that scope. Any
 * other status ("unavailable", "unsupported", "experimental", or an unrecognized
 * value) means the value is retained in `parser_result` for review but is NOT
 * exposed as a verified statistic — it is reported as `null` (unavailable).
 *
 * Legacy 0.2.0 / older responses may carry a bare boolean (`true`/`false`) or
 * omit availability entirely; those are read defensively so they never break.
 */
export type MetricAvailabilityStatus =
  "verified" | "unavailable" | "unsupported" | "experimental" | (string & {});

/**
 * The availability entry for a single metric. 0.3.0 shape: an object with a
 * `status` field (and optional `reason`/detail). Back-compat shapes that the
 * reader still tolerates: a bare boolean (`true` = verified, `false` =
 * unavailable), or `null`/absent (unknown).
 */
export interface MetricAvailabilityEntry {
  status?: MetricAvailabilityStatus;
  reason?: string | null;
  [key: string]: unknown;
}

/** A single metric's availability, normalized to one of the tolerated shapes. */
export type MetricAvailability =
  MetricAvailabilityEntry | boolean | null | undefined;

/**
 * Per-metric availability map, keyed by metric name (e.g. "demolitions"). Each
 * value is the 0.3.0 structured entry (`{ status }`) or, for legacy responses, a
 * bare boolean. The reader normalizes both without losing fidelity.
 */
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

/**
 * True only when the normalized availability entry permits exposing the metric
 * as a verified statistic. The 0.3.0 contract uses a structured object whose
 * `status === "verified"` means official; every other status (unavailable,
 * unsupported, experimental, or an unrecognized value) and bare `false` return
 * `false`. A bare `true` (legacy) returns `true`. `null`/undefined (unknown)
 * returns `false` — unknown availability never silently becomes verified.
 */
export function isMetricVerified(entry: MetricAvailability): boolean {
  if (entry === true) return true;
  if (entry === false || entry === null || entry === undefined) return false;
  if (typeof entry === "object") return entry?.status === "verified";
  return false;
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
  /**
   * Participation metadata (0.3.0). Reports whether the parser observed a
   * participating car for this player. `status === "car_observed"` means a real
   * participant; any other status (spectator, unassigned, etc.) is a header
   * entry. Absent on 0.2.0 — `isCarObserved` returns true when this is absent
   * so legacy games never apply the car-observed check.
   */
  participation?: { status?: string | null; [key: string]: unknown };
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
 * 0.3.0 availability is a structured object keyed by **metric category**, e.g.
 * `players[].metric_availability.demolitions.status`. A category like
 * "demolitions" covers both `demolitions_inflicted` and `demolitions_taken` in
 * `advanced_statistics`, so the caller passes the category key
 * (`availabilityKey`, e.g. "demolitions") separately from the concrete field
 * (`metric`, e.g. "demolitions_inflicted"). Only `status === "verified"`
 * exposes the value as a verified statistic. Any other status — unavailable,
 * unsupported, experimental, or an unrecognized value — reports the metric as
 * `null` (unavailable), even if `advanced_statistics` carries a stale or
 * experimental number; that raw number is still preserved in `parser_result`
 * for review. A bare boolean `false` (legacy) is also unavailable; bare `true`
 * is treated as verified. When `availabilityKey` is omitted, it defaults to the
 * `metric` field name (useful for self-named metrics).
 *
 * Per-player availability is authoritative for that player. A game-level
 * "partial" status (`games[].advanced_metrics.metric_availability`) does NOT
 * erase a player's own verified metric — the caller passes the game-level map
 * only as an optional fallback when per-player availability is absent. When
 * per-player availability IS reported for a category, it alone decides the
 * outcome, so a partial game never blanket-disables valid player demos.
 */
export function readPlayerAdvancedStat(
  player: Pick<ReplayPlayer, "advanced_statistics" | "metric_availability">,
  metric: keyof ReplayAdvancedStatistics,
  options?: {
    /** Availability category key (e.g. "demolitions"); defaults to `metric`. */
    availabilityKey?: string;
    /** Game-level availability map, used only as a fallback. */
    gameAvailability?: MetricAvailabilityMap;
  },
): number | null | undefined {
  const availabilityKey = options?.availabilityKey ?? (metric as string);
  const perPlayer = player.metric_availability?.[availabilityKey];
  // Per-player availability, when present, is authoritative for this player.
  if (perPlayer !== undefined) {
    if (!isMetricVerified(perPlayer)) return null; // unavailable/unsupported/etc.
    return readAdvancedStat(player.advanced_statistics?.[metric]);
  }
  // No per-player availability for this category. Fall back to the game-level
  // map ONLY — a game "partial" status does not by itself erase a value unless
  // the game explicitly marks THIS category unavailable/unsupported.
  const gameAvailability = options?.gameAvailability;
  if (gameAvailability !== undefined) {
    const gameMetric = gameAvailability?.[availabilityKey];
    if (gameMetric !== undefined && !isMetricVerified(gameMetric)) return null;
  }
  return readAdvancedStat(player.advanced_statistics?.[metric]);
}

/**
 * A normalized demolition pair for one player in one game, ready to store as
 * queryable statistics. Each value is:
 *   - a nonnegative integer — the parser verified the metric AND the raw
 *     `advanced_statistics` value is a nonnegative integer (0 = real zero).
 *   - `null` — the metric is missing / null / unavailable / unsupported /
 *     experimental / unknown, OR the raw value is not a nonnegative integer.
 *
 * `null` is NEVER coerced to 0 — a real zero stays 0, an unavailable value
 * stays unavailable, an absent field (0.2.0) stays `null`. The raw values and
 * availability metadata remain in `parser_result` regardless.
 */
export interface PlayerDemolitions {
  demolitions_inflicted: number | null;
  demolitions_taken: number | null;
}

/**
 * Normalize a player's demolitions to queryable statistics, respecting the
 * 0.3.0 per-player `metric_availability.demolitions.status` contract. Mirrors
 * the server-side `normalize_player_demolition` SQL helper exactly so the
 * frontend and backend agree on what is "verified".
 *
 * Rules (per metric):
 *   - Only normalize when the player's demolitions availability is "verified"
 *     (structured `{ status: "verified" }` or legacy bare `true`).
 *   - Only normalize a nonnegative integer raw value (0 = real zero).
 *   - Everything else → `null` (unavailable / unsupported / experimental /
 *     unknown / absent / NaN / negative / non-integer). The raw value is still
 *     preserved in `parser_result` for review.
 *
 * Per-player availability is authoritative — a game-level "partial" status
 * does NOT erase a player's own verified demolitions.
 */
export function normalizePlayerDemolitions(
  player: Pick<ReplayPlayer, "advanced_statistics" | "metric_availability">,
): PlayerDemolitions {
  const avail = player.metric_availability?.demolitions;
  const verified = isMetricVerified(avail);
  const inf = readPlayerAdvancedStat(player, "demolitions_inflicted", {
    availabilityKey: "demolitions",
  });
  const taken = readPlayerAdvancedStat(player, "demolitions_taken", {
    availabilityKey: "demolitions",
  });
  return {
    demolitions_inflicted: toStorableDemo(verified, inf),
    demolitions_taken: toStorableDemo(verified, taken),
  };
}

/**
 * Map a read advanced-stat value to a storable demolition integer. Only a
 * verified availability + a nonnegative integer raw value is stored; anything
 * else is `null` (never 0). Verified availability with a non-integer or
 * negative raw value is also `null` (the parser produced something that is
 * not a count, so it is not queryable as a statistic).
 */
function toStorableDemo(
  verified: boolean,
  value: number | null | undefined,
): number | null {
  if (!verified) return null;
  if (
    typeof value === "number" &&
    Number.isFinite(value) &&
    Number.isInteger(value) &&
    value >= 0
  ) {
    return value;
  }
  return null;
}

/* ── 0.3.0 advanced-import payload mapping types ─────────────────────────── */

/**
 * Per-game stable-account mapping entry. One entry per stable parser account
 * (a player with a non-null `platform_user_id`). Included participants have
 * `excluded: false` with reviewed `player_id`/`season_team_id`; excluded
 * accounts have `excluded: true` with null ids and an explicit
 * `exclusion_reason`. Account IDs are copied as exact strings — never
 * numeric-converted.
 */
export interface PlayerMappingEntry {
  platform: string;
  platform_user_id: string;
  player_id: string | null;
  season_team_id: string | null;
  excluded: boolean;
  exclusion_reason: string | null;
}

/**
 * Per-game excluded parser player for entries without a stable identity (no
 * `platform_user_id`). The complete raw parser player object is retained, with
 * an explicit exclusion reason. These entries never receive official stat rows.
 */
export interface ExcludedParserPlayer {
  parser_player: ReplayPlayer;
  reason: string;
}

/**
 * True when the player's participation status is "car_observed" (0.3.0).
 * Absent `participation` (0.2.0) returns true — legacy games never apply the
 * car-observed check. Any other status returns false (not a real participant).
 */
export function isCarObserved(player: {
  participation?: { status?: string | null; [key: string]: unknown };
}): boolean {
  if (!player.participation) return true;
  return player.participation.status === "car_observed";
}

/**
 * True when a game requires advanced import validation (per-game
 * `player_mappings` + `excluded_parser_players`). Activates when the contract
 * version is 0.3.0+ or any player carries `advanced_statistics` /
 * `metric_availability`. Legacy 0.2.0 games never trigger it — adding an empty
 * `player_mappings` array to a legacy game would wrongly activate validation.
 */
export function isAdvancedGame(
  game: Pick<ReplayGame, "players">,
  contractVersion: string,
): boolean {
  if (/^0\.[3-9]\./.test(contractVersion)) return true;
  for (const p of game.players) {
    if (p.advanced_statistics || p.metric_availability) return true;
  }
  return false;
}
