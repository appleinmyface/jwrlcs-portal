/**
 * Mixed manual/replay series model — pure helpers and types.
 *
 * A reviewed series is an ordered list of games, each either a parsed replay
 * game or an administrator-entered manual game. Ordering, insertion, removal,
 * and reordering operate on STABLE LOCAL IDS so a game's player mappings,
 * edits, exclusions, file hash, and parser evidence never migrate onto another
 * game when the list is reshuffled. The final ordered games are renumbered
 * consecutively from 1 only when the payload is built — the stable local id is
 * the identity, never the display game number.
 *
 * Manual games collect both teams + final scores, a played-at ISO timestamp
 * with an explicit timezone, six distinct eligible players (three per team),
 * the five required box-score stats for each player (blank is invalid — zero
 * must be entered explicitly), optional demolitions (blank = null, never zero),
 * and a required source/reason. Manual games OMIT every replay-only key — no
 * sha256, source_filename, parser_result, parser_name/version, storage_path,
 * duration/overtime, unresolved_aliases, player_mappings, or
 * excluded_parser_players, not even null placeholders. No replay evidence is
 * fabricated.
 *
 * Nothing here makes network requests or mutates Supabase.
 */
import type { ReplayGame } from "@/lib/replay/types";
import type { GameReviewState } from "@/components/admin/replay/reviewHelpers";

/** Discriminator for a game in the reviewed series. */
export type SeriesGameKind = "replay" | "manual";

/** A stable local id unique within one review session. */
export type StableGameId = string;

/** One manual player's entered statistics for one manual game. */
export interface ManualPlayerEntry {
  /** Stable JWRLCS player UUID. */
  player_id: string;
  /** season_team_id for this player in this game (one of the two teams). */
  season_team_id: string;
  /**
   * Original human-readable name from the CSV `player` column (or the admin's
   * manual entry). Shown on the review card BEFORE a website player is mapped,
   * so the administrator sees the source name instead of a positional
   * placeholder (P1..P6). Not sent to the backend — the payload only carries
   * the stable `player_id`.
   */
  raw_name?: string;
  score: number;
  goals: number;
  assists: number;
  saves: number;
  shots: number;
  /**
   * Optional demolitions inflicted. `null` = blank/unknown (never zero); a
   * real entered zero is `0`. Omitted from the row entirely when the admin
   * left it blank so the server stores unknown — never coerced to 0.
   */
  demolitions_inflicted?: number | null;
  /** Optional demolitions taken. Same null/zero semantics as inflicted. */
  demolitions_taken?: number | null;
}

/** An administrator-entered manual game. */
export interface ManualGameEntry {
  stableId: StableGameId;
  blue_season_team_id: string;
  orange_season_team_id: string;
  blue_score: number;
  orange_score: number;
  /** ISO 8601 timestamp with an explicit timezone offset (never naive UTC). */
  played_at: string;
  /** Required source/reason, e.g. "Game 4 replay unavailable; entered from postgame scoreboard." */
  reason: string;
  /** Exactly six players, three per team. */
  players: ManualPlayerEntry[];
}

/** A replay game wrapped with its stable local id. */
export interface ReplayGameEntry {
  kind: "replay";
  stableId: StableGameId;
  /** The original parser game (preserved verbatim in parser_result). */
  replay: ReplayGame;
}

/** A manual game in the reviewed series. */
export interface ManualSeriesGame {
  kind: "manual";
  stableId: StableGameId;
  manual: ManualGameEntry;
}

/** A single game in the ordered reviewed series. */
export type SeriesGame = ReplayGameEntry | ManualSeriesGame;

/** Replay-only keys that MUST be absent from a manual game payload. */
export const REPLAY_ONLY_KEYS = [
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
] as const;

/** Prefix for stable ids of replay games (the parser game_number is a hint). */
export const REPLAY_ID_PREFIX = "replay:";
/** Prefix for stable ids of manual games. */
export const MANUAL_ID_PREFIX = "manual:";

/** Build the stable local id for a replay game from its parser game_number. */
export function replayStableId(gameNumber: number): StableGameId {
  return `${REPLAY_ID_PREFIX}${gameNumber}`;
}

