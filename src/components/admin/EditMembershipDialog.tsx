/**
 * EditMembershipDialog — edit the editable fields of an existing roster
 * membership.
 *
 * Identity fields (player, team, season) are locked and shown read-only at the
 * top. Changing player_id / season_team_id / season_id would rewrite
 * historical identity; an incorrect never-published membership must be
 * permanently deleted and recreated instead.
 *
 * This dialog is NOT used to remove, release, trade, reactivate, or move a
 * player. Those remain separate dedicated actions. It only edits role,
 * status (within allowed transitions), dates, contract/breakout fields, and
 * notes. Captain status is handled implicitly: demoting a captain's role or
 * moving away from active clears is_captain in the same update.
 */
import { useMemo, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2, Pencil, CheckCircle2 } from "lucide-react";
import type {
  EditMembershipValues,
  MembershipRole,
  MembershipStatus,
  RosterMembership,
  SeasonTeam,
} from "@/lib/supabase/rosters";
import {
  BREAKOUT_STATUSES,
  MEMBERSHIP_ROLES,
  ROSTER_LIMITS,
  editableStatusesFor,
  editMembership,
} from "@/lib/supabase/rosters";
import { mapRosterError } from "@/lib/supabase/rosterMutations";

const toLocalDate = (iso: string | null | undefined): string =>
  iso ? new Date(iso).toISOString().slice(0, 10) : "";

const numOrEmpty = (v: number | null | undefined): string =>
  v === null || v === undefined ? "" : String(v);

const parseNum = (s: string): number | null => {
  if (s.trim() === "") return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return n;
};

function fromMembership(m: RosterMembership): EditMembershipValues {
  return {
    membership_role: m.membership_role,
    membership_status: m.membership_status,
    joined_at: toLocalDate(m.joined_at),
    ended_at: toLocalDate(m.ended_at),
    official_rating_at_signing: m.official_rating_at_signing,
    contract_mmr: m.contract_mmr,
    signing_baseline_mmr: m.signing_baseline_mmr,
    contract_length_seasons: m.contract_length_seasons,
    contract_expires_after_season_id: m.contract_expires_after_season_id,
    breakout_threshold_mmr: m.breakout_threshold_mmr,
    breakout_status: m.breakout_status,
    notes: m.notes ?? "",
  };
}

const FIELD_LABELS: Record<string, string> = {
  membership_role: "Role",
  membership_status: "Status",
  joined_at: "Joined date",
  ended_at: "Effective departure date",
  contract_mmr: "Contract MMR",
  breakout_status: "Breakout status",
};

function describe(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  return String(v);
}

/** Fields that require a second confirmation before saving. */
const CONFIRM_FIELDS = new Set([
  "membership_role",
  "membership_status",
  "joined_at",
  "ended_at",
  "contract_mmr",
  "breakout_status",
]);

