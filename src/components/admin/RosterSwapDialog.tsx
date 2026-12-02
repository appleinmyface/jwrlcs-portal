import { useRef, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  currentLineupMember,
  projectedStarterTotal,
  swapWindowReason,
} from "@/lib/league/rosterRoleSwap";
import type {
  AdminSeason,
  RosterMembership,
  SeasonTeam,
} from "@/lib/supabase/rosters";
import { swapRosterRoles } from "@/lib/supabase/swapRosterRoles";

interface Props {
  season: AdminSeason;
  team: SeasonTeam;
  members: RosterMembership[];
  onClose: () => void;
  onSaved: (message: string) => void;
}

export function RosterSwapDialog({
  season,
  team,
  members,
  onClose,
  onSaved,
}: Props) {
  const [starterId, setStarter] = useState("");
  const [subId, setSub] = useState("");
  const [transfer, setTransfer] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);
  const active = members.filter((m) => currentLineupMember(m, team));
  const starters = active.filter((m) => m.membership_role === "starter");
  const subs = active.filter((m) => m.membership_role === "substitute");
  const starter = starters.find((m) => m.id === starterId);
  const sub = subs.find((m) => m.id === subId);
  const closed = swapWindowReason(season, team);
  const total =
    starter && sub
      ? projectedStarterTotal(members, team.id, starter.id, sub.id)
      : null;
  const cap = season.starter_mmr_cap;
  const capIssue =
    starter &&
    sub &&
    cap != null &&
    (total == null
      ? "A proposed starter is missing an official JWRL rating."
      : total > cap
        ? "The starting lineup exceeds the season MMR cap."
        : null);
  const unavailable =
    closed ||
    (!starters.length || !subs.length
      ? "An active starter and an active substitute are required."
      : null);
  const canSave =
    !!starter &&
    !!sub &&
    !unavailable &&
    !capIssue &&
    (!starter.is_captain || transfer);
  const selectClass =
    "h-10 w-full rounded-md border border-input bg-card px-3 text-sm text-foreground";

  async function save() {
    if (!canSave || !starter || !sub || submitting.current) return;
    submitting.current = true;
    setPending(true);
    setError("");
    try {
      const result = await swapRosterRoles(team, starter, sub, transfer);
      const when = new Date(result.effectiveAt).toLocaleString();
      onSaved(
        result.alreadyApplied
          ? `This swap was already recorded on ${when}.`
          : `${sub.player.display_name} moved to starter and ${starter.player.display_name} to substitute, effective ${when}.`,
      );
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "The swap could not be confirmed. Refresh the roster.",
      );
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto border-border bg-card sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Swap starter and substitute</DialogTitle>
          <DialogDescription>
            {team.team.name} · {season.name}. The new roles take effect together
            when the swap is confirmed.
          </DialogDescription>
        </DialogHeader>
        {unavailable ? (
          <Alert>
            <AlertDescription>{unavailable}</AlertDescription>
          </Alert>
        ) : (
          <>
            <div className="space-y-1.5">
              <Label htmlFor="swap-out">Starter moving to substitute</Label>
              <select
                className={selectClass}
                id="swap-out"
                value={starterId}
                disabled={pending}
                onChange={(e) => {
                  setStarter(e.target.value);
                  setTransfer(false);
                  setError("");
                }}
              >
                <option value="">Select starter</option>
                {starters.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.player.display_name}
                    {m.is_captain ? " (captain)" : ""}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="swap-in">Substitute moving to starter</Label>
              <select
                className={selectClass}
                id="swap-in"
                value={subId}
                disabled={pending}
                onChange={(e) => {
                  setSub(e.target.value);
                  setTransfer(false);
                  setError("");
                }}
              >
                <option value="">Select substitute</option>
                {subs.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.player.display_name}
                  </option>
                ))}
              </select>
            </div>
            {starter && sub && (
              <div className="space-y-2 rounded-md border border-border p-3 text-sm">
                <p>
                  Projected starter MMR{" "}
                  <strong>
                    {total == null ? "unavailable" : total.toLocaleString()}
                    {cap == null ? " (no cap)" : ` / ${cap.toLocaleString()}`}
                  </strong>
                </p>
                {starter.is_captain && (
                  <label className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={transfer}
                      disabled={pending}
                      onChange={(e) => setTransfer(e.target.checked)}
                    />
                    Transfer captain from {starter.player.display_name} to{" "}
                    {sub.player.display_name}.
                  </label>
                )}
              </div>
            )}
          </>
        )}
        {(error || capIssue) && (
          <Alert variant="destructive">
            <AlertDescription>{error || capIssue}</AlertDescription>
          </Alert>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={pending}>
            {unavailable ? "Close" : "Cancel"}
          </Button>
          {!unavailable && (
            <Button disabled={!canSave || pending} onClick={save}>
              {pending ? "Saving…" : "Confirm swap"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
