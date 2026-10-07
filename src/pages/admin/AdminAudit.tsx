import { useCallback, useEffect, useMemo, useState } from "react";
import AdminLayout from "@/components/admin/AdminLayout";
import {
  fetchAdminProfiles,
  fetchAuditLog,
  formatJson,
  AUDIT_ACTIONS,
  PAGE_SIZE,
  type AuditRow,
  type AdminProfileRef,
  type AuditFilters,
} from "@/lib/supabase/audit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  Search,
  History,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

const actionClass = (a: string) =>
  a === "delete"
    ? "border-destructive/30 bg-destructive/10 text-destructive"
    : a === "insert"
      ? "border-success/30 bg-success/10 text-success"
      : "border-primary/30 bg-primary/10 text-primary";

export default function AdminAudit() {
  const [profiles, setProfiles] = useState<AdminProfileRef[]>([]);
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [actorUserId, setActorUserId] = useState("");
  const [action, setAction] = useState("");
  const [tableName, setTableName] = useState("");
  const [recordId, setRecordId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const filters: AuditFilters = useMemo(
    () => ({
      search: search.trim() || undefined,
      actorUserId: actorUserId || undefined,
      action: action || undefined,
      table_name: tableName.trim() || undefined,
      record_id: recordId.trim() || undefined,
      from: from || undefined,
      to: to || undefined,
    }),
    [search, actorUserId, action, tableName, recordId, from, to],
  );

  useEffect(() => {
    (async () => {
      const { profiles, error } = await fetchAdminProfiles();
      if (error) setError(error);
      setProfiles(profiles);
    })();
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const { rows, total, error } = await fetchAuditLog(filters, page);
    if (error) setError(error);
    setRows(rows);
    setTotal(total);
    setLoading(false);
  }, [filters, page]);

  useEffect(() => {
    load();
  }, [load]);

  const nameByUser = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of profiles)
      m.set(p.user_id, p.display_name ?? "Administrator");
    return m;
  }, [profiles]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const resetFilters = () => {
    setSearch("");
    setActorUserId("");
    setAction("");
    setTableName("");
    setRecordId("");
    setFrom("");
    setTo("");
    setPage(0);
  };

  return (
    <AdminLayout title="Audit Log">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-display text-2xl font-bold text-foreground">
              Audit Log
            </h2>
            <p className="text-sm text-muted">
              Read-only record of every administrator action, captured by
              database triggers. Ordered newest first.
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => load()}>
            <Loader2
              className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : "hidden"}`}
            />
            Refresh
          </Button>
        </div>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {/* Filters */}
        <div className="rounded-lg border border-border bg-card-2 px-4 py-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="a-search">Search</Label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                  aria-hidden="true"
                />
                <Input
                  id="a-search"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(0);
                  }}
                  placeholder="Action, table, record…"
                  className="pl-8"
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="a-actor">Administrator</Label>
              <Select
                value={actorUserId}
                onValueChange={(v) => {
                  setActorUserId(v === "all" ? "" : v);
                  setPage(0);
                }}
              >
                <SelectTrigger id="a-actor">
                  <SelectValue placeholder="All administrators" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All administrators</SelectItem>
                  {profiles.map((p) => (
                    <SelectItem key={p.user_id} value={p.user_id}>
                      {p.display_name ?? "Administrator"}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="a-action">Action</Label>
              <Select
                value={action}
                onValueChange={(v) => {
                  setAction(v === "all" ? "" : v);
                  setPage(0);
                }}
              >
                <SelectTrigger id="a-action">
                  <SelectValue placeholder="All actions" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All actions</SelectItem>
                  {AUDIT_ACTIONS.map((a) => (
                    <SelectItem key={a} value={a} className="capitalize">
                      {a}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="a-table">Table</Label>
              <Input
                id="a-table"
                value={tableName}
                onChange={(e) => {
                  setTableName(e.target.value);
                  setPage(0);
                }}
                placeholder="e.g. matches"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="a-record">Record ID</Label>
              <Input
                id="a-record"
                value={recordId}
                onChange={(e) => {
                  setRecordId(e.target.value);
                  setPage(0);
                }}
                placeholder="UUID"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-2">
                <Label htmlFor="a-from">From</Label>
                <Input
                  id="a-from"
                  type="date"
                  value={from}
                  onChange={(e) => {
                    setFrom(e.target.value);
                    setPage(0);
                  }}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="a-to">To</Label>
                <Input
                  id="a-to"
                  type="date"
                  value={to}
                  onChange={(e) => {
                    setTo(e.target.value);
                    setPage(0);
                  }}
                />
              </div>
            </div>
          </div>
          <div className="mt-3 flex justify-end">
            <Button variant="outline" size="sm" onClick={resetFilters}>
              Clear Filters
            </Button>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-16 text-muted">
            <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading audit log…
          </div>
        ) : rows.length === 0 ? (
          <Card className="border-border bg-card-grad card-edge">
            <CardContent className="flex flex-col items-center justify-center py-12 text-center">
              <History className="mb-2 h-8 w-8 text-muted" aria-hidden="true" />
              <p className="text-sm text-muted">
                No audit entries match your filters.
              </p>
            </CardContent>
          </Card>
        ) : (
          <>
            <div className="space-y-2">
              {rows.map((r) => (
                <AuditEntry
                  key={r.id}
                  row={r}
                  actorName={
                    r.actor_user_id
                      ? (nameByUser.get(r.actor_user_id) ?? "Administrator")
                      : "System"
                  }
                />
              ))}
            </div>
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-muted">
                Showing {page * PAGE_SIZE + 1}–
                {Math.min((page + 1) * PAGE_SIZE, total)} of {total}
              </p>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  disabled={page === 0}
                >
                  <ChevronLeft className="h-4 w-4" /> Prev
                </Button>
                <span className="text-xs text-muted">
                  {page + 1} / {totalPages}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setPage((p) => Math.min(totalPages - 1, p + 1))
                  }
                  disabled={page >= totalPages - 1}
                >
                  Next <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </>
        )}
      </div>
    </AdminLayout>
  );
}

function AuditEntry({ row, actorName }: { row: AuditRow; actorName: string }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="rounded-lg border border-border bg-card-grad p-4">
      <button
        type="button"
        onClick={() => setExpanded((e) => !e)}
        className="flex w-full items-center justify-between gap-3 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
        aria-expanded={expanded}
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${actionClass(row.action)}`}
            >
              {row.action}
            </span>
            <span className="text-sm font-semibold text-foreground">
              {row.table_name ?? "—"}
            </span>
            <span className="text-xs text-muted">· {actorName}</span>
          </div>
          <p className="mt-1 truncate text-xs text-muted">
            {new Date(row.occurred_at).toLocaleString()}
            {row.record_id ? ` · ${row.record_id.slice(0, 8)}…` : ""}
          </p>
        </div>
        <span className="text-xs text-muted">
          {expanded ? "Hide" : "Details"}
        </span>
      </button>
      {expanded && (
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-muted">
              Before
            </p>
            <pre className="max-h-60 overflow-auto rounded-md border border-border bg-app p-3 text-xs text-foreground">
              {formatJson(row.old_values)}
            </pre>
          </div>
          <div>
            <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-muted">
              After
            </p>
            <pre className="max-h-60 overflow-auto rounded-md border border-border bg-app p-3 text-xs text-foreground">
              {formatJson(row.new_values)}
            </pre>
          </div>
          {row.database_transaction_id && (
            <p className="sm:col-span-2 text-[10px] text-muted">
              Transaction: {row.database_transaction_id}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
