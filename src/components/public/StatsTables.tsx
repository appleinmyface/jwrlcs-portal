/**
 * StatsTables — focused module for the Stats page "All Player Stats" /
 * "All Team Stats" section.
 *
 * Exports:
 *  - AllStatsSearch      : search toolbar (icon, input, clear, result count)
 *  - StatsPagination     : page-size selector + prev/next + range label
 *  - PlayerStatsTable    : desktop table + mobile cards (with pagination)
 *  - TeamStatsTable      : desktop table + mobile cards (with pagination)
 *
 * Uses the pure helpers in statsTableFilters.ts (normalizeSearch,
 * playerMatchesQuery, teamMatchesQuery, paginateRows) and the shared
 * 24-character team-name rule via displayTeamName. Never searches private
 * platform IDs. Never displays raw UUIDs.
 */
import { Link } from "react-router-dom";
import {
  Search,
  X,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import type { PlayerLeaderRow } from "@/lib/league/matchAndDisplay";
import type { TeamLeaderRow } from "@/lib/league/teamStats";
import type {
  PubTeam,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";
import {
  teamNameForSeasonTeam,
  teamAbbrevForSeasonTeam,
  teamSlugForSeasonTeam,
} from "@/lib/league/publicStats";
import { formatLeaderboardValue } from "@/lib/league/statDisplay";
import {
  paginateRows,
  statsTableColumns,
  statsTableValue,
  STATS_PAGE_SIZES,
  type PaginationState,
  type StatsPageSize,
} from "@/lib/league/statsTableFilters";
import { displayTeamName } from "@/lib/league/standingsDisplay";
import { TeamLogoMark } from "@/components/public/TeamLogoMark";
import TeamLogo from "@/components/common/TeamLogo";
import EmptyState from "@/components/common/EmptyState";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";

export type TeamStatsRow = {
  team: PubTeam;
  stats: TeamLeaderRow;
};

/* ── Search toolbar ── */

export function AllStatsSearch({
  value,
  onChange,
  resultCount,
  totalCount,
  placeholder,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  resultCount: number;
  totalCount: number;
  placeholder: string;
  label: string;
}) {
  const hasText = value.trim().length > 0;
  return (
    <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
      <div className="relative flex-1">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
          aria-hidden="true"
        />
        <label htmlFor="stats-table-search" className="sr-only">
          {label}
        </label>
        <Input
          id="stats-table-search"
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="h-11 w-full pl-9 pr-9 text-base md:text-sm"
          autoComplete="off"
          spellCheck={false}
        />
        {hasText && (
          <button
            type="button"
            onClick={() => onChange("")}
            aria-label="Clear search"
            className="touch-target absolute right-1 top-1/2 flex -translate-y-1/2 items-center justify-center rounded text-muted hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
      <p className="shrink-0 text-xs text-muted" aria-live="polite">
        {resultCount === 0 && hasText
          ? `No matches`
          : `${resultCount} of ${totalCount} ${resultCount === 1 ? "result" : "results"}`}
      </p>
    </div>
  );
}

/* ── Pagination ── */

export function StatsPagination({
  state,
  total,
  onChange,
}: {
  state: PaginationState;
  total: number;
  onChange: (next: PaginationState) => void;
}) {
  // Derive the visible range directly from the real total + state, not by
  // paginating a throwaway empty array (which yields start=0/end=0 and a
  // misleading "Showing 1–0 of N" label).
  const pageSize = state.pageSize === 0 ? total : state.pageSize;
  const totalPages =
    pageSize <= 0 || total === 0 ? 1 : Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(state.page, totalPages - 1);
  const start = total === 0 ? 0 : page * pageSize;
  const end = Math.min(start + pageSize, total);
  const atEnd = page >= totalPages - 1;
  const pageSizeLabel = state.pageSize === 0 ? "All" : String(state.pageSize);
  const label =
    total === 0 ? "Showing 0 of 0" : `Showing ${start + 1}–${end} of ${total}`;

  return (
    <div className="mt-3 flex flex-col items-center gap-2 sm:flex-row sm:justify-between">
      <div className="flex items-center gap-2">
        <span className="text-xs text-muted">Show</span>
        <Select
          value={String(state.pageSize)}
          onValueChange={(v) =>
            onChange({ page: 0, pageSize: Number(v) as StatsPageSize })
          }
        >
          <SelectTrigger
            className="h-9 w-[90px] text-xs"
            aria-label="Rows per page"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {STATS_PAGE_SIZES.map((sz) => (
              <SelectItem key={sz} value={String(sz)}>
                {sz === 0 ? "All" : String(sz)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <p className="text-xs text-muted" aria-live="polite">
        {label}
      </p>

      <div className="flex items-center gap-1">
        <Button
          variant="outline"
          size="sm"
          className="h-9 touch-target"
          disabled={page <= 0}
          onClick={() => onChange({ ...state, page: page - 1 })}
          aria-label="Previous page"
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <span className="min-w-[60px] text-center text-xs text-muted">
          {page + 1} / {totalPages}
        </span>
        <Button
          variant="outline"
          size="sm"
          className="h-9 touch-target"
          disabled={atEnd}
          onClick={() => onChange({ ...state, page: page + 1 })}
          aria-label="Next page"
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

/* ── Player stats table ── */

function formatColumn(row: PlayerLeaderRow | TeamLeaderRow, column: ReturnType<typeof statsTableColumns>[number]) {
  return formatLeaderboardValue(statsTableValue(row, column.key), column.perGame, column.isPct);
}

export function PlayerStatsTable({
  rows,
  perGame,
  sortKey,
  sortDir,
  onSort,
  indexes,
  pagination,
  onPaginationChange,
  searchQuery,
}: {
  rows: PlayerLeaderRow[];
  perGame: boolean;
  sortKey: string;
  sortDir: "desc" | "asc";
  onSort: (k: string) => void;
  indexes: SnapshotIndexes;
  pagination: PaginationState;
  onPaginationChange: (next: PaginationState) => void;
  searchQuery: string;
}) {
  if (rows.length === 0) {
    return (
      <EmptyState
        title={
          searchQuery.trim()
            ? `No players match “${searchQuery.trim()}”`
            : "No player statistics match the current filters."
        }
        message={
          searchQuery.trim()
            ? "Try a different name, gamer tag, or team. Clear the search to see all players."
            : undefined
        }
      />
    );
  }

  const page = paginateRows(rows, pagination);
  const cols = statsTableColumns("players", perGame);

  return (
    <>
      <div className="scroll-x hidden overflow-hidden rounded-lg border border-border bg-card-grad card-edge md:block">
        <table aria-label="Player statistics" className="w-full min-w-[980px] text-sm">
          <thead className="bg-card-2 text-left text-xs uppercase tracking-wide text-muted">
            <tr>
              <th scope="col" className="px-3 py-2.5 font-semibold">
                #
              </th>
              <th scope="col" className="px-3 py-2.5 font-semibold">
                Player
              </th>
              <th scope="col" className="px-3 py-2.5 font-semibold">
                Team
              </th>
              <th scope="col" className="px-3 py-2.5 text-center font-semibold">
                GP
              </th>
              {cols.map((c) => (
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={sortKey === c.key ? (sortDir === "desc" ? "descending" : "ascending") : undefined}
                  className="px-3 py-2.5 text-right font-semibold"
                >
                  <button
                    type="button"
                    onClick={() => onSort(c.key)}
                    className="inline-flex items-center gap-1 hover:text-foreground"
                  >
                    {c.label}
                    {sortKey === c.key && <ArrowUpDown className="h-3 w-3" />}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border/50">
            {page.rows.map((p, i) => {
              const fullName = teamNameForSeasonTeam(p.teamId, indexes);
              const abbrev = teamAbbrevForSeasonTeam(p.teamId, indexes);
              const visible = displayTeamName(fullName, abbrev);
              const teamSlug = teamSlugForSeasonTeam(p.teamId, indexes);
              return (
                <tr key={p.playerId} className="hover:bg-muted/20">
                  <td className="px-3 py-2 text-center tnum text-muted">
                    {page.start + i + 1}
                  </td>
                  <td className="px-3 py-2">
                    <Link
                      to={`/players/${p.slug ?? p.playerId}`}
                      className="font-medium text-foreground hover:text-primary"
                    >
                      {p.displayName}
                    </Link>
                  </td>
                  <td className="px-3 py-2">
                    <Link
                      to={`/teams/${teamSlug ?? ""}`}
                      title={fullName ?? undefined}
                      className="inline-flex items-center gap-1.5 text-secondary hover:text-foreground"
                    >
                      <TeamLogoMark
                        seasonTeamId={p.teamId}
                        indexes={indexes}
                        className="h-5 w-5"
                      />
                      <span className="truncate">{visible}</span>
                    </Link>
                  </td>
                  <td className="px-3 py-2 text-center tnum text-secondary">
                    {p.gamesPlayed}
                  </td>
                  {cols.map((c) => (
                    <td
                      key={c.key}
                      className="px-3 py-2 text-right tnum text-secondary"
                    >
                      {formatColumn(p, c)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="space-y-2 md:hidden">
        {page.rows.map((p) => {
          const fullName = teamNameForSeasonTeam(p.teamId, indexes);
          const abbrev = teamAbbrevForSeasonTeam(p.teamId, indexes);
          const visible = displayTeamName(fullName, abbrev);
          return (
            <div
              key={p.playerId}
              className="rounded-lg border border-border bg-card-grad card-edge p-3"
            >
              <div className="flex items-center justify-between">
                <Link
                  to={`/players/${p.slug ?? p.playerId}`}
                  className="font-medium text-foreground hover:text-primary"
                >
                  {p.displayName}
                </Link>
                <span
                  className="text-xs text-muted"
                  title={fullName ?? undefined}
                >
                  {visible}
                </span>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
                <Stat label="GP" value={String(p.gamesPlayed)} />
                {cols.map((c) => <Stat key={c.key} label={c.label} value={formatColumn(p, c)} />)}
              </div>
            </div>
          );
        })}
      </div>

      <StatsPagination
        state={pagination}
        total={page.total}
        onChange={onPaginationChange}
      />
    </>
  );
}

/* ── Team stats table ── */
//
// Columns mirror the shared Statistics-page leaderboard categories (Goals,
// Score, Assists, Saves, Shots, Shooting %, Demos) plus Goals Against for
// context. Game Wins, Series Wins, Goal Difference, and Series Win % are
// intentionally NOT shown here — they remain on the team profile, standings,
// and detailed tables. The `perGame` prop switches totals ↔ per-game rates;
// Shooting % stays a percentage in both modes.

export function TeamStatsTable({
  rows,
  perGame,
  sortKey,
  sortDir,
  onSort,
  indexes,
  pagination,
  onPaginationChange,
  searchQuery,
}: {
  rows: TeamStatsRow[];
  perGame: boolean;
  sortKey: string;
  sortDir: "desc" | "asc";
  onSort: (k: string) => void;
  indexes: SnapshotIndexes;
  pagination: PaginationState;
  onPaginationChange: (next: PaginationState) => void;
  searchQuery: string;
}) {
  if (rows.length === 0) {
    return (
      <EmptyState
        title={
          searchQuery.trim()
            ? `No teams match “${searchQuery.trim()}”`
            : "No team statistics match the current filters."
        }
      />
    );
  }

  const page = paginateRows(rows, pagination);
  const cols = statsTableColumns("teams", perGame);

  return (
    <>
      <div className="scroll-x hidden overflow-hidden rounded-lg border border-border bg-card-grad card-edge md:block">
        <table aria-label="Team statistics" className="w-full min-w-[860px] text-sm">
          <thead className="bg-card-2 text-left text-xs uppercase tracking-wide text-muted">
            <tr>
              <th scope="col" className="px-3 py-2.5 font-semibold">
                #
              </th>
              <th scope="col" className="px-3 py-2.5 font-semibold">
                Team
              </th>
              <th scope="col" className="px-3 py-2.5 font-semibold">
                Group
              </th>
              <th scope="col" className="px-3 py-2.5 text-center font-semibold">
                GP
              </th>
              {cols.map((c) => (
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={sortKey === c.key ? (sortDir === "desc" ? "descending" : "ascending") : undefined}
                  className="px-3 py-2.5 text-right font-semibold"
                >
                  <button
                    type="button"
                    onClick={() => onSort(c.key)}
                    className="inline-flex items-center gap-1 hover:text-foreground"
                  >
                    {c.label}
                    {sortKey === c.key && <ArrowUpDown className="h-3 w-3" />}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border/50">
            {page.rows.map(({ team, stats }, i) => {
              const slug =
                teamSlugForSeasonTeam(stats.seasonTeamId, indexes) ?? team.id;
              const visible = displayTeamName(team.name, team.abbreviation);
              return (
                <tr key={team.id} className="hover:bg-muted/20">
                  <td className="px-3 py-2 text-center tnum text-muted">
                    {page.start + i + 1}
                  </td>
                  <td className="px-3 py-2">
                    <Link
                      to={`/teams/${slug}`}
                      title={team.name}
                      className="inline-flex items-center gap-2 font-medium text-foreground hover:text-primary"
                    >
                      <TeamLogo
                        name={team.name}
                        abbreviation={team.abbreviation}
                        logoUrl={team.logo_url ?? undefined}
                        color={team.primary_color ?? "#365B9C"}
                        size="sm"
                        className="h-5 w-5"
                      />
                      {visible}
                    </Link>
                  </td>
                  <td className="px-3 py-2 text-muted">
                    {stats.groupCode ?? "—"}
                  </td>
                  <td className="px-3 py-2 text-center tnum text-secondary">
                    {stats.gamesPlayed}
                  </td>
                  {cols.map((c) => (
                    <td
                      key={c.key}
                      className="px-3 py-2 text-right tnum text-secondary"
                    >
                      {formatColumn(stats, c)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="space-y-2 md:hidden">
        {page.rows.map(({ team, stats }) => {
          const slug =
            teamSlugForSeasonTeam(stats.seasonTeamId, indexes) ?? team.id;
          const visible = displayTeamName(team.name, team.abbreviation);
          return (
            <div
              key={team.id}
              className="rounded-lg border border-border bg-card-grad card-edge p-3"
            >
              <Link
                to={`/teams/${slug}`}
                title={team.name}
                className="inline-flex items-center gap-2 font-medium text-foreground hover:text-primary"
              >
                <TeamLogo
                  name={team.name}
                  abbreviation={team.abbreviation}
                  logoUrl={team.logo_url ?? undefined}
                  color={team.primary_color ?? "#365B9C"}
                  size="sm"
                  className="h-5 w-5"
                />
                {visible}
              </Link>
              <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
                <Stat label="GP" value={String(stats.gamesPlayed)} />
                {cols.map((c) => (
                  <Stat
                    key={c.key}
                    label={c.label}
                    value={formatColumn(stats, c)}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <StatsPagination
        state={pagination}
        total={page.total}
        onChange={onPaginationChange}
      />
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-border/60 bg-card-2 px-2 py-1.5 text-center">
      <p className="text-display text-sm font-bold tnum text-foreground">
        {value}
      </p>
      <p className="text-[9px] uppercase tracking-wide text-muted">{label}</p>
    </div>
  );
}
