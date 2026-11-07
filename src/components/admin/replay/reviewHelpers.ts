/**
 * Pure helpers for the replay review workspace.
 *
 * These functions derive display data from the parser response and the
 * administrator's review state (gameStates + seriesWarnings). They never mutate
 * Supabase and never fabricate data. The state model (GameReviewState keyed by
 * game number, PlayerMappingState keyed by replay_name within a game) is
 * unchanged from the original implementation.
 */
import {
  warningKey,
  isCarObserved,
  type ParseSeriesResponse,
  type ReplayGame,
  type ReplayPlayer,
  type TeamColor,
  type WarningLike,
} from "@/lib/replay/types";
import {
  statsFromParsed,
  isParticipant,
  type PlayerMappingState,
} from "@/components/admin/replay/ReplayPlayerMapping";
// Re-export so stat/import-readiness modules can import `isParticipant` and the
// `PlayerMappingState` type through the single review-helpers barrel.
export { isParticipant, type PlayerMappingState };
import {
  categorizeEntry,
  hasObservedCar,
  trimmedReason,
  type ReviewCategoryCounts,
} from "@/components/admin/replay/reviewCategorization";
import type { SeriesGame } from "@/lib/replay/mixedSeries";
// Re-export the spectator categorization helpers through this barrel so the
// review UI and import-readiness modules import from one place.
export {
  categorizeEntry,
  hasObservedCar,
  trimmedReason,
  countReviewCategories,
  SPECTATOR_REASON,
  type ReviewEntryCategory,
  type ReviewCategoryCounts,
} from "@/components/admin/replay/reviewCategorization";
import type { ReplayAccountHint } from "@/lib/supabase/replay";
import type { ObservedTeamColor } from "@/lib/replay/types";

/** Per-game review state. Unchanged from the original implementation. */
export interface GameReviewState {
  /** season_team_id assigned to blue, or "" when unresolved. */
  blueSeasonTeamId: string;
  orangeSeasonTeamId: string;
  /** Per-player mapping state, keyed by replay_name. */
  players: Record<string, PlayerMappingState>;
  warningsAcknowledged: Record<string, boolean>;
}

/**
 * Eagerly build the full per-game review state directly from the parser
 * response. For every player occurrence, the editable `edited` values are
 * initialized from the parsed nested statistics (`player.statistics.score`,
 * etc.) — never from nonexistent top-level properties (`player.score`), and
 * never as zeros. An immutable `original` copy is stored alongside so override
 * detection compares each current field against its corresponding parsed field.
 *
 * Unassigned header entries (no observed participating car, `team_color` not
 * blue/orange) are included in `players` so their warnings stay reviewable, but
 * they are NOT auto-excluded — the admin chooses "Exclude from this game".
 * `isParticipant` distinguishes real participants from header entries.
 *
 * Starting over or re-parsing calls this again, so Admin Overrides returns to 0.
 */
export function buildGameStates(
  games: ReplayGame[],
): Record<number, GameReviewState> {
  const out: Record<number, GameReviewState> = {};
  for (const g of games) {
    const players: Record<string, PlayerMappingState> = {};
    for (const p of g.players) {
      const parsed = statsFromParsed(p.statistics);
      players[p.replay_name] = {
        mappedPlayerId: p.mapped_player_id ?? "",
        rememberAlias: false,
        edited: { ...parsed },
        original: { ...parsed },
        excludedFromGame: false,
        excludeReason: null,
        spectator: false,
      };
    }
    out[g.game_number] = {
      blueSeasonTeamId: "",
      orangeSeasonTeamId: "",
      players,
      warningsAcknowledged: {},
    };
  }
  return out;
}

export interface ReviewSummaryInput {
  files: { status: string }[];
  response: ParseSeriesResponse | null;
  games: ReplayGame[];
  gameStates: Record<number, GameReviewState>;
  seriesWarnings: { acknowledged: boolean }[];
  bestOf: number;
  backendReady: boolean;
  /**
   * The authoritative ordered mixed series (replay + manual games). When
   * provided, the reviewed game count and parser-response requirement are
   * derived from it so a CSV-only series (zero replay games) is not blocked
   * by "No valid parser response" / "No games were parsed".
   */
  series?: SeriesGame[];
}

