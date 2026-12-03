import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import AdminLayout from "@/components/admin/AdminLayout";
import {
  fetchSeasonsForSchedule,
  fetchSeasonTeamsForSelect,
  fetchResultMatches,
  type AdminSeason,
  type SeasonTeamOption,
  type ResultMatch,
} from "@/lib/supabase/results";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Loader2, Search, Trophy, Trash2, MoreHorizontal } from "lucide-react";
import { ResultMatchCard } from "@/components/admin/ResultBits";
import { MatchResultDialog } from "@/components/admin/MatchResultDialog";
import MatchDeletionDialog, {
  MAX_SELECTION,
  type MatchDeletionTarget,
} from "@/components/admin/MatchDeletionDialog";
import { teamName } from "@/components/admin/resultShared";
import { getActiveProject } from "@/lib/supabase/config";
import {
  toggleMatchSelection,
  toggleSelectAll as toggleSelectAllHelper,
} from "@/lib/league/matchSelection";

const PHASES = ["all", "regular_season", "playoff"] as const;
const STATUSES = [
  "all",
  "scheduled",
  "in_progress",
  "completed",
  "cancelled",
  "forfeit",
] as const;
const PUB_STATES = ["all", "published", "draft"] as const;

export default function AdminResults() {
  const [params, setParams] = useSearchParams();
  const requestedSeason = params.get("season");
  const requestedMatch = params.get("matchId");
  const [seasons, setSeasons] = useState<AdminSeason[]>([]);
  const [seasonId, setSeasonId] = useState("");
  const [seasonTeamOptions, setSeasonTeamOptions] = useState<
    SeasonTeamOption[]
  >([]);
  const [matches, setMatches] = useState<ResultMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [phaseFilter, setPhaseFilter] = useState<string>("all");
  const [pubFilter, setPubFilter] = useState<string>("all");
  const [selectedMatch, setSelectedMatch] = useState<ResultMatch | null>(null);

  // Bulk selection state — restricted to one season, max 25.
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [singleDeleteTarget, setSingleDeleteTarget] =
    useState<MatchDeletionTarget | null>(null);

  const project = getActiveProject();

  useEffect(() => {
    (async () => {
      const { seasons, error } = await fetchSeasonsForSchedule();
      if (error) setError(error);
      setSeasons(seasons);
      if (seasons.length > 0) {
        const s8 = seasons.find((s) => s.season_number === 8) ?? seasons[0];
        setSeasonId(seasons.find((s) => s.id === requestedSeason)?.id ?? s8.id);
      }
    })();
  }, [requestedSeason]);

  const refresh = useCallback(async () => {
    if (!seasonId) return;
    setLoading(true);
    setError(null);
    const { options, error: oErr } = await fetchSeasonTeamsForSelect(seasonId);
    if (oErr) setError(oErr);
    setSeasonTeamOptions(options);
    const { matches, error: mErr } = await fetchResultMatches(seasonId);
    if (mErr) setError(mErr);
    setMatches(matches);
    setLoading(false);
  }, [seasonId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (loading || !requestedMatch || seasonId !== requestedSeason) return;
    const match = matches.find((m) => m.id === requestedMatch && m.season_id === seasonId);
    if (!match) return;
    setSelectedMatch(match);
    const next = new URLSearchParams(params);
    next.delete("matchId");
    setParams(next, { replace: true });
  }, [loading, matches, params, requestedMatch, requestedSeason, seasonId, setParams]);

  // Changing season clears all destructive state (selection, preview, etc.).
  useEffect(() => {
    setSelectedIds(new Set());
    setSingleDeleteTarget(null);
    setDeleteOpen(false);
  }, [seasonId, project]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return matches.filter((m) => {
      if (q) {
        const hay =
          `${m.match_code} ${teamName(m, "home")} ${teamName(m, "away")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (statusFilter !== "all" && m.status !== statusFilter) return false;
      if (phaseFilter !== "all" && m.phase !== phaseFilter) return false;
      if (pubFilter !== "all" && m.publication_state !== pubFilter)
        return false;
      return true;
    });
  }, [matches, query, statusFilter, phaseFilter, pubFilter]);

  const allVisibleSelected =
    filtered.length > 0 && filtered.every((m) => selectedIds.has(m.id));

  const toggleSelectAll = useCallback(() => {
    setSelectedIds((prev) =>
      toggleSelectAllHelper(
        prev,
        filtered.map((m) => m.id),
      ),
    );
  }, [filtered]);

  const toggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) => toggleMatchSelection(prev, id));
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedIds(new Set());
    setSingleDeleteTarget(null);
  }, []);

  // Build deletion targets from selected IDs (bulk) or a single match.
  const buildTarget = useCallback(
    (m: ResultMatch): MatchDeletionTarget => ({
      id: m.id,
      match_code: m.match_code,
      home_team_name: m.home_team?.name ?? null,
      away_team_name: m.away_team?.name ?? null,
    }),
    [],
  );

  const bulkTargets = useMemo<MatchDeletionTarget[]>(() => {
    const byId = new Map(matches.map((m) => [m.id, m]));
    return [...selectedIds]
      .map((id) => byId.get(id))
      .filter((m): m is ResultMatch => Boolean(m))
      .map(buildTarget);
  }, [selectedIds, matches, buildTarget]);

  const selectedSeason = seasons.find((s) => s.id === seasonId);
  const seasonName = selectedSeason?.name ?? "Selected Season";

  const openBulkDelete = useCallback(() => {
    if (bulkTargets.length === 0) return;
    setSingleDeleteTarget(null);
    setDeleteOpen(true);
  }, [bulkTargets.length]);

  const openSingleDelete = useCallback(
    (m: ResultMatch) => {
      setSingleDeleteTarget(buildTarget(m));
      setDeleteOpen(true);
    },
    [buildTarget],
  );

  const onDeleteSuccess = useCallback(() => {
    setDeleteOpen(false);
    setSingleDeleteTarget(null);
    clearSelection();
    refresh();
  }, [clearSelection, refresh]);

  const deletionTargets = singleDeleteTarget
    ? [singleDeleteTarget]
    : bulkTargets;

  const hasActiveFilters =
    query.trim() !== "" ||
    statusFilter !== "all" ||
    phaseFilter !== "all" ||
    pubFilter !== "all";

  const clearFilters = () => {
    setQuery("");
    setStatusFilter("all");
    setPhaseFilter("all");
    setPubFilter("all");
  };

  return (
    <AdminLayout title="Enter Match Result">
      {params.get("from") === "playoffs" && requestedSeason && (
        <Link className="text-sm font-semibold text-primary underline" to={`/admin/playoffs?season=${encodeURIComponent(requestedSeason)}`}>
          Back to playoff management
        </Link>
      )}
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-display text-2xl font-bold text-foreground">
              Match Results
            </h2>
            <p className="text-sm text-muted">
              Add games in order, preview the series score, then finalize the
              result. Game winners come from the displayed team score.
            </p>
          </div>
          {seasons.length > 0 && (
            <Select value={seasonId} onValueChange={setSeasonId}>
              <SelectTrigger
                className="w-full sm:w-56"
                aria-label="Select season"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {seasons.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {/* Filter toolbar */}
        <div className="rounded-lg border border-border bg-card-2 px-4 py-3">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative flex-1 lg:min-w-[200px]">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search code or team…"
                className="pl-8"
                aria-label="Search matches"
              />
            </div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger
                className="w-full lg:w-40"
                aria-label="Filter by status"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s === "all"
                      ? "All Statuses"
                      : s
                          .replace(/_/g, " ")
                          .replace(/\b\w/g, (c) => c.toUpperCase())}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={phaseFilter} onValueChange={setPhaseFilter}>
              <SelectTrigger
                className="w-full lg:w-44"
                aria-label="Filter by phase"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PHASES.map((p) => (
                  <SelectItem key={p} value={p}>
                    {p === "all"
                      ? "All Phases"
                      : p === "regular_season"
                        ? "Regular Season"
                        : "Playoff"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={pubFilter} onValueChange={setPubFilter}>
              <SelectTrigger
                className="w-full lg:w-40"
                aria-label="Filter by publication state"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PUB_STATES.map((p) => (
                  <SelectItem key={p} value={p}>
                    {p === "all"
                      ? "All States"
                      : p === "published"
                        ? "Published"
                        : "Draft"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {hasActiveFilters && (
              <Button
                variant="ghost"
                size="sm"
                onClick={clearFilters}
                className="touch-target"
              >
                Clear Filters
              </Button>
            )}
          </div>
        </div>

        {/* Bulk-selection action bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card-2 px-4 py-3">
          <div className="flex items-center gap-3">
            <Checkbox
              checked={allVisibleSelected}
              onCheckedChange={toggleSelectAll}
              aria-label="Select all visible matches"
            />
            <span className="text-sm text-muted">
              {selectedIds.size} selected (max {MAX_SELECTION})
            </span>
            {selectedIds.size > 0 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={clearSelection}
                className="touch-target"
              >
                Clear selection
              </Button>
            )}
          </div>
          <Button
            variant="destructive"
            onClick={openBulkDelete}
            disabled={selectedIds.size === 0}
            className="touch-target"
          >
            <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />
            Delete Selected Matches
          </Button>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-16 text-muted">
            <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading matches…
          </div>
        ) : filtered.length === 0 ? (
          <Card className="border-border bg-card-grad card-edge">
            <CardContent className="flex flex-col items-center justify-center py-12 text-center">
              <Trophy className="mb-2 h-8 w-8 text-muted" aria-hidden="true" />
              <p className="text-sm text-muted">
                {matches.length === 0
                  ? "No scheduled matches found. Create matches in Schedule Management first."
                  : "No matches match your filters."}
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {filtered.map((m) => {
              const isSelected = selectedIds.has(m.id);
              return (
                <div key={m.id} className="relative pt-9">
                  <div className="absolute left-2 top-2 z-10">
                    <Checkbox
                      checked={isSelected}
                      onCheckedChange={() => toggleSelect(m.id)}
                      aria-label={`Select match ${m.match_code}`}
                    />
                  </div>
                  <ResultMatchCard
                    match={m}
                    onSelect={() => setSelectedMatch(m)}
                  />
                  <button
                    type="button"
                    onClick={() => openSingleDelete(m)}
                    className="touch-target absolute right-2 top-2 z-10 flex h-8 w-8 items-center justify-center rounded-md border border-border bg-card-2 text-muted hover:border-destructive/40 hover:text-destructive focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label={`Delete match ${m.match_code}`}
                    title="Delete this match"
                  >
                    <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {selectedMatch && (
        <MatchResultDialog
          match={selectedMatch}
          seasonTeamOptions={seasonTeamOptions}
          onClose={() => setSelectedMatch(null)}
          onRefresh={refresh}
        />
      )}

      {deleteOpen && deletionTargets.length > 0 && (
        <MatchDeletionDialog
          open={deleteOpen}
          seasonId={seasonId}
          seasonName={seasonName}
          targets={deletionTargets}
          onClose={() => {
            setDeleteOpen(false);
            setSingleDeleteTarget(null);
          }}
          onSuccess={onDeleteSuccess}
        />
      )}
    </AdminLayout>
  );
}
