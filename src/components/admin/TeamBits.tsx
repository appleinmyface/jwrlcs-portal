import { Button } from "@/components/ui/button";
import { Pencil, Trash2, Power, Eye, EyeOff, Loader2 } from "lucide-react";
import type { AdminTeam, PublicationState } from "@/lib/supabase/teams";

export function TeamSwatch({ team }: { team: AdminTeam }) {
  const bg = team.primary_color ?? "#365B9C";
  return (
    <span
      className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border text-[10px] font-bold text-white"
      style={{ backgroundColor: bg }}
      aria-hidden="true"
    >
      {team.logo_url ? (
        <img
          src={team.logo_url}
          alt=""
          className="h-full w-full object-contain"
        />
      ) : (
        team.abbreviation.slice(0, 3).toUpperCase()
      )}
    </span>
  );
}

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

export function ActionButtons({
  team,
  busy,
  onEdit,
  onActivate,
  onPublish,
  onDelete,
}: {
  team: AdminTeam;
  busy: boolean;
  onEdit: () => void;
  onActivate: () => void;
  onPublish: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="flex items-center justify-end gap-1">
      <IconBtn label="Edit team" onClick={onEdit} icon={Pencil} />
      <IconBtn
        label={team.is_active ? "Deactivate team" : "Activate team"}
        onClick={onActivate}
        icon={Power}
        busy={busy}
        tone={team.is_active ? "warning" : "success"}
      />
      <IconBtn
        label={
          team.publication_state === "published"
            ? "Unpublish team"
            : "Publish team"
        }
        onClick={onPublish}
        icon={team.publication_state === "published" ? EyeOff : Eye}
        busy={busy}
      />
      <IconBtn
        label="Delete team"
        onClick={onDelete}
        icon={Trash2}
        busy={busy}
        tone="destructive"
      />
    </div>
  );
}

export function MobileActionButtons({
  team,
  busy,
  onEdit,
  onActivate,
  onPublish,
  onDelete,
}: {
  team: AdminTeam;
  busy: boolean;
  onEdit: () => void;
  onActivate: () => void;
  onPublish: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <Button variant="outline" size="sm" onClick={onEdit}>
        <Pencil className="h-3.5 w-3.5" /> Edit
      </Button>
      <Button variant="outline" size="sm" disabled={busy} onClick={onActivate}>
        <Power className="h-3.5 w-3.5" />
        {team.is_active ? "Deactivate" : "Activate"}
      </Button>
      <Button variant="outline" size="sm" disabled={busy} onClick={onPublish}>
        {team.publication_state === "published" ? (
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
        className="text-destructive hover:border-destructive/40"
      >
        <Trash2 className="h-3.5 w-3.5" /> Delete
      </Button>
    </div>
  );
}