/* ── Series score ── */

/**
 * Calculate the mapped series score by stable season_team_id, NOT by raw
 * blue/orange color totals — teams may switch colors between games. Returns
 * { home, away } wins derived from each game's mapped winning side.
 */
export function computeSeriesScore(
  games: ReplayGame[],
  gameStates: Record<number, GameReviewState>,
  homeSeasonTeamId: string | null,
  awaySeasonTeamId: string | null,
): { home: number; away: number } {
  let home = 0;
  let away = 0;
  for (const g of games) {
    const st = gameStates[g.game_number];
    if (!st || !st.blueSeasonTeamId || !st.orangeSeasonTeamId) continue;
    const blueIsHome = st.blueSeasonTeamId === homeSeasonTeamId;
    const blueIsAway = st.blueSeasonTeamId === awaySeasonTeamId;
    const orangeIsHome = st.orangeSeasonTeamId === homeSeasonTeamId;
    const orangeIsAway = st.orangeSeasonTeamId === awaySeasonTeamId;
    if (g.final_score.blue > g.final_score.orange) {
      if (blueIsHome) home++;
      else if (blueIsAway) away++;
    } else if (g.final_score.orange > g.final_score.blue) {
      if (orangeIsHome) home++;
      else if (orangeIsAway) away++;
    }
  }
  return { home, away };
}

/* ── Readiness / blockers ── */

