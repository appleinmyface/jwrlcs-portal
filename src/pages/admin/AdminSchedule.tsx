import { useCallback, useEffect, useMemo, useState } from "react";
import AdminLayout from "@/components/admin/AdminLayout";
import {
  fetchSeasonsForSchedule,
  fetchSeasonTeamsForSelect,
  fetchMatches,
  MATCH_PHASES,
  SCHEDULE_STATUSES,
  type AdminMatch,
  type AdminSeason,
  type MatchPhase,
  type ScheduleStatus,
  type SeasonTeamOption,
} from "@/lib/supabase/schedule";
import type { PublicationState } from "@/lib/supabase/teams";
import {
  bulkSetGroupMatchPublication,
  countGroupMatches,
} from "@/lib/supabase/scheduleGeneratorOps";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Loader2,
  Plus,
  Search,
  CalendarDays,
  CalendarClock,
  Sparkles,
  EyeOff,
  Eye,
  Info,
} from "lucide-react";
import { MatchFormDialog } from "@/components/admin/MatchForm";
import { ScheduleGeneratorDialog } from "@/components/admin/ScheduleGeneratorDialog";
import {
  MatchRow,
  MatchCard,
  MatchConfirmDialog,
  BulkConfirmDialog,
  type ConfirmState,
} from "@/components/admin/ScheduleBits";
import MatchDeletionDialog, {
  type MatchDeletionTarget,
} from "@/components/admin/MatchDeletionDialog";
import { getActiveProject } from "@/lib/supabase/config";

type PubFilter = "all" | PublicationState;
type BulkKind = "publish-all" | "unpublish-all";

