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
import type { PlayerFeaturedEligibility } from "./statsEligibility";
import { isPlayerFeaturedEligible } from "./statsEligibility";

/** Read a numeric metric from a row; null when absent/unavailable. */
function rowValue(row: PlayerLeaderRow, key: string): number | null {
  const v = (row as unknown as Record<string, number | null>)[key];
  return v == null ? null : v;
}

/**
 * Whether a row's shooting-percentage value is available for ranking.
 *
 * Shooting % is computed from aggregate goals/shots (never averaged from
 * per-game percentages): `shots > 0 ? (goals/shots)*100 : 0`. A 0% with
 * recorded shots (0 goals from N>0 shots) is a VALID, rankable zero and must
 * NOT be excluded. Only a no-shot row (shots === 0 → percentage 0) is
 * unavailable. Using "percentage greater than zero" as the availability
 * check would wrongly drop a legitimate 0%, so availability is decided by
 * the recorded-shot count, not the percentage value.
 */
function shootingPctAvailable(row: PlayerLeaderRow): boolean {
  return (row.shots ?? 0) > 0;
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
  const eligible = rows.filter((r) => {
    if (!isPlayerFeaturedEligible(r, eligibility, metricKey, perGame))
      return false;
    const v = rowValue(r, metricKey);
    if (v == null) return false; // unavailable metric → excluded
    if (isPct && !shootingPctAvailable(r)) return false; // no recorded shots
    return true;
  });
  const sorted = [...eligible].sort((a, b) => {
    const av = rowValue(a, metricKey) ?? 0;
    const bv = rowValue(b, metricKey) ?? 0;
    const cmp = bv - av;
    if (cmp !== 0) return cmp;
    return a.displayName.localeCompare(b.displayName);
  });
  return sorted.slice(0, limit);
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
    const v = rowValue(r, metricKey);
    if (v == null) return false;
    if (isPct && !shootingPctAvailable(r)) return false;
    return true;
  });
}