/** Build a fresh stable local id for a manual game. */
export function newManualStableId(): StableGameId {
  // crypto.randomUUID is available in the browser and in the test harness.
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `${MANUAL_ID_PREFIX}${crypto.randomUUID()}`;
  }
  return `${MANUAL_ID_PREFIX}${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

/** True when a stable id refers to a replay game. */
export function isReplayId(id: StableGameId): boolean {
  return id.startsWith(REPLAY_ID_PREFIX);
}

/** True when a stable id refers to a manual game. */
export function isManualId(id: StableGameId): boolean {
  return id.startsWith(MANUAL_ID_PREFIX);
}

/**
 * Build the initial ordered series from parsed replay games. Manual games are
 * inserted later by stable id. The replay games keep their parser order; each
 * gets a stable id derived from its parser game_number (stable across reorders
 * because the id never changes even when the display number is reassigned).
 */
export function buildInitialSeries(replayGames: ReplayGame[]): SeriesGame[] {
  return replayGames.map((g) => ({
    kind: "replay" as const,
    stableId: replayStableId(g.game_number),
    replay: g,
  }));
}

/**
 * Insert a manual game into the ordered series at an index. Returns a new
 * array; the existing games' stable ids are untouched. `index` is clamped to
 * [0, length]. The manual game gets a fresh stable id.
 */
export function insertManualGame(
  series: SeriesGame[],
  manual: Omit<ManualGameEntry, "stableId">,
  index: number,
): { series: SeriesGame[]; stableId: StableGameId } {
  const stableId = newManualStableId();
  const entry: ManualSeriesGame = {
    kind: "manual",
    stableId,
    manual: { ...manual, stableId },
  };
  const at = Math.max(0, Math.min(index, series.length));
  return {
    series: [...series.slice(0, at), entry, ...series.slice(at)],
    stableId,
  };
}

/**
 * Replace one manual game's entered data by stable id, preserving the stable
 * id and every other game in the ordered series. Used by the editable manual
 * card: the admin edits fields, and the updated entry is swapped in place so
 * mappings, edits, and order never drift onto another game.
 */
export function replaceManualGame(
  series: SeriesGame[],
  stableId: StableGameId,
  next: Omit<ManualGameEntry, "stableId">,
): SeriesGame[] {
  return series.map((g) =>
    g.stableId === stableId && g.kind === "manual"
      ? { kind: "manual", stableId, manual: { ...next, stableId } }
      : g,
  );
}

/** Remove the game with the given stable id. Returns a new array. */
export function removeGame(
  series: SeriesGame[],
  stableId: StableGameId,
): SeriesGame[] {
  return series.filter((g) => g.stableId !== stableId);
}

/** Move a game from one index to another. Returns a new array; stable ids unchanged. */
export function moveGame(
  series: SeriesGame[],
  from: number,
  to: number,
): SeriesGame[] {
  if (
    from < 0 ||
    from >= series.length ||
    to < 0 ||
    to >= series.length ||
    from === to
  )
    return series;
  const next = [...series];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

/**
 * Assign consecutive display game numbers (1..N) to the ordered series. The
 * stable ids are the identity; this only produces the final `game_number` sent
 * to the backend. Returns a map of stableId -> display game number.
 */
export function renumberSeries(
  series: SeriesGame[],
): Map<StableGameId, number> {
  const out = new Map<StableGameId, number>();
  series.forEach((g, i) => out.set(g.stableId, i + 1));
  return out;
}

/* ── Validation ─────────────────────────────────────────────────────────── */

/** A nonnegative integer check that rejects fractions and invalid numbers. */
export function isWholeNonnegative(v: unknown): v is number {
  return (
    typeof v === "number" && Number.isFinite(v) && Number.isInteger(v) && v >= 0
  );
}

/** True when a string is a non-empty trimmed reason (1–2000 chars). */
export function isValidReason(reason: string): boolean {
  const t = reason.trim();
  return t.length >= 1 && t.length <= 2000;
}

/** True when a played_at value carries an explicit timezone offset or Z. */
export function hasExplicitTimezone(iso: string): boolean {
  if (!iso) return false;
  // Accept a trailing Z, or a numeric offset like +05:00 / -0800 / +00:00.
  return /Z$|[+-]\d{2}:?\d{2}$/.test(iso.trim());
}

export interface ManualGameProblem {
  field: string;
  message: string;
}

/**
 * Validate a manual game entry. Required stats start blank and must be
 * explicitly entered (including zero). Blank optional demos mean null, never
 * zero. Fractions and invalid numbers are rejected without truncation. Six
 * distinct eligible players, three per team, are required.
 */
export function validateManualGame(
  manual: Omit<ManualGameEntry, "stableId">,
  eligiblePlayerIds: Set<string>,
  teamIds: { blue: string; orange: string },
): ManualGameProblem[] {
  const problems: ManualGameProblem[] = [];
  if (!manual.blue_season_team_id)
    problems.push({
      field: "blue_season_team_id",
      message: "Select the blue team.",
    });
  if (!manual.orange_season_team_id)
    problems.push({
      field: "orange_season_team_id",
      message: "Select the orange team.",
    });
  if (
    manual.blue_season_team_id &&
    manual.orange_season_team_id &&
    manual.blue_season_team_id === manual.orange_season_team_id
  )
    problems.push({
      field: "teams",
      message: "Blue and orange must be different teams.",
    });

  if (!isWholeNonnegative(manual.blue_score))
    problems.push({
      field: "blue_score",
      message: "Blue score must be a whole number (enter 0 explicitly).",
    });
  if (!isWholeNonnegative(manual.orange_score))
    problems.push({
      field: "orange_score",
      message: "Orange score must be a whole number (enter 0 explicitly).",
    });
  if (manual.blue_score === manual.orange_score)
    problems.push({ field: "score", message: "A game cannot end in a tie." });

  if (!hasExplicitTimezone(manual.played_at))
    problems.push({
      field: "played_at",
      message: "Played-at must include an explicit timezone.",
    });
  if (!isValidReason(manual.reason))
    problems.push({
      field: "reason",
      message: "A source/reason is required (1–2000 chars).",
    });

  if (manual.players.length !== 6)
    problems.push({
      field: "players",
      message: "Exactly six players are required (three per team).",
    });

  const seenPlayers = new Set<string>();
  let blueCount = 0;
  let orangeCount = 0;
  manual.players.forEach((p, i) => {
    const tag = `player[${i}]`;
    if (!p.player_id) {
      problems.push({ field: tag, message: "Select a player." });
    } else {
      if (eligiblePlayerIds.size > 0 && !eligiblePlayerIds.has(p.player_id))
        problems.push({
          field: tag,
          message: "Player is not an eligible roster member.",
        });
      if (seenPlayers.has(p.player_id))
        problems.push({
          field: tag,
          message: "Duplicate player — six distinct players required.",
        });
      seenPlayers.add(p.player_id);
    }
    if (!p.season_team_id) {
      problems.push({ field: tag, message: "Assign the player to a team." });
    } else if (p.season_team_id === teamIds.blue) {
      blueCount++;
    } else if (p.season_team_id === teamIds.orange) {
      orangeCount++;
    } else {
      problems.push({
        field: tag,
        message: "Player's team must be one of the game's two teams.",
      });
    }
    for (const [k, v] of [
      ["score", p.score],
      ["goals", p.goals],
      ["assists", p.assists],
      ["saves", p.saves],
      ["shots", p.shots],
    ] as const) {
      if (!isWholeNonnegative(v))
        problems.push({
          field: `${tag}.${k}`,
          message: `${k} must be a whole number (enter 0 explicitly).`,
        });
    }
    // Optional demos: a number, if present, must be a nonnegative integer.
    // Blank (undefined/null) is valid and means unknown.
    for (const [k, v] of [
      ["demolitions_inflicted", p.demolitions_inflicted],
      ["demolitions_taken", p.demolitions_taken],
    ] as const) {
      if (v !== undefined && v !== null && !isWholeNonnegative(v))
        problems.push({
          field: `${tag}.${k}`,
          message: `${k} must be a whole number or left blank.`,
        });
    }
  });
  if (blueCount !== 3)
    problems.push({
      field: "players",
      message: `Three blue players required (got ${blueCount}).`,
    });
  if (orangeCount !== 3)
    problems.push({
      field: "players",
      message: `Three orange players required (got ${orangeCount}).`,
    });

  return problems;
}

export interface SeriesOrderProblem {
  message: string;
}

/**
 * Validate the ordered series against the configured best-of: reject gaps,
 * ties, and games played after the series was clinched. Replay games use their
 * reviewed final_score; manual games use their entered scores. A game is
 * "after clinch" when a side has already reached the wins needed before that
 * game in the ordered list. Wins are attributed to home/away by the mapped
 * season_team_id (replay) or the entered blue/orange team id (manual) so a
 * CSV-only series clinches correctly.
 */
export function validateSeriesOrder(
  series: SeriesGame[],
  gameStates: Record<number, GameReviewState>,
  bestOf: number,
  homeSeasonTeamId?: string | null,
  awaySeasonTeamId?: string | null,
): SeriesOrderProblem[] {
  const problems: SeriesOrderProblem[] = [];
  if (series.length === 0) {
    problems.push({ message: "The series has no games." });
    return problems;
  }
  if (series.length > bestOf) {
    problems.push({
      message: `The series has ${series.length} games but is best-of-${bestOf}.`,
    });
  }
  const winsNeeded = Math.floor(bestOf / 2) + 1;
  let homeWins = 0;
  let awayWins = 0;
  let clinched = false;
  series.forEach((g, i) => {
    const displayNumber = i + 1;
    let blue: number | null = null;
    let orange: number | null = null;
    let blueTeamId = "";
    let orangeTeamId = "";
    if (g.kind === "replay") {
      blue = g.replay.final_score.blue;
      orange = g.replay.final_score.orange;
      const st = gameStates[g.replay.game_number];
      blueTeamId = st?.blueSeasonTeamId ?? "";
      orangeTeamId = st?.orangeSeasonTeamId ?? "";
    } else {
      blue = g.manual.blue_score;
      orange = g.manual.orange_score;
      blueTeamId = g.manual.blue_season_team_id;
      orangeTeamId = g.manual.orange_season_team_id;
    }
    if (Number.isFinite(blue) && Number.isFinite(orange) && blue === orange) {
      problems.push({
        message: `Game ${displayNumber} is tied — a game cannot end in a tie.`,
      });
    }
    if (clinched) {
      problems.push({
        message: `Game ${displayNumber} is after the series was clinched.`,
      });
    }
    // Attribute the win to home/away by season_team_id when available; fall back
    // to blue=home/orange=away so a replay series without explicit home/away ids
    // still clinches by side.
    if (blue != null && orange != null && blue !== orange) {
      const blueIsHome = homeSeasonTeamId
        ? blueTeamId === homeSeasonTeamId
        : true;
      const blueIsAway = awaySeasonTeamId
        ? blueTeamId === awaySeasonTeamId
        : false;
      const orangeIsHome = homeSeasonTeamId
        ? orangeTeamId === homeSeasonTeamId
        : false;
      const orangeIsAway = awaySeasonTeamId
        ? orangeTeamId === awaySeasonTeamId
        : true;
      if (blue > orange) {
        if (blueIsHome) homeWins++;
        else if (blueIsAway) awayWins++;
      } else {
        if (orangeIsHome) homeWins++;
        else if (orangeIsAway) awayWins++;
      }
    }
    if (homeWins >= winsNeeded || awayWins >= winsNeeded) clinched = true;
  });
  return problems;
}

/**
 * Compute the mapped series score over the ordered mixed series by stable
 * season_team_id (teams may switch colors between games). Replay games use the
 * reviewed team mapping; manual games use their entered blue/orange teams.
 */
export function computeMixedSeriesScore(
  series: SeriesGame[],
  gameStates: Record<number, GameReviewState>,
  homeSeasonTeamId: string | null,
  awaySeasonTeamId: string | null,
): { home: number; away: number } {
  let home = 0;
  let away = 0;
  for (const g of series) {
    if (g.kind === "replay") {
      const st = gameStates[g.replay.game_number];
      if (!st || !st.blueSeasonTeamId || !st.orangeSeasonTeamId) continue;
      const blueId = st.blueSeasonTeamId;
      const orangeId = st.orangeSeasonTeamId;
      const blueIsHome = blueId === homeSeasonTeamId;
      const blueIsAway = blueId === awaySeasonTeamId;
      const orangeIsHome = orangeId === homeSeasonTeamId;
      const orangeIsAway = orangeId === awaySeasonTeamId;
      if (g.replay.final_score.blue > g.replay.final_score.orange) {
        if (blueIsHome) home++;
        else if (blueIsAway) away++;
      } else if (g.replay.final_score.orange > g.replay.final_score.blue) {
        if (orangeIsHome) home++;
        else if (orangeIsAway) away++;
      }
    } else {
      const blueId = g.manual.blue_season_team_id;
      const orangeId = g.manual.orange_season_team_id;
      const blueIsHome = blueId === homeSeasonTeamId;
      const blueIsAway = blueId === awaySeasonTeamId;
      const orangeIsHome = orangeId === homeSeasonTeamId;
      const orangeIsAway = orangeId === awaySeasonTeamId;
      if (g.manual.blue_score > g.manual.orange_score) {
        if (blueIsHome) home++;
        else if (blueIsAway) away++;
      } else if (g.manual.orange_score > g.manual.blue_score) {
        if (orangeIsHome) home++;
        else if (orangeIsAway) away++;
      }
    }
  }
  return { home, away };
}

/* ── Payload construction (manual game) ─────────────────────────────────── */

/**
 * The manual-game payload shape sent inside `import_replay_series`'s `games[]`.
 * It OMITS every replay-only key (no sha256, source_filename, parser_result,
 * parser_name/version, storage_path, duration/overtime, unresolved_aliases,
 * player_mappings, excluded_parser_players). Demolitions are included only
 * when the admin entered a value; blank stays absent so the server stores
 * unknown (null), never zero.
 */
export interface ManualGamePayload {
  game_number: number;
  blue_season_team_id: string;
  orange_season_team_id: string;
  blue_score: number;
  orange_score: number;
  played_at: string;
  /**
   * The deployed `import_replay_series` contract discriminator for a manually
   * entered game. The backend treats a game as a manual game (and therefore
   * exempts it from `source_filename`/`sha256`/`parser_result` requirements)
   * only when this equals `"manual"`. Emitting `source`/`reason` instead made
   * the backend treat the manual game as a replay game and reject with
   * "source_filename must contain 1 to 500 characters". This is the manual
   * source discriminator required by the deployed contract.
   */
  source_type: "manual";
  /**
   * Required reason the game was entered manually, e.g.
   * "Game 4 replay unavailable; entered from postgame scoreboard." This is the
   * manual source reason required by the deployed contract (mapped from the
   * administrator's `ManualGameEntry.reason` input).
   */
  source_reason: string;
  player_statistics: ManualPlayerStatPayload[];
}

export interface ManualPlayerStatPayload {
  player_id: string;
  season_team_id: string;
  score: number;
  goals: number;
  assists: number;
  saves: number;
  shots: number;
  /** Present only when the admin entered a value; absent when blank (unknown). */
  demolitions_inflicted?: number;
  demolitions_taken?: number;
}

/**
 * Build the manual-game payload from a validated manual entry. The display
 * game number is assigned by the caller from the ordered series. Demolitions
 * are emitted only when a non-null number was entered; a real zero is emitted
 * as 0, a blank is omitted entirely (never coerced to 0).
 *
 * Emits the deployed-contract discriminator keys `source_type: "manual"` and
 * `source_reason` (from the administrator's `reason` input). It NEVER adds a
 * fake `source_filename`, `sha256`, or `parser_result` — those replay-only keys
 * are omitted so the backend stores the manual game without file evidence.
 */
export function buildManualGamePayload(
  manual: ManualGameEntry,
  gameNumber: number,
): ManualGamePayload {
  const player_statistics: ManualPlayerStatPayload[] = manual.players.map(
    (p) => {
      const row: ManualPlayerStatPayload = {
        player_id: p.player_id,
        season_team_id: p.season_team_id,
        score: p.score,
        goals: p.goals,
        assists: p.assists,
        saves: p.saves,
        shots: p.shots,
      };
      if (typeof p.demolitions_inflicted === "number")
        row.demolitions_inflicted = p.demolitions_inflicted;
      if (typeof p.demolitions_taken === "number")
        row.demolitions_taken = p.demolitions_taken;
      return row;
    },
  );
  return {
    game_number: gameNumber,
    blue_season_team_id: manual.blue_season_team_id,
    orange_season_team_id: manual.orange_season_team_id,
    blue_score: manual.blue_score,
    orange_score: manual.orange_score,
    played_at: manual.played_at,
    source_type: "manual",
    source_reason: manual.reason.trim(),
    player_statistics,
  };
}

/**
 * Compute the final consecutive game numbers for an ordered mixed series and
 * build the manual-game payloads in order. Returns:
 *   - finalNumberByParser: parser game_number → display number (replay games).
 *   - manualPayloads: the serialized manual payloads, each carrying its final
 *     display number, in ordered position.
 *
 * The replay games keep their parser game_number internally (for gameStates /
 * demoOverrides lookups); only the display number sent to the backend is
 * reassigned from the ordered position. Manual payloads omit every
 * replay-only key. This is the single source of truth for mixed-series
 * numbering shared by the review UI and the import builder.
 */
export function buildOrderedGameNumbers(series: SeriesGame[]): {
  finalNumberByParser: Map<number, number>;
  manualPayloads: ManualGamePayload[];
} {
  const finalNumberByParser = new Map<number, number>();
  const manualPayloads: ManualGamePayload[] = [];
  series.forEach((sg, i) => {
    const displayNumber = i + 1;
    if (sg.kind === "replay") {
      finalNumberByParser.set(sg.replay.game_number, displayNumber);
    } else {
      manualPayloads.push(buildManualGamePayload(sg.manual, displayNumber));
    }
  });
  return { finalNumberByParser, manualPayloads };
}

/**
 * Verify a manual-game payload omits every replay-only key — used by tests and
 * as a build-time guard. Returns the list of forbidden keys that are present.
 */
export function forbiddenKeysPresent(
  payload: Record<string, unknown>,
): string[] {
  return REPLAY_ONLY_KEYS.filter((k) => k in payload);
}