export function computeReadiness(input: ReviewSummaryInput): {
  ready: boolean;
  blockers: string[];
} {
  const blockers: string[] = [];
  const { files, response, games, gameStates, seriesWarnings, bestOf, series } =
    input;

  // The ordered mixed series is the authoritative collection of games. A
  // CSV-only series has zero replay games and a stub parser response (empty
  // games array), so it must NOT be blocked by "No valid parser response" or
  // "No games were parsed" — only by real missing/invalid fields, mappings,
  // lineups, scores, ties, or best-of violations. The replay-game loop below
  // is skipped entirely when there are no replay games.
  const replayGames = games;
  const reviewedCount = series?.length ?? replayGames.length;

  if (files.some((f) => f.status === "duplicate"))
    blockers.push("A duplicate replay file exists.");
  if (files.some((f) => f.status === "invalid"))
    blockers.push("An invalid replay file is selected.");
  // Only require a parser response when there are actual replay games. A
  // CSV-only series has a stub response but zero replay games.
  if (!response && replayGames.length > 0)
    blockers.push("No valid parser response.");
  if (reviewedCount === 0) blockers.push("No games in the reviewed series.");
  if (reviewedCount > bestOf)
    blockers.push(`The series exceeds the best-of-${bestOf}.`);

  let teamUnresolved = 0;
  let warningsUnresolved = 0;
  let tiedScore = 0;
  // Row-level explanations accumulate per game; a summary count is surfaced
  // alongside the actionable per-game detail.
  let unassignedUnresolved = 0;
  let excludedNoReason = 0;
  let missingMappingRows = 0;
  let missingParticipationRows = 0;
  let duplicateRows = 0;
  let teamMismatchRows = 0;
  let statInvalidRows = 0;

  for (const g of games) {
    const st = gameStates[g.game_number];
    if (!st) {
      teamUnresolved++;
      continue;
    }
    if (!st.blueSeasonTeamId || !st.orangeSeasonTeamId) teamUnresolved++;
    if (
      st.blueSeasonTeamId &&
      st.orangeSeasonTeamId &&
      st.blueSeasonTeamId === st.orangeSeasonTeamId
    )
      teamUnresolved++;

    const blueCount = { n: 0 };
    const orangeCount = { n: 0 };
    const seenAccounts = new Map<string, string>();
    const seenPlayers = new Map<string, string>();
    let gameUnassigned = 0;
    let gameExcludedNoReason = 0;
    let gameMissingMapping = 0;
    let gameMissingParticipation = 0;
    let gameDuplicate = 0;
    let gameTeamMismatch = 0;
    let gameStatInvalid = 0;

    for (const p of g.players) {
      const ps = st.players[p.replay_name];
      const cat = categorizeEntry(p, ps);

      // Excluded-for-other-reason entries require a 1–2000 char reason.
      if (cat === "excluded") {
        const reason = trimmedReason(ps);
        if (reason.length < 1 || reason.length > 2000) gameExcludedNoReason++;
        continue;
      }
      // Spectators require no mapping, no stat row, and never block the lineup.
      if (cat === "spectator") continue;
      // Unassigned entries block until the admin resolves them (exclude or
      // mark as spectator). Acknowledging warnings alone never resolves them.
      if (cat === "unassigned") {
        gameUnassigned++;
        continue;
      }

      // Participants (cat === "participant").
      if (p.team_color === "blue") blueCount.n++;
      else if (p.team_color === "orange") orangeCount.n++;

      if (!ps?.mappedPlayerId) gameMissingMapping++;
      if (!hasObservedCar(p)) gameMissingParticipation++;

      // Duplicate stable account across the game.
      if (p.platform_user_id) {
        const prev = seenAccounts.get(p.platform_user_id);
        if (prev && prev !== p.replay_name) gameDuplicate++;
        else seenAccounts.set(p.platform_user_id, p.replay_name);
      }
      // Same player UUID mapped to two rows (team mismatch / duplicate).
      if (ps?.mappedPlayerId) {
        const prev = seenPlayers.get(ps.mappedPlayerId);
        if (prev && prev !== p.replay_name) {
          gameDuplicate++;
          gameTeamMismatch++;
        } else {
          seenPlayers.set(ps.mappedPlayerId, p.replay_name);
        }
      }

      if (ps) {
        const { score, goals, assists, saves, shots } = ps.edited;
        if (
          [score, goals, assists, saves, shots].some(
            (n) => !Number.isInteger(n) || n < 0,
          )
        )
          gameStatInvalid++;
      }
    }

    // Exactly six participants (3v3), three per team. Spectators and
    // unassigned/excluded entries never count toward the lineup.
    if (blueCount.n !== 3 || orangeCount.n !== 3) {
      blockers.push(
        `Game ${g.game_number}: lineup is ${blueCount.n} blue / ${orangeCount.n} orange participants — 3 per team required (spectators excluded).`,
      );
    }

    if (gameUnassigned > 0)
      blockers.push(
        `Game ${g.game_number}: ${gameUnassigned} unassigned entr${gameUnassigned === 1 ? "y" : "ies"} — review required (mark as spectator or exclude).`,
      );
    if (gameExcludedNoReason > 0)
      blockers.push(
        `Game ${g.game_number}: ${gameExcludedNoReason} excluded entr${gameExcludedNoReason === 1 ? "y" : "ies"} lack a reason.`,
      );
    if (gameMissingMapping > 0)
      blockers.push(
        `Game ${g.game_number}: ${gameMissingMapping} participant(s) lack a player mapping.`,
      );
    if (gameMissingParticipation > 0)
      blockers.push(
        `Game ${g.game_number}: ${gameMissingParticipation} participant(s) lack observed-car evidence.`,
      );
    if (gameDuplicate > 0)
      blockers.push(
        `Game ${g.game_number}: ${gameDuplicate} duplicate account/player mapping(s).`,
      );
    if (gameTeamMismatch > 0)
      blockers.push(
        `Game ${g.game_number}: ${gameTeamMismatch} team mismatch(es).`,
      );
    if (gameStatInvalid > 0)
      blockers.push(
        `Game ${g.game_number}: ${gameStatInvalid} invalid statistic(s).`,
      );

    unassignedUnresolved += gameUnassigned;
    excludedNoReason += gameExcludedNoReason;
    missingMappingRows += gameMissingMapping;
    missingParticipationRows += gameMissingParticipation;
    duplicateRows += gameDuplicate;
    teamMismatchRows += gameTeamMismatch;
    statInvalidRows += gameStatInvalid;

    if (g.final_score.blue === g.final_score.orange) tiedScore++;
    g.warnings.forEach((w, i) => {
      if (!st.warningsAcknowledged[warningKey(w, i)]) warningsUnresolved++;
    });
  }
  if (teamUnresolved > 0)
    blockers.push(`${teamUnresolved} game(s) lack team mapping.`);
  if (tiedScore > 0) blockers.push(`${tiedScore} game(s) have a tied score.`);
  if (unassignedUnresolved > 0)
    blockers.push(
      `${unassignedUnresolved} unassigned entr${unassignedUnresolved === 1 ? "y" : "ies"} require review.`,
    );
  if (excludedNoReason > 0)
    blockers.push(
      `${excludedNoReason} excluded entr${excludedNoReason === 1 ? "y" : "ies"} lack a reason.`,
    );
  if (missingMappingRows > 0)
    blockers.push(`${missingMappingRows} participant(s) lack mapping.`);
  if (missingParticipationRows > 0)
    blockers.push(
      `${missingParticipationRows} participant(s) lack participation evidence.`,
    );
  if (duplicateRows > 0)
    blockers.push(`${duplicateRows} duplicate account/player mapping(s).`);
  if (teamMismatchRows > 0)
    blockers.push(`${teamMismatchRows} team mismatch(es).`);
  if (statInvalidRows > 0)
    blockers.push(`${statInvalidRows} invalid statistic(s).`);
  if (warningsUnresolved > 0)
    blockers.push(`${warningsUnresolved} warning(s) require confirmation.`);
  if (seriesWarnings.some((w) => !w.acknowledged))
    blockers.push("Series warnings require confirmation.");

  return { ready: blockers.length === 0, blockers };
}

