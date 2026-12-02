import { useMemo, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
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
import { Loader2, X, UserPlus, CheckCircle2 } from "lucide-react";
import {
  MEMBERSHIP_ROLES,
  MEMBERSHIP_STATUSES,
  ROSTER_LIMITS,
  type AdminPlayerRef,
  type MembershipFormValues,
  type MembershipRole,
  type MembershipStatus,
} from "@/lib/supabase/rosters";
import {
  SearchablePlayerSelect,
  toPlayerOptions,
} from "@/components/admin/SearchablePlayerSelect";

// joined_at defaults to today's date; ended_at is never set when adding a
// player (it is only set during a confirmed "Remove from Roster" action).
const today = () => new Date().toISOString().slice(0, 10);
const EMPTY: MembershipFormValues = {
  player_id: "",
  membership_role: "starter",
  membership_status: "proposed",
  is_captain: false,
  joined_at: today(),
  ended_at: "",
  official_rating_at_signing: null,
  contract_mmr: null,
  signing_baseline_mmr: null,
  contract_length_seasons: null,
  breakout_threshold_mmr: null,
  breakout_status: "not_evaluated",
  notes: "",
  publication_state: "draft",
};

/**
 * Result of an add-member attempt. The dialog distinguishes a pure insert
 * failure from a refresh failure so it never reports the insert as failed when
 * the row actually persisted.
 */
export type AddMemberResult = {
  error: string | null;
  refreshError?: string | null;
};

/** Dialog to add a roster member. Player must be selected from existing DB players. */
export function AddMemberDialog({
  playoffs = false,
  availablePlayers,
  existingRoleCounts,
  onClose,
  onAdd,
}: {
  playoffs?: boolean;
  availablePlayers: AdminPlayerRef[];
  existingRoleCounts: Record<MembershipRole, number>;
  onClose: () => void;
  /**
   * Attempts the insert then refreshes the roster. Returns an object whose
   * `error` is the insert error (null on success) and `refreshError` is the
   * roster-refresh error (null when the refresh succeeded or was not needed).
   * The dialog keeps itself open and surfaces the message if either fails.
   */
  onAdd: (values: MembershipFormValues) => Promise<AddMemberResult>;
}) {
  const [values, setValues] = useState<MembershipFormValues>(EMPTY);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const set = <K extends keyof MembershipFormValues>(
    k: K,
    v: MembershipFormValues[K],
  ) => setValues((p) => ({ ...p, [k]: v }));

  // Build the searchable combobox options once from the eligible-player list.
  // Players already active on this team's roster are excluded by the parent
  // (AdminRosters passes the already-filtered availablePlayers list).
  const playerOptions = useMemo(
    () => toPlayerOptions(availablePlayers),
    [availablePlayers],
  );

  const roleFull =
    values.membership_role === "starter"
      ? existingRoleCounts.starter >= ROSTER_LIMITS.starters
      : values.membership_role === "substitute"
        ? existingRoleCounts.substitute >= ROSTER_LIMITS.substitutes
        : existingRoleCounts.coach >= ROSTER_LIMITS.coach;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSuccess(null);
    if (!values.player_id.trim()) {
      setError("Select an existing player.");
      return;
    }
    if (values.is_captain && values.membership_role !== "starter") {
      setError("A captain must be a starter.");
      return;
    }
    if (playoffs && values.membership_role !== "coach" && !values.playoff_emergency_approved) {
      setError("New playoff pickups require a league-approved emergency.");
      return;
    }
    setSubmitting(true);
    try {
      const { error: addErr, refreshError } = await onAdd({ ...values, playoff_emergency_approved: playoffs && values.membership_role !== "coach" && values.playoff_emergency_approved });
      if (addErr) {
        setError(addErr);
        return;
      }
      if (refreshError) {
        // Insert succeeded but the list could not refresh — keep the dialog open
        // and surface a warning instead of claiming failure. The membership was
        // actually persisted, so do not reset the form.
        setError(
          "Player was added, but the roster list could not refresh. Reload the page to see the new member.",
        );
        return;
      }
      // Full success — reset the form, show a transient confirmation, close.
      setValues(EMPTY);
      setSuccess("Player added to the roster.");
      onClose();
    } catch (err) {
      // Defensive: onAdd should already convert errors into `error`, but if an
      // unexpected throw escapes, surface it visibly rather than silently.
      const e = err as {
        message?: string;
        details?: string;
        hint?: string;
        code?: string;
      };
      const parts = [e.message ?? "Something went wrong."];
      if (e.details) parts.push(`Details: ${e.details}`);
      if (e.hint) parts.push(`Hint: ${e.hint}`);
      if (e.code) parts.push(`Code: ${e.code}`);
      setError(parts.join(" · "));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !submitting && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto border-border bg-card-2 sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UserPlus className="h-5 w-5 text-primary" /> Add Player
          </DialogTitle>
          <DialogDescription>
            Limits — starters: {ROSTER_LIMITS.starters}, substitutes:{" "}
            {ROSTER_LIMITS.substitutes}, coach: {ROSTER_LIMITS.coach}, captain:
            1.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <SearchablePlayerSelect
            labelId="rm-player"
            label="Player"
            options={playerOptions}
            value={values.player_id}
            onChange={(id) => setValues((v) => ({ ...v, player_id: id, playoff_emergency_approved: false }))}
            disabled={submitting}
          />
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="rm-role">Role</Label>
              <Select
                value={values.membership_role}
                onValueChange={(v) =>
                  set("membership_role", v as MembershipRole)
                }
              >
                <SelectTrigger id="rm-role" disabled={submitting}>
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
              <Label htmlFor="rm-status">Status</Label>
              <Select
                value={values.membership_status}
                onValueChange={(v) =>
                  set("membership_status", v as MembershipStatus)
                }
              >
                <SelectTrigger id="rm-status" disabled={submitting}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MEMBERSHIP_STATUSES.map((s) => (
                    <SelectItem key={s} value={s} className="capitalize">
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          {playoffs && values.membership_role !== "coach" && (
            <label className="flex items-start gap-2 rounded border border-warning/40 p-3 text-sm">
              <input type="checkbox" checked={!!values.playoff_emergency_approved} disabled={submitting}
                onChange={(event) => set("playoff_emergency_approved", event.target.checked)} />
              I approve this new playoff pickup as a league emergency.
            </label>
          )}
          {roleFull && (
            <Alert className="border-warning/30 bg-warning/10">
              <AlertDescription className="text-warning">
                The {values.membership_role} limit is already reached for this
                team. Saving may be rejected by the database.
              </AlertDescription>
            </Alert>
          )}
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={values.is_captain}
              onChange={(e) => set("is_captain", e.target.checked)}
              disabled={submitting || values.membership_role !== "starter"}
              className="h-4 w-4 rounded border-input"
            />
            Assign as captain (starter only)
          </label>
          <div className="space-y-2">
            <Label htmlFor="rm-joined">Joined Date</Label>
            <Input
              id="rm-joined"
              type="date"
              value={values.joined_at}
              onChange={(e) => set("joined_at", e.target.value)}
              disabled={submitting}
            />
          </div>
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          {success && (
            <Alert className="border-success/30 bg-success/10">
              <AlertDescription className="flex items-center gap-2 text-success">
                <CheckCircle2 className="h-4 w-4" /> {success}
              </AlertDescription>
            </Alert>
          )}
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={submitting}
            >
              <X className="h-4 w-4" /> Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Saving…
                </>
              ) : (
                "Add Player"
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
