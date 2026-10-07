import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Pencil, Trash2, Power, Eye, EyeOff, Loader2 } from "lucide-react";
import type {
  AdminPlayer,
  PublicationState,
  PlayerGameAccount,
} from "@/lib/supabase/players";
import type { MembershipRole, MembershipStatus } from "@/lib/supabase/rosters";

/** Reusable pill for active/inactive state. */
export function StatePill({
  on,
  onLabel,
  offLabel,
}: {
  on: boolean;
  onLabel: string;
  offLabel: string;
}) {
  return (
    <span
      className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
        on
          ? "border-success/30 bg-success/10 text-success"
          : "border-border bg-muted/30 text-muted"
      }`}
    >
      {on ? onLabel : offLabel}
    </span>
  );
}

export function PubPill({ state }: { state: PublicationState }) {
  const map: Record<PublicationState, string> = {
    draft: "border-border bg-muted/30 text-muted",
    published: "border-success/30 bg-success/10 text-success",
    unpublished: "border-warning/30 bg-warning/10 text-warning",
  };
  return (
    <span
      className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${map[state]}`}
    >
      {state}
    </span>
  );
}

export function RoleBadge({ role }: { role: MembershipRole }) {
  const map: Record<MembershipRole, string> = {
    starter: "border-primary/30 bg-primary/10 text-primary",
    substitute: "border-secondary/30 bg-secondary/10 text-secondary",
    coach: "border-warning/30 bg-warning/10 text-warning",
  };
  return (
    <span
      className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${map[role]}`}
    >
      {role}
    </span>
  );
}

export function StatusBadge({ status }: { status: MembershipStatus }) {
  const active = status === "active" || status === "proposed";
  return (
    <span
      className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
        active
          ? "border-success/30 bg-success/10 text-success"
          : "border-border bg-muted/30 text-muted"
      }`}
    >
      {status}
    </span>
  );
}

export function CaptainBadge() {
  return (
    <span className="rounded border border-warning/40 bg-warning/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-warning">
      Captain
    </span>
  );
}

export function PlatformPill({ account }: { account: PlayerGameAccount }) {
  const primary = account.is_primary;
  return (
    <span
      className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
        primary
          ? "border-primary/30 bg-primary/10 text-primary"
          : "border-border bg-muted/30 text-muted"
      }`}
    >
      {account.platform}
      {primary ? " · primary" : ""}
    </span>
  );
}

export function IconBtn({
  label,
  onClick,
  icon: Icon,
  busy,
  tone = "default",
}: {
  label: string;
  onClick: () => void;
  icon: typeof Pencil;
  busy?: boolean;
  tone?: "default" | "warning" | "success" | "destructive";
}) {
  const toneClass =
    tone === "destructive"
      ? "text-destructive hover:border-destructive/40"
      : tone === "warning"
        ? "text-warning hover:border-warning/40"
        : tone === "success"
          ? "text-success hover:border-success/40"
          : "text-muted hover:text-foreground";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      aria-label={label}
      className={`touch-target inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-card-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 ${toneClass}`}
    >
      {busy ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
      ) : (
        <Icon className="h-3.5 w-3.5" />
      )}
    </button>
  );
}

export function PlayerActionButtons({
  player,
  busy,
  onEdit,
  onDetail,
  onActivate,
  onPublish,
  onDelete,
}: {
  player: AdminPlayer;
  busy: boolean;
  onEdit: () => void;
  onDetail: () => void;
  onActivate: () => void;
  onPublish: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="flex items-center justify-end gap-1">
      <IconBtn label="View player details" onClick={onDetail} icon={Eye} />
      <IconBtn label="Edit player" onClick={onEdit} icon={Pencil} />
      <IconBtn
        label={player.is_active ? "Deactivate player" : "Activate player"}
        onClick={onActivate}
        icon={Power}
        busy={busy}
        tone={player.is_active ? "warning" : "success"}
      />
      <IconBtn
        label={
          player.publication_state === "published"
            ? "Unpublish player"
            : "Publish player"
        }
        onClick={onPublish}
        icon={player.publication_state === "published" ? EyeOff : Eye}
        busy={busy}
      />
      <IconBtn
        label="Delete player"
        onClick={onDelete}
        icon={Trash2}
        busy={busy}
        tone="destructive"
      />
    </div>
  );
}

export function PlayerMobileActions({
  player,
  busy,
  onEdit,
  onDetail,
  onActivate,
  onPublish,
  onDelete,
}: {
  player: AdminPlayer;
  busy: boolean;
  onEdit: () => void;
  onDetail: () => void;
  onActivate: () => void;
  onPublish: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <Button variant="outline" size="sm" onClick={onDetail}>
        <Eye className="h-3.5 w-3.5" /> Details
      </Button>
      <Button variant="outline" size="sm" onClick={onEdit}>
        <Pencil className="h-3.5 w-3.5" /> Edit
      </Button>
      <Button variant="outline" size="sm" disabled={busy} onClick={onActivate}>
        <Power className="h-3.5 w-3.5" />
        {player.is_active ? "Deactivate" : "Activate"}
      </Button>
      <Button variant="outline" size="sm" disabled={busy} onClick={onPublish}>
        {player.publication_state === "published" ? (
          <>
            <EyeOff className="h-3.5 w-3.5" /> Unpublish
          </>
        ) : (
          <>
            <Eye className="h-3.5 w-3.5" /> Publish
          </>
        )}
      </Button>
      <Button
        variant="outline"
        size="sm"
        disabled={busy}
        onClick={onDelete}
        className="col-span-2 text-destructive hover:border-destructive/40"
      >
        <Trash2 className="h-3.5 w-3.5" /> Delete
      </Button>
    </div>
  );
}

export function ConfirmDialog({
  title,
  description,
  tone = "default",
  confirmLabel = "Confirm",
  onClose,
  onConfirm,
}: {
  title: string;
  description: string;
  tone?: "default" | "destructive";
  confirmLabel?: string;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <SimpleConfirm
      title={title}
      description={description}
      tone={tone}
      confirmLabel={confirmLabel}
      onClose={onClose}
      onConfirm={onConfirm}
    />
  );
}

export function SimpleConfirm({
  title,
  description,
  tone = "default",
  confirmLabel = "Confirm",
  onClose,
  onConfirm,
}: {
  title: string;
  description: string;
  tone?: "default" | "destructive";
  confirmLabel?: string;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md border-border bg-card">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Power className="h-5 w-5 text-warning" /> {title}
          </DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant={tone === "destructive" ? "destructive" : "default"}
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await onConfirm();
              setBusy(false);
              onClose();
            }}
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
