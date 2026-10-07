/**
 * ScheduleBits — extracted schedule row/card components and helpers.
 * Keeps AdminSchedule.tsx under the line limit.
 */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { SimpleConfirm } from "@/components/admin/PlayerBits";
import {
  setMatchStatus,
  setMatchPublication,
  type AdminMatch,
} from "@/lib/supabase/schedule";

export interface ConfirmState {
  kind: "postpone" | "cancel" | "unpublish";
  match: AdminMatch;
}

export const statusClass = (s: string) =>
  s === "completed"
    ? "border-success/30 bg-success/10 text-success"
    : s === "in_progress"
      ? "border-primary/30 bg-primary/10 text-primary"
      : s === "postponed" || s === "cancelled" || s === "forfeit"
        ? "border-warning/30 bg-warning/10 text-warning"
        : "border-border bg-muted/30 text-muted";

export const pubClass = (s: string) =>
  s === "published"
    ? "border-success/30 bg-success/10 text-success"
    : s === "unpublished"
      ? "border-warning/30 bg-warning/10 text-warning"
      : "border-border bg-muted/30 text-muted";

export function teamLabel(m: AdminMatch, side: "home" | "away"): string {
  const ref = side === "home" ? m.home_team : m.away_team;
  const t = ref?.team as { name: string; abbreviation: string } | undefined;
  return t?.name ?? t?.abbreviation ?? "—";
}

/** Shared loading/error runner for per-row actions. */
export function useRun(onRefresh: () => void) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const run = async (fn: () => Promise<{ error: string | null }>) => {
    setBusy(true);
    setErr(null);
    const { error } = await fn();
    setBusy(false);
    if (error) {
      setErr(error);
      return;
    }
    onRefresh();
  };
  return { busy, err, run };
}

export function RowBtn({
  label,
  onClick,
  icon,
  disabled,
  tone,
}: {
  label: string;
  onClick: () => void;
  icon: string;
  disabled?: boolean;
  tone?: "destructive";
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={`touch-target inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-card-2 text-xs transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 ${tone === "destructive" ? "text-destructive hover:border-destructive/40" : "text-muted hover:text-foreground"}`}
    >
      {icon}
    </button>
  );
}

export function MatchRow({
  match,
  onEdit,
  onRefresh,
  onConfirm,
  onDelete,
}: {
  match: AdminMatch;
  onEdit: () => void;
  onRefresh: () => void;
  onConfirm: (s: ConfirmState) => void;
  onDelete: () => void;
}) {
  const { busy, err, run } = useRun(onRefresh);
  return (
    <>
      <tr className="border-b border-border/60 last:border-0">
        <td className="px-3 py-3 font-mono text-xs text-foreground">
          {match.match_code}
        </td>
        <td className="px-3 py-3 text-muted">
          {match.round_number ? `Week ${match.round_number}` : "—"}
        </td>
        <td className="px-3 py-3 text-muted">
          {match.group_code ? `Group ${match.group_code}` : "—"}
        </td>
        <td className="px-3 py-3 capitalize text-muted">
          {match.phase.replace("_", " ")}
        </td>
        <td className="px-3 py-3 text-foreground">
          {teamLabel(match, "home")} vs {teamLabel(match, "away")}
        </td>
        <td className="px-3 py-3 text-muted">Bo{match.best_of}</td>
        <td className="px-3 py-3 text-muted">
          {match.scheduled_at
            ? new Date(match.scheduled_at).toLocaleString()
            : "TBD"}
        </td>
        <td className="px-3 py-3">
          <span
            className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${statusClass(match.status)}`}
          >
            {match.status.replace("_", " ")}
          </span>
        </td>
        <td className="px-3 py-3">
          <span
            className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${pubClass(match.publication_state)}`}
          >
            {match.publication_state}
          </span>
        </td>
        <td className="px-3 py-3">
          <div className="flex items-center justify-end gap-1">
            <RowBtn label="Edit match" onClick={onEdit} icon="✎" />
            {match.status === "scheduled" && (
              <RowBtn
                label="Postpone match"
                disabled={busy}
                onClick={() => onConfirm({ kind: "postpone", match })}
                icon="⏰"
              />
            )}
            {(match.status === "scheduled" || match.status === "postponed") && (
              <RowBtn
                label="Cancel match"
                disabled={busy}
                onClick={() => onConfirm({ kind: "cancel", match })}
                icon="✕"
                tone="destructive"
              />
            )}
            {match.publication_state === "published" ? (
              <RowBtn
                label="Unpublish match"
                disabled={busy}
                onClick={() => onConfirm({ kind: "unpublish", match })}
                icon="⊙"
              />
            ) : (
              <RowBtn
                label="Publish match"
                disabled={busy}
                onClick={() =>
                  run(() => setMatchPublication(match.id, "published"))
                }
                icon="⊙"
              />
            )}
            <RowBtn
              label={`Delete match ${match.match_code}`}
              disabled={busy}
              onClick={onDelete}
              icon="🗑"
              tone="destructive"
            />
          </div>
        </td>
      </tr>
      {err && (
        <tr>
          <td colSpan={10} className="px-3 py-2">
            <Alert variant="destructive">
              <AlertDescription>{err}</AlertDescription>
            </Alert>
          </td>
        </tr>
      )}
    </>
  );
}

