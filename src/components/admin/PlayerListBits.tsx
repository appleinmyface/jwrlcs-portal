/**
 * Player list row/card helpers extracted from AdminPlayers to keep the page
 * file within size limits. Shared `useRun` hook plus desktop `PlayerRow` and
 * mobile `PlayerCard`.
 */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { UserCog } from "lucide-react";
import {
  setPlayerActive,
  setPlayerPublication,
  type AdminPlayer,
  type PublicationState,
} from "@/lib/supabase/players";

export type ActiveFilter = "all" | "active" | "inactive";
export type PubFilter = "all" | PublicationState;
export type ConfirmKind = "delete" | "deactivate" | "unpublish";
export interface ConfirmState {
  kind: ConfirmKind;
  player: AdminPlayer;
}

export const pubClass = (s: PublicationState) =>
  s === "published"
    ? "border-success/30 bg-success/10 text-success"
    : s === "unpublished"
      ? "border-warning/30 bg-warning/10 text-warning"
      : "border-border bg-muted/30 text-muted";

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

export function PlayerRow({
  player,
  onEdit,
  onDetail,
  onRefresh,
  onConfirm,
}: {
  player: AdminPlayer;
  onEdit: () => void;
  onDetail: () => void;
  onRefresh: () => void;
  onConfirm: (s: ConfirmState) => void;
}) {
  const { busy, err, run } = useRun(onRefresh);
  return (
    <>
      <tr className="border-b border-border/60 last:border-0">
        <td className="px-4 py-3">
          <button
            type="button"
            onClick={onDetail}
            className="font-semibold text-foreground hover:text-primary"
          >
            {player.display_name}
          </button>
        </td>
        <td className="px-3 py-3 text-muted">{player.slug}</td>
        <td className="px-3 py-3 text-muted">
          {player.official_jwrl_rating ?? "—"}
        </td>
        <td className="px-3 py-3">
          <span
            className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${player.is_active ? "border-success/30 bg-success/10 text-success" : "border-border bg-muted/30 text-muted"}`}
          >
            {player.is_active ? "Active" : "Inactive"}
          </span>
        </td>
        <td className="px-3 py-3">
          <span
            className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${pubClass(player.publication_state)}`}
          >
            {player.publication_state}
          </span>
        </td>
        <td className="px-3 py-3">
          <div className="flex items-center justify-end gap-1">
            <RowBtn label="View details" onClick={onDetail} icon="👁" />
            <RowBtn label="Edit player" onClick={onEdit} icon="✎" />
            <RowBtn
              label={player.is_active ? "Deactivate player" : "Activate player"}
              disabled={busy}
              onClick={() =>
                player.is_active
                  ? onConfirm({ kind: "deactivate", player })
                  : run(() => setPlayerActive(player.id, true))
              }
              icon="⏻"
            />
            <RowBtn
              label={
                player.publication_state === "published"
                  ? "Unpublish player"
                  : "Publish player"
              }
              disabled={busy}
              onClick={() =>
                player.publication_state === "published"
                  ? onConfirm({ kind: "unpublish", player })
                  : run(() => setPlayerPublication(player.id, "published"))
              }
              icon="⊙"
            />
            <RowBtn
              label="Delete player"
              disabled={busy}
              onClick={() => onConfirm({ kind: "delete", player })}
              icon="🗑"
              tone="destructive"
            />
          </div>
        </td>
      </tr>
      {err && (
        <tr>
          <td colSpan={6} className="px-4 py-2">
            <Alert variant="destructive">
              <AlertDescription>{err}</AlertDescription>
            </Alert>
          </td>
        </tr>
      )}
    </>
  );
}

function RowBtn({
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
      onClick={onClick}
      disabled={disabled}
      className={`touch-target inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-card-2 text-xs transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 ${
        tone === "destructive"
          ? "text-destructive hover:border-destructive/40"
          : "text-muted hover:text-foreground"
      }`}
    >
      {icon}
    </button>
  );
}

export function PlayerCard({
  player,
  onEdit,
  onDetail,
  onRefresh,
  onConfirm,
}: {
  player: AdminPlayer;
  onEdit: () => void;
  onDetail: () => void;
  onRefresh: () => void;
  onConfirm: (s: ConfirmState) => void;
}) {
  const { busy, err, run } = useRun(onRefresh);
  return (
    <Card className="border-border bg-card-grad card-edge">
      <CardContent className="space-y-3 p-4">
        <button
          type="button"
          onClick={onDetail}
          className="min-w-0 flex-1 truncate text-left font-semibold text-foreground hover:text-primary"
        >
          {player.display_name}
        </button>
        <p className="truncate text-xs text-muted">
          {player.slug} · Rating {player.official_jwrl_rating ?? "—"}
        </p>
        <div className="flex flex-wrap gap-2">
          <span
            className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${player.is_active ? "border-success/30 bg-success/10 text-success" : "border-border bg-muted/30 text-muted"}`}
          >
            {player.is_active ? "Active" : "Inactive"}
          </span>
          <span
            className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${pubClass(player.publication_state)}`}
          >
            {player.publication_state}
          </span>
        </div>
        {err && (
          <Alert variant="destructive">
            <AlertDescription>{err}</AlertDescription>
          </Alert>
        )}
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" size="sm" onClick={onDetail}>
            <UserCog className="h-3.5 w-3.5" /> Details
          </Button>
          <Button variant="outline" size="sm" onClick={onEdit}>
            ✎ Edit
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() =>
              player.is_active
                ? onConfirm({ kind: "deactivate", player })
                : run(() => setPlayerActive(player.id, true))
            }
          >
            ⏻ {player.is_active ? "Deactivate" : "Activate"}
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() =>
              player.publication_state === "published"
                ? onConfirm({ kind: "unpublish", player })
                : run(() => setPlayerPublication(player.id, "published"))
            }
          >
            ⊙{" "}
            {player.publication_state === "published" ? "Unpublish" : "Publish"}
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => onConfirm({ kind: "delete", player })}
            className="col-span-2 text-destructive hover:border-destructive/40"
          >
            🗑 Delete
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
