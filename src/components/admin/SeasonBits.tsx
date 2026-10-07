import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { setSeasonPublication, type AdminSeason } from "@/lib/supabase/seasons";
import type { PublicationState } from "@/lib/supabase/teams";

export type ConfirmKind = "publish" | "unpublish" | "archive" | "delete";
export interface ConfirmState {
  kind: ConfirmKind;
  season: AdminSeason;
}

export const statusClass = (s: string | null) =>
  s === "active"
    ? "border-success/30 bg-success/10 text-success"
    : s === "archived"
      ? "border-border bg-muted/30 text-muted"
      : s === "registration" || s === "playoffs"
        ? "border-primary/30 bg-primary/10 text-primary"
        : "border-border bg-muted/30 text-muted";

export const pubClass = (s: PublicationState) =>
  s === "published"
    ? "border-success/30 bg-success/10 text-success"
    : s === "unpublished"
      ? "border-warning/30 bg-warning/10 text-warning"
      : "border-border bg-muted/30 text-muted";

export function fmtDate(v: string | null): string {
  return v ? new Date(v).toLocaleDateString() : "—";
}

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

export function SeasonRow({
  season,
  onEdit,
  onConfirm,
}: {
  season: AdminSeason;
  onEdit: () => void;
  onConfirm: (s: ConfirmState) => void;
}) {
  const { busy, err, run } = useRun(onEdit);
  return (
    <>
      <tr className="border-b border-border/60 last:border-0">
        <td className="px-3 py-3 font-mono text-xs text-foreground">
          {season.season_number ?? "—"}
        </td>
        <td className="px-3 py-3 text-foreground">
          <p className="font-semibold">{season.name}</p>
          <p className="text-xs text-muted">{season.slug ?? "—"}</p>
        </td>
        <td className="px-3 py-3">
          <span
            className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${statusClass(season.status)}`}
          >
            {season.status ?? "—"}
          </span>
        </td>
        <td className="px-3 py-3 text-xs text-muted">
          {fmtDate(season.starts_at)} → {fmtDate(season.ends_at)}
        </td>
        <td className="px-3 py-3 text-xs text-muted">
          {season.max_teams ?? "—"} teams · {season.group_count ?? "—"} groups ·
          Bo{season.regular_season_best_of ?? "—"}
        </td>
        <td className="px-3 py-3 text-xs text-muted">
          {season.max_starters ?? "—"}S / {season.max_substitutes ?? "—"}Sub /{" "}
          {season.max_coaches ?? "—"}C
        </td>
        <td className="px-3 py-3">
          <span
            className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${pubClass(season.publication_state)}`}
          >
            {season.publication_state}
          </span>
        </td>
        <td className="px-3 py-3">
          <div className="flex items-center justify-end gap-1">
            <RowBtn label="Edit season" onClick={onEdit} icon="✎" />
            {season.publication_state === "published" ? (
              <RowBtn
                label="Unpublish season"
                disabled={busy}
                onClick={() => onConfirm({ kind: "unpublish", season })}
                icon="⊙"
              />
            ) : (
              <RowBtn
                label="Publish season"
                disabled={busy}
                onClick={() =>
                  run(() => setSeasonPublication(season.id, "published"))
                }
                icon="⊙"
              />
            )}
            {season.status !== "archived" && (
              <RowBtn
                label="Archive season"
                disabled={busy}
                onClick={() => onConfirm({ kind: "archive", season })}
                icon="📦"
              />
            )}
            <RowBtn
              label="Delete season"
              disabled={busy}
              onClick={() => onConfirm({ kind: "delete", season })}
              icon="🗑"
              tone="destructive"
            />
          </div>
        </td>
      </tr>
      {err && (
        <tr>
          <td colSpan={8} className="px-3 py-2">
            <Alert variant="destructive">
              <AlertDescription>{err}</AlertDescription>
            </Alert>
          </td>
        </tr>
      )}
    </>
  );
}

export function SeasonCard({
  season,
  onEdit,
  onConfirm,
}: {
  season: AdminSeason;
  onEdit: () => void;
  onConfirm: (s: ConfirmState) => void;
}) {
  const { busy, err, run } = useRun(onEdit);
  return (
    <Card className="border-border bg-card-grad card-edge">
      <CardContent className="space-y-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="font-mono text-xs text-foreground">
            Season {season.season_number ?? "—"}
          </p>
          <span
            className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${statusClass(season.status)}`}
          >
            {season.status ?? "—"}
          </span>
        </div>
        <p className="text-sm font-semibold text-foreground">{season.name}</p>
        <p className="text-xs text-muted">
          {fmtDate(season.starts_at)} → {fmtDate(season.ends_at)}
        </p>
        <p className="text-xs text-muted">
          {season.max_teams ?? "—"} teams · {season.group_count ?? "—"} groups ·
          Bo{season.regular_season_best_of ?? "—"}
        </p>
        <p className="text-xs text-muted">
          Roster: {season.max_starters ?? "—"} starters /{" "}
          {season.max_substitutes ?? "—"} subs / {season.max_coaches ?? "—"}{" "}
          coaches
        </p>
        <div className="flex flex-wrap gap-2">
          <span
            className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${pubClass(season.publication_state)}`}
          >
            {season.publication_state}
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
          {season.publication_state === "published" ? (
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => onConfirm({ kind: "unpublish", season })}
            >
              ⊙ Unpublish
            </Button>
          ) : (
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() =>
                run(() => setSeasonPublication(season.id, "published"))
              }
            >
              ⊙ Publish
            </Button>
          )}
          {season.status !== "archived" && (
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => onConfirm({ kind: "archive", season })}
            >
              📦 Archive
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => onConfirm({ kind: "delete", season })}
            className="text-destructive hover:border-destructive/40"
          >
            🗑 Delete
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
