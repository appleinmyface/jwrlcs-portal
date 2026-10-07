/**
 * Roster membership row components for the team roster card.
 *
 * MembershipRow: active roster member with all action buttons (captain,
 * status, publication, remove-from-roster, permanently-delete, edit).
 * FormerMemberRow: released/traded/inactive/expired members — never counts
 * toward roster limits or captain selection, but supports edit + permanent
 * delete.
 *
 * Publication state is shown as a badge beside every member, with a
 * Publish/Unpublish/Republish control. The control opens a dialog that
 * verifies the full parent publication chain before claiming visibility.
 */
import { useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Loader2,
  Crown,
  Trash2,
  RotateCw,
  UserMinus,
  Pencil,
  Send,
  EyeOff,
} from "lucide-react";
import type {
  MembershipRole,
  RosterMembership,
  SeasonTeam,
} from "@/lib/supabase/rosters";
import {
  assignCaptain,
  removeCaptain,
  setMembershipStatus,
  deleteMembership,
} from "@/lib/supabase/rosterMutations";
import { MembershipPublicationDialog } from "./MembershipPublicationDialog";

function PubBadge({ state }: { state: RosterMembership["publication_state"] }) {
  const cls =
    state === "published"
      ? "border-success/30 bg-success/10 text-success"
      : state === "unpublished"
        ? "border-warning/30 bg-warning/10 text-warning"
        : "border-border bg-muted/30 text-muted";
  return (
    <span
      className={`rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${cls}`}
    >
      {state}
    </span>
  );
}

export function MembershipRow({
  membership,
  seasonTeam,
  isOnlyCaptain,
  canAssignCaptain,
  isOwner,
  onChanged,
  onRemoveFromRoster,
  onDeleteDraft,
  onEdit,
}: {
  membership: RosterMembership;
  seasonTeam: SeasonTeam;
  isOnlyCaptain: boolean;
  canAssignCaptain: boolean;
  isOwner: boolean;
  onChanged: () => void;
  onRemoveFromRoster: () => void;
  onDeleteDraft: () => void;
  onEdit: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pubAction, setPubAction] = useState<
    "publish" | "unpublish" | "republish" | null
  >(null);

  const run = async (fn: () => Promise<{ error: string | null }>) => {
    setBusy(true);
    setErr(null);
    const { error } = await fn();
    setBusy(false);
    if (error) {
      setErr(error);
      return;
    }
    onChanged();
  };

  const pubLabel =
    membership.publication_state === "published"
      ? "Unpublish"
      : membership.publication_state === "unpublished"
        ? "Republish"
        : "Publish";
  const pubActionType: "publish" | "unpublish" | "republish" =
    membership.publication_state === "published"
      ? "unpublish"
      : membership.publication_state === "unpublished"
        ? "republish"
        : "publish";

  return (
    <div className="rounded-md border border-border/60 bg-card-2 px-3 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-foreground">
            {membership.player?.display_name ?? "Unknown player"}
          </p>
          <p className="text-xs text-muted">
            <span className="capitalize">{membership.membership_role}</span> ·{" "}
            {membership.membership_status}
            {membership.is_captain && " · captain"}
          </p>
        </div>
        {membership.is_captain && (
          <span className="rounded border border-warning/40 bg-warning/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-warning">
            <Crown className="mr-0.5 inline h-3 w-3" />
            Captain
          </span>
        )}
        <PubBadge state={membership.publication_state} />
        <div className="flex flex-wrap items-center gap-1">
          {!membership.is_captain && (
            <ActBtn
              label="Assign captain"
              disabled={busy || !canAssignCaptain}
              onClick={() =>
                run(() => assignCaptain(membership.id, seasonTeam.id))
              }
              icon={<Crown className="h-3 w-3" />}
            />
          )}
          {membership.is_captain && !isOnlyCaptain && (
            <ActBtn
              label="Remove captain"
              disabled={busy}
              onClick={() => run(() => removeCaptain(membership.id))}
              icon="×"
            />
          )}
          {membership.membership_status === "active" && (
            <ActBtn
              label="Deactivate"
              disabled={busy}
              onClick={() =>
                run(() => setMembershipStatus(membership.id, "inactive"))
              }
              icon="⏸"
            />
          )}
          {membership.membership_status === "inactive" && (
            <ActBtn
              label="Activate"
              disabled={busy}
              onClick={() =>
                run(() => setMembershipStatus(membership.id, "active"))
              }
              icon="▶"
            />
          )}
          {(membership.membership_status === "active" ||
            membership.membership_status === "proposed" ||
            membership.membership_status === "inactive") && (
            <>
              <ActBtn
                label="Release"
                disabled={busy}
                onClick={() =>
                  run(() => setMembershipStatus(membership.id, "released"))
                }
                icon="↗"
              />
              <ActBtn
                label="Mark traded"
                disabled={busy}
                onClick={() =>
                  run(() => setMembershipStatus(membership.id, "traded"))
                }
                icon={<RotateCw className="h-3 w-3" />}
              />
            </>
          )}
          <ActBtn
            label="Edit membership"
            disabled={busy}
            onClick={onEdit}
            icon={<Pencil className="h-3 w-3" />}
          />
          <ActBtn
            label="Remove from roster"
            disabled={busy}
            onClick={onRemoveFromRoster}
            icon={<UserMinus className="h-3 w-3" />}
            tone="warning"
          />
          <ActBtn
            label={pubLabel}
            disabled={busy}
            onClick={() => setPubAction(pubActionType)}
            icon={
              pubActionType === "unpublish" ? (
                <EyeOff className="h-3 w-3" />
              ) : (
                <Send className="h-3 w-3" />
              )
            }
          />
          <ActBtn
            label="Permanently delete membership"
            disabled={busy}
            onClick={onDeleteDraft}
            icon={<Trash2 className="h-3 w-3" />}
            tone="destructive"
          />
          {membership.membership_status === "proposed" && (
            <ActBtn
              label="Delete proposed"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  if (!confirm("Delete this unused proposed draft membership?"))
                    return { error: null };
                  return deleteMembership(membership.id);
                })
              }
              icon={<Trash2 className="h-3 w-3" />}
              tone="destructive"
            />
          )}
          {busy && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted" />}
        </div>
      </div>
      {err && (
        <Alert variant="destructive" className="mt-2 py-2">
          <AlertDescription className="text-xs">{err}</AlertDescription>
        </Alert>
      )}
      {pubAction && (
        <MembershipPublicationDialog
          membership={membership}
          seasonTeam={seasonTeam}
          action={pubAction}
          onClose={() => setPubAction(null)}
          onDone={(msg) => {
            setPubAction(null);
            onChanged();
            // surface a transient success via the parent flash by re-running
            // onChanged; the parent toast handles messaging.
            void msg;
          }}
        />
      )}
    </div>
  );
}

