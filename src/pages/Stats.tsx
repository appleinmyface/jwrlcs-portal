import { SectionLink } from "@/components/PublicNavigation";
import { usePageFilters } from "@/hooks/usePageFilters";
/**
 * Stats — public statistics page built on the normalized Supabase snapshot.
 *
 * Defaults to Per Game with a Per Game / Totals mode toggle.
 * The 6 leaderboard category cards form an explicit 3×2 grid on desktop:
 *   Row 1: Score/Game, Goals/Game, Assists/Game
 *   Row 2: Saves/Game, Shots/Game, Shooting Percentage
 * (or totals equivalents in Totals mode).
 *
 * Featured player leaderboards require a season-to-date participation
 * minimum (≥10 distinct completed regular-season games). Eligibility is
 * applied BEFORE ranking and BEFORE the display limit, so a two-game
 * outlier never consumes a slot — the next eligible player backfills it.
 * Players with fewer than 10 games remain visible in the full statistics
 * table and on their profiles. Team leaderboards, archetypes, and award
 * races are unaffected (they use the unscoped snapshot and their own
 * eligibility rules).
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
import { useMemo, useState } from "react";
import { usePublicSnapshot } from "@/lib/usePublicSnapshot";
import {
  teamNameForSeasonTeam,
  teamAbbrevForSeasonTeam,
} from "@/lib/league/publicStats";
import {
  secondaryCategories,
  featuredMetric,
} from "@/lib/league/statsCategories";
import { StatModeToggle } from "@/components/public/StatModeToggle";
import { LeaderboardCard as LeaderboardCardView } from "@/components/public/LeaderboardCard";
import { FeaturedLeaderboard } from "@/components/public/FeaturedLeaderboard";
import type { StatDisplayMode } from "@/lib/league/statDisplay";
import { cn } from "@/lib/utils";
import {
  playerMatchesQuery,
  teamMatchesQuery,
  STATS_PAGE_SIZES,
  statsTableColumns,
  type PaginationState,
} from "@/lib/league/statsTableFilters";
import {
  AllStatsSearch,
  PlayerStatsTable,
  TeamStatsTable,
} from "@/components/public/StatsTables";
import { RatingLeaderboards } from "@/components/public/RatingLeaderboards";
import PageHeader from "@/components/common/PageHeader";
import EmptyState from "@/components/common/EmptyState";
import PageLoader from "@/components/common/PageLoader";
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
  Info,
} from "lucide-react";
import {
  buildWeekOptions,
  statsRatingScope,
  type StatsPhase,
  buildScopeLabel,
  resolveWeekValue,
  weekScopeHasCompletedGames,
  scopeSnapshotThroughWeek,
  type WeekOption,
} from "@/lib/league/weekScope";
import { useStatsLeaderboards } from "@/lib/league/useStatsLeaderboards";
import {
  FEATURED_ELIGIBILITY_LABEL,
  featuredMetricNote,
} from "@/lib/league/statsEligibility";

type Entity = "players" | "teams";

export default function Stats() {
  const { snapshot, indexes, isLoading, isError, error, usingCsv, invalidate } =
    usePublicSnapshot();

  const { params, choice, update } = usePageFilters();
  const mode = choice<StatDisplayMode>("mode", ["perGame", "totals"], "perGame");
  const entity = choice<Entity>("view", ["players", "teams"], "players");
  const tableQuery = params.get("q") ?? "";
  const requestedTeam = params.get("team");
  const teamFilter = snapshot?.seasonTeams.some(t => t.id === requestedTeam) ? requestedTeam! : "all";
  const minGames = choice("min", ["1","2","3","5","10","15","20","any"], "any");
  const sortDir = choice("dir", ["asc", "desc"], "desc");
  const sortMetric = params.get("sort") ?? "goals";
  const perGame = mode === "perGame";
  const cols = statsTableColumns(entity, perGame);
  const sortKey = cols.find(c => c.total === sortMetric || c.rate === sortMetric)?.key
    ?? featuredMetric(perGame).key;
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const pageNumber = Number(params.get("page"));
  const pagination: PaginationState = {
    page: Number.isSafeInteger(pageNumber) && pageNumber > 0 ? pageNumber - 1 : 0,
    pageSize: STATS_PAGE_SIZES.find(size => String(size) === params.get("size")) ?? 25,
  };
  const setPagination = ({ page, pageSize }: PaginationState) =>
    update({ page: page ? page + 1 : null, size: pageSize === 25 ? null : pageSize });

  // Week options come from the season's regular-season matches only (playoff
  // round_number is a bracket round, not a regular-season week).
  const weekOptions: WeekOption[] = useMemo(
    () => (snapshot ? buildWeekOptions(snapshot.matches) : []),
    [snapshot],
  );

  const selectedWeek = resolveWeekValue(params.get("week") ?? "all", weekOptions);
  const phase = choice<StatsPhase>("phase", ["all", "regular", "playoffs"],
    selectedWeek === "all" ? "all" : "regular");
  const weekValue = phase === "regular" ? selectedWeek : "all";

  const {
    scoped,
    featuredEligibility,
    playerLeaders,
    teamLeaders,
    filteredPlayers,
    filteredTeams,
  } = useStatsLeaderboards({
    snapshot,
    indexes,
    entity,
    weekValue,
    phase,
    minGames,
    teamFilter,
    sortKey,
    sortDir,
  });

  // Rating leaderboards use a CUMULATIVE week scope (all results through the
  // selected week), not the week-isolated scope the ordinary statistical
  // leaderboards use. A player who reaches the participation minimum only
  // after later-week games still qualifies once those games fall within the
  // cumulative window; later weeks never influence earlier-week ratings. The
  // shared engines run once over this scoped snapshot/indexes.
  const ratingScoped = useMemo(() => {
    if (!snapshot || !indexes || !scoped) return null;
    if (scoped.isAllWeeks) return statsRatingScope(scoped);
    return scopeSnapshotThroughWeek(snapshot, indexes, weekValue);
  }, [snapshot, indexes, scoped, weekValue]);

  const teamOptions = useMemo(() => {
    if (!snapshot || !indexes) return [];
    return snapshot.seasonTeams.flatMap((entry) => {
      const team = indexes.teamsById.get(entry.team_id);
      return team ? [{ id: entry.id, name: team.name }] : [];
    }).sort((a, b) => a.name.localeCompare(b.name));
  }, [snapshot, indexes]);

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

  if (usingCsv)
    return (
      <div>
        <PageHeader
          title="Season Statistics"
          description="Player and team leaderboards."
        />
        <EmptyState
          title="Statistics"
          message="Live data will appear once the database is connected."
        />
      </div>
    );
  if (isLoading) return <PageLoader />;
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
  const weekHasResults = phase === "all" || weekScopeHasCompletedGames(scoped);
  const scopeLabel = phase === "playoffs" ? "Playoffs" : buildScopeLabel(scoped.snapshot, weekValue);
  // ONE shared category set drives both views; switching Players ↔ Teams
  // changes only the ranked entities and calculations, not the categories.
  const seasonName = snapshot.seasons.find((s) => s.id === snapshot.selectedSeasonId)?.name ?? "Season";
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
    (sortKey !== featured.key ? 1 : 0) +
    (sortDir !== "desc" ? 1 : 0);

  const clearAll = () => update({ q: null, team: null, min: null, sort: null, dir: null, page: null });
  const handleSort = (key: string) =>
    update({ sort: key, dir: key === sortKey && sortDir === "desc" ? "asc" : null, page: null });

  const tableTotal =
    entity === "players" ? tablePlayers.length : tableTeams.length;
  const searchPlaceholder =
    entity === "players"
      ? "Search player, gamer tag, team or abbreviation…"
      : "Search team or abbreviation…";
  const searchLabel =
    entity === "players" ? "Search all player stats" : "Search all team stats";

  // Eligibility note shown near the featured leaderboards. Players view
  // enforces the 10-game season-to-date gate; teams view has no such gate.
  const eligibilityNote =
    entity === "players" ? FEATURED_ELIGIBILITY_LABEL : null;

  return (
    <div>
      <PageHeader
        title={`${seasonName} Statistics`}
        description="Player and team performance by competition week."
      />

      {/* Control panel. The Per Game / Totals mode, minimum-games,
          sort-direction, and week controls apply to the player and team
          statistic views. (Awards Race now lives on the dedicated /awards
          route.) */}
      <div className="stats-controls">
        <div className="flex flex-wrap items-center gap-3">
          <StatModeToggle value={mode} onChange={value => update({ mode: value, page: null })} />
          <SegmentedEntityControl
            value={entity}
            onChange={value => update({ view: value, q: null, page: null })}
            label="View"
            options={[
              { value: "players", label: "Players" },
              { value: "teams", label: "Teams" },
            ]}
          />
          <SegmentedEntityControl<StatsPhase>
            label="Phase"
            value={phase}
            onChange={value => update({ phase: value === "all" ? null : value, week: null, page: null })}
            options={[
              { value: "all", label: "All" },
              { value: "regular", label: "Regular Season" },
              { value: "playoffs", label: "Playoffs" },
            ]}
          />
        </div>

        {phase !== "playoffs" && (
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2 text-xs font-medium text-muted">
              <CalendarRange className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="tnum">{scopeLabel}</span>
            </div>
            <FilterField label="Week">
              <Select
                value={weekValue}
                onValueChange={week => update({ phase: "regular", week, page: null })}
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

      {/* Filters for the Players/Teams statistic views. */}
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
              <Select value={teamFilter} onValueChange={team => update({ team, page: null })}>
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
            <Select value={minGames} onValueChange={min => update({ min, page: null })}>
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
              onValueChange={dir => update({ dir, page: null })}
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

      {!weekHasResults ? (
        <EmptyState
          title={`No published results for ${phase === "regular" && weekValue === "all" ? "Regular Season" : scopeLabel.split(" · ").pop()}`}
          message={weekValue === "all" ? "No completed games have been published for this phase yet." : "This competition week has no eligible completed games yet. Try All Weeks or another week."}
        />
      ) : !hasData ? (
        <EmptyState
          title={`${seasonName} statistics will appear after completed game data is uploaded.`}
          message="Player and team leaderboards will populate here once match results are recorded."
        />
      ) : (
        <div className="space-y-8">
          {/* Ratings section — top-five rating cards from the shared player
              and team rating engines. Players view shows Offensive / Defensive
              / Playmaker (/100); Teams view shows Offensive / Defensive. The
              calculation is scoped to the selected week (cumulative through
              that week) by passing the week-scoped snapshot; ratings are
              scores out of 100 and are unaffected by the Per Game / Totals
              toggle. Placed above the statistical leaderboards. */}
          <nav className="section-jumps" aria-label="Statistics sections">
            <SectionLink id="ratings">Ratings</SectionLink>
            <SectionLink id="league-leaders">Leaderboards</SectionLink>
            <SectionLink id="all-statistics">Full statistics table</SectionLink>
          </nav>
          <section id="ratings">
          <RatingLeaderboards
            entity={entity}
            snapshot={ratingScoped!.snapshot}
            indexes={ratingScoped!.indexes}
            sectionLabel={
              scoped.isAllWeeks
                ? "Ratings"
                : `Ratings through Week ${weekValue}`
            }
          />

          </section>

          {/* Featured Goals leaderboard — full-width first row, one vertical
              list of up to 10 eligible entries. Goals / Game in Per Game mode,
              Total Goals in Totals mode. Same metric key/label for players and
              teams (shared config); teams use authoritative goal totals.
              Players view applies the 10-game season-to-date eligibility gate
              before ranking and before the limit. */}
          <div id="league-leaders">
            <div className="mb-3 flex items-center gap-2">
              <Trophy className="h-4 w-4 text-primary" aria-hidden="true" />
              <h3 className="text-display text-base font-bold text-foreground">
                {featured.label} — {entity === "players" ? "Players" : "Teams"}
              </h3>
            </div>
            {eligibilityNote && (
              <p className="mb-3 inline-flex items-center gap-1.5 text-xs text-muted">
                <Info className="h-3.5 w-3.5" aria-hidden="true" />
                {eligibilityNote}
              </p>
            )}
            <div id={`metric-${featured.key}`}>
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
              eligibility={featuredEligibility}
              limit={10}
            />
            </div>
          </div>

          {/* Six secondary leaderboard cards — 3 columns × 2 rows on desktop,
              2 columns on tablet, 1 column on mobile (≥12px gutters). Players
              view applies the same 10-game eligibility gate per category. */}
          <div>
            <div className="mb-3 flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-primary" aria-hidden="true" />
              <h3 className="text-display text-base font-bold text-foreground">
                {mode === "perGame" ? "Per Game" : "Totals"} Leaderboards —{" "}
                {entity === "players" ? "Players" : "Teams"}
              </h3>
            </div>
            {eligibilityNote && (
              <p className="mb-3 inline-flex items-center gap-1.5 text-xs text-muted">
                <Info className="h-3.5 w-3.5" aria-hidden="true" />
                {eligibilityNote}
              </p>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {categories.map((cat) => (
                <div key={cat.key} id={`metric-${cat.key}`}>
                <LeaderboardCardView
                  category={cat}
                  rows={leaderboardRows}
                  perGame={perGame}
                  indexes={indexes}
                  entity={entity}
                  eligibility={featuredEligibility}
                  metricNote={
                    entity === "players"
                      ? (featuredMetricNote(cat.key, perGame) ?? undefined)
                      : undefined
                  }
                />
                </div>
              ))}
            </div>
          </div>

          {/* Full stats table with search + pagination. Players with fewer
              than 10 games remain visible here and on their profiles. */}
          <div id="all-statistics">
            <div className="mb-3 flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-primary" aria-hidden="true" />
              <h3 className="text-display text-base font-bold text-foreground">
                {entity === "players" ? "All Player Stats" : "All Team Stats"}
              </h3>
            </div>

            <AllStatsSearch
              value={tableQuery}
              onChange={q => update({ q, page: null })}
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
                rows={tableTeams}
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