export function EditMembershipDialog({
  membership,
  seasonTeam,
  existingRoleCounts,
  onClose,
  onSaved,
}: {
  membership: RosterMembership;
  seasonTeam: SeasonTeam;
  /** Active-roster role counts excluding this membership's current role. */
  existingRoleCounts: Record<MembershipRole, number>;
  onClose: () => void;
  /** Called after a successful save + refresh. */
  onSaved: (msg: string) => void;
}) {
  const [values, setValues] = useState<EditMembershipValues>(() =>
    fromMembership(membership),
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);

  const set = <K extends keyof EditMembershipValues>(
    k: K,
    v: EditMembershipValues[K],
  ) => setValues((p) => ({ ...p, [k]: v }));

  const isFormer = !["active", "proposed"].includes(values.membership_status);
  const allowedStatuses = useMemo(
    () => editableStatusesFor(membership.membership_status),
    [membership.membership_status],
  );

  // Role-limit preview: count what the role would be after this edit.
  const roleCountAfter = (role: MembershipRole): number => {
    const base = { ...existingRoleCounts };
    // Remove this membership's contribution to its current role.
    if (base[membership.membership_role] > 0)
      base[membership.membership_role] -= 1;
    base[role] += 1;
    return base[role];
  };
  const roleLimit = (role: MembershipRole): number =>
    role === "starter"
      ? ROSTER_LIMITS.starters
      : role === "substitute"
        ? ROSTER_LIMITS.substitutes
        : ROSTER_LIMITS.coach;
  const roleWouldExceed =
    roleCountAfter(values.membership_role) > roleLimit(values.membership_role);

  // Build a change summary for confirmation.
  const original = useMemo(() => fromMembership(membership), [membership]);
  const changes: Array<{ field: string; from: string; to: string }> = [];
  for (const key of Object.keys(original) as Array<
    keyof EditMembershipValues
  >) {
    const fromV = original[key];
    const toV = values[key];
    const changed =
      key === "notes"
        ? (fromV as string).trim() !== (toV as string).trim()
        : fromV !== toV;
    if (changed) {
      changes.push({
        field: FIELD_LABELS[key] ?? key,
        from: describe(fromV),
        to: describe(toV),
      });
    }
  }
  const needsConfirm = changes.some((c) =>
    CONFIRM_FIELDS.has(
      Object.keys(FIELD_LABELS).find((k) => FIELD_LABELS[k] === c.field) ?? "",
    ),
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    if (needsConfirm && !showConfirm) {
      setShowConfirm(true);
      return;
    }
    setShowConfirm(false);
    setSubmitting(true);
    try {
      await editMembership(membership.id, values, membership.is_captain, {
        values: original,
        updatedAt: membership.updated_at,
      });
      onSaved("Roster membership updated.");
      onClose();
    } catch (err) {
      const e = err as {
        code?: string;
        message?: string;
        details?: string;
        hint?: string;
      };
      const code = e.code ?? "";
      const msg = e.message ?? "";
      if (code === "PGRST116")
        setError(
          "This roster changed while the editor was open. Refresh before editing.",
        );
      else if (code === "23514" && /roster limit/i.test(msg)) setError(msg);
      else if (code === "23514" && /date|departure|joined/i.test(msg))
        setError("Departure date cannot be earlier than joined date.");
      else if (code === "23514" && /captain/i.test(msg))
        setError("A captain must remain an active starter.");
      else if (code === "23505")
        setError(
          "This player already has another active membership for this season.",
        );
      else if (code === "42501")
        setError(
          "Your administrator session is not authorized to edit roster memberships.",
        );
      else setError(mapRosterError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !submitting && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto border-border bg-card-2 sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Pencil className="h-5 w-5 text-primary" /> Edit Membership
          </DialogTitle>
          <DialogDescription>
            Edits correct this membership’s history. For a new lineup change,
            use Swap starter and sub.
          </DialogDescription>
        </DialogHeader>

        {/* Locked identity information */}
        <div className="grid grid-cols-1 gap-2 rounded-md border border-border bg-card p-3 text-sm sm:grid-cols-3">
          <div>
            <p className="text-[10px] font-bold uppercase text-muted">Player</p>
            <p className="truncate font-semibold text-foreground">
              {membership.player?.display_name ?? "Unknown"}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase text-muted">Team</p>
            <p className="truncate font-semibold text-foreground">
              {seasonTeam.team.name}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase text-muted">Season</p>
            <p className="truncate font-semibold text-foreground">
              {seasonTeam.season_id}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="em-role">Role</Label>
              <Select
                value={values.membership_role}
                onValueChange={(v) =>
                  set("membership_role", v as MembershipRole)
                }
              >
                <SelectTrigger id="em-role" disabled={submitting}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MEMBERSHIP_ROLES.map((r) => (
                    <SelectItem key={r} value={r} className="capitalize">
                      {r}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="em-status">Status</Label>
              <Select
                value={values.membership_status}
                onValueChange={(v) =>
                  set("membership_status", v as MembershipStatus)
                }
              >
                <SelectTrigger id="em-status" disabled={submitting}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {allowedStatuses.map((s) => (
                    <SelectItem key={s} value={s} className="capitalize">
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {roleWouldExceed && (
            <Alert className="border-warning/30 bg-warning/10">
              <AlertDescription className="text-warning">
                The {values.membership_role} limit may be exceeded for this
                team. Saving may be rejected by the database.
              </AlertDescription>
            </Alert>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="em-joined">Joined Date</Label>
              <Input
                id="em-joined"
                type="date"
                required
                value={values.joined_at}
                onChange={(e) => set("joined_at", e.target.value)}
                disabled={submitting}
              />
            </div>
            {isFormer && (
              <div className="space-y-2">
                <Label htmlFor="em-ended">Effective Departure Date</Label>
                <Input
                  id="em-ended"
                  type="date"
                  required
                  value={values.ended_at}
                  onChange={(e) => set("ended_at", e.target.value)}
                  disabled={submitting}
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="em-rating">Official rating at signing</Label>
              <Input
                id="em-rating"
                type="number"
                inputMode="numeric"
                min={0}
                value={numOrEmpty(values.official_rating_at_signing)}
                onChange={(e) =>
                  set("official_rating_at_signing", parseNum(e.target.value))
                }
                disabled={submitting}
                placeholder="Optional"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="em-cmmr">Contract MMR</Label>
              <Input
                id="em-cmmr"
                type="number"
                inputMode="numeric"
                min={0}
                value={numOrEmpty(values.contract_mmr)}
                onChange={(e) => set("contract_mmr", parseNum(e.target.value))}
                disabled={submitting}
                placeholder="Optional"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="em-bmmr">Signing baseline MMR</Label>
              <Input
                id="em-bmmr"
                type="number"
                inputMode="numeric"
                min={0}
                value={numOrEmpty(values.signing_baseline_mmr)}
                onChange={(e) =>
                  set("signing_baseline_mmr", parseNum(e.target.value))
                }
                disabled={submitting}
                placeholder="Optional"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="em-len">Contract length (seasons)</Label>
              <Input
                id="em-len"
                type="number"
                inputMode="numeric"
                min={1}
                max={10}
                value={numOrEmpty(values.contract_length_seasons)}
                onChange={(e) =>
                  set("contract_length_seasons", parseNum(e.target.value))
                }
                disabled={submitting}
                placeholder="Optional"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="em-bt">Breakout threshold MMR</Label>
              <Input
                id="em-bt"
                type="number"
                inputMode="numeric"
                min={0}
                value={numOrEmpty(values.breakout_threshold_mmr)}
                onChange={(e) =>
                  set("breakout_threshold_mmr", parseNum(e.target.value))
                }
                disabled={submitting}
                placeholder="Optional"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="em-bs">Breakout status</Label>
              <Select
                value={values.breakout_status}
                onValueChange={(v) => set("breakout_status", v as never)}
              >
                <SelectTrigger id="em-bs" disabled={submitting}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {BREAKOUT_STATUSES.map((s) => (
                    <SelectItem key={s} value={s} className="capitalize">
                      {s.replace("_", " ")}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="em-notes">Notes</Label>
            <textarea
              id="em-notes"
              value={values.notes}
              onChange={(e) => set("notes", e.target.value)}
              disabled={submitting}
              rows={3}
              className="flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              placeholder="Optional"
            />
          </div>

          {showConfirm && changes.length > 0 && (
            <Alert className="border-primary/30 bg-primary/10">
              <AlertDescription className="space-y-1 text-foreground">
                <span className="block font-semibold">
                  <CheckCircle2 className="mr-1 inline h-4 w-4 text-primary" />
                  Confirm the following changes:
                </span>
                {changes.map((c) => (
                  <span key={c.field} className="block text-xs text-muted">
                    <strong className="text-foreground">{c.field}:</strong>{" "}
                    {c.from} → {c.to}
                  </span>
                ))}
              </AlertDescription>
            </Alert>
          )}

          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Saving…
                </>
              ) : needsConfirm && !showConfirm ? (
                "Review changes"
              ) : (
                "Save changes"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
