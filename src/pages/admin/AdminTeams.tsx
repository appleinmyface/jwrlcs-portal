import { useCallback, useEffect, useMemo, useState } from "react";
import AdminLayout from "@/components/admin/AdminLayout";
import {
  fetchAllTeams,
  setTeamActive,
  setTeamPublication,
  deleteTeam,
  type AdminTeam,
  type PublicationState,
} from "@/lib/supabase/teams";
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
import { Loader2, Plus, Search, Users, Upload } from "lucide-react";
import { TeamImportDialog } from "@/components/admin/TeamImportDialog";
import {
  TeamSwatch,
  StatePill,
  PubPill,
  ActionButtons,
  MobileActionButtons,
} from "@/components/admin/TeamBits";
import {
  ConfirmDialog,
  type ConfirmState,
} from "@/components/admin/TeamConfirm";
import { TeamFormDialog } from "@/components/admin/TeamForm";

type ActiveFilter = "all" | "active" | "inactive";
type PubFilter = "all" | PublicationState;

export default function AdminTeams() {
  const [teams, setTeams] = useState<AdminTeam[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<ActiveFilter>("all");
  const [pubFilter, setPubFilter] = useState<PubFilter>("all");

  const [formOpen, setFormOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editing, setEditing] = useState<AdminTeam | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    const { teams, error } = await fetchAllTeams();
    if (error) setError(error);
    setTeams(teams ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return teams.filter((t) => {
      if (q) {
        const m =
          t.name.toLowerCase().includes(q) ||
          t.slug.toLowerCase().includes(q) ||
          t.abbreviation.toLowerCase().includes(q);
        if (!m) return false;
      }
      if (activeFilter === "active" && !t.is_active) return false;
      if (activeFilter === "inactive" && t.is_active) return false;
      if (pubFilter !== "all" && t.publication_state !== pubFilter)
        return false;
      return true;
    });
  }, [teams, query, activeFilter, pubFilter]);

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };
  const openEdit = (t: AdminTeam) => {
    setEditing(t);
    setFormOpen(true);
  };

  return (
    <AdminLayout title="Teams">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-display text-2xl font-bold text-foreground">
              Team Management
            </h2>
            <p className="text-sm text-muted">
              All database team records, including drafts and inactive teams.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" /> Create Team
            </Button>
            <Button variant="outline" onClick={() => setImportOpen(true)}>
              <Upload className="h-4 w-4" /> Import Teams
            </Button>
          </div>
        </div>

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
                placeholder="Search name, slug, abbreviation…"
                className="pl-8"
                aria-label="Search teams"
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
            <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading teams…
          </div>
        ) : filtered.length === 0 ? (
          <Card className="border-border bg-card-grad card-edge">
            <CardContent className="flex flex-col items-center justify-center py-12 text-center">
              <Users className="mb-2 h-8 w-8 text-muted" aria-hidden="true" />
              <p className="text-sm text-muted">
                {teams.length === 0
                  ? "No teams in the database yet. Create your first team."
                  : "No teams match your filters."}
              </p>
            </CardContent>
          </Card>
        ) : (
          <>
            <div className="hidden overflow-x-auto rounded-lg border border-border bg-card-grad card-edge md:block">
              <table className="w-full min-w-[820px] border-collapse text-sm">
                <caption className="sr-only">Team management</caption>
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wide text-muted">
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Team
                    </th>
                    <th scope="col" className="px-3 py-3 font-semibold">
                      Slug
                    </th>
                    <th scope="col" className="px-3 py-3 font-semibold">
                      Abbrev
                    </th>
                    <th scope="col" className="px-3 py-3 font-semibold">
                      Active
                    </th>
                    <th scope="col" className="px-3 py-3 font-semibold">
                      Publication
                    </th>
                    <th scope="col" className="px-3 py-3 font-semibold">
                      FP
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
                  {filtered.map((t) => (
                    <TeamRow
                      key={t.id}
                      team={t}
                      onEdit={() => openEdit(t)}
                      onRefresh={refresh}
                    />
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-1 gap-3 md:hidden">
              {filtered.map((t) => (
                <TeamCard
                  key={t.id}
                  team={t}
                  onEdit={() => openEdit(t)}
                  onRefresh={refresh}
                />
              ))}
            </div>
          </>
        )}
      </div>

      {formOpen && (
        <TeamFormDialog
          team={editing}
          onClose={() => setFormOpen(false)}
          onSaved={() => {
            setFormOpen(false);
            refresh();
          }}
        />
      )}

      {importOpen && (
        <TeamImportDialog
          existingTeams={teams}
          onClose={() => setImportOpen(false)}
          onImported={refresh}
        />
      )}
    </AdminLayout>
  );
}

