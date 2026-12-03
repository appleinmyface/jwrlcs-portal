/**
 * statsTableFilters — pure helpers for the Stats page "All Player Stats" /
 * "All Team Stats" search, filter composition, and pagination.
 *
 * No network requests, no React. All functions are deterministic and tested.
 *
 * Search matches:
 *  - Player display name
 *  - Gamer tag
 *  - Team full name
 *  - Team abbreviation
 *
 * Never searches private platform IDs. Never uses regex built directly from
 * user input (escapes via toLowerCase + indexOf). Trims and collapses
 * internal whitespace.
 */
import type { PlayerLeaderRow } from "@/lib/league/matchAndDisplay";
import type { TeamLeaderRow } from "./teamStats";
import { leaderboardValue } from "./featuredLeaderboardFilter";

type TableMetric = readonly [total: string, totalLabel: string, rate?: string, rateLabel?: string];

const score: TableMetric = ["totalScore", "Score", "avgScore", "PPG"];
const actions: TableMetric[] = [
  ["assists", "A", "avgAssists", "A/G"],
  ["saves", "Sv", "avgSaves", "Sv/G"],
  ["shots", "Sh", "avgShots", "Sh/G"],
  ["shootingPercentage", "Shot %"],
];
const demos: TableMetric = ["demolitionsInflicted", "DEM", "avgDemosInflicted", "DEM/G"];
const playerMetrics: TableMetric[] = [
  score, ["goals", "G", "avgGoals", "G/G"], ...actions, ["mvps", "MVP"], demos,
  ["demolitionsTaken", "TAKEN", "avgDemosTaken", "TAKEN/G"],
];
const teamMetrics: TableMetric[] = [
  ["goals", "GF", "avgGoals", "G/G"], ["goalsAgainst", "GA", "avgGoalsAgainst", "GA/G"],
  score, ...actions, demos,
];

/** Desktop, mobile, and sorting all follow the same visible columns. */
export function statsTableColumns(entity: "players" | "teams", perGame: boolean) {
  const metrics = entity === "players" ? playerMetrics : teamMetrics;
  return metrics.map(([total, totalLabel, rate, rateLabel]) => ({
    total, rate,
    key: perGame && rate ? rate : total,
    label: perGame && rateLabel ? rateLabel : totalLabel,
    perGame: perGame && !!rate,
    isPct: total === "shootingPercentage",
  }));
}

export function statsTableValue(row: PlayerLeaderRow | TeamLeaderRow, key: string) {
  if (key.startsWith("avg") && row.gamesPlayed === 0) return null;
  return leaderboardValue(row, key);
}

/** Page-size options for the stats table. 0 = All. */
export const STATS_PAGE_SIZES = [25, 50, 0] as const;
export type StatsPageSize = (typeof STATS_PAGE_SIZES)[number];

export interface PaginationState {
  /** 0-based page index. */
  page: number;
  /** 0 means "show all". */
  pageSize: StatsPageSize;
}

export interface PaginationResult<T> {
  rows: T[];
  start: number;
  end: number;
  total: number;
  totalPages: number;
  atEnd: boolean;
}

/**
 * Normalize a search query: trim, collapse internal whitespace, lowercase.
 * Safe against regex-like characters because matching uses plain indexOf.
 */
export function normalizeSearch(query: string): string {
  return query.trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * Determine whether a haystack contains the needle using plain string
 * indexOf (no RegExp). Both arguments should already be normalized.
 */
function contains(haystack: string, needle: string): boolean {
  if (needle === "") return true;
  return haystack.indexOf(needle) !== -1;
}

export interface PlayerSearchableText {
  displayName: string;
  gamerTag?: string | null;
  teamName?: string | null;
  teamAbbrev?: string | null;
}

/**
 * Build the searchable text for a player row. Platform IDs are deliberately
 * excluded.
 */
export function playerSearchableText(
  row: PlayerLeaderRow,
  opts: PlayerSearchableText,
): string {
  const parts = [
    opts.displayName,
    opts.gamerTag ?? "",
    opts.teamName ?? "",
    opts.teamAbbrev ?? "",
  ];
  return normalizeSearch(parts.join(" "));
}

/**
 * Test whether a player row matches the (normalized) query.
 */
export function playerMatchesQuery(
  row: PlayerLeaderRow,
  query: string,
  opts: PlayerSearchableText,
): boolean {
  const q = normalizeSearch(query);
  if (q === "") return true;
  const text = playerSearchableText(row, opts);
  return contains(text, q);
}

export interface TeamSearchableText {
  teamName?: string | null;
  teamAbbrev?: string | null;
}

/**
 * Test whether a team row matches the (normalized) query.
 */
export function teamMatchesQuery(
  query: string,
  opts: TeamSearchableText,
): boolean {
  const q = normalizeSearch(query);
  if (q === "") return true;
  const text = normalizeSearch(
    [opts.teamName ?? "", opts.teamAbbrev ?? ""].join(" "),
  );
  return contains(text, q);
}

/**
 * Paginate an already-filtered+sorted array of rows.
 * pageSize 0 returns all rows on a single page.
 */
export function paginateRows<T>(
  rows: T[],
  state: PaginationState,
): PaginationResult<T> {
  const total = rows.length;
  const pageSize = state.pageSize === 0 ? total : state.pageSize;
  if (pageSize <= 0 || total === 0) {
    return {
      rows,
      start: 0,
      end: total,
      total,
      totalPages: 1,
      atEnd: true,
    };
  }
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(state.page, totalPages - 1);
  const start = page * pageSize;
  const end = Math.min(start + pageSize, total);
  return {
    rows: rows.slice(start, end),
    start,
    end,
    total,
    totalPages,
    atEnd: page >= totalPages - 1,
  };
}

/**
 * Human-readable pagination label, e.g. "Showing 1–25 of 48".
 */
export function paginationLabel(
  result: Pick<PaginationResult<unknown>, "start" | "end" | "total">,
): string {
  const { start, end, total } = result;
  if (total === 0) return "Showing 0 of 0";
  return `Showing ${start + 1}–${end} of ${total}`;
}

/**
 * Reset pagination to the first page. Used when search/filters/sort change.
 */
export function resetPagination(state: PaginationState): PaginationState {
  return { ...state, page: 0 };
}
