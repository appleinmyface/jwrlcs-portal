/**
 * Featured-leaderboard row filtering for the Statistics page (pure, no React).
 *
 * Bridges the shared eligibility gate (`statsEligibility`) with the
 * leaderboard row types so the Stats page can filter, rank, and limit in one
 * deterministic order without growing the page component:
 *
 *   1. resolve the statistical scope (caller scopes the snapshot),
 *   2. determine each player's qualifying appearances + metric availability,
 *   3. filter eligible candidates (10-game season-to-date gate + metric
 *      measured-game gate),
 *   4. sort eligible players by the selected statistic (descending, stable
 *      tie-break by name),
 *   5. apply the leaderboard display limit (backfill is automatic — the next
 *      eligible player fills any gap left by an ineligible outlier).
 *
 * A two-game outlier never consumes a slot. Fewer than `limit` eligible
 * players render fewer rows; zero eligible players render an empty list the
 * caller surfaces as a developing state. The full statistics table is NOT
 * filtered here — players with fewer than 10 games remain visible there and
 * on their profiles.
 */
import type { PlayerLeaderRow } from "./matchAndDisplay";
import type { TeamLeaderRow } from "./teamStats";
import type { SnapshotIndexes } from "../supabase/publicSnapshotTypes";
import type { PlayerFeaturedEligibility } from "./statsEligibility";
import { isPlayerFeaturedEligible } from "./statsEligibility";

type LeaderRow = PlayerLeaderRow | TeamLeaderRow;

/** Both pages display the exact field used for ranking. */
export function leaderboardValue(row: LeaderRow, key: string): number | null {
  if (key === "shootingPercentage" && !(row.shots > 0)) return null;
  const value = row[key as keyof LeaderRow];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function displayName(row: LeaderRow, indexes?: SnapshotIndexes): string {
  if ("playerId" in row) return row.displayName;
  const seasonTeam = indexes?.seasonTeamsById.get(row.seasonTeamId);
  return (seasonTeam && indexes?.teamsById.get(seasonTeam.team_id)?.name) ?? row.seasonTeamId;
}

/** Apply eligibility and availability before the display limit on both Home and Stats. */
export function rankLeaderboardRows<T extends LeaderRow>(
  rows: T[],
  eligibility: Map<string, PlayerFeaturedEligibility> | undefined,
  metricKey: string,
  perGame: boolean,
  isPct: boolean,
  limit: number,
  indexes?: SnapshotIndexes,
): T[] {
  const eligible = rows.filter((row) =>
    (!eligibility || !("playerId" in row) || isPlayerFeaturedEligible(row, eligibility, metricKey, perGame)) &&
    leaderboardValue(row, metricKey) !== null &&
    (!isPct || row.shots > 0)
  );
  const id = (row: T) => "playerId" in row ? row.playerId : row.seasonTeamId;
  eligible.sort((a, b) =>
    leaderboardValue(b, metricKey)! - leaderboardValue(a, metricKey)! ||
    displayName(a, indexes).localeCompare(displayName(b, indexes)) ||
    id(a).localeCompare(id(b))
  );
  return eligible.slice(0, limit);
}

/**
 * Filter, rank, and limit player rows for a featured leaderboard card.
 *
 * `eligibility` is the season-to-date eligibility map (built from the
 * unscoped snapshot through the selected week). `metricKey` is the active
 * category's row field; `perGame` selects Per Game vs Totals mode (affects
 * the demolition measured-game gate). `limit` is the display cap (5 for
 * secondary cards, 10 for the featured card).
 *
 * Unavailable metric values (null) and shooting-% with no recorded shots
 * are excluded from ranking; a valid 0% (0 goals from N>0 shots) IS ranked.
 * Eligibility is applied BEFORE ranking and BEFORE the limit, so backfill
 * is automatic.
 */
export function rankFeaturedPlayers(
  rows: PlayerLeaderRow[],
  eligibility: Map<string, PlayerFeaturedEligibility> | undefined,
  metricKey: string,
  perGame: boolean,
  isPct: boolean,
  limit: number,
): PlayerLeaderRow[] {
  if (!eligibility) return [];
  return rankLeaderboardRows(rows, eligibility, metricKey, perGame, isPct, limit);
}

/**
 * Whether ANY player in `rows` is eligible for the featured leaderboard for
 * the given metric. Used by the page to decide between the leaderboard view
 * and the developing/empty state.
 */
export function hasFeaturedEligiblePlayer(
  rows: PlayerLeaderRow[],
  eligibility: Map<string, PlayerFeaturedEligibility> | undefined,
  metricKey: string,
  perGame: boolean,
  isPct: boolean,
): boolean {
  return rows.some((r) => {
    if (!isPlayerFeaturedEligible(r, eligibility, metricKey, perGame))
      return false;
    const v = leaderboardValue(r, metricKey);
    if (v == null) return false;
    if (isPct && !(r.shots > 0)) return false;
    return true;
  });
}
