/**
 * Stats — public statistics page built on the normalized Supabase snapshot.
 *
 * Defaults to Per Game with a Per Game / Totals mode toggle.
 * The 6 leaderboard category cards form an explicit 3×2 grid on desktop:
 *   Row 1: Score/Game, Goals/Game, Assists/Game
 *   Row 2: Saves/Game, Shots/Game, Shooting Percentage
 * (or totals equivalents in Totals mode).
 *
 * Below the leaderboards, a dedicated "All Player Stats" / "All Team Stats"
 * section includes a search toolbar (player name, gamer tag, team name, team
 * abbreviation), client-side pagination (25 / 50 / All), and sortable columns.
 * The table search is independent of the leaderboard cards — entering a
 * table-only search does not reduce the leaderboard category cards.
 *
 * Team names use the deterministic 24-character display rule via
 * `displayTeamName` (abbreviation for long names, full name otherwise).
 *
 * Fully keyboard accessible, responsive, dark theme. No NaN/Infinity.
 */
import { useMemo, useState, useEffect } from "react";
import { usePublicSnapshot } from "@/lib/usePublicSnapshot";
import {
  computePlayerLeaderboard,
  computeTeamLeaderRow,
  teamNameForSeasonTeam,
  teamAbbrevForSeasonTeam,
  type PlayerLeaderRow,
  type TeamLeaderRow,
} from "@/lib/league/publicStats";
import {
  FEATURED_PER_GAME,
  FEATURED_TOTALS,
  secondaryCategories,
  featuredMetric,
} from "@/lib/league/statsCategories";
import { StatModeToggle } from "@/components/public/StatModeToggle";
import {
  LeaderboardCard as LeaderboardCardView,
  type CategoryDef,
} from "@/components/public/LeaderboardCard";
import { FeaturedLeaderboard } from "@/components/public/FeaturedLeaderboard";
import type { StatDisplayMode } from "@/lib/league/statDisplay";
import type { PubTeam } from "@/lib/supabase/publicSnapshotTypes";
import { cn } from "@/lib/utils";
import {
  playerMatchesQuery,
  teamMatchesQuery,
  paginateRows,
  resetPagination,
  type PaginationState,
} from "@/lib/league/statsTableFilters";
import {
  AllStatsSearch,
  PlayerStatsTable,
  TeamStatsTable,
  type TeamStatsRow,
} from "@/components/public/StatsTables";
import { AwardRaceSection } from "@/components/public/AwardRaceSection";
import PageHeader from "@/components/common/PageHeader";
import EmptyState from "@/components/common/EmptyState";
import LoadingSkeleton from "@/components/common/LoadingSkeleton";
import ErrorState from "@/components/common/ErrorState";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Trophy,
  BarChart3,
  X,
  SlidersHorizontal,
  CalendarRange,
} from "lucide-react";
import {
  buildWeekOptions,
  buildScopeLabel,
  resolveWeekValue,
  scopeSnapshotByWeek,
  weekScopeHasCompletedGames,
  type WeekOption,
} from "@/lib/league/weekScope";

type Entity = "players" | "teams" | "awards";

function playerValue(row: PlayerLeaderRow, key: string): number | null {
  const v = (row as unknown as Record<string, number | null>)[key];
  return v == null ? null : v;
}

function teamValue(row: TeamLeaderRow, key: string): number | null {
  const v = (row as unknown as Record<string, number | null>)[key];
  return v == null ? null : v;
}

