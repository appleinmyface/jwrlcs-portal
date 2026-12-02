/**
 * Week scope for the Statistics page (pure, no network requests).
 *
 * Competition weeks come from each regular-season match's authoritative
 * `round_number` field — NOT from scheduled_at / completed_at / played_at.
 * A Week 1 match played late still belongs to Week 1. Playoff matches are
 * excluded from week derivation entirely (their round_number is a bracket
 * round, not a regular-season week); see scheduleWeeks.matchWeekNumber.
 *
 * The week filter narrows the eligible match/game/stat population BEFORE the
 * existing statistic selectors run, so every displayed total, rate,
 * percentage, leaderboard, and game/series count is recomputed from the
 * filtered set. "All Weeks" returns the original snapshot/indexes unchanged,
 * reproducing the existing season totals exactly.
 *
 * Only published, completed regular-season games are eligible for stats
 * (the snapshot loader already restricts to published rows; the selectors
 * gate on completed game status). Manual and corrected results count
 * normally — they are already normalized into the same games/stats rows.
 * Historical team attribution is preserved because stats carry their own
 * season_team_id and the existing selectors attribute by that id, not by a
 * player's current team.
 *
 * Awards Race and archetypes stay season-wide: callers pass the unfiltered
 * snapshot to those views and only apply the week scope to the Players/Teams
 * statistic tables and leaderboards.
 */
import {
  buildIndexes,
  type PublicSnapshot,
  type SnapshotIndexes,
  type PubMatch,
  type PubGame,
  type PubStat,
} from "@/lib/supabase/publicSnapshotTypes";
import { matchWeekNumber } from "./scheduleWeeks";

/** A selectable competition week option for the Statistics page. */
export interface WeekOption {
  /** "all" or the 1-based week number as a string. */
  value: string;
  /** Display label, e.g. "All Weeks", "Week 1". */
  label: string;
  /** 1-based week number, or null for "All Weeks". */
  week: number | null;
}

/** A week-scoped snapshot + rebuilt indexes for the Statistics selectors. */
export interface WeekScopedData {
  snapshot: PublicSnapshot;
  indexes: SnapshotIndexes;
  /** True when the week scope is "All Weeks" (no filtering applied). */
  isAllWeeks: boolean;
}

/**
 * Build the ordered week options for the selected season's regular-season
 * matches. Always begins with "All Weeks". Weeks are derived from the distinct
 * `round_number` values present in non-playoff matches (1..N). Playoff matches
 * and matches without a round_number are ignored for option derivation.
 */
export function buildWeekOptions(matches: PubMatch[]): WeekOption[] {
  const weeks = new Set<number>();
  for (const m of matches) {
    if ((m.phase ?? "").toLowerCase() === "playoff") continue;
    const w = matchWeekNumber(m);
    if (w != null) weeks.add(w);
  }
  const sorted = [...weeks].sort((a, b) => a - b);
  const options: WeekOption[] = [
    { value: "all", label: "All Weeks", week: null },
  ];
  for (const w of sorted) {
    options.push({ value: String(w), label: `Week ${w}`, week: w });
  }
  return options;
}

/**
 * Resolve a stored week value against the available options. Returns the
 * value if it is a valid option, otherwise "all" (so an invalid selection
 * after a season/phase change safely resets to All Weeks).
 */
export function resolveWeekValue(value: string, options: WeekOption[]): string {
  if (options.some((o) => o.value === value)) return value;
  return "all";
}

/** True when the match is a regular-season match in the given competition week. */
function matchInWeek(m: PubMatch, week: number): boolean {
  if ((m.phase ?? "").toLowerCase() === "playoff") return false;
  return matchWeekNumber(m) === week;
}

/**
 * Apply the week scope to the snapshot, returning a filtered snapshot + rebuilt
 * indexes for the existing statistic selectors. For "all" (All Weeks) the
 * original snapshot/indexes are returned unchanged so season totals are
 * reproduced exactly.
 *
 * Filtering keeps only matches whose competition week equals the selected
 * week, the games that belong to those matches, and the stat rows that belong
 * to those games. Non-completed games/matches remain in the snapshot (the
 * existing selectors gate on completed status), but only rows tied to the
 * selected week's matches survive — so a Week 1 scope never sees Week 2
 * results, and vice versa.
 *
 * The ordinary statistical leaderboards/tables use this week-ISOLATED scope so
 * a selected week shows only that week's totals. The rating leaderboards use
 * the CUMULATIVE scope (see {@link scopeSnapshotThroughWeek}) so a selected
 * week reflects all results through that week (a player who reaches the
 * participation minimum only after later-week games still qualifies once those
 * games fall within the cumulative window).
 */
