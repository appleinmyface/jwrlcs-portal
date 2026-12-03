import { usePageFilters } from "@/hooks/usePageFilters";
/**
 * Players — public players directory using the normalized Supabase snapshot.
 *
 * Compact toolbar (search, status, platform, team, sort, Per Game/Totals,
 * Cards/Table switch) with a result count + Clear Filters. Secondary filters
 * collapse into an accessible Filters sheet on mobile. Card view is the
 * default; a compact table view reuses the same filtered data and calculations.
 *
 * Archetypes are season-wide; the listing search/team filter must NOT change
 * the comparison population, so the badge stays stable regardless of the
 * filtered subset. Statistics filters never alter award rankings.
 */
import { useMemo } from "react";
import { usePublicSnapshot } from "@/lib/usePublicSnapshot";
import {
  computePlayerLeaderboard,
  computePlayerSeasonView,
  playerLastFive,
  teamNameForSeasonTeam,
} from "@/lib/league/publicStats";
import {
  DEFAULT_PLAYER_STATUS,
  PLAYER_STATUS_OPTIONS,
  matchesPlayerStatus,
  resolvePlayerRosterStatus,
} from "@/lib/league/playerStatusFilter";
import { StatModeToggle } from "@/components/public/StatModeToggle";
import { SegmentedToggle } from "@/components/common/SegmentedToggle";
import {
  fmtDemo,
  fmtDemoAvg,
  fmtMmr,
  type StatDisplayMode,
} from "@/lib/league/statDisplay";
import { fmtNum, fmtPct } from "@/lib/league/publicStatsHelpers";
import PageHeader from "@/components/common/PageHeader";
import EmptyState from "@/components/common/EmptyState";
import LoadingSkeleton from "@/components/common/LoadingSkeleton";
import ErrorState from "@/components/common/ErrorState";
import { PlayerCard } from "@/components/public/PlayerCard";
import { DemolitionStatsSection } from "@/components/public/DemolitionStats";
import { OverallBadge } from "@/components/public/OverallBadge";
import { useArchetypes } from "@/lib/league/useArchetypes";
import { useOverallRatings } from "@/lib/league/useOverallRatings";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  Search,
  X,
  SlidersHorizontal,
  ArrowUpDown,
  LayoutGrid,
  Table as TableIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Link } from "react-router-dom";
import type { PlayerLeaderRow } from "@/lib/league/matchAndDisplay";
import type { SnapshotIndexes } from "@/lib/supabase/publicSnapshotTypes";

type SortKey =
  | "name"
  | "mmr"
  | "overall"
  | "score"
  | "goals"
  | "assists"
  | "saves"
  | "shots"
  | "pct";
type ViewMode = "cards" | "table";

