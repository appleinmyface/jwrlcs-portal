/**
 * Editable preview rows for the player import dialog — filters, bulk actions,
 * row classification, action selection, and before-and-after diff review.
 */
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Filter,
  RefreshCw,
  AlertTriangle,
  UserCheck,
} from "lucide-react";
import type {
  PlayerImportRow,
  PlayerImportPreview,
  PlayerImportPreviewRow,
  RowAction,
  RowClassification,
} from "@/lib/supabase/playerImport";

export function PlayerImportPreviewSection({
  preview,
  submitting,
  updateRow,
  onBulkAction,
}: {
  preview: PlayerImportPreview;
  submitting: boolean;
  updateRow: (
    index: number,
    patch: Partial<PlayerImportRow> & {
      action?: RowAction;
      matchConfirmed?: boolean;
      changeSelection?: { field: string; selected: boolean }[];
    },
  ) => void;
  onBulkAction: (
    action: "update_confirmed" | "skip_duplicates" | "create_new" | "reset",
  ) => void;
}) {
  const [filter, setFilter] = useState<RowClassification | "all">("all");
  const [search, setSearch] = useState("");

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return preview.rows.filter((r) => {
      if (filter !== "all") {
        if (filter === "invalid" && r.valid) return false;
        if (filter !== "invalid" && r.classification !== filter) return false;
      }
      if (q) {
        const m =
          r.raw.display_name.toLowerCase().includes(q) ||
          r.slug.toLowerCase().includes(q) ||
          r.raw.current_username.toLowerCase().includes(q) ||
          r.raw.platform_user_id.toLowerCase().includes(q);
        if (!m) return false;
      }
      return true;
    });
  }, [preview.rows, filter, search]);

  return (
    <div className="space-y-3">
      {/* Metrics breakdown */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        <ImportStat label="Total" value={preview.total} />
        <ImportStat label="New" value={preview.newCount} tone="info" />
        <ImportStat
          label="Confirmed"
          value={preview.confirmedCount}
          tone="success"
        />
        <ImportStat
          label="Possible"
          value={preview.possibleCount}
          tone="warning"
        />
        <ImportStat
          label="Conflicts"
          value={preview.conflictCount}
          tone="destructive"
        />
        <ImportStat
          label="In-file dups"
          value={preview.inFileDuplicateCount}
          tone="destructive"
        />
        <ImportStat
          label="Ready"
          value={preview.readyToImport}
          tone="success"
        />
      </div>

      {/* Bulk actions & filter bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card-2 p-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 text-xs"
            onClick={() => onBulkAction("update_confirmed")}
            disabled={submitting || preview.confirmedCount === 0}
          >
            Update all confirmed ({preview.confirmedCount})
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 text-xs"
            onClick={() => onBulkAction("skip_duplicates")}
            disabled={
              submitting ||
              (preview.confirmedCount === 0 && preview.possibleCount === 0)
            }
          >
            Skip all duplicates
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 text-xs"
            onClick={() => onBulkAction("create_new")}
            disabled={submitting || preview.newCount === 0}
          >
            Create all new ({preview.newCount})
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 text-xs"
            onClick={() => onBulkAction("reset")}
            disabled={submitting}
          >
            <RefreshCw className="h-3 w-3" /> Reset choices
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search preview…"
            className="h-7 w-36 bg-card text-xs"
          />
          <Select
            value={filter}
            onValueChange={(v) => setFilter(v as RowClassification | "all")}
          >
            <SelectTrigger className="h-7 w-36 text-xs">
              <Filter className="mr-1 h-3 w-3 text-muted" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All ({preview.total})</SelectItem>
              <SelectItem value="new">New ({preview.newCount})</SelectItem>
              <SelectItem value="confirmed">
                Confirmed ({preview.confirmedCount})
              </SelectItem>
              <SelectItem value="possible">
                Possible ({preview.possibleCount})
              </SelectItem>
              <SelectItem value="conflict">
                Conflicts ({preview.conflictCount})
              </SelectItem>
              <SelectItem value="in-file-duplicate">
                In-file dups ({preview.inFileDuplicateCount})
              </SelectItem>
              <SelectItem value="invalid">
                Invalid ({preview.invalid})
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Row list */}
      <div className="space-y-2">
        {filteredRows.map((r) => {
          const originalIdx = preview.rows.indexOf(r);
          return (
            <RowCard
              key={originalIdx}
              row={r}
              disabled={submitting}
              onUpdateRow={(patch) => updateRow(originalIdx, patch)}
            />
          );
        })}
      </div>

      {preview.unresolved > 0 && (
        <p className="text-xs text-warning">
          {preview.unresolved} unresolved row(s) remain. Resolve or skip them
          before importing. Unresolved rows cannot be executed.
        </p>
      )}
    </div>
  );
}