/* ── Player identity grouping ── */

export interface IdentityOccurrence {
  gameNumber: number;
  replayName: string;
  /** The observed team color for this occurrence (blue/orange, or a header). */
  teamColor: ObservedTeamColor;
}

export interface SeriesIdentity {
  /** Stable grouping key (platform:platformId or platform:replayName). */
  key: string;
  replayName: string;
  platform: string;
  platformUserId: string | null;
  occurrences: IdentityOccurrence[];
}

/** Grouping priority: platform + platform account ID, else platform + replay username. */
export function identityKey(p: ReplayPlayer): string {
  if (p.platform_user_id) return `${p.platform}:${p.platform_user_id}`;
  return `${p.platform}:${p.replay_name}`;
}

export function buildIdentities(games: ReplayGame[]): SeriesIdentity[] {
  const map = new Map<string, SeriesIdentity>();
  for (const g of games) {
    for (const p of g.players) {
      const key = identityKey(p);
      const occ: IdentityOccurrence = {
        gameNumber: g.game_number,
        replayName: p.replay_name,
        teamColor: p.team_color,
      };
      const existing = map.get(key);
      if (existing) {
        existing.occurrences.push(occ);
      } else {
        map.set(key, {
          key,
          replayName: p.replay_name,
          platform: p.platform,
          platformUserId: p.platform_user_id,
          occurrences: [occ],
        });
      }
    }
  }
  return Array.from(map.values());
}

/** Compact "Games 1–7" label from occurrence game numbers. */
export function gameRangeLabel(games: number[]): string {
  if (games.length === 0) return "—";
  const sorted = [...new Set(games)].sort((a, b) => a - b);
  if (sorted.length === 1) return `Game ${sorted[0]}`;
  return `Games ${sorted[0]}–${sorted[sorted.length - 1]}`;
}

/**
 * Suggest a JWRLCS player UUID via exact matching only:
 *   1. Exact platform + platform account ID.
 *   2. Exact active platform username.
 * Never fuzzy-matches. Returns "" if none.
 */