export default function Players() {
  const { snapshot, indexes, isLoading, isError, error, usingCsv } =
    usePublicSnapshot();
  const { params, choice, update } = usePageFilters();
  const mode = choice<StatDisplayMode>("mode", ["perGame", "totals"], "perGame");
  const view = choice<ViewMode>("view", ["cards", "table"], "cards");
  const query = params.get("q") ?? "";
  const sort = choice<SortKey>("sort", ["overall", "name", "mmr", "score", "goals", "assists", "saves", "shots", "pct"], "overall");
  const status = choice("status", PLAYER_STATUS_OPTIONS.map(option => option.value), DEFAULT_PLAYER_STATUS);

  const leaders = useMemo(
    () =>
      snapshot && indexes ? computePlayerLeaderboard(snapshot, indexes) : [],
    [snapshot, indexes],
  );

  const { getPlayerArchetype } = useArchetypes(snapshot, indexes);
  const { getOverall } = useOverallRatings(snapshot, indexes);

  const platforms = useMemo(
    () =>
      Array.from(
        new Set(leaders.map((p) => p.platform).filter(Boolean)),
      ).sort() as string[],
    [leaders],
  );

  const teams = useMemo(() => {
    const seen = new Map<string, string>();
    for (const p of leaders) {
      if (p.teamId) {
        const name = teamNameForSeasonTeam(p.teamId, indexes);
        if (name && name !== "—" && name !== "TBD") seen.set(p.teamId, name);
      }
    }
    return Array.from(seen, ([id, name]) => ({ id, name })).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
  }, [leaders, indexes]);

  const platform = platforms.find(p => p === params.get("platform")) ?? "all";
  const team = teams.find(t => t.id === params.get("team"))?.id ?? "all";

  const mmrByPlayer = useMemo(() => {
    const map = new Map<string, number | null>();
    if (snapshot) {
      for (const p of snapshot.players) {
        map.set(p.id, p.official_jwrl_rating);
      }
    }
    return map;
  }, [snapshot]);

  const statusByPlayer = useMemo(() => {
    const map = new Map<string, ReturnType<typeof resolvePlayerRosterStatus>>();
    if (snapshot && indexes) {
      const seasonId = snapshot.selectedSeasonId;
      for (const p of leaders) {
        map.set(
          p.playerId,
          resolvePlayerRosterStatus(p.playerId, indexes, seasonId),
        );
      }
    }
    return map;
  }, [leaders, snapshot, indexes]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = leaders.filter((p) => {
      if (q) {
        const matches =
          p.displayName.toLowerCase().includes(q) ||
          (p.gamerTag ?? "").toLowerCase().includes(q);
        if (!matches) return false;
      }
      if (platform !== "all" && p.platform !== platform) return false;
      if (team !== "all" && p.teamId !== team) return false;
      if (status !== "all") {
        const rs = statusByPlayer.get(p.playerId);
        if (!rs || !matchesPlayerStatus(rs, status)) return false;
      }
      return true;
    });

    list = [...list].sort((a, b) => {
      switch (sort) {
        case "name":
          return a.displayName.localeCompare(b.displayName);
        case "overall": {
          // Sort by the unrounded composite; unrated players sort last.
          const ao = getOverall(a.playerId);
          const bo = getOverall(b.playerId);
          const av = ao && ao.status !== "unrated" ? ao.composite : -Infinity;
          const bv = bo && bo.status !== "unrated" ? bo.composite : -Infinity;
          if (bv !== av) return bv - av;
          return a.displayName.localeCompare(b.displayName);
        }
        case "mmr": {
          const am = mmrByPlayer.get(a.playerId) ?? -Infinity;
          const bm = mmrByPlayer.get(b.playerId) ?? -Infinity;
          if (bm !== am) return bm - am;
          return a.displayName.localeCompare(b.displayName);
        }
        case "score":
          return mode === "perGame"
            ? b.avgScore - a.avgScore
            : b.totalScore - a.totalScore;
        case "goals":
          return mode === "perGame"
            ? b.avgGoals - a.avgGoals
            : b.goals - a.goals;
        case "assists":
          return mode === "perGame"
            ? b.avgAssists - a.avgAssists
            : b.assists - a.assists;
        case "saves":
          return mode === "perGame"
            ? b.avgSaves - a.avgSaves
            : b.saves - a.saves;
        case "shots":
          return mode === "perGame"
            ? b.avgShots - a.avgShots
            : b.shots - a.shots;
        case "pct":
          return b.shootingPercentage - a.shootingPercentage;
        default:
          return 0;
      }
    });
    return list;
  }, [
    leaders,
    query,
    sort,
    platform,
    team,
    status,
    statusByPlayer,
    mmrByPlayer,
    mode,
    getOverall,
  ]);

  const hasFilters =
    !!query ||
    platform !== "all" ||
    team !== "all" ||
    status !== DEFAULT_PLAYER_STATUS;
  const activeFilterCount =
    (platform !== "all" ? 1 : 0) +
    (team !== "all" ? 1 : 0) +
    (status !== DEFAULT_PLAYER_STATUS ? 1 : 0) +
    (query ? 1 : 0);
  const clearFilters = () => update({ q: null, platform: null, team: null, status: null });

  if (usingCsv)
    return (
      <EmptyState
        title="Players"
        message="Live data will appear once the database is connected."
      />
    );
  if (isLoading) return <LoadingSkeleton rows={8} />;
  if (isError)
    return <ErrorState message={error ?? "Unable to load player data."} />;
  if (!snapshot || !indexes)
    return <EmptyState title="No players available." />;

  const sortSelect = (
    <Select value={sort} onValueChange={sort => update({ sort })}>
      <SelectTrigger className="h-9 w-full sm:w-44" aria-label="Sort players">
        <ArrowUpDown className="mr-1 h-3.5 w-3.5 text-muted" />
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="overall">Overall (High–Low)</SelectItem>
        <SelectItem value="mmr">MMR (High–Low)</SelectItem>
        <SelectItem value="name">Name (A–Z)</SelectItem>
        <SelectItem value="score">
          {mode === "perGame" ? "Score / Game" : "Total Score"}
        </SelectItem>
        <SelectItem value="goals">
          {mode === "perGame" ? "Goals / Game" : "Goals"}
        </SelectItem>
        <SelectItem value="assists">
          {mode === "perGame" ? "Assists / Game" : "Assists"}
        </SelectItem>
        <SelectItem value="saves">
          {mode === "perGame" ? "Saves / Game" : "Saves"}
        </SelectItem>
        <SelectItem value="shots">
          {mode === "perGame" ? "Shots / Game" : "Shots"}
        </SelectItem>
        <SelectItem value="pct">Shooting %</SelectItem>
      </SelectContent>
    </Select>
  );

  const statusSelect = (
    <Select value={status} onValueChange={status => update({ status })}>
      <SelectTrigger
        className="h-9 w-full sm:w-[180px]"
        aria-label="Filter by player status"
      >
        <SelectValue placeholder="All Players" />
      </SelectTrigger>
      <SelectContent>
        {PLAYER_STATUS_OPTIONS.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  const platformSelect = (
    <Select value={platform} onValueChange={platform => update({ platform })}>
      <SelectTrigger
        className="h-9 w-full sm:w-36"
        aria-label="Filter by platform"
      >
        <SelectValue placeholder="Platform" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">All Platforms</SelectItem>
        {platforms.map((p) => (
          <SelectItem key={p} value={p}>
            {p}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  const teamSelect = (
    <Select value={team} onValueChange={team => update({ team })}>
      <SelectTrigger className="h-9 w-full sm:w-44" aria-label="Filter by team">
        <SelectValue placeholder="All Teams" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">All Teams</SelectItem>
        {teams.map((t) => (
          <SelectItem key={t.id} value={t.id}>
            {t.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  return (
    <div>
      <PageHeader
        title="Players"
        description={`${filtered.length} of ${leaders.length} players`}
        actions={
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
            <StatModeToggle value={mode} onChange={mode => update({ mode })} />
            <SegmentedToggle
              value={view}
              onChange={view => update({ view })}
              label="View"
              options={[
                { value: "cards", label: "Cards" },
                { value: "table", label: "Table" },
              ]}
            />
          </div>
        }
      />

      {/* Compact toolbar */}
      <div className="directory-toolbar mb-5 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="relative w-full sm:max-w-xs sm:flex-1">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
            aria-hidden="true"
          />
          <Input
            value={query}
            onChange={e => update({ q: e.target.value })}
            placeholder="Search name or gamer tag…"
            className="h-9 w-full pl-8"
            aria-label="Search players by name or gamer tag"
          />
        </div>

        {/* Desktop secondary filters inline */}
        <div className="hidden flex-wrap items-center gap-2 lg:flex">
          {statusSelect}
          {platformSelect}
          {teamSelect}
          {sortSelect}
        </div>

        {/* Tablet: sort + a Filters sheet trigger */}
        <div className="flex flex-wrap items-center gap-2 lg:hidden">
          {sortSelect}
          <Sheet>
            <SheetTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className="h-9 gap-1.5"
                aria-label="Open filters"
              >
                <SlidersHorizontal className="h-4 w-4" />
                Filters
                {activeFilterCount > 0 && (
                  <span className="ml-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
                    {activeFilterCount}
                  </span>
                )}
              </Button>
            </SheetTrigger>
            <SheetContent side="right" className="w-full max-w-xs">
              <SheetHeader>
                <SheetTitle>Filters</SheetTitle>
              </SheetHeader>
              <div className="mt-4 space-y-4">
                <FilterField label="Player Status">{statusSelect}</FilterField>
                <FilterField label="Platform">{platformSelect}</FilterField>
                <FilterField label="Team">{teamSelect}</FilterField>
                {hasFilters && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={clearFilters}
                    className="h-9 w-full"
                  >
                    <X className="h-3.5 w-3.5" /> Clear filters
                  </Button>
                )}
              </div>
            </SheetContent>
          </Sheet>
        </div>

        {hasFilters && (
          <Button
            variant="ghost"
            size="sm"
            onClick={clearFilters}
            className="hidden h-9 shrink-0 lg:inline-flex"
          >
            <X className="h-3.5 w-3.5" /> Clear
          </Button>
        )}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No players found"
          message="Try adjusting your search or filters."
        />
      ) : view === "cards" ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((p) => {
            const lastFive = playerLastFive(
              computePlayerSeasonView(p.playerId, snapshot, indexes),
            );
            const mmr = mmrByPlayer.get(p.playerId) ?? null;
            return (
              <PlayerCard
                key={p.playerId}
                player={p}
                indexes={indexes}
                lastFive={lastFive}
                mode={mode}
                mmr={mmr}
                archetype={getPlayerArchetype(p.playerId)}
                overall={getOverall(p.playerId)}
              />
            );
          })}
        </div>
      ) : (
        <PlayersTable
          rows={filtered}
          mode={mode}
          sort={sort}
          onSort={sort => update({ sort })}
          indexes={indexes}
          mmrByPlayer={mmrByPlayer}
          getOverall={getOverall}
        />
      )}

      <div className="mt-8">
        <DemolitionStatsSection snapshot={snapshot} indexes={indexes} />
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
    <div className="space-y-1.5">
      <label className="text-[11px] font-medium uppercase tracking-wide text-muted">
        {label}
      </label>
      {children}
    </div>
  );
}

/* ── Compact table view (same filtered data + calculations) ── */

function PlayersTable({
  rows,
  mode,
  sort,
  onSort,
  indexes,
  mmrByPlayer,
  getOverall,
}: {
  rows: PlayerLeaderRow[];
  mode: StatDisplayMode;
  sort: SortKey;
  onSort: (k: SortKey) => void;
  indexes: SnapshotIndexes;
  mmrByPlayer: Map<string, number | null>;
  getOverall: (
    playerId: string,
  ) => import("@/lib/league/overallRatingConfig").OverallRating | null;
}) {
  const gp = (p: PlayerLeaderRow) => p.gamesPlayed;
  const goals =
    mode === "perGame"
      ? (p: PlayerLeaderRow) => (gp(p) > 0 ? p.goals / gp(p) : 0)
      : (p: PlayerLeaderRow) => p.goals;
  const assists =
    mode === "perGame"
      ? (p: PlayerLeaderRow) => (gp(p) > 0 ? p.assists / gp(p) : 0)
      : (p: PlayerLeaderRow) => p.assists;
  const saves =
    mode === "perGame"
      ? (p: PlayerLeaderRow) => (gp(p) > 0 ? p.saves / gp(p) : 0)
      : (p: PlayerLeaderRow) => p.saves;
  const demos =
    mode === "perGame"
      ? (p: PlayerLeaderRow) => p.avgDemosInflicted ?? null
      : (p: PlayerLeaderRow) => p.demolitionsInflicted;

  const SortHeader = ({
    k,
    label,
    align = "right",
  }: {
    k: SortKey;
    label: string;
    align?: "left" | "right" | "center";
  }) => (
    <th
      scope="col"
      className={
        align === "left"
          ? "px-3 py-2.5 font-semibold"
          : align === "center"
            ? "px-3 py-2.5 text-center font-semibold"
            : "px-3 py-2.5 text-right font-semibold"
      }
    >
      <button
        type="button"
        onClick={() => onSort(k)}
        className="inline-flex items-center gap-1 hover:text-foreground"
      >
        {label}
        {sort === k && <ArrowUpDown className="h-3 w-3" />}
      </button>
    </th>
  );

  return (
    <div className="scroll-x overflow-x-auto rounded-lg border border-border bg-card-grad">
      <table className="w-full min-w-[760px] text-sm">
        <thead className="bg-card-2 text-left text-xs uppercase tracking-wide text-muted">
          <tr>
            <th scope="col" className="px-3 py-2.5 font-semibold">
              Player
            </th>
            <th scope="col" className="px-3 py-2.5 font-semibold">
              Team
            </th>
            <SortHeader k="mmr" label="JWRL" align="right" />
            <SortHeader k="overall" label="OVR" align="right" />
            <SortHeader k="score" label="GP" align="center" />
            <SortHeader
              k="goals"
              label={mode === "perGame" ? "G/G" : "Goals"}
            />
            <SortHeader
              k="assists"
              label={mode === "perGame" ? "A/G" : "Assists"}
            />
            <SortHeader
              k="saves"
              label={mode === "perGame" ? "Sv/G" : "Saves"}
            />
            <SortHeader
              k="shots"
              label={mode === "perGame" ? "Demos/G" : "Demos"}
            />
          </tr>
        </thead>
        <tbody className="divide-y divide-border/50">
          {rows.map((p) => {
            const teamName = teamNameForSeasonTeam(p.teamId, indexes);
            const mmr = mmrByPlayer.get(p.playerId) ?? null;
            return (
              <tr key={p.playerId} className="hover:bg-muted/20">
                <td className="px-3 py-2">
                  <Link
                    to={`/players/${p.slug ?? p.playerId}`}
                    className="font-medium text-foreground hover:text-primary"
                  >
                    {p.displayName}
                  </Link>
                </td>
                <td className="px-3 py-2 text-secondary">
                  <span className="truncate">{teamName}</span>
                </td>
                <td className="px-3 py-2 text-right tnum text-cyan-bright">
                  {fmtMmr(mmr)}
                </td>
                <td className="px-3 py-2 text-right">
                  <OverallBadge rating={getOverall(p.playerId)} />
                </td>
                <td className="px-3 py-2 text-center tnum text-secondary">
                  {p.gamesPlayed}
                </td>
                <td className="px-3 py-2 text-right tnum text-secondary">
                  {mode === "perGame" ? fmtNum(goals(p), 2) : fmtNum(goals(p))}
                </td>
                <td className="px-3 py-2 text-right tnum text-secondary">
                  {mode === "perGame"
                    ? fmtNum(assists(p), 2)
                    : fmtNum(assists(p))}
                </td>
                <td className="px-3 py-2 text-right tnum text-secondary">
                  {mode === "perGame" ? fmtNum(saves(p), 2) : fmtNum(saves(p))}
                </td>
                <td className="px-3 py-2 text-right tnum text-secondary">
                  {mode === "perGame"
                    ? fmtDemoAvg(demos(p))
                    : fmtDemo(demos(p))}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