function RowCard({
  row,
  disabled,
  onUpdateRow,
}: {
  row: PlayerImportPreviewRow;
  disabled: boolean;
  onUpdateRow: (
    patch: Partial<PlayerImportRow> & {
      action?: RowAction;
      matchConfirmed?: boolean;
      changeSelection?: { field: string; selected: boolean }[];
    },
  ) => void;
}) {
  const [expanded, setExpanded] = useState(false);

  const hasDiffs = row.changes.some((c) => c.willChange);

  return (
    <div
      className={`rounded-lg border text-xs transition-colors ${
        !row.valid
          ? "border-destructive/40 bg-destructive/5"
          : row.classification === "conflict" ||
              row.classification === "in-file-duplicate"
            ? "border-destructive/30 bg-card-2"
            : row.classification === "possible"
              ? "border-warning/30 bg-card-2"
              : row.classification === "confirmed"
                ? "border-primary/30 bg-card-2"
                : "border-border bg-card-2"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-muted">#{row.rowNumber}</span>
          <ClassificationBadge row={row} />
          <span className="font-semibold text-foreground">
            {row.raw.display_name || "(blank name)"}
          </span>
          <span className="text-muted">({row.slug})</span>
          {row.matchReason && (
            <span className="text-[11px] text-muted">— {row.matchReason}</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {row.classification === "possible" && (
            <label className="flex items-center gap-1 text-[11px] text-warning">
              <input
                type="checkbox"
                checked={row.matchConfirmed}
                onChange={(e) =>
                  onUpdateRow({
                    matchConfirmed: e.target.checked,
                    action: e.target.checked ? "update" : "skip",
                  })
                }
                disabled={disabled}
                className="h-3.5 w-3.5 rounded border-input"
              />
              Confirm match
            </label>
          )}

          {row.valid && (
            <Select
              value={row.action}
              onValueChange={(v) => onUpdateRow({ action: v as RowAction })}
              disabled={
                disabled ||
                row.classification === "conflict" ||
                row.classification === "in-file-duplicate"
              }
            >
              <SelectTrigger className="h-7 w-32 bg-card text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {row.classification === "new" ? (
                  <>
                    <SelectItem value="create">Create New</SelectItem>
                    <SelectItem value="skip">Skip</SelectItem>
                  </>
                ) : (
                  <>
                    <SelectItem value="update">Update Existing</SelectItem>
                    <SelectItem value="skip">Skip</SelectItem>
                  </>
                )}
              </SelectContent>
            </Select>
          )}

          {hasDiffs && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-[11px]"
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? (
                <>
                  Hide diff <ChevronDown className="ml-1 h-3 w-3" />
                </>
              ) : (
                <>
                  View diff ({row.changes.filter((c) => c.willChange).length}){" "}
                  <ChevronRight className="ml-1 h-3 w-3" />
                </>
              )}
            </Button>
          )}
        </div>
      </div>

      {!row.valid && (
        <div className="border-t border-destructive/20 bg-destructive/10 px-3 py-1.5 text-destructive">
          {row.errors.join(" ")}
        </div>
      )}

      {/* Expanded diff view */}
      {expanded && hasDiffs && (
        <div className="border-t border-border/60 bg-muted/20 p-3 space-y-2">
          <p className="text-[11px] font-semibold text-secondary">
            Before-and-after field comparison — select fields to update:
          </p>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {row.changes.map((c) => (
              <div
                key={c.field}
                className={`flex items-center justify-between rounded border p-2 text-[11px] ${
                  c.willChange
                    ? "border-primary/30 bg-primary/5"
                    : "border-border/40 bg-card"
                }`}
              >
                <div className="min-w-0 flex-1">
                  <span className="font-semibold text-foreground">
                    {c.label}:
                  </span>{" "}
                  <span className="text-muted line-through">
                    {c.current || "(blank)"}
                  </span>{" "}
                  →{" "}
                  <span className="font-medium text-primary">{c.imported}</span>
                </div>
                {c.willChange && (
                  <label className="ml-2 flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={c.selected}
                      onChange={(e) =>
                        onUpdateRow({
                          changeSelection: [
                            { field: c.field, selected: e.target.checked },
                          ],
                        })
                      }
                      disabled={disabled}
                      className="h-3.5 w-3.5 rounded border-input"
                    />
                    <span className="text-[10px] text-muted">Apply</span>
                  </label>
                )}
              </div>
            ))}
          </div>
          <p className="text-[10px] text-muted italic">
            &ldquo;Replaces selected spreadsheet-controlled values while
            preserving this player&apos;s roster history, statistics, and
            identity.&rdquo;
          </p>
        </div>
      )}
    </div>
  );
}

function ClassificationBadge({ row }: { row: PlayerImportPreviewRow }) {
  if (!row.valid) {
    return (
      <span className="rounded bg-destructive/20 px-1.5 py-0.5 font-semibold text-destructive text-[10px]">
        Invalid
      </span>
    );
  }
  switch (row.classification) {
    case "new":
      return (
        <span className="rounded bg-accent/20 px-1.5 py-0.5 font-semibold text-primary text-[10px]">
          New Player
        </span>
      );
    case "confirmed":
      return (
        <span className="rounded bg-success/20 px-1.5 py-0.5 font-semibold text-success text-[10px]">
          Confirmed Match
        </span>
      );
    case "possible":
      return (
        <span className="rounded bg-warning/20 px-1.5 py-0.5 font-semibold text-warning text-[10px]">
          Possible Match
        </span>
      );
    case "conflict":
      return (
        <span className="rounded bg-destructive/20 px-1.5 py-0.5 font-semibold text-destructive text-[10px]">
          Identity Conflict
        </span>
      );
    case "in-file-duplicate":
      return (
        <span className="rounded bg-destructive/20 px-1.5 py-0.5 font-semibold text-destructive text-[10px]">
          In-File Duplicate
        </span>
      );
    default:
      return null;
  }
}

export function ImportStat({
  label,
  value,
  tone = "default",
}: {
  label: string;
  value: number;
  tone?: "default" | "success" | "destructive" | "warning" | "info";
}) {
  const toneClass =
    tone === "success"
      ? "text-success"
      : tone === "destructive"
        ? "text-destructive"
        : tone === "warning"
          ? "text-warning"
          : tone === "info"
            ? "text-primary"
            : "text-foreground";
  return (
    <div className="rounded-md border border-border bg-card-2 px-2 py-2 text-center">
      <p className={`text-base font-bold tnum ${toneClass}`}>{value}</p>
      <p className="text-[10px] uppercase tracking-wide text-muted">{label}</p>
    </div>
  );
}