export default function AdminSchedule() {
  const [seasons, setSeasons] = useState<AdminSeason[]>([]);
  const [seasonId, setSeasonId] = useState("");
  const [seasonTeamOptions, setSeasonTeamOptions] = useState<
    SeasonTeamOption[]
  >([]);
  const [matches, setMatches] = useState<AdminMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [phaseFilter, setPhaseFilter] = useState<MatchPhase | "all">("all");
  const [groupFilter, setGroupFilter] = useState<string>("all");
  const [weekFilter, setWeekFilter] = useState<string>("all");
  const [awaitingOnly, setAwaitingOnly] = useState(false);
  const [statusFilter, setStatusFilter] = useState<ScheduleStatus | "all">(
    "all",
  );
  const [pubFilter, setPubFilter] = useState<PubFilter>("all");

  const [formOpen, setFormOpen] = useState(false);
  const [genOpen, setGenOpen] = useState(false);
  const [editing, setEditing] = useState<AdminMatch | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [bulkConfirm, setBulkConfirm] = useState<BulkKind | null>(null);
  const [groupMatchCount, setGroupMatchCount] = useState<number>(0);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkMsg, setBulkMsg] = useState<string | null>(null);

  // Shared safe deletion dialog (preview_match_deletion + delete_matches_cascade).
  const [deleteTarget, setDeleteTarget] = useState<MatchDeletionTarget | null>(
    null,
  );
  const [deleteOpen, setDeleteOpen] = useState(false);
  const project = getActiveProject();

  useEffect(() => {
    (async () => {
      const { seasons, error } = await fetchSeasonsForSchedule();
      if (error) setError(error);
      setSeasons(seasons);
      if (seasons.length > 0) {
        const s8 = seasons.find((s) => s.season_number === 8) ?? seasons[0];
        setSeasonId(s8.id);
      }
    })();
  }, []);

  const refresh = useCallback(async () => {
    if (!seasonId) return;
    setLoading(true);
    setError(null);
    const { options, error: oErr } = await fetchSeasonTeamsForSelect(seasonId);
    if (oErr) setError(oErr);
    setSeasonTeamOptions(options);
    const { matches, error: mErr } = await fetchMatches(seasonId);
    if (mErr) setError(mErr);
    setMatches(matches);
    const { count } = await countGroupMatches(seasonId);
    setGroupMatchCount(count);
    setLoading(false);
  }, [seasonId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Changing season or project clears all destructive deletion state.
  useEffect(() => {
    setDeleteOpen(false);
    setDeleteTarget(null);
  }, [seasonId, project]);

  // Distinct group codes from season-team assignments.
  const groupCodes = useMemo(() => {
    const set = new Set<string>();
    for (const st of seasonTeamOptions) {
      if (st.group_code && st.group_code.trim())
        set.add(st.group_code.trim().toUpperCase());
    }
    return [...set].sort();
  }, [seasonTeamOptions]);

  // Distinct competition weeks (round_number values) present in matches.
  const weekNumbers = useMemo(() => {
    const set = new Set<number>();
    for (const m of matches) {
      if (m.round_number != null) set.add(Math.floor(m.round_number));
    }
    return [...set].sort((a, b) => a - b);
  }, [matches]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return matches.filter((m) => {
      if (q) {
        const hay =
          `${m.match_code} ${m.home_team?.team?.name ?? ""} ${m.away_team?.team?.name ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (phaseFilter !== "all" && m.phase !== phaseFilter) return false;
      if (groupFilter !== "all") {
        const gc = m.group_code?.trim().toUpperCase() ?? "";
        if (gc !== groupFilter) return false;
      }
      if (weekFilter !== "all") {
        const wk =
          m.round_number != null ? String(Math.floor(m.round_number)) : "none";
        if (wk !== weekFilter) return false;
      }
      if (awaitingOnly) {
        const st = (m.status ?? "").toLowerCase();
        const isAwaiting =
          st !== "completed" &&
          st !== "cancelled" &&
          st !== "canceled" &&
          !m.scheduled_at;
        if (!isAwaiting) return false;
      }
      if (statusFilter !== "all" && m.status !== statusFilter) return false;
      if (pubFilter !== "all" && m.publication_state !== pubFilter)
        return false;
      return true;
    });
  }, [
    matches,
    query,
    phaseFilter,
    groupFilter,
    weekFilter,
    awaitingOnly,
    statusFilter,
    pubFilter,
  ]);

  const runBulk = async (kind: BulkKind) => {
    setBulkBusy(true);
    setBulkMsg(null);
    const state = kind === "publish-all" ? "published" : "unpublished";
    const { affected, error } = await bulkSetGroupMatchPublication(
      seasonId,
      state,
    );
    setBulkBusy(false);
    setBulkConfirm(null);
    if (error) {
      setBulkMsg(error);
      return;
    }
    setBulkMsg(
      `${state === "published" ? "Published" : "Unpublished"} ${affected} group match(es).`,
    );
    refresh();
  };

  return (
    <AdminLayout title="Schedule">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-display text-2xl font-bold text-foreground">
              Schedule Management
            </h2>
            <p className="text-sm text-muted">
              Database matches. Team selectors use only teams assigned to the
              selected season.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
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
            {seasonId && (
              <>
                <Button
                  variant="outline"
                  onClick={() => setGenOpen(true)}
                  disabled={seasonTeamOptions.length === 0}
                >
                  <Sparkles className="h-4 w-4" /> Generate Group Schedule
                </Button>
                <Button
                  onClick={() => {
                    setEditing(null);
                    setFormOpen(true);
                  }}
                  disabled={seasonTeamOptions.length < 2}
                >
                  <Plus className="h-4 w-4" /> Create Match
                </Button>
              </>
            )}
          </div>
        </div>

        {/* Week 6 makeup/buffer info */}
        <Alert className="border-primary/30 bg-primary/5 text-foreground">
          <Info className="h-4 w-4 text-primary" aria-hidden="true" />
          <AlertDescription>
            <span className="font-semibold">Week 6</span> is a makeup/buffer
            week — no regular-season matches are generated for it. Five
            competitive rounds (Weeks 1–5) are generated automatically.
          </AlertDescription>
        </Alert>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {bulkMsg && (
          <Alert className="border-success/30 bg-success/10 text-success">
            <AlertDescription>{bulkMsg}</AlertDescription>
          </Alert>
        )}

        {/* Bulk publication controls */}
        {groupMatchCount > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card-2 px-4 py-3">
            <span className="text-sm text-muted">
              {groupMatchCount} group match(es):
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={bulkBusy}
              onClick={() => setBulkConfirm("publish-all")}
            >
              <Eye className="h-4 w-4" /> Publish All Group Matches
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={bulkBusy}
              onClick={() => setBulkConfirm("unpublish-all")}
            >
              <EyeOff className="h-4 w-4" /> Unpublish All Group Matches
            </Button>
          </div>
        )}

        <div className="rounded-lg border border-border bg-card-2 px-4 py-3">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:flex-wrap">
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
            <Select
              value={phaseFilter}
              onValueChange={(v) => setPhaseFilter(v as MatchPhase | "all")}
            >
              <SelectTrigger
                className="w-full lg:w-40"
                aria-label="Filter by phase"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Phases</SelectItem>
                {MATCH_PHASES.map((p) => (
                  <SelectItem key={p} value={p} className="capitalize">
                    {p.replace("_", " ")}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={groupFilter} onValueChange={setGroupFilter}>
              <SelectTrigger
                className="w-full lg:w-36"
                aria-label="Filter by group"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Groups</SelectItem>
                {groupCodes.map((g) => (
                  <SelectItem key={g} value={g}>
                    Group {g}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={weekFilter} onValueChange={setWeekFilter}>
              <SelectTrigger
                className="w-full lg:w-36"
                aria-label="Filter by competition week"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Weeks</SelectItem>
                {weekNumbers.map((w) => (
                  <SelectItem key={w} value={String(w)}>
                    Week {w}
                  </SelectItem>
                ))}
                <SelectItem value="none">No week</SelectItem>
              </SelectContent>
            </Select>
            <button
              type="button"
              onClick={() => setAwaitingOnly((v) => !v)}
              aria-pressed={awaitingOnly}
              className={`touch-target inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                awaitingOnly
                  ? "border-warning/40 bg-warning/15 text-warning"
                  : "border-border bg-card-2 text-muted hover:text-foreground"
              }`}
            >
              <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
              Awaiting time
            </button>
            <Select
              value={statusFilter}
              onValueChange={(v) =>
                setStatusFilter(v as ScheduleStatus | "all")
              }
            >
              <SelectTrigger
                className="w-full lg:w-40"
                aria-label="Filter by status"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                {SCHEDULE_STATUSES.map((s) => (
                  <SelectItem key={s} value={s} className="capitalize">
                    {s.replace("_", " ")}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={pubFilter}
              onValueChange={(v) => setPubFilter(v as PubFilter)}
            >
              <SelectTrigger
                className="w-full lg:w-40"
                aria-label="Filter by publication"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Publication</SelectItem>
                <SelectItem value="draft">Draft</SelectItem>
                <SelectItem value="published">Published</SelectItem>
                <SelectItem value="unpublished">Unpublished</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-16 text-muted">
            <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading matches…
          </div>
        ) : filtered.length === 0 ? (
          <Card className="border-border bg-card-grad card-edge">
            <CardContent className="flex flex-col items-center justify-center py-12 text-center">
              <CalendarDays
                className="mb-2 h-8 w-8 text-muted"
                aria-hidden="true"
              />
              <p className="text-sm text-muted">
                {matches.length === 0
                  ? "No matches have been scheduled yet. Create Season 8 team assignments before building the schedule."
                  : "No matches match your filters."}
              </p>
            </CardContent>
          </Card>
        ) : (
          <>
            <div className="hidden overflow-x-auto rounded-lg border border-border bg-card-grad card-edge md:block">
              <table className="w-full min-w-[920px] border-collapse text-sm">
                <caption className="sr-only">Schedule management</caption>
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wide text-muted">
                    <th scope="col" className="px-3 py-3 font-semibold">
                      Code
                    </th>
                    <th scope="col" className="px-3 py-3 font-semibold">
                      Week
                    </th>
                    <th scope="col" className="px-3 py-3 font-semibold">
                      Group
                    </th>
                    <th scope="col" className="px-3 py-3 font-semibold">
                      Phase
                    </th>
                    <th scope="col" className="px-3 py-3 font-semibold">
                      Matchup
                    </th>
                    <th scope="col" className="px-3 py-3 font-semibold">
                      Best Of
                    </th>
                    <th scope="col" className="px-3 py-3 font-semibold">
                      When
                    </th>
                    <th scope="col" className="px-3 py-3 font-semibold">
                      Status
                    </th>
                    <th scope="col" className="px-3 py-3 font-semibold">
                      Pub
                    </th>
                    <th
                      scope="col"
                      className="px-3 py-3 text-right font-semibold"
                    >
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((m) => (
                    <MatchRow
                      key={m.id}
                      match={m}
                      onEdit={() => {
                        setEditing(m);
                        setFormOpen(true);
                      }}
                      onRefresh={refresh}
                      onConfirm={setConfirm}
                      onDelete={() => {
                        setDeleteTarget({
                          id: m.id,
                          match_code: m.match_code,
                          home_team_name: m.home_team?.team?.name ?? null,
                          away_team_name: m.away_team?.team?.name ?? null,
                        });
                        setDeleteOpen(true);
                      }}
                    />
                  ))}
                </tbody>
              </table>
            </div>
            <div className="grid grid-cols-1 gap-3 md:hidden">
              {filtered.map((m) => (
                <MatchCard
                  key={m.id}
                  match={m}
                  onEdit={() => {
                    setEditing(m);
                    setFormOpen(true);
                  }}
                  onRefresh={refresh}
                  onConfirm={setConfirm}
                  onDelete={() => {
                    setDeleteTarget({
                      id: m.id,
                      match_code: m.match_code,
                      home_team_name: m.home_team?.team?.name ?? null,
                      away_team_name: m.away_team?.team?.name ?? null,
                    });
                    setDeleteOpen(true);
                  }}
                />
              ))}
            </div>
          </>
        )}
      </div>

      {formOpen && seasonId && (
        <MatchFormDialog
          seasonId={seasonId}
          seasonTeamOptions={seasonTeamOptions}
          editing={editing}
          onClose={() => setFormOpen(false)}
          onSaved={() => {
            setFormOpen(false);
            refresh();
          }}
        />
      )}

      {genOpen && seasonId && (
        <ScheduleGeneratorDialog
          open={genOpen}
          seasonId={seasonId}
          seasonTeams={seasonTeamOptions}
          onClose={() => setGenOpen(false)}
          onSaved={() => refresh()}
        />
      )}

      <MatchConfirmDialog
        confirm={confirm}
        onClose={() => setConfirm(null)}
        onDone={refresh}
      />

      <BulkConfirmDialog
        kind={bulkConfirm}
        count={groupMatchCount}
        onClose={() => setBulkConfirm(null)}
        onConfirm={() => runBulk(bulkConfirm)}
      />

      {deleteOpen && deleteTarget && seasonId && (
        <MatchDeletionDialog
          open={deleteOpen}
          seasonId={seasonId}
          seasonName={
            seasons.find((s) => s.id === seasonId)?.name ?? "Selected Season"
          }
          targets={[deleteTarget]}
          onClose={() => {
            setDeleteOpen(false);
            setDeleteTarget(null);
          }}
          onSuccess={() => {
            setDeleteOpen(false);
            setDeleteTarget(null);
            refresh();
          }}
        />
      )}
    </AdminLayout>
  );
}
