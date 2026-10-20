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
  computeTeamSeasonStats,
  teamNameForSeasonTeam,
  teamAbbrevForSeasonTeam,
  type PlayerLeaderRow,
  type TeamSeasonStats,
} from "@/lib/league/publicStats";
import { StatModeToggle } from "@/components/public/StatModeToggle";
import {
  LeaderboardCard as LeaderboardCardView,
  type CategoryDef,
} from "@/components/public/LeaderboardCard";
import { FeaturedLeaderboard } from "@/components/public/FeaturedLeaderboard";
import type { StatDisplayMode } from "@/lib/league/statDisplay";
import { fmtNum } from "@/lib/league/publicStats";
import type { PubTeam } from "@/lib/supabase/publicSnapshotTypes";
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
  Goal,
  Target,
  Percent,
  Users,
  ShieldHalf,
  Hammer,
  X,
  SlidersHorizontal,
} from "lucide-react";

type Entity = "players" | "teams";

/**
 * Featured leaderboard metric: Goals / Game in Per Game mode, Total Goals in
 * Totals mode. Rendered full-width above the six secondary cards.
 */
const FEATURED_PLAYER_PER_GAME = { key: "avgGoals", label: "Goals / Game" };
const FEATURED_PLAYER_TOTALS = { key: "goals", label: "Total Goals" };
const FEATURED_TEAM = { key: "goalsFor", label: "Goals For" };

/** Six secondary leaderboard cards (Per Game). */
const PLAYER_PER_GAME_CATS: CategoryDef[] = [
  { key: "avgScore", label: "Score / Game", icon: BarChart3 },
  { key: "avgAssists", label: "Assists / Game", icon: Users },
  { key: "avgSaves", label: "Saves / Game", icon: ShieldHalf },
  { key: "avgShots", label: "Shots / Game", icon: Target },
  {
    key: "shootingPercentage",
    label: "Shooting Percentage",
    icon: Percent,
    isPct: true,
  },
  { key: "avgDemosInflicted", label: "Demos / Game", icon: Hammer },
];

/** Six secondary leaderboard cards (Totals). */
const PLAYER_TOTALS_CATS: CategoryDef[] = [
  { key: "totalScore", label: "Total Score", icon: BarChart3 },
  { key: "assists", label: "Assists", icon: Users },
  { key: "saves", label: "Saves", icon: ShieldHalf },
  { key: "shots", label: "Shots", icon: Target },
  {
    key: "shootingPercentage",
    label: "Shooting Percentage",
    icon: Percent,
    isPct: true,
  },
  { key: "demolitionsInflicted", label: "Total Demos", icon: Hammer },
];

const TEAM_PER_GAME_CATS: CategoryDef[] = [
  { key: "goalsFor", label: "Goals For / Game", icon: Goal },
  { key: "gameWins", label: "Game Wins / Game", icon: Trophy },
  { key: "seriesWins", label: "Series Wins", icon: Trophy },
  { key: "goalsAgainst", label: "Goals Against / Game", icon: Target },
  { key: "goalDifferential", label: "Goal Diff", icon: BarChart3 },
  { key: "seriesWinPct", label: "Series Win %", icon: Percent, isPct: true },
];

function playerValue(row: PlayerLeaderRow, key: string): number {
  return (row as unknown as Record<string, number>)[key] ?? 0;
}

function teamValue(row: TeamSeasonStats, key: string): number {
  return (row as unknown as Record<string, number>)[key] ?? 0;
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

  // Clear table search when entity or season changes.
  useEffect(() => {
    setTableQuery("");
    setPagination({ page: 0, pageSize: 25 });
  }, [entity, snapshot?.selectedSeasonId]);

  const playerLeaders = useMemo(
    () =>
      snapshot && indexes ? computePlayerLeaderboard(snapshot, indexes) : [],
    [snapshot, indexes],
  );

  const teamLeaders = useMemo(() => {
    if (!snapshot || !indexes)
      return [] as { team: PubTeam; stats: TeamSeasonStats }[];
    const out: { team: PubTeam; stats: TeamSeasonStats }[] = [];
    for (const st of snapshot.seasonTeams) {
      const team = snapshot.teams.find((t) => t.id === st.team_id);
      if (!team) continue;
      out.push({
        team,
        stats: computeTeamSeasonStats(st.id, snapshot, indexes),
      });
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
      const av = playerValue(a, sortKey);
      const bv = playerValue(b, sortKey);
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
      const av = teamValue(a.stats, sortKey);
      const bv = teamValue(b.stats, sortKey);
      const cmp = sortDir === "desc" ? bv - av : av - bv;
      if (cmp !== 0) return cmp;
      return a.team.name.localeCompare(b.team.name);
    });
    return list;
  }, [teamLeaders, minGames, sortKey, sortDir]);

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
  if (!snapshot || !indexes)
    return <EmptyState title="No statistics available." />;

  const hasData = playerLeaders.length > 0 || teamLeaders.length > 0;
  const categories =
    entity === "players"
      ? mode === "perGame"
        ? PLAYER_PER_GAME_CATS
        : PLAYER_TOTALS_CATS
      : TEAM_PER_GAME_CATS;
  const perGame = mode === "perGame";

  // Leaderboard rows use filteredPlayers/filteredTeams (NOT table-search).
  const leaderboardRows =
    entity === "players" ? filteredPlayers : filteredTeams;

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

      {/* Control panel */}
      <div className="mb-5 rounded-lg border border-border bg-card-grad card-edge p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <StatModeToggle value={mode} onChange={setMode} />
          <SegmentedEntityControl
            value={entity}
            onChange={(v) => setEntity(v)}
            label="View"
            options={[
              { value: "players", label: "Players" },
              { value: "teams", label: "Teams" },
            ]}
          />
        </div>
      </div>

      {/* Filters */}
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

      {!hasData ? (
        <EmptyState
          title="Season 8 statistics will appear after completed game data is uploaded."
          message="Player and team leaderboards will populate here once match results are recorded."
        />
      ) : (
        <div className="space-y-8">
          {/* Featured Goals leaderboard — full-width first row, one vertical
              list of up to 10 eligible entries. Goals / Game in Per Game mode,
              Total Goals in Totals mode. */}
          <div>
            <div className="mb-3 flex items-center gap-2">
              <Trophy className="h-4 w-4 text-primary" aria-hidden="true" />
              <h3 className="text-display text-base font-bold text-foreground">
                {entity === "players"
                  ? mode === "perGame"
                    ? "Goals / Game"
                    : "Total Goals"
                  : "Goals For"}{" "}
                — {entity === "players" ? "Players" : "Teams"}
              </h3>
            </div>
            {entity === "players" ? (
              <FeaturedLeaderboard
                title={
                  mode === "perGame" ? "Goals / Game" : "Total Goals"
                }
                metricKey={
                  mode === "perGame"
                    ? FEATURED_PLAYER_PER_GAME.key
                    : FEATURED_PLAYER_TOTALS.key
                }
                metricLabel="Top eligible scorers — up to 10 entries"
                rows={filteredPlayers}
                entity="players"
                perGame={perGame}
                indexes={indexes}
                eligible={(row) =>
                  "demosGamesWithVerified" in row
                    ? true
                    : (row as PlayerLeaderRow).gamesPlayed > 0
                }
                limit={10}
              />
            ) : (
              <FeaturedLeaderboard
                title="Goals For"
                metricKey={FEATURED_TEAM.key}
                metricLabel="Authoritative team goals from completed games"
                rows={filteredTeams}
                entity="teams"
                perGame={false}
                indexes={indexes}
                limit={10}
              />
            )}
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
