/**
 * Pure demolition aggregate selectors (no network requests).
 *
 * These read the normalized public snapshot's `stats` rows (player_game_statistics),
 * which carry the verified `demolitions_inflicted` / `demolitions_taken` columns
 * added by backend migration 004. They are pure functions over the snapshot, so
 * they are unit-testable without a database and reuse the same UUID-keyed
 * indexes as the other stat selectors.
 *
 * Null / zero / coverage semantics (required by the integration spec):
 *   - A verified value is a nonnegative integer (0 = a real zero). `null` or
 *     `undefined` (absent, pre-migration, or not-selected) means "unavailable"
 *     and is NEVER coerced to 0.
 *   - Per-player totals: SUM over non-null values for that metric.
 *   - Per-player averages: SUM / COUNT(non-null) for THAT metric. A player
 *     with no verified samples for a metric → NULL (never 0) for that average.
 *   - Differential: SUM(inflicted - taken) over the rows where BOTH metrics are
 *     non-null; NULL when no such row exists (never 0).
 *   - games_with_verified_data: COUNT of rows where at least one of the two
 *     metrics is non-null. total_eligible_games: COUNT of the player's
 *     completed-game stat rows.
 *   - Team totals: require COMPLETE relevant participant coverage for that
 *     team/game for the metric — a game contributes to a team's total only
 *     when EVERY one of that team's participant stat rows for that game has a
 *     non-null value for the metric. A partial game is skipped for that metric
 *     (never presented as a complete total). Team averages divide by the count
 *     of complete-coverage games for that metric; differential uses games with
 *     complete coverage for BOTH metrics.
 *
 * Only eligible published results are used: completed games on published matches
 * (the snapshot loader already filters to published games; the selectors further
 * restrict to completed games via the game's status). Season filter and
 * historical team attribution are handled by the caller passing the season's
 * snapshot; all joins are by stable UUID. No raw parser JSON, account
 * identifiers, private drafts, or exclusion audit details are exposed here —
 * only the already-normalized, public stat columns.
 */
import type {
  PublicSnapshot,
  SnapshotIndexes,
  PubStat,
  PubGame,
} from "@/lib/supabase/publicSnapshotTypes";
import { isCompletedGame } from "./publicStatsHelpers";

export interface PlayerDemolitionAggregates {
  playerId: string;
  demolitionsInflicted: number | null;
  demolitionsTaken: number | null;
  avgInflicted: number | null;
  avgTaken: number | null;
  demolitionDifferential: number | null;
  gamesWithVerifiedData: number;
  totalEligibleGames: number;
}

export interface TeamDemolitionAggregates {
  seasonTeamId: string;
  demolitionsInflicted: number | null;
  demolitionsTaken: number | null;
  avgInflicted: number | null;
  avgTaken: number | null;
  demolitionDifferential: number | null;
  gamesWithVerifiedData: number;
  totalEligibleGames: number;
  /**
   * Games where EVERY one of this team's participant stat rows had a verified
   * value for the inflicted (resp. taken) metric — i.e. the games that actually
   * contribute to that metric's complete-coverage team total. Used for the
   * "N of M games" coverage display; a metric is partial when this is > 0 but
   * < totalEligibleGames.
   */
  gamesWithCompleteInflicted: number;
  gamesWithCompleteTaken: number;
}

/** A non-null integer is a verified demolition count; everything else is null. */
function verifiedValue(v: number | null | undefined): number | null {
  if (
    typeof v === "number" &&
    Number.isFinite(v) &&
    Number.isInteger(v) &&
    v >= 0
  ) {
    return v;
  }
  return null;
}