export function scopeSnapshotByWeek(
  snapshot: PublicSnapshot,
  indexes: SnapshotIndexes,
  weekValue: string,
): WeekScopedData {
  if (weekValue === "all") {
    return { snapshot, indexes, isAllWeeks: true };
  }
  const week = Number(weekValue);
  if (!Number.isFinite(week) || week < 1) {
    return { snapshot, indexes, isAllWeeks: true };
  }

  const weekMatchIds = new Set<string>();
  const filteredMatches: PubMatch[] = [];
  for (const m of snapshot.matches) {
    if (matchInWeek(m, week)) {
      weekMatchIds.add(m.id);
      filteredMatches.push(m);
    }
  }

  // Keep only games whose match is in the selected week.
  const weekGameIds = new Set<string>();
  const filteredGames: PubGame[] = [];
  for (const g of snapshot.games) {
    if (weekMatchIds.has(g.match_id)) {
      weekGameIds.add(g.id);
      filteredGames.push(g);
    }
  }

  // Keep only stat rows whose game is in the selected week.
  const filteredStats: PubStat[] = [];
  for (const s of snapshot.stats) {
    if (weekGameIds.has(s.game_id)) {
      filteredStats.push(s);
    }
  }

  const filtered: PublicSnapshot = {
    ...snapshot,
    matches: filteredMatches,
    games: filteredGames,
    stats: filteredStats,
  };
  return {
    snapshot: filtered,
    indexes: buildIndexes(filtered),
    isAllWeeks: false,
  };
}

/**
 * Apply a CUMULATIVE week scope to the snapshot — keep every regular-season
 * match whose competition week is ≤ the selected week, plus its games and
 * stat rows. For "all" the original snapshot/indexes are returned unchanged.
 *
 * The rating leaderboards use this scope (NOT the week-isolated one) so a
 * selected week reflects all results through that week: a player who reaches
 * the participation minimum only after later-week games still qualifies once
 * those games fall within the cumulative window, and later weeks never
 * influence earlier-week ratings (a Week 1 cumulative window excludes Week 2
 * exactly as the isolated scope does). With only weeks 1..N in the snapshot,
 * the cumulative scope through the final week equals "All Weeks".
 *
 * This mirrors {@link scopeSnapshotByWeek} but uses `<=` instead of `===` for
 * the week comparison. Non-completed games/matches remain (selectors gate on
 * completed status); only rows tied to in-window matches survive.
 */
export function scopeSnapshotThroughWeek(
  snapshot: PublicSnapshot,
  indexes: SnapshotIndexes,
  weekValue: string,
): WeekScopedData {
  if (weekValue === "all") {
    return { snapshot, indexes, isAllWeeks: true };
  }
  const week = Number(weekValue);
  if (!Number.isFinite(week) || week < 1) {
    return { snapshot, indexes, isAllWeeks: true };
  }

  const weekMatchIds = new Set<string>();
  const filteredMatches: PubMatch[] = [];
  for (const m of snapshot.matches) {
    if ((m.phase ?? "").toLowerCase() === "playoff") continue;
    const mw = matchWeekNumber(m);
    if (mw != null && mw <= week) {
      weekMatchIds.add(m.id);
      filteredMatches.push(m);
    }
  }

  const weekGameIds = new Set<string>();
  const filteredGames: PubGame[] = [];
  for (const g of snapshot.games) {
    if (weekMatchIds.has(g.match_id)) {
      weekGameIds.add(g.id);
      filteredGames.push(g);
    }
  }

  const filteredStats: PubStat[] = [];
  for (const s of snapshot.stats) {
    if (weekGameIds.has(s.game_id)) {
      filteredStats.push(s);
    }
  }

  const filtered: PublicSnapshot = {
    ...snapshot,
    matches: filteredMatches,
    games: filteredGames,
    stats: filteredStats,
  };
  return {
    snapshot: filtered,
    indexes: buildIndexes(filtered),
    isAllWeeks: false,
  };
}

/**
 * Whether the week-scoped snapshot has at least one eligible completed game
 * (used to show an honest empty state for a week with no published results).
 */
export function weekScopeHasCompletedGames(scoped: WeekScopedData): boolean {
  for (const g of scoped.snapshot.games) {
    if ((g.status ?? "").toLowerCase() === "completed") return true;
  }
  return false;
}

/**
 * Build the active-scope label, e.g. "Season 8 · Regular Season · Week 2" or
 * "Season 8 · Regular Season · All Weeks". Season name comes from the
 * selected season. All Weeks also includes published playoff games when present.
 */
export function buildScopeLabel(
  snapshot: PublicSnapshot,
  weekValue: string,
): string {
  const season = snapshot.seasons.find(
    (s) => s.id === snapshot.selectedSeasonId,
  );
  const seasonName = season?.name ?? "Selected season";
  const weekPart = weekValue === "all" ? "All Weeks" : `Week ${weekValue}`;
  const hasPlayoffs = weekValue === "all" && snapshot.matches.some((m) => m.phase?.toLowerCase() === "playoff");
  return hasPlayoffs ? `${seasonName} · All Weeks` : `${seasonName} · Regular Season · ${weekPart}`;
}