export function MatchCard({
  match,
  onEdit,
  onRefresh,
  onConfirm,
  onDelete,
}: {
  match: AdminMatch;
  onEdit: () => void;
  onRefresh: () => void;
  onConfirm: (s: ConfirmState) => void;
  onDelete: () => void;
}) {
  const { busy, err, run } = useRun(onRefresh);
  return (
    <Card className="border-border bg-card-grad card-edge">
      <CardContent className="space-y-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="font-mono text-xs text-foreground">
            {match.match_code}
          </p>
          <span
            className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${statusClass(match.status)}`}
          >
            {match.status.replace("_", " ")}
          </span>
        </div>
        <p className="truncate text-sm font-semibold text-foreground">
          {teamLabel(match, "home")} vs {teamLabel(match, "away")}
        </p>
        <p className="text-xs text-muted">
          {match.round_number ? `Week ${match.round_number} · ` : ""}
          {match.group_code ? `Group ${match.group_code} · ` : ""}
          Bo{match.best_of} · {match.phase.replace("_", " ")} ·{" "}
          {match.scheduled_at
            ? new Date(match.scheduled_at).toLocaleString()
            : "TBD"}
        </p>
        <div className="flex flex-wrap gap-2">
          <span
            className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${pubClass(match.publication_state)}`}
          >
            {match.publication_state}
          </span>
        </div>
        {err && (
          <Alert variant="destructive">
            <AlertDescription>{err}</AlertDescription>
          </Alert>
        )}
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" size="sm" onClick={onEdit}>
            ✎ Edit
          </Button>
          {match.publication_state === "published" ? (
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => onConfirm({ kind: "unpublish", match })}
            >
              ⊙ Unpublish
            </Button>
          ) : (
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() =>
                run(() => setMatchPublication(match.id, "published"))
              }
            >
              ⊙ Publish
            </Button>
          )}
          {match.status === "scheduled" && (
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => onConfirm({ kind: "postpone", match })}
            >
              ⏰ Postpone
            </Button>
          )}
          {(match.status === "scheduled" || match.status === "postponed") && (
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => onConfirm({ kind: "cancel", match })}
              className="text-destructive hover:border-destructive/40"
            >
              ✕ Cancel
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={onDelete}
            className="col-span-2 text-destructive hover:border-destructive/40"
          >
            🗑 Delete
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

// Re-export for callers that previously imported these from AdminSchedule.
// NOTE: deleteMatch (legacy direct table delete) is intentionally NOT
// re-exported. All match deletion now flows through the shared
// MatchDeletionDialog -> preview_match_deletion / delete_matches_cascade RPCs.
export { setMatchStatus, setMatchPublication };

/** Single-match confirmation dialog (postpone/cancel/unpublish only).
 *
 * Match deletion is intentionally NOT handled here. All deletion flows
 * through the shared MatchDeletionDialog (preview_match_deletion +
 * delete_matches_cascade RPCs) to avoid legacy direct table deletes.
 */
export function MatchConfirmDialog({
  confirm,
  onClose,
  onDone,
}: {
  confirm: ConfirmState | null;
  onClose: () => void;
  onDone: () => void;
}) {
  if (!confirm) return null;
  const { match, kind } = confirm;
  return (
    <SimpleConfirm
      title={
        kind === "postpone"
          ? "Postpone match"
          : kind === "cancel"
            ? "Cancel match"
            : "Unpublish match"
      }
      description={
        kind === "postpone"
          ? `Postpone "${match.match_code}"?`
          : kind === "cancel"
            ? `Cancel "${match.match_code}"?`
            : `Unpublish "${match.match_code}"? It will no longer be publicly visible.`
      }
      confirmLabel="Confirm"
      onClose={onClose}
      onConfirm={async () => {
        const fn =
          kind === "postpone"
            ? setMatchStatus(match.id, "postponed")
            : kind === "cancel"
              ? setMatchStatus(match.id, "cancelled")
              : setMatchPublication(match.id, "unpublished");
        const { error } = await fn;
        if (!error) onDone();
      }}
    />
  );
}

/** Bulk publish/unpublish confirmation dialog. */
export function BulkConfirmDialog({
  kind,
  count,
  onClose,
  onConfirm,
}: {
  kind: "publish-all" | "unpublish-all" | null;
  count: number;
  onClose: () => void;
  onConfirm: () => void;
}) {
  if (!kind) return null;
  return (
    <SimpleConfirm
      title={
        kind === "publish-all"
          ? "Publish all group matches"
          : "Unpublish all group matches"
      }
      description={
        kind === "publish-all"
          ? `Publish all ${count} group-stage matches for this season? This sets publication_state to published.`
          : `Unpublish all ${count} group-stage matches for this season? They will no longer be publicly visible.`
      }
      confirmLabel="Confirm"
      onClose={onClose}
      onConfirm={onConfirm}
    />
  );
}
