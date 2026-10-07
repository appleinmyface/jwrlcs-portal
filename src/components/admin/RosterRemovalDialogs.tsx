/**
 * Confirmation dialogs for roster removal operations. Each operation is a
 * distinct, confirmed action — never combined into one unsafe delete.
 *
 * - RemovePlayerDialog: updates a membership (released/inactive) with a
 *   chosen departure date, never deletes the players row. Preserves history.
 * - DeleteTestMembershipDialog: permanently deletes a never-published test
 *   membership after fail-closed dependency + audit_log ever-published checks.
 *
 * RemoveTeamFromSeasonDialog (incl. owner-only force-delete) lives in
 * ./SeasonTeamRemovalDialog.
 */
import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2, UserMinus, Trash2 } from "lucide-react";
import type { RosterMembership, SeasonTeam } from "@/lib/supabase/rosters";
import {
  removePlayerFromRoster,
  countMembershipDependencies,
  deleteDraftMembership,
  type MembershipDeps,
} from "@/lib/supabase/rosters";

// Label is imported above and used by the owner-confirmation name field.

/* ── Remove Player from Roster ── */

export function RemovePlayerDialog({
  membership,
  seasonTeam,
  onClose,
  onDone,
}: {
  membership: RosterMembership;
  seasonTeam: SeasonTeam;
  onClose: () => void;
  onDone: (msg: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [departure, setDeparture] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );

  const submit = async () => {
    setBusy(true);
    setError(null);
    const { error } = await removePlayerFromRoster(
      membership.id,
      membership.membership_role,
      departure,
    );
    setBusy(false);
    if (error) {
      setError(error);
      return;
    }
    onDone("Player removed from roster.");
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-w-md border-border bg-card">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UserMinus className="h-5 w-5 text-warning" /> Remove from Roster
          </DialogTitle>
          <DialogDescription className="space-y-1">
            <span className="block">
              <strong className="text-foreground">
                {membership.player?.display_name ?? "Player"}
              </strong>{" "}
              · {seasonTeam.team.name} · Season {seasonTeam.season_id}
            </span>
            <span className="block">
              Current role:{" "}
              <span className="capitalize">{membership.membership_role}</span>
            </span>
            <span className="block">
              The player profile will remain available in the player pool.
              {membership.is_captain && " Captain status will be cleared."}
            </span>
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="departure-date">Effective Departure Date</Label>
          <Input
            id="departure-date"
            type="date"
            value={departure}
            onChange={(e) => setDeparture(e.target.value)}
            disabled={busy}
          />
          <p className="text-xs text-muted">
            This date represents when the player actually leaves the team. The
            membership will be preserved under Former Members.
          </p>
        </div>
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="destructive" disabled={busy} onClick={submit}>
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              "Remove from roster"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ── Permanently Delete Membership (owner-only) ── */

export function DeleteDraftMembershipDialog({
  membership,
  isOwner,
  onClose,
  onDone,
}: {
  membership: RosterMembership;
  isOwner: boolean;
  onClose: () => void;
  onDone: (msg: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deps, setDeps] = useState<MembershipDeps | null>(null);
  const [ack, setAck] = useState(false);
  const [confirmName, setConfirmName] = useState("");

  useEffect(() => {
    let active = true;
    (async () => {
      const res = await countMembershipDependencies(membership.id);
      if (!active) return;
      setDeps(res);
      if (res.error) setError(res.error);
    })();
    return () => {
      active = false;
    };
  }, [membership.id]);

  const loading = deps === null && !error;
  const blocked = deps !== null && (!deps.eligible || !!deps.error);
  const needsNameConfirm = deps?.everPublished ?? false;
  const nameMatches =
    confirmName.trim() === (membership.player?.display_name ?? "");

  const submit = async () => {
    setBusy(true);
    setError(null);
    const { error } = await deleteDraftMembership(membership.id);
    setBusy(false);
    if (error) {
      setError(error);
      return;
    }
    onDone("Membership permanently deleted.");
  };

  if (!isOwner) {
    return (
      <Dialog open onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="max-w-md border-border bg-card">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Trash2 className="h-5 w-5 text-destructive" /> Permanently Delete
              Membership
            </DialogTitle>
            <DialogDescription>
              Only the verified owner can permanently delete a roster
              membership. Use <strong>Remove from Roster</strong> to preserve
              the membership under Former Members instead.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-w-md border-border bg-card">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Trash2 className="h-5 w-5 text-destructive" /> Permanently Delete
            Membership
          </DialogTitle>
          <DialogDescription>
            Permanently delete the membership for{" "}
            <strong className="text-foreground">
              {membership.player?.display_name ?? "this player"}
            </strong>
            ? This cannot be undone. The player profile is not deleted.
          </DialogDescription>
        </DialogHeader>

        {loading && (
          <p className="flex items-center gap-2 text-sm text-muted">
            <Loader2 className="h-4 w-4 animate-spin" /> Checking references…
          </p>
        )}

        {deps && !deps.error && (
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-md border border-border bg-card-2 p-3 text-xs">
              <DepRow label="Transaction refs" value={deps.transactionRefs} />
              <DepRow label="Statistic refs" value={deps.statRefs} />
              <DepRow
                label="Completed-game refs"
                value={deps.completedGameRefs}
              />
              <DepRow
                label="Ever published"
                value={
                  deps.everPublished
                    ? "Yes — owner confirmation required"
                    : "No"
                }
                warn={deps.everPublished}
              />
            </div>
            <p
              className={`text-sm font-semibold ${
                deps.eligible ? "text-success" : "text-warning"
              }`}
            >
              {deps.eligible
                ? "Eligible for permanent deletion."
                : "History protected — use Remove from Roster instead."}
            </p>
          </div>
        )}

        {deps?.eligible && needsNameConfirm && (
          <div className="space-y-2">
            <div className="flex items-start gap-2">
              <input
                id="del-ack"
                type="checkbox"
                checked={ack}
                onChange={(e) => setAck(e.target.checked)}
                disabled={busy}
                className="mt-0.5 h-4 w-4 rounded border-border"
              />
              <label htmlFor="del-ack" className="text-xs text-muted">
                I understand this membership was previously published and this
                permanently deletes it.
              </label>
            </div>
            <Label htmlFor="del-name" className="text-xs text-muted">
              Type the player name{" "}
              <strong className="text-foreground">
                {membership.player?.display_name ?? ""}
              </strong>{" "}
              to confirm
            </Label>
            <Input
              id="del-name"
              value={confirmName}
              onChange={(e) => setConfirmName(e.target.value)}
              disabled={busy}
              autoComplete="off"
              placeholder={membership.player?.display_name ?? ""}
              className="text-base"
            />
          </div>
        )}

        {blocked && (
          <Alert variant="destructive">
            <AlertDescription>
              This membership has real competition references and cannot be
              permanently deleted. Remove the player from the active roster
              instead.
            </AlertDescription>
          </Alert>
        )}
        {error && (
          <Alert variant="destructive">
            <AlertDescription>
              {deps?.error
                ? "Deletion safety checks could not be completed. Nothing was deleted."
                : error}
            </AlertDescription>
          </Alert>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={
              busy ||
              loading ||
              blocked ||
              (needsNameConfirm && (!ack || !nameMatches))
            }
            onClick={submit}
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              "Delete permanently"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DepRow({
  label,
  value,
  warn,
}: {
  label: string;
  value: number | string;
  warn?: boolean;
}) {
  const isNum = typeof value === "number";
  const highlight = warn || (isNum && value > 0);
  return (
    <div className="flex justify-between">
      <span className="text-muted">{label}</span>
      <span className={highlight ? "font-bold text-warning" : "text-muted"}>
        {value}
      </span>
    </div>
  );
}

// RemoveTeamFromSeasonDialog (incl. owner-only force-delete) now lives in
// ./SeasonTeamRemovalDialog to keep this file focused on membership removal.