export default function Stats() {
  const { snapshot, indexes, isLoading, isError, error, usingCsv, invalidate } =
    usePublicSnapshot();

  const [mode, setMode] = useState<StatDisplayMode>("perGame");
  const [entity, setEntity] = useState<Entity>("players");
  const [tableQuery, setTableQuery] = useState("");
  const [teamFilter, setTeamFilter] = useState("all");
  const [minGames, setMinGames] = useState("any");
  const [sortKey, setSortKey] = useState<string>("goals");
  const [sortDir, setSortDir] = useState<"desc" | "asc">("desc");
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [pagination, setPagination] = useState<PaginationState>({
    page: 0,
    pageSize: 25,
  });
  // Competition-week scope. "all" = All Weeks (season-wide). Derived from the
  // selected season's regular-season matches' authoritative round_number.
  const [weekValue, setWeekValue] = useState("all");

  // Week options come from the season's regular-season matches only (playoff
  // round_number is a bracket round, not a regular-season week).
  const weekOptions: WeekOption[] = useMemo(
    () => (snapshot ? buildWeekOptions(snapshot.matches) : []),
    [snapshot],
  );

  // Reset to All Weeks whenever the season changes, and clamp an invalid
  // selection (e.g. a week that no longer exists) back to "all".
  useEffect(() => {
    setWeekValue((v) => resolveWeekValue(v, weekOptions));
  }, [weekOptions]);
  useEffect(() => {
    setWeekValue("all");
  }, [snapshot?.selectedSeasonId]);

  // The week scope narrows the eligible match/game/stat population BEFORE the
  // existing selectors run. Awards Race stays season-wide (uses the raw
  // snapshot), so the scope is only applied to the Players/Teams views.
  const scoped = useMemo(() => {
    if (!snapshot || !indexes) return null;
    if (entity === "awards") {
      return { snapshot, indexes, isAllWeeks: true };
    }
    return scopeSnapshotByWeek(snapshot, indexes, weekValue);
  }, [snapshot, indexes, entity, weekValue]);

  // Clear table search when entity or season changes.
  useEffect(() => {
    setTableQuery("");
    setPagination({ page: 0, pageSize: 25 });
  }, [entity, snapshot?.selectedSeasonId]);

  const playerLeaders = useMemo(
    () =>
      scoped ? computePlayerLeaderboard(scoped.snapshot, scoped.indexes) : [],
    [scoped],
  );

  const teamLeaders = useMemo(() => {
    if (!scoped) return [] as { team: PubTeam; stats: TeamLeaderRow }[];
    const out: { team: PubTeam; stats: TeamLeaderRow }[] = [];
    for (const st of scoped.snapshot.seasonTeams) {
      const team = scoped.snapshot.teams.find((t) => t.id === st.team_id);
      if (!team) continue;
      const stats = computeTeamLeaderRow(
        st.id,
        scoped.snapshot,
        scoped.indexes,
      );
      // Exclude teams with no eligible completed games rather than ranking
      // them as zero-performing teams.
      if (stats.gamesPlayed === 0) continue;
      out.push({ team, stats });
    }
    return out;
  }, [snapshot, indexes]);

  const teamOptions = useMemo(
    () =>
      teamLeaders.map(({ team }) => ({
        id: team.id,
        name: team.name,
      })),
    [teamLeaders],
  );

  // Filtered + sorted players (team filter + min games + sort).
  // Used by BOTH leaderboard cards and the table (before table-search).
  const filteredPlayers = useMemo(() => {
    const min = minGames === "any" ? 0 : parseInt(minGames, 10);
    let list = playerLeaders.filter((p) => {
      if (min && p.gamesPlayed < min) return false;
      if (teamFilter !== "all" && p.teamId !== teamFilter) return false;
      return true;
    });
    list = [...list].sort((a, b) => {
      const av = playerValue(a, sortKey) ?? 0;
      const bv = playerValue(b, sortKey) ?? 0;
      const cmp = sortDir === "desc" ? bv - av : av - bv;
      if (cmp !== 0) return cmp;
      return a.displayName.localeCompare(b.displayName);
    });
    return list;
  }, [playerLeaders, minGames, teamFilter, sortKey, sortDir]);

  // Table-only search applied on top of filteredPlayers.
  // Matches: player display name, gamer tag, team full name, team abbreviation.
  // Does NOT affect leaderboard cards.
  const tablePlayers = useMemo(() => {
    if (!indexes) return [];
    return filteredPlayers.filter((p) => {
      const teamName = teamNameForSeasonTeam(p.teamId, indexes);
      const teamAbbrev = teamAbbrevForSeasonTeam(p.teamId, indexes);
      return playerMatchesQuery(p, tableQuery, {
        displayName: p.displayName,
        gamerTag: p.gamerTag,
        teamName,
        teamAbbrev,
      });
    });
  }, [filteredPlayers, tableQuery, indexes]);

  const filteredTeams = useMemo(() => {
    const min = minGames === "any" ? 0 : parseInt(minGames, 10);
    let list = teamLeaders.filter(({ stats }) => {
      if (min && stats.gamesPlayed < min) return false;
      return true;
    });
    list = [...list].sort((a, b) => {
      const av = teamValue(a.stats, sortKey) ?? 0;
      const bv = teamValue(b.stats, sortKey) ?? 0;
      const cmp = sortDir === "desc" ? bv - av : av - bv;
      if (cmp !== 0) return cmp;
      return a.team.name.localeCompare(b.team.name);
    });
    return list;
  }, [teamLeaders, minGames, sortKey, sortDir]);

  // Flat TeamLeaderRow[] for the leaderboard cards (which accept AnyRow[]).
  const leaderboardTeamRows = useMemo(
    () => filteredTeams.map(({ stats }) => stats),
    [filteredTeams],
  );

  // Table-only search for teams.
  const tableTeams = useMemo(() => {
    return filteredTeams.filter(({ team }) =>
      teamMatchesQuery(tableQuery, {
        teamName: team.name,
        teamAbbrev: team.abbreviation,
      }),
    );
  }, [filteredTeams, tableQuery]);

  // Reset pagination when search, filters, or sort change.
  useEffect(() => {
    setPagination((p) => resetPagination(p));
  }, [tableQuery, teamFilter, minGames, sortKey, sortDir, entity]);

  if (usingCsv)
    return (
      <div>
        <PageHeader
          title="Season 8 Statistics"
          description="Player and team leaderboards."
        />
        <EmptyState
          title="Statistics"
          message="Live data will appear once the database is connected."
        />
      </div>
    );
  if (isLoading) return <LoadingSkeleton rows={8} />;
  if (isError)
    return (
      <ErrorState
        message={error ?? "Unable to load statistics."}
        onRetry={invalidate}
      />
    );
  if (!snapshot || !indexes || !scoped)
    return <EmptyState title="No statistics available." />;

  const hasData = playerLeaders.length > 0 || teamLeaders.length > 0;
  // A week with no eligible published completed results shows an honest empty
  // state instead of zeroed tables. Awards Race is season-wide (no week scope).
  const weekHasResults =
    entity === "awards" || scoped.isAllWeeks
      ? true
      : weekScopeHasCompletedGames(scoped);
  const scopeLabel = buildScopeLabel(snapshot, weekValue);
  // ONE shared category set drives both views; switching Players ↔ Teams
  // changes only the ranked entities and calculations, not the categories.
  const perGame = mode === "perGame";
  const categories = secondaryCategories(perGame);
  const featured = featuredMetric(perGame);

  // Leaderboard rows use filteredPlayers/filteredTeams (NOT table-search).
  // Teams are flattened to TeamLeaderRow[] for the leaderboard cards
  // (which accept AnyRow[] = PlayerLeaderRow | TeamLeaderRow).
  const leaderboardRows =
    entity === "players" ? filteredPlayers : leaderboardTeamRows;

  const activeCount =
    (teamFilter !== "all" && entity === "players" ? 1 : 0) +
    (minGames !== "any" ? 1 : 0) +
    (sortKey !== "goals" ? 1 : 0) +
    (sortDir !== "desc" ? 1 : 0);

  const clearAll = () => {
    setTableQuery("");
    setTeamFilter("all");
    setMinGames("any");
    setSortKey("goals");
    setSortDir("desc");
  };

  const handleSort = (k: string) => {
    if (k === sortKey) setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    else {
      setSortKey(k);
      setSortDir("desc");
    }
  };

  const tableTotal =
    entity === "players" ? tablePlayers.length : tableTeams.length;
  const searchPlaceholder =
    entity === "players"
      ? "Search player, gamer tag, team or abbreviation…"
      : "Search team or abbreviation…";
  const searchLabel =
    entity === "players" ? "Search all player stats" : "Search all team stats";

  return (
    <div>
      <PageHeader
        title="Season 8 Statistics"
        description="Explore player and team leaders, totals, and per-game performance."
      />

      {/* Control panel. Awards Race is full-season regular-season only, so the
          Per Game / Totals mode, minimum-games, sort-direction, and week
          controls are hidden while that tab is active — their state is
          preserved for the other tabs. */}
      <div className="mb-5 rounded-lg border border-border bg-card-grad card-edge p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          {entity === "awards" ? (
            <div className="flex items-center gap-2 text-xs font-medium text-muted">
              <CalendarRange className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="tnum">{scopeLabel} · Full Season</span>
            </div>
          ) : (
            <StatModeToggle value={mode} onChange={setMode} />
          )}
          <SegmentedEntityControl
            value={entity}
            onChange={(v) => setEntity(v)}
            label="View"
            options={[
              { value: "players", label: "Players" },
              { value: "teams", label: "Teams" },
              { value: "awards", label: "Awards Race" },
            ]}
          />
        </div>

        {/* Active scope + competition-week filter. The week control only applies
            to the Players/Teams statistic views; Awards Race is season-wide so
            the control is hidden (and labeled "Full-season rankings" there). */}
        {entity !== "awards" && (
          <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex items-center gap-2 text-xs font-medium text-muted">
              <CalendarRange className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="tnum">{scopeLabel}</span>
            </div>
            <FilterField label="Week">
              <Select
                value={weekValue}
                onValueChange={setWeekValue}
                disabled={weekOptions.length <= 1}
              >
                <SelectTrigger
                  className="h-9 w-full sm:w-40 text-base md:text-sm"
                  aria-label="Filter by competition week"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {weekOptions.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FilterField>
          </div>
        )}
      </div>

      {/* Filters — hidden on the Awards Race tab (full-season, no per-game
          filters). State is preserved for the Players/Teams tabs. */}
      {entity !== "awards" && (
        <div className="mb-5 space-y-3">
          <div className="flex items-center justify-between lg:hidden">
            <button
              type="button"
              onClick={() => setMobileFiltersOpen((v) => !v)}
              className="touch-target inline-flex items-center gap-2 rounded-md border border-border bg-card-2 px-3 text-sm font-medium text-foreground hover:bg-muted/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-expanded={mobileFiltersOpen}
            >
              <SlidersHorizontal className="h-4 w-4" /> Filters
              {activeCount > 0 && (
                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[11px] font-bold text-primary-foreground">
                  {activeCount}
                </span>
              )}
            </button>
            {activeCount > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={clearAll}
                className="h-9"
              >
                <X className="mr-1.5 h-3.5 w-3.5" /> Clear
              </Button>
            )}
          </div>

          <div
            className={cn(
              "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3",
              !mobileFiltersOpen && "hidden lg:grid",
            )}
          >
            {entity === "players" && (
              <FilterField label="Team">
                <Select value={teamFilter} onValueChange={setTeamFilter}>
                  <SelectTrigger
                    className="h-11 w-full text-base md:text-sm"
                    aria-label="Filter by team"
                  >
                    <SelectValue placeholder="All teams" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All teams</SelectItem>
                    {teamOptions.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FilterField>
            )}

            <FilterField label="Min Games">
              <Select value={minGames} onValueChange={setMinGames}>
                <SelectTrigger
                  className="h-11 w-full text-base md:text-sm"
                  aria-label="Minimum games played"
                >
                  <SelectValue placeholder="Any" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="any">Any</SelectItem>
                  {[1, 2, 3, 5, 10, 15, 20].map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      {n}+ games
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FilterField>

            <FilterField label="Sort Direction">
              <Select
                value={sortDir}
                onValueChange={(v) => setSortDir(v as "desc" | "asc")}
              >
                <SelectTrigger
                  className="h-11 w-full text-base md:text-sm"
                  aria-label="Sort direction"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="desc">Descending</SelectItem>
                  <SelectItem value="asc">Ascending</SelectItem>
                </SelectContent>
              </Select>
            </FilterField>
          </div>

          {activeCount > 0 && (
            <div className="hidden justify-end lg:flex">
              <Button
                variant="outline"
                size="sm"
                onClick={clearAll}
                className="h-9"
              >
                <X className="mr-1.5 h-3.5 w-3.5" /> Clear Filters
              </Button>
            </div>
          )}
        </div>
      )}

      {entity === "awards" ? (
        <AwardRaceSection snapshot={snapshot} indexes={indexes} />
      ) : !weekHasResults ? (
        <EmptyState
          title={`No published results for ${scopeLabel.split(" · ").pop()}`}
          message="This competition week has no eligible completed games yet. Try All Weeks or another week."
        />
      ) : !hasData ? (
        <EmptyState
          title="Season 8 statistics will appear after completed game data is uploaded."
          message="Player and team leaderboards will populate here once match results are recorded."
        />
      ) : (
        <div className="space-y-8">
          {/* Featured Goals leaderboard — full-width first row, one vertical
              list of up to 10 eligible entries. Goals / Game in Per Game mode,
              Total Goals in Totals mode. Same metric key/label for players and
              teams (shared config); teams use authoritative goal totals. */}
          <div>
            <div className="mb-3 flex items-center gap-2">
              <Trophy className="h-4 w-4 text-primary" aria-hidden="true" />
              <h3 className="text-display text-base font-bold text-foreground">
                {featured.label} — {entity === "players" ? "Players" : "Teams"}
              </h3>
            </div>
            <FeaturedLeaderboard
              title={featured.label}
              metricKey={featured.key}
              metricLabel={
                entity === "players"
                  ? "Top eligible scorers — up to 10 entries"
                  : "Authoritative team goals from completed games"
              }
              rows={leaderboardRows}
              entity={entity}
              perGame={perGame}
              indexes={indexes}
              eligible={(row) =>
                "gamesPlayed" in row
                  ? (row as { gamesPlayed: number }).gamesPlayed > 0
                  : true
              }
              limit={10}
            />
          </div>

          {/* Six secondary leaderboard cards — 3 columns × 2 rows on desktop,
              2 columns on tablet, 1 column on mobile (≥12px gutters). */}
          <div>
            <div className="mb-3 flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-primary" aria-hidden="true" />
              <h3 className="text-display text-base font-bold text-foreground">
                {mode === "perGame" ? "Per Game" : "Totals"} Leaderboards —{" "}
                {entity === "players" ? "Players" : "Teams"}
              </h3>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {categories.map((cat) => (
                <LeaderboardCardView
                  key={cat.key}
                  category={cat}
                  rows={leaderboardRows}
                  perGame={perGame}
                  indexes={indexes}
                  entity={entity}
                />
              ))}
            </div>
          </div>

          {/* Full stats table with search + pagination */}
          <div>
            <div className="mb-3 flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-primary" aria-hidden="true" />
              <h3 className="text-display text-base font-bold text-foreground">
                {entity === "players" ? "All Player Stats" : "All Team Stats"}
              </h3>
            </div>

            <AllStatsSearch
              value={tableQuery}
              onChange={setTableQuery}
              resultCount={tableTotal}
              totalCount={
                entity === "players"
                  ? filteredPlayers.length
                  : filteredTeams.length
              }
              placeholder={searchPlaceholder}
              label={searchLabel}
            />

            {entity === "players" ? (
              <PlayerStatsTable
                rows={tablePlayers}
                perGame={perGame}
                sortKey={sortKey}
                sortDir={sortDir}
                onSort={handleSort}
                indexes={indexes}
                pagination={pagination}
                onPaginationChange={setPagination}
                searchQuery={tableQuery}
              />
            ) : (
              <TeamStatsTable
                rows={tableTeams as TeamStatsRow[]}
                perGame={perGame}
                sortKey={sortKey}
                sortDir={sortDir}
                onSort={handleSort}
                indexes={indexes}
                pagination={pagination}
                onPaginationChange={setPagination}
                searchQuery={tableQuery}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function SegmentedEntityControl<T extends string>({
  value,
  onChange,
  label,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  label: string;
  options: { value: T; label: string }[];
}) {
  return (
    <div className="flex items-center gap-3">
      <span className="hidden text-[10px] font-semibold uppercase tracking-wide text-muted sm:inline">
        {label}
      </span>
      <div
        className="inline-flex rounded-md border border-border bg-card-2 p-0.5"
        role="group"
        aria-label={label}
      >
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            onClick={() => onChange(o.value)}
            aria-pressed={value === o.value}
            className={cn(
              "touch-target rounded px-3 py-1.5 text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              value === o.value
                ? "bg-primary text-primary-foreground"
                : "text-muted hover:text-foreground",
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function FilterField({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1">
      <label className="block text-[10px] font-semibold uppercase tracking-wide text-muted">
        {label}
      </label>
      {children}
    </div>
  );
}