export function suggestPlayer(
  player: {
    platform: string;
    platform_user_id: string | null;
    replay_name: string;
  },
  accounts: ReplayAccountHint[],
): string {
  if (player.platform_user_id) {
    const byId = accounts.find(
      (a) =>
        a.platform === player.platform &&
        a.platform_user_id === player.platform_user_id,
    );
    if (byId) return byId.player_id;
  }
  const byName = accounts.find(
    (a) =>
      a.platform === player.platform &&
      a.is_active &&
      a.current_username === player.replay_name,
  );
  if (byName) return byName.player_id;
  return "";
}

/* ── Warning grouping / deduplication ── */

export type WarningCategory = "identity" | "statistics" | "replay" | "blocking";

export interface GroupedWarning {
  groupKey: string;
  category: WarningCategory;
  code: string;
  message: string;
  replayPlayerName: string | null;
  severity: string;
  affectedGames: number[];
  isSeries: boolean;
  gameTargets: { gameNumber: number; key: string }[];
  seriesIndices: number[];
}

function normalizeWarning(w: WarningLike) {
  if (typeof w === "string")
    return {
      code: "string",
      message: w,
      replayPlayerName: null as string | null,
      severity: "warning",
    };
  return {
    code: w.code || "unknown",
    message: w.message || w.code || "Warning",
    replayPlayerName: (w.replay_player_name ?? null) as string | null,
    severity: w.severity || "warning",
  };
}

function categorize(
  code: string,
  message: string,
  severity: string,
): WarningCategory {
  const c = `${code} ${message}`.toLowerCase();
  if (severity === "error" || c.includes("block") || c.includes("invalid"))
    return "blocking";
  if (
    c.includes("identity") ||
    c.includes("platform") ||
    c.includes("player") ||
    c.includes("account") ||
    c.includes("alias") ||
    c.includes("unmatched")
  )
    return "identity";
  if (
    c.includes("stat") ||
    c.includes("shot") ||
    c.includes("goal") ||
    c.includes("score") ||
    c.includes("assist") ||
    c.includes("save")
  )
    return "statistics";
  return "replay";
}

/**
 * Deduplicate identical warnings across the series. Warnings are grouped by
 * (code, replay player name, message) so the same warning is shown once with
 * its affected game numbers, instead of repeated for every game.
 */
export function groupWarnings(response: ParseSeriesResponse): GroupedWarning[] {
  const map = new Map<string, GroupedWarning>();

  response.series_warnings.forEach((w, i) => {
    const n = normalizeWarning(w);
    const gk = `${n.code}::${n.replayPlayerName ?? ""}::${n.message}`;
    const existing = map.get(gk);
    if (existing) {
      existing.seriesIndices.push(i);
    } else {
      map.set(gk, {
        groupKey: gk,
        category: categorize(n.code, n.message, n.severity),
        code: n.code,
        message: n.message,
        replayPlayerName: n.replayPlayerName,
        severity: n.severity,
        affectedGames: [],
        isSeries: true,
        gameTargets: [],
        seriesIndices: [i],
      });
    }
  });

  for (const g of response.games) {
    g.warnings.forEach((w, i) => {
      const n = normalizeWarning(w);
      const gk = `${n.code}::${n.replayPlayerName ?? ""}::${n.message}`;
      const key = warningKey(w, i);
      const existing = map.get(gk);
      if (existing) {
        if (!existing.affectedGames.includes(g.game_number))
          existing.affectedGames.push(g.game_number);
        existing.gameTargets.push({ gameNumber: g.game_number, key });
      } else {
        map.set(gk, {
          groupKey: gk,
          category: categorize(n.code, n.message, n.severity),
          code: n.code,
          message: n.message,
          replayPlayerName: n.replayPlayerName,
          severity: n.severity,
          affectedGames: [g.game_number],
          isSeries: false,
          gameTargets: [{ gameNumber: g.game_number, key }],
          seriesIndices: [],
        });
      }
    });
  }

  const order: Record<WarningCategory, number> = {
    blocking: 0,
    identity: 1,
    statistics: 2,
    replay: 3,
  };
  return Array.from(map.values()).sort(
    (a, b) => order[a.category] - order[b.category],
  );
}

