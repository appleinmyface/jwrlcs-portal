import { useCallback, useEffect, useMemo, useState } from "react";
import AdminLayout from "@/components/admin/AdminLayout";
import {
  fetchAllPlayers,
  setPlayerActive,
  setPlayerPublication,
  type AdminPlayer,
} from "@/lib/supabase/players";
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
import { Loader2, Plus, Search, UserCog, Upload } from "lucide-react";
import { PlayerFormDialog } from "@/components/admin/PlayerForm";
import { PlayerDetailDialog } from "@/components/admin/PlayerDetailDialog";
import { PlayerImportDialog } from "@/components/admin/PlayerImportDialog";
import { DeletePlayerDialog } from "@/components/admin/DeletePlayerDialog";
import { SimpleConfirm } from "@/components/admin/PlayerBits";
import {
  PlayerRow,
  PlayerCard,
  type ActiveFilter,
  type PubFilter,
  type ConfirmState,
} from "@/components/admin/PlayerListBits";

export default function AdminPlayers() {
  const [players, setPlayers] = useState<AdminPlayer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<ActiveFilter>("all");
  const [pubFilter, setPubFilter] = useState<PubFilter>("all");
  const [formOpen, setFormOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [editing, setEditing] = useState<AdminPlayer | null>(null);
  const [detailPlayer, setDetailPlayer] = useState<AdminPlayer | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [deletePlayer, setDeletePlayer] = useState<AdminPlayer | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    const { players, error } = await fetchAllPlayers();
    if (error) setError(error);
    setPlayers(players ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const handleConfirm = (s: ConfirmState) => {
    if (s.kind === "delete") {
      setDeletePlayer(s.player);
    } else {
      setConfirm(s);
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return players.filter((p) => {
      if (q) {
        const m =
          p.display_name.toLowerCase().includes(q) ||
          p.slug.toLowerCase().includes(q);
        if (!m) return false;
      }
      if (activeFilter === "active" && !p.is_active) return false;
      if (activeFilter === "inactive" && p.is_active) return false;
      if (pubFilter !== "all" && p.publication_state !== pubFilter)
        return false;
      return true;
    });
  }, [players, query, activeFilter, pubFilter]);

  return (
    <AdminLayout title="Players">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-display text-2xl font-bold text-foreground">
              Player Management
            </h2>
            <p className="text-sm text-muted">
              All database player records, including drafts and inactive
              players.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" onClick={() => setImportOpen(true)}>
              <Upload className="h-4 w-4" /> Import Players
            </Button>
            <Button
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              <Plus className="h-4 w-4" /> Create Player
            </Button>
          </div>
        </div>

        {toast && (
          <Alert className="border-success/30 bg-success/10">
            <AlertDescription className="text-success">
              {toast}
            </AlertDescription>
          </Alert>
        )}

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <div className="rounded-lg border border-border bg-card-2 px-4 py-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by name or gamer tag…"
                className="pl-8"
                aria-label="Search players"
              />
            </div>
            <Select
              value={activeFilter}
              onValueChange={(v) => setActiveFilter(v as ActiveFilter)}
            >
              <SelectTrigger
                className="w-full sm:w-40"
                aria-label="Filter by active state"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All States</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="inactive">Inactive</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={pubFilter}
              onValueChange={(v) => setPubFilter(v as PubFilter)}
            >
              <SelectTrigger
                className="w-full sm:w-44"
                aria-label="Filter by publication state"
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
            <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading players…
          </div>
        ) : filtered.length === 0 ? (
          <Card className="border-border bg-card-grad card-edge">
            <CardContent className="flex flex-col items-center justify-center py-12 text-center">
              <UserCog className="mb-2 h-8 w-8 text-muted" aria-hidden="true" />
              <p className="text-sm text-muted">
                {players.length === 0
                  ? "No players have been added yet. The finalized Season 8 player pool can be added after registration closes."
                  : "No players match your filters."}
              </p>
            </CardContent>
          </Card>
        ) : (
          <>
            <div className="hidden overflow-x-auto rounded-lg border border-border bg-card-grad card-edge md:block">
              <table className="w-full min-w-[820px] border-collapse text-sm">
                <caption className="sr-only">Player management</caption>
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wide text-muted">
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Player
                    </th>
                    <th scope="col" className="px-3 py-3 font-semibold">
                      Slug
                    </th>
                    <th scope="col" className="px-3 py-3 font-semibold">
                      Rating
                    </th>
                    <th scope="col" className="px-3 py-3 font-semibold">
                      Active
                    </th>
                    <th scope="col" className="px-3 py-3 font-semibold">
                      Publication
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
                  {filtered.map((p) => (
                    <PlayerRow
                      key={p.id}
                      player={p}
                      onEdit={() => {
                        setEditing(p);
                        setFormOpen(true);
                      }}
                      onDetail={() => {
                        setDetailPlayer(p);
                        setDetailOpen(true);
                      }}
                      onRefresh={refresh}
                      onConfirm={handleConfirm}
                    />
                  ))}
                </tbody>
              </table>
            </div>
            <div className="grid grid-cols-1 gap-3 md:hidden">
              {filtered.map((p) => (
                <PlayerCard
                  key={p.id}
                  player={p}
                  onEdit={() => {
                    setEditing(p);
                    setFormOpen(true);
                  }}
                  onDetail={() => {
                    setDetailPlayer(p);
                    setDetailOpen(true);
                  }}
                  onRefresh={refresh}
                  onConfirm={handleConfirm}
                />
              ))}
            </div>
          </>
        )}
      </div>

      {formOpen && (
        <PlayerFormDialog
          player={editing}
          onClose={() => setFormOpen(false)}
          onSaved={() => {
            setFormOpen(false);
            refresh();
          }}
        />
      )}
      {importOpen && (
        <PlayerImportDialog
          onClose={() => setImportOpen(false)}
          onImported={(count) => {
            setImportOpen(false);
            setToast(`Imported ${count} player(s) as drafts.`);
            refresh();
          }}
        />
      )}
      {detailOpen && detailPlayer && (
        <PlayerDetailDialog
          player={detailPlayer}
          onClose={() => setDetailOpen(false)}
          onPlayerChanged={refresh}
        />
      )}
      {confirm && confirm.kind !== "delete" && (
        <SimpleConfirm
          title={`Confirm ${confirm.kind}`}
          description={
            confirm.kind === "deactivate"
              ? `Deactivate "${confirm.player.display_name}"? It will no longer be active.`
              : `Unpublish "${confirm.player.display_name}"? It will no longer be publicly visible.`
          }
          tone="default"
          confirmLabel="Confirm"
          onClose={() => setConfirm(null)}
          onConfirm={async () => {
            const { player, kind } = confirm;
            const fn =
              kind === "deactivate"
                ? setPlayerActive(player.id, false)
                : setPlayerPublication(player.id, "unpublished");
            const { error } = await fn;
            if (!error) refresh();
            return { error };
          }}
        />
      )}
      {deletePlayer && (
        <DeletePlayerDialog
          player={deletePlayer}
          onClose={() => setDeletePlayer(null)}
          onDeleted={() => {
            setDeletePlayer(null);
            setToast(`"${deletePlayer.display_name}" was permanently deleted.`);
            refresh();
          }}
        />
      )}
    </AdminLayout>
  );
}
