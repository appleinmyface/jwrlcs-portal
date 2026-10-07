import { useCallback, useEffect, useMemo, useState } from "react";
import AdminLayout from "@/components/admin/AdminLayout";
import {
  fetchAllSeasons,
  setSeasonPublication,
  archiveSeason,
  deleteSeason,
  SEASON_STATUSES,
  type AdminSeason,
  type SeasonStatus,
} from "@/lib/supabase/seasons";
import type { PublicationState } from "@/lib/supabase/teams";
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
  Trophy,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import { SeasonFormDialog } from "@/components/admin/SeasonForm";
import { SimpleConfirm } from "@/components/admin/PlayerBits";
import {
  SeasonRow,
  SeasonCard,
  type ConfirmState,
} from "@/components/admin/SeasonBits";

type PubFilter = "all" | PublicationState;

export default function AdminSeasons() {
  const [seasons, setSeasons] = useState<AdminSeason[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<SeasonStatus | "all">("all");
  const [pubFilter, setPubFilter] = useState<PubFilter>("all");

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AdminSeason | null>(null);
  const [prefill8, setPrefill8] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    const { seasons, error } = await fetchAllSeasons();
    if (error) setError(error);
    setSeasons(seasons);
    setLoading(false);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const hasSeason8 = useMemo(
    () => seasons.some((s) => s.season_number === 8),
    [seasons],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return seasons.filter((s) => {
      if (q) {
        const hay =
          `${s.name} ${s.slug ?? ""} ${s.season_number ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (statusFilter !== "all" && s.status !== statusFilter) return false;
      if (pubFilter !== "all" && s.publication_state !== pubFilter)
        return false;
      return true;
    });
  }, [seasons, query, statusFilter, pubFilter]);

  const openCreate = () => {
    setEditing(null);
    setPrefill8(false);
    setFormOpen(true);
  };
  const openCreateSeason8 = () => {
    setEditing(null);
    setPrefill8(true);
    setFormOpen(true);
  };
  const openEdit = (s: AdminSeason) => {
    setEditing(s);
    setPrefill8(false);
    setFormOpen(true);
  };

  return (
    <AdminLayout title="Seasons">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-display text-2xl font-bold text-foreground">
              Season Management
            </h2>
            <p className="text-sm text-muted">
              Create and manage league seasons. Season 8 must exist before
              assigning teams, building rosters, or scheduling matches.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={refresh}
              disabled={loading}
            >
              <RefreshCw
                className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}
              />
              Refresh
            </Button>
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" /> Create Season
            </Button>
          </div>
        </div>

        {!hasSeason8 && !loading && (
          <Card className="border-primary/30 bg-primary/5 card-edge">
            <CardContent className="flex flex-col items-start gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-primary/30 bg-primary/10">
                  <Sparkles
                    className="h-5 w-5 text-primary"
                    aria-hidden="true"
                  />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-foreground">
                    Season 8 Setup Required
                  </h3>
                  <p className="text-sm text-muted">
                    Create the Season 8 record before assigning teams, building
                    rosters, or scheduling matches.
                  </p>
                </div>
              </div>
              <Button onClick={openCreateSeason8} disabled={hasSeason8}>
                <Sparkles className="h-4 w-4" /> Create Season 8
              </Button>
            </CardContent>
          </Card>
        )}

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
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
                placeholder="Search name or number…"
                className="pl-8"
                aria-label="Search seasons"
              />
            </div>
            <Select
              value={statusFilter}
              onValueChange={(v) => setStatusFilter(v as SeasonStatus | "all")}
            >
              <SelectTrigger
                className="w-full lg:w-44"
                aria-label="Filter by status"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                {SEASON_STATUSES.map((s) => (
                  <SelectItem key={s} value={s} className="capitalize">
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={pubFilter}
              onValueChange={(v) => setPubFilter(v as PubFilter)}
            >
              <SelectTrigger
                className="w-full lg:w-44"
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
            <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading seasons…
          </div>
        ) : filtered.length === 0 ? (
          <Card className="border-border bg-card-grad card-edge">
            <CardContent className="flex flex-col items-center justify-center py-12 text-center">
              <Trophy className="mb-2 h-8 w-8 text-muted" aria-hidden="true" />
              <p className="text-sm text-muted">
                {seasons.length === 0
                  ? "No seasons have been created yet."
                  : "No seasons match your filters."}
              </p>
            </CardContent>
          </Card>
        ) : (
          <>
            <div className="hidden overflow-x-auto rounded-lg border border-border bg-card-grad card-edge md:block">
              <table className="w-full min-w-[960px] border-collapse text-sm">
                <caption className="sr-only">Season management</caption>
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wide text-muted">
                    <th scope="col" className="px-3 py-3 font-semibold">
                      #
                    </th>
                    <th scope="col" className="px-3 py-3 font-semibold">
                      Name
                    </th>
                    <th scope="col" className="px-3 py-3 font-semibold">
                      Status
                    </th>
                    <th scope="col" className="px-3 py-3 font-semibold">
                      Dates
                    </th>
                    <th scope="col" className="px-3 py-3 font-semibold">
                      Format
                    </th>
                    <th scope="col" className="px-3 py-3 font-semibold">
                      Roster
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
                  {filtered.map((s) => (
                    <SeasonRow
                      key={s.id}
                      season={s}
                      onEdit={() => openEdit(s)}
                      onConfirm={setConfirm}
                    />
                  ))}
                </tbody>
              </table>
            </div>
            <div className="grid grid-cols-1 gap-3 md:hidden">
              {filtered.map((s) => (
                <SeasonCard
                  key={s.id}
                  season={s}
                  onEdit={() => openEdit(s)}
                  onConfirm={setConfirm}
                />
              ))}
            </div>
          </>
        )}
      </div>

      {formOpen && (
        <SeasonFormDialog
          season={editing}
          prefillSeason8={prefill8}
          onClose={() => setFormOpen(false)}
          onSaved={() => {
            setFormOpen(false);
            refresh();
          }}
        />
      )}

      {confirm && (
        <SimpleConfirm
          title={
            confirm.kind === "publish"
              ? "Publish season"
              : confirm.kind === "unpublish"
                ? "Unpublish season"
                : confirm.kind === "archive"
                  ? "Archive season"
                  : "Delete season"
          }
          description={
            confirm.kind === "publish"
              ? `Publish "${confirm.season.name}"? It will become publicly visible.`
              : confirm.kind === "unpublish"
                ? `Unpublish "${confirm.season.name}"? It will no longer be publicly visible.`
                : confirm.kind === "archive"
                  ? `Archive "${confirm.season.name}"? Archived seasons are hidden from active use but preserved for history.`
                  : `Delete "${confirm.season.name}"? Only unreferenced seasons can be deleted.`
          }
          tone={confirm.kind === "delete" ? "destructive" : "default"}
          confirmLabel={
            confirm.kind === "publish"
              ? "Publish"
              : confirm.kind === "unpublish"
                ? "Unpublish"
                : confirm.kind === "archive"
                  ? "Archive"
                  : "Delete"
          }
          onClose={() => setConfirm(null)}
          onConfirm={async () => {
            const { season, kind } = confirm;
            const fn =
              kind === "publish"
                ? setSeasonPublication(season.id, "published")
                : kind === "unpublish"
                  ? setSeasonPublication(season.id, "unpublished")
                  : kind === "archive"
                    ? archiveSeason(season.id)
                    : deleteSeason(season.id);
            const { error } = await fn;
            if (!error) refresh();
          }}
        />
      )}
    </AdminLayout>
  );
}