export function FormerMemberRow({
  membership,
  seasonTeam,
  isOwner,
  onDeleteTest,
  onEdit,
}: {
  membership: RosterMembership;
  seasonTeam: SeasonTeam;
  isOwner: boolean;
  onDeleteTest?: () => void;
  onEdit?: () => void;
}) {
  const [pubAction, setPubAction] = useState<
    "publish" | "unpublish" | "republish" | null
  >(null);
  const pubLabel =
    membership.publication_state === "published"
      ? "Unpublish"
      : membership.publication_state === "unpublished"
        ? "Republish"
        : "Publish";
  const pubActionType: "publish" | "unpublish" | "republish" =
    membership.publication_state === "published"
      ? "unpublish"
      : membership.publication_state === "unpublished"
        ? "republish"
        : "publish";

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border border-border/40 bg-muted/10 px-3 py-2 opacity-80">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-foreground">
          {membership.player?.display_name ?? "Unknown player"}
        </p>
        <p className="text-xs text-muted">
          <span className="capitalize">{membership.membership_role}</span> ·{" "}
          {membership.membership_status}
          {membership.joined_at &&
            ` · joined ${new Date(membership.joined_at).toLocaleDateString()}`}
          {membership.ended_at &&
            ` · ended ${new Date(membership.ended_at).toLocaleDateString()}`}
        </p>
      </div>
      <PubBadge state={membership.publication_state} />
      {onEdit && (
        <button
          type="button"
          aria-label="Edit membership"
          title="Edit membership"
          onClick={onEdit}
          className="touch-target inline-flex h-7 w-7 items-center justify-center rounded border border-border bg-card-2 text-xs text-muted transition-colors hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Pencil className="h-3 w-3" />
        </button>
      )}
      <button
        type="button"
        aria-label={pubLabel}
        title={pubLabel}
        onClick={() => setPubAction(pubActionType)}
        className="touch-target inline-flex h-7 w-7 items-center justify-center rounded border border-border bg-card-2 text-xs text-muted transition-colors hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {pubActionType === "unpublish" ? (
          <EyeOff className="h-3 w-3" />
        ) : (
          <Send className="h-3 w-3" />
        )}
      </button>
      {onDeleteTest && (
        <button
          type="button"
          aria-label="Permanently delete membership"
          title="Permanently delete membership"
          onClick={onDeleteTest}
          className="touch-target inline-flex h-7 w-7 items-center justify-center rounded border border-border bg-card-2 text-xs text-destructive transition-colors hover:border-destructive/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Trash2 className="h-3 w-3" />
        </button>
      )}
      {pubAction && (
        <MembershipPublicationDialog
          membership={membership}
          seasonTeam={seasonTeam}
          action={pubAction}
          onClose={() => setPubAction(null)}
          onDone={() => {
            setPubAction(null);
          }}
        />
      )}
    </div>
  );
}

function ActBtn({
  label,
  disabled,
  onClick,
  icon,
  tone,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  tone?: "destructive" | "warning";
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={`touch-target inline-flex h-7 w-7 items-center justify-center rounded border border-border bg-card-2 text-xs transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 ${
        tone === "destructive"
          ? "text-destructive hover:border-destructive/40"
          : tone === "warning"
            ? "text-warning hover:border-warning/40"
            : "text-muted hover:text-foreground"
      }`}
    >
      {icon}
    </button>
  );
}

// Re-export to satisfy any existing importers of the role order helper.
export const roleOrder: Record<MembershipRole, number> = {
  starter: 0,
  substitute: 1,
  coach: 2,
};
