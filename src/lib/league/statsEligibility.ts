/**
 * Featured-leaderboard eligibility for the Statistics page (pure, no React).
 *
 * A player must have at least `MIN_FEATURED_GAMES` distinct completed
 * regular-season game appearances in the selected season and competition
 * phase to qualify for a featured player leaderboard. This is a
 * season-to-date participation minimum — NOT a requirement to play that many
 * games within one competition week.
 *
 * Participation is authoritative: a player "participated" in a game when a
 * stat row exists for that player in a completed game. Spectators (no stat
 * row), scheduled/unplayed games (not completed), playoff games, and games
 * from other seasons or later weeks never count. Duplicate stat rows or
 * duplicate roster records never inflate the count — a player-game is
 * counted once by distinct game id. The same rule applies to starters and
 * substitutes; a substitute qualifies once they reach the minimum.
 *
 * Week scope (season-to-date vs through-this-week):
 *  - "all" (All Weeks): eligible appearances across the whole selected
 *    season/phase.
 *  - a specific week: qualifying appearances THROUGH that week (weeks ≤ the
 *    selected week), excluding later weeks. Games from later weeks never
 *    qualify a player retrospectively for an earlier week.
 *
 * The displayed statistic continues to respect the existing week filter
 * (the Stats page scopes the snapshot before computing leaderboards); only
 * eligibility is computed season-to-date from the unscoped snapshot. This
 * keeps a Week-2 per-game leader populated by someone who has played 10+
 * season games, while their displayed Week-2 average covers only Week 2.
 *
 * Metric coverage is honest: ten appearances do not establish that every
 * metric was measured in all ten games. Per-game featured rankings require
 * at least `MIN_FEATURED_GAMES` valid measured games for that metric within
 * the season-to-date eligibility window. Demolition metrics use their
 * verified-sample game count (null = unavailable, never 0). Shooting
 * percentage keeps its existing shots > 0 requirement (computed from
 * matching aggregate goals and shots) and is never averaged from per-game
 * percentages. Missing demolition data never excludes a player from an
 * unrelated goals/assists leaderboard.
 *
 * This module is shared by every featured player-classification path on the
 * Stats page (featured card + secondary cards, Per Game and Totals). It does
 * NOT filter the underlying shared snapshot, so team leaderboards, team
 * archetypes, award races, star-player selection, All-Star selection, and
 * the full player statistics table / player profiles keep all players and
 * statistics. Award-specific eligibility (Substitute of the Season's two-game
 * minimum, MVP/All-Star minimums, star-player starter eligibility) is
 * defined separately and is NOT changed here.
 */
import type {
  PublicSnapshot,
  SnapshotIndexes,
  PubStat,
  PubGame,
  PubMatch,
} from "@/lib/supabase/publicSnapshotTypes";
import { isCompletedGame } from "./publicStatsHelpers";
import { matchWeekNumber } from "./scheduleWeeks";

/** Minimum distinct completed regular-season game appearances to qualify. */
export const MIN_FEATURED_GAMES = 10;

/** Metric keys that are nullable demolition metrics (verified-sample based). */
const DEMO_METRIC_KEYS = new Set([
  "demolitionsInflicted",
  "demolitionsTaken",
  "avgDemosInflicted",
  "avgDemosTaken",
]);

/** Shooting-percentage metric key. */
const SHOOTING_PCT_KEY = "shootingPercentage";

/**
 * Per-player featured-leaderboard eligibility, computed season-to-date.
 *
 * `seasonGames` is the distinct completed regular-season game count through
 * the selected week. `demoGamesMeasured` is the count of those games with at
 * least one verified demolition sample (the measured-game denominator for
 * demolition per-game rankings). Core counting stats (goals/assists/saves/
 * shots/score) are present on every stat row, so their measured-game count
 * equals `seasonGames`.
 */
export interface PlayerFeaturedEligibility {
  playerId: string;
  /** Distinct completed regular-season games played through the week. */
  seasonGames: number;
  /** Games with at least one verified demolition sample (through the week). */
  demoGamesMeasured: number;
}

/**
 * True when the match is a regular-season match (not playoff). Playoff
 * `round_number` is a bracket round, not a competition week, and playoff
 * games are excluded from featured-leaderboard eligibility entirely.
 */
function isRegularSeasonMatch(m: PubMatch): boolean {
  return (m.phase ?? "").toLowerCase() !== "playoff";
}