function useTeamActions(onRefresh: () => void) {
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const run = async (
    id: string,
    fn: (id: string) => Promise<{ error: string | null }>,
  ) => {
    setBusy(id);
    setErr(null);
    const { error } = await fn(id);
    setBusy(null);
    if (error) {
      setErr(error);
      return;
    }
    onRefresh();
  };

  return { busy, confirm, setConfirm, err, run };
}

function TeamRow({
  team,
  onEdit,
  onRefresh,
}: {
  team: AdminTeam;
  onEdit: () => void;
  onRefresh: () => void;
}) {
  const { busy, confirm, setConfirm, err, run } = useTeamActions(onRefresh);
  return (
    <>
      <tr className="border-b border-border/60 text-foreground last:border-0">
        <td className="px-4 py-3">
          <div className="flex items-center gap-2.5">
            <TeamSwatch team={team} />
            <span className="font-semibold">{team.name}</span>
          </div>
        </td>
        <td className="px-3 py-3 text-muted">{team.slug}</td>
        <td className="px-3 py-3 text-muted">{team.abbreviation}</td>
        <td className="px-3 py-3">
          <StatePill on={team.is_active} onLabel="Active" offLabel="Inactive" />
        </td>
        <td className="px-3 py-3">
          <PubPill state={team.publication_state} />
        </td>
        <td className="px-3 py-3 tnum text-muted">
          {team.franchise_points ?? 0}
        </td>
        <td className="px-3 py-3">
          <ActionButtons
            team={team}
            busy={busy === team.id}
            onEdit={onEdit}
            onActivate={() =>
              team.is_active
                ? setConfirm({ kind: "deactivate", team })
                : run(team.id, (id) => setTeamActive(id, true))
            }
            onPublish={() =>
              team.publication_state === "published"
                ? setConfirm({ kind: "unpublish", team })
                : run(team.id, (id) => setTeamPublication(id, "published"))
            }
            onDelete={() => setConfirm({ kind: "delete", team })}
          />
        </td>
      </tr>
      {err && (
        <tr>
          <td colSpan={7} className="px-4 py-2">
            <Alert variant="destructive">
              <AlertDescription>{err}</AlertDescription>
            </Alert>
          </td>
        </tr>
      )}
      {confirm && (
        <ConfirmDialog
          kind={confirm.kind}
          team={confirm.team}
          onClose={() => setConfirm(null)}
          onConfirm={async () => {
            const { team: t, kind } = confirm;
            setConfirm(null);
            if (kind === "delete") await run(t.id, (id) => deleteTeam(id));
            else if (kind === "deactivate")
              await run(t.id, (id) => setTeamActive(id, false));
            else if (kind === "unpublish")
              await run(t.id, (id) => setTeamPublication(id, "unpublished"));
          }}
        />
      )}
    </>
  );
}

function TeamCard({
  team,
  onEdit,
  onRefresh,
}: {
  team: AdminTeam;
  onEdit: () => void;
  onRefresh: () => void;
}) {
  const { busy, confirm, setConfirm, err, run } = useTeamActions(onRefresh);
  return (
    <Card className="border-border bg-card-grad card-edge">
      <CardContent className="space-y-3 p-4">
        <div className="flex items-center gap-2.5">
          <TeamSwatch team={team} />
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold text-foreground">
              {team.name}
            </p>
            <p className="truncate text-xs text-muted">
              {team.slug} · {team.abbreviation}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <StatePill on={team.is_active} onLabel="Active" offLabel="Inactive" />
          <PubPill state={team.publication_state} />
        </div>
        {err && (
          <Alert variant="destructive">
            <AlertDescription>{err}</AlertDescription>
          </Alert>
        )}
        <MobileActionButtons
          team={team}
          busy={busy === team.id}
          onEdit={onEdit}
          onActivate={() =>
            team.is_active
              ? setConfirm({ kind: "deactivate", team })
              : run(team.id, (id) => setTeamActive(id, true))
          }
          onPublish={() =>
            team.publication_state === "published"
              ? setConfirm({ kind: "unpublish", team })
              : run(team.id, (id) => setTeamPublication(id, "published"))
          }
          onDelete={() => setConfirm({ kind: "delete", team })}
        />
      </CardContent>
      {confirm && (
        <ConfirmDialog
          kind={confirm.kind}
          team={confirm.team}
          onClose={() => setConfirm(null)}
          onConfirm={async () => {
            const { team: t, kind } = confirm;
            setConfirm(null);
            if (kind === "delete") await run(t.id, (id) => deleteTeam(id));
            else if (kind === "deactivate")
              await run(t.id, (id) => setTeamActive(id, false));
            else if (kind === "unpublish")
              await run(t.id, (id) => setTeamPublication(id, "unpublished"));
          }}
        />
      )}
    </Card>
  );
}