/** True when every underlying target of a grouped warning is acknowledged. */
export function groupWarningChecked(
  gw: GroupedWarning,
  gameStates: Record<number, GameReviewState>,
  seriesWarnings: { acknowledged: boolean }[],
): boolean {
  for (const t of gw.gameTargets) {
    const st = gameStates[t.gameNumber];
    if (!st || !st.warningsAcknowledged[t.key]) return false;
  }
  for (const i of gw.seriesIndices) {
    if (!seriesWarnings[i]?.acknowledged) return false;
  }
  return true;
}

/* ── Display formatting (re-exported from replayDisplay) ── */

export {
  friendlyMapName,
  formatReplayDate,
  shootingPct,
} from "./replayDisplay";

/**
 * Count administrator overrides across the series (edited != original),
 * excluding entries the admin excluded or marked as a spectator (they never
 * create a stat row).
 */
export function countOverrides(
  games: ReplayGame[],
  gameStates: Record<number, GameReviewState>,
): number {
  let n = 0;
  for (const g of games) {
    const st = gameStates[g.game_number];
    if (!st) continue;
    for (const p of g.players) {
      const ps = st.players[p.replay_name];
      if (!ps || ps.excludedFromGame || ps.spectator) continue;
      const e = ps.edited;
      const o = ps.original;
      if (
        e.score !== o.score ||
        e.goals !== o.goals ||
        e.assists !== o.assists ||
        e.saves !== o.saves ||
        e.shots !== o.shots
      )
        n++;
    }
  }
  return n;
}

/**
 * Count mapped unique series-level replay identities (NOT per-game occurrences),
 * excluding entries the admin excluded or marked as a spectator from every one
 * of their occurrences. An identity is "mapped" when every NON-excluded/
 * non-spectator occurrence has a stable JWRLCS player UUID. Excluded/spectator
 * occurrences are not required to be mapped. For a 6-player × 7-game series
 * this returns 6/6, not 42; a header-only identity that is excluded or a
 * spectator everywhere is not counted as an unmapped blocker.
 */
export function countMappedIdentities(
  games: ReplayGame[],
  gameStates: Record<number, GameReviewState>,
): { mapped: number; total: number } {
  const identities = buildIdentities(games);
  let mapped = 0;
  for (const id of identities) {
    const relevant = id.occurrences.filter((occ) => {
      const st = gameStates[occ.gameNumber];
      const ps = st?.players[occ.replayName];
      return !ps?.excludedFromGame && !ps?.spectator;
    });
    // An identity excluded/spectator in every game is not a blocker and not
    // counted toward the mapping total.
    if (relevant.length === 0) {
      mapped++;
      continue;
    }
    const allMapped = relevant.every((occ) => {
      const st = gameStates[occ.gameNumber];
      return !!st?.players[occ.replayName]?.mappedPlayerId;
    });
    if (allMapped) mapped++;
  }
  return { mapped, total: identities.length };
}

/**
 * Count deduplicated warning groups (NOT repeated per-game occurrences).
 * Returns acknowledged/total using the same grouping shown on the Warnings
 * screen, so one grouped acknowledgment covers every affected game.
 */
export function countWarningGroups(
  response: ParseSeriesResponse,
  gameStates: Record<number, GameReviewState>,
  seriesWarnings: { acknowledged: boolean }[],
): { acknowledged: number; total: number; unacknowledged: number } {
  const groups = groupWarnings(response);
  let acknowledged = 0;
  for (const gw of groups) {
    if (groupWarningChecked(gw, gameStates, seriesWarnings)) acknowledged++;
  }
  return {
    acknowledged,
    total: groups.length,
    unacknowledged: groups.length - acknowledged,
  };
}