/** A non-null nonnegative integer is a verified demolition count; else null. */
function verifiedDemo(v: number | null | undefined): number | null {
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

/**
 * Count a player's distinct completed regular-season game appearances in the
 * selected season, through the selected competition week.
 *
 * `weekValue === "all"` counts the whole season/phase. A numeric week counts
 * only games whose match's competition week (`round_number`) is ≤ the
 * selected week, so later weeks never qualify a player retrospectively for
 * an earlier week. Duplicate stat rows and duplicate roster records never
 * inflate the count (distinct game id). Spectators, unplayed/scheduled
 * games, playoffs, and unrelated seasons are excluded.
 *
 * Returns the distinct game count and, separately, the count of those games
 * with at least one verified demolition sample.
 */
export function countPlayerSeasonGames(
  playerId: string,
  snapshot: PublicSnapshot,
  indexes: SnapshotIndexes,
  weekValue: string,
): { seasonGames: number; demoGamesMeasured: number } {
  const playerStats = indexes.statisticsByPlayerId.get(playerId) ?? [];
  const gameById = indexes.gamesById;
  const matchById = indexes.matchesById;

  const throughWeek =
    weekValue === "all" ? null : Number(weekValue);

  const seenGameIds = new Set<string>();
  let demoGamesMeasured = 0;

  for (const s of playerStats) {
    const game = gameById.get(s.game_id);
    if (!game || !isCompletedGame(game)) continue;
    const match = matchById.get(game.match_id);
    if (!match || !isRegularSeasonMatch(match)) continue;
    if (throughWeek !== null) {
      const w = matchWeekNumber(match);
      if (w == null || w > throughWeek) continue;
    }
    // Dedupe by game id: a player-game counts once even when duplicate stat
    // rows or duplicate roster records exist.
    if (seenGameIds.has(s.game_id)) continue;
    seenGameIds.add(s.game_id);
    if (
      verifiedDemo(s.demolitions_inflicted) !== null ||
      verifiedDemo(s.demolitions_taken) !== null
    ) {
      demoGamesMeasured++;
    }
  }

  return {
    seasonGames: seenGameIds.size,
    demoGamesMeasured,
  };
}

/**
 * Build the featured-leaderboard eligibility map for every player in the
 * snapshot, computed season-to-date from the UNSCOPED snapshot through the
 * selected week. Callers pass the full (unfiltered) snapshot so a week
 * filter never shrinks the eligibility window below season-to-date.
 */
export function buildFeaturedEligibility(
  snapshot: PublicSnapshot,
  indexes: SnapshotIndexes,
  weekValue: string,
): Map<string, PlayerFeaturedEligibility> {
  const map = new Map<string, PlayerFeaturedEligibility>();
  for (const p of snapshot.players) {
    const { seasonGames, demoGamesMeasured } = countPlayerSeasonGames(
      p.id,
      snapshot,
      indexes,
      weekValue,
    );
    map.set(p.id, {
      playerId: p.id,
      seasonGames,
      demoGamesMeasured,
    });
  }
  return map;
}

/**
 * Whether a player is eligible for a featured leaderboard for the given
 * metric, given their season-to-date eligibility.
 *
 *  - The 10-game season-to-date participation gate applies to every metric.
 *  - Per-game demolition metrics additionally require 10 measured games
 *    (verified-sample games) for that metric; otherwise the per-game rate
 *    is based on too small a sample. (Totals demolition metrics only
 *    require the 10-game participation gate — a total is a total.)
 *  - Shooting percentage keeps its existing shots > 0 requirement, enforced
 *    by the caller (a 0-shot shooting % is rendered "—" and excluded from
 *    ranking). No per-game measured-game gate beyond the participation gate
 *    because shooting % is computed from aggregate goals/shots, not per-game.
 *  - Core counting stats (goals, assists, saves, shots, score) are present on
 *    every stat row, so the participation gate is the only gate.
 */
export function isPlayerFeaturedEligible(
  row: { playerId: string },
  eligibility: Map<string, PlayerFeaturedEligibility> | undefined,
  metricKey: string,
  perGame: boolean,
): boolean {
  const e = eligibility?.get(row.playerId);
  if (!e) return false;
  if (e.seasonGames < MIN_FEATURED_GAMES) return false;
  // Per-game demolition metrics require 10 measured games.
  if (perGame && DEMO_METRIC_KEYS.has(metricKey)) {
    if (e.demoGamesMeasured < MIN_FEATURED_GAMES) return false;
  }
  // Shooting percentage: caller excludes 0-shot rows; no extra gate here.
  if (metricKey === SHOOTING_PCT_KEY) {
    // No additional measured-game gate; the shots>0 check is the caller's.
  }
  return true;
}

/** Short eligibility explanation shown near the featured leaderboards. */
export const FEATURED_ELIGIBILITY_LABEL = "Minimum 10 season games played.";

/**
 * Metric-specific eligibility note for a category, or null when the
 * participation gate is the only requirement. Used to surface honest
 * sample requirements (e.g. demolition per-game metrics need 10 measured
 * games).
 */
export function featuredMetricNote(
  metricKey: string,
  perGame: boolean,
): string | null {
  if (perGame && DEMO_METRIC_KEYS.has(metricKey)) {
    return "Requires 10 games with verified demolition data.";
  }
  return null;
}