/** Mean over a list of numbers; null when the list is empty (never 0). */
function meanOrNull(xs: number[]): number | null {
  if (xs.length === 0) return null;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

/**
 * Compute per-player demolition aggregates from the normalized snapshot.
 *
 * @param playerStats the player's stat rows for the selected season
 *  (indexes.statisticsByPlayerId.get(playerId)), already restricted to the
 *  season by the snapshot loader.
 * @param gameById the snapshot games index, used to restrict to completed games.
 */
export function computePlayerDemolitionAggregates(
  playerId: string,
  playerStats: PubStat[],
  gameById: SnapshotIndexes["gamesById"],
): PlayerDemolitionAggregates {
  // Restrict to completed games (the snapshot loader already restricts to
  // published games/matches; this adds the completed-game status gate).
  const rows: PubStat[] = [];
  for (const s of playerStats) {
    const g = gameById.get(s.game_id);
    if (g && isCompletedGame(g)) rows.push(s);
  }

  let infSum = 0;
  let takenSum = 0;
  const infValues: number[] = [];
  const takenValues: number[] = [];
  let bothDifferentialSum = 0;
  let bothCount = 0;
  let gamesWithVerified = 0;
  let totalEligible = 0;

  for (const s of rows) {
    totalEligible++;
    const inf = verifiedValue(s.demolitions_inflicted);
    const taken = verifiedValue(s.demolitions_taken);
    if (inf !== null) {
      infSum += inf;
      infValues.push(inf);
    }
    if (taken !== null) {
      takenSum += taken;
      takenValues.push(taken);
    }
    if (inf !== null || taken !== null) gamesWithVerified++;
    if (inf !== null && taken !== null) {
      bothDifferentialSum += inf - taken;
      bothCount++;
    }
  }

  return {
    playerId,
    demolitionsInflicted: infValues.length === 0 ? null : infSum,
    demolitionsTaken: takenValues.length === 0 ? null : takenSum,
    avgInflicted: meanOrNull(infValues),
    avgTaken: meanOrNull(takenValues),
    demolitionDifferential: bothCount === 0 ? null : bothDifferentialSum,
    gamesWithVerifiedData: gamesWithVerified,
    totalEligibleGames: totalEligible,
  };
}

/**
 * Compute per-team demolition aggregates from the normalized snapshot. A game
 * contributes to a team's total for a metric only when EVERY one of that
 * team's participant stat rows for that game has a verified value for that
 * metric (complete coverage). A partial game is skipped for that metric — it is
 * never presented as a complete total.
 */
export function computeTeamDemolitionAggregates(
  seasonTeamId: string,
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): TeamDemolitionAggregates {
  const teamStats = indexes.statisticsBySeasonTeamId.get(seasonTeamId) ?? [];
  const gameById = indexes.gamesById;

  // Group each game's participant stat rows for this team.
  const gameRows = new Map<string, PubStat[]>();
  for (const s of teamStats) {
    const g = gameById.get(s.game_id);
    if (!g || !isCompletedGame(g)) continue;
    const arr = gameRows.get(s.game_id) ?? [];
    arr.push(s);
    gameRows.set(s.game_id, arr);
  }

  let infSum = 0;
  let takenSum = 0;
  const infComplete: number[] = [];
  const takenComplete: number[] = [];
  let diffSum = 0;
  let diffCount = 0;
  let gamesWithVerified = 0;
  let totalEligible = 0;
  let gamesWithCompleteInflicted = 0;
  let gamesWithCompleteTaken = 0;

  for (const [, rows] of gameRows) {
    totalEligible++;
    let infCompleteSum = 0;
    let takenCompleteSum = 0;
    let infCompleteAll = true;
    let takenCompleteAll = true;
    let anyVerified = false;
    for (const s of rows) {
      const inf = verifiedValue(s.demolitions_inflicted);
      const taken = verifiedValue(s.demolitions_taken);
      if (inf === null) infCompleteAll = false;
      else infCompleteSum += inf;
      if (taken === null) takenCompleteAll = false;
      else takenCompleteSum += taken;
      if (inf !== null || taken !== null) anyVerified = true;
    }
    if (anyVerified) gamesWithVerified++;
    if (infCompleteAll && rows.length > 0) {
      infSum += infCompleteSum;
      infComplete.push(infCompleteSum);
      gamesWithCompleteInflicted++;
    }
    if (takenCompleteAll && rows.length > 0) {
      takenSum += takenCompleteSum;
      takenComplete.push(takenCompleteSum);
      gamesWithCompleteTaken++;
    }
    if (infCompleteAll && takenCompleteAll && rows.length > 0) {
      diffSum += infCompleteSum - takenCompleteSum;
      diffCount++;
    }
  }

  return {
    seasonTeamId,
    demolitionsInflicted: infComplete.length === 0 ? null : infSum,
    demolitionsTaken: takenComplete.length === 0 ? null : takenSum,
    avgInflicted: meanOrNull(infComplete),
    avgTaken: meanOrNull(takenComplete),
    demolitionDifferential: diffCount === 0 ? null : diffSum,
    gamesWithVerifiedData: gamesWithVerified,
    totalEligibleGames: totalEligible,
    gamesWithCompleteInflicted,
    gamesWithCompleteTaken,
  };
}

/**
 * Batch-compute player demolition aggregates for every player in the snapshot
 * (one row per player). Useful for the public demolition leaders table.
 */
export function computeAllPlayerDemolitionAggregates(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): PlayerDemolitionAggregates[] {
  const out: PlayerDemolitionAggregates[] = [];
  for (const p of snap.players) {
    const stats = indexes.statisticsByPlayerId.get(p.id) ?? [];
    out.push(computePlayerDemolitionAggregates(p.id, stats, indexes.gamesById));
  }
  return out;
}

/**
 * Batch-compute team demolition aggregates for every season_team in the
 * snapshot (one row per season_team).
 */
export function computeAllTeamDemolitionAggregates(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): TeamDemolitionAggregates[] {
  return snap.seasonTeams.map((st) =>
    computeTeamDemolitionAggregates(st.id, snap, indexes),
  );
}
