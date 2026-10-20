/**
 * Players — public players directory using the normalized Supabase snapshot.
 *
 * Every published player receives a responsive PlayerCard. Defaults to Per
 * Game stats with a page-level Per Game / Totals toggle. Supports sorting by
 * Name, MMR, Score, Goals, Assists, Saves, Shots, or Shooting %.
 */
import { useMemo, useState } from "react";
import { usePublicSnapshot } from "@/lib/usePublicSnapshot";
import {
  computePlayerLeaderboard,
  computePlayerSeasonView,
  playerLastFive,
} from "@/lib/league/publicStats";
import {
  DEFAULT_PLAYER_STATUS,
  PLAYER_STATUS_OPTIONS,
  matchesPlayerStatus,
  resolvePlayerRosterStatus,
  type PlayerStatus,
} from "@/lib/league/playerStatusFilter";
import { StatModeToggle } from "@/components/public/StatModeToggle";
import type { StatDisplayMode } from "@/lib/league/statDisplay";
import PageHeader from "@/components/common/PageHeader";
import EmptyState from "@/components/common/EmptyState";
import LoadingSkeleton from "@/components/common/LoadingSkeleton";
import ErrorState from "@/components/common/ErrorState";
import { PlayerCard } from "@/components/public/PlayerCard";
import { DemolitionStatsSection } from "@/components/public/DemolitionStats";
import { useArchetypes } from "@/lib/league/useArchetypes";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";

type SortKey =
  "name" | "mmr" | "score" | "goals" | "assists" | "saves" | "shots" | "pct";

export default function Players() {
  const { snapshot, indexes, isLoading, isError, error, usingCsv } =
    usePublicSnapshot();
  const [mode, setMode] = useState<StatDisplayMode>("perGame");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("mmr");
  const [platform, setPlatform] = useState("all");
  const [status, setStatus] = useState<PlayerStatus>(DEFAULT_PLAYER_STATUS);

  const leaders = useMemo(
    () =>
      snapshot && indexes ? computePlayerLeaderboard(snapshot, indexes) : [],
    [snapshot, indexes],
  );

  // Archetypes are season-wide; the listing search/team filter must NOT change
  // the comparison population. Distributions are built from the full eligible
  // set, so the badge stays stable regardless of the filtered subset below.
  const { getPlayerArchetype } = useArchetypes(snapshot, indexes);

  const platforms = useMemo(
    () =>
      Array.from(
        new Set(leaders.map((p) => p.platform).filter(Boolean)),
      ).sort() as string[],
    [leaders],
  );

  const mmrByPlayer = useMemo(() => {
    const map = new Map<string, number | null>();
    if (snapshot) {
      for (const p of snapshot.players) {
        map.set(p.id, p.official_jwrl_rating);
      }
    }
    return map;
  }, [snapshot]);

  // Resolve each player's roster status for the selected season once (one
  // batched pass over the leaderboard). Historical memberships and other
  // seasons never misclassify a player — resolvePlayerRosterStatus scopes to
  // the snapshot's selectedSeasonId.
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
    status,
    statusByPlayer,
    mmrByPlayer,
    mode,
  ]);

  const hasFilters =
    !!query || platform !== "all" || status !== DEFAULT_PLAYER_STATUS;
  const clearFilters = () => {
    setQuery("");
    setPlatform("all");
    setStatus(DEFAULT_PLAYER_STATUS);
  };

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

  return (
    <div>
      <PageHeader
        title="Players"
        description={`${filtered.length} player${filtered.length === 1 ? "" : "s"} visible`}
        actions={
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
            <StatModeToggle value={mode} onChange={setMode} />
            <div className="relative w-full sm:w-56">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search name or gamer tag…"
                className="w-full pl-8"
                aria-label="Search players by name or gamer tag"
              />
            </div>
            <Select value={sort} onValueChange={(v) => setSort(v as SortKey)}>
              <SelectTrigger
                className="w-full sm:w-48"
                aria-label="Sort players"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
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
          </div>
        }
      />

      <div className="mb-5 rounded-lg border border-border bg-card-2 px-4 py-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="section-label">Filters</span>
          {hasFilters && (
            <Button
              variant="ghost"
              size="sm"
              onClick={clearFilters}
              className="h-8 text-xs"
            >
              <X className="h-3.5 w-3.5" /> Clear
            </Button>
          )}
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-end">
          <FilterField label="Platform">
            <Select value={platform} onValueChange={setPlatform}>
              <SelectTrigger
                className="h-9 w-full sm:w-40"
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
          </FilterField>
          <FilterField label="Player Status">
            <Select
              value={status}
              onValueChange={(v) => setStatus(v as PlayerStatus)}
            >
              <SelectTrigger
                className="h-9 w-full sm:w-[200px]"
                aria-label="Filter by player status"
              >
                <SelectValue placeholder="All Players" />
              </SelectTrigger>
              <SelectContent>
                {PLAYER_STATUS_OPTIONS.map((o) => (
                  <SelectItem
                    key={o.value}
                    value={o.value}
                    className="data-[highlighted]:bg-primary/15 data-[state=checked]:text-cyan-bright"
                  >
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterField>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No players found"
          message="Try adjusting your search or filters."
        />
      ) : (
        <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((p) => {
            const view = computePlayerSeasonView(p.playerId, snapshot, indexes);
            const lastFive = playerLastFive(view);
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
              />
            );
          })}
        </div>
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
    <div className="space-y-1">
      <label className="text-[11px] font-medium uppercase tracking-wide text-muted">
        {label}
      </label>
      {children}
    </div>
  );
}
