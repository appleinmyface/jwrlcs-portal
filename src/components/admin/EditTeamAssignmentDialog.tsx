/**
 * EditTeamAssignmentDialog — edit the editable fields of a season_teams
 * assignment: group code, group seed, playoff seed, and roster-locked
 * date/time.
 *
 * Identity fields (team, season, record id, created_at) are locked and shown
 * read-only at the top. Publication controls (Publish/Unpublish/Republish)
 * remain separate from this edit form.
 */
import { useState } from "react";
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
import { Loader2, Pencil } from "lucide-react";
import type { SeasonTeam } from "@/lib/supabase/rosters";
import { editSeasonTeam } from "@/lib/supabase/rosters";

const toLocalDateTime = (iso: string | null | undefined): string => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  // Format as YYYY-MM-DDTHH:MM for a datetime-local input.
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours(),
  )}:${pad(d.getMinutes())}`;
};

const numOrEmpty = (v: number | null | undefined): string =>
  v === null || v === undefined ? "" : String(v);

const parseNum = (s: string): number | null => {
  if (s.trim() === "") return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return n;
};

export function EditTeamAssignmentDialog({
  seasonTeam,
  onClose,
  onSaved,
}: {
  seasonTeam: SeasonTeam;
  onClose: () => void;
  onSaved: (msg: string) => void;
}) {
  const [groupCode, setGroupCode] = useState(seasonTeam.group_code ?? "");
  const [groupSeed, setGroupSeed] = useState(numOrEmpty(seasonTeam.group_seed));
  const [playoffSeed, setPlayoffSeed] = useState(
    numOrEmpty(seasonTeam.playoff_seed),
  );
  const [rosterLockedAt, setRosterLockedAt] = useState(
    toLocalDateTime(seasonTeam.roster_locked_at),
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const { error } = await editSeasonTeam(seasonTeam.id, {
        group_code: groupCode.trim() || null,
        group_seed: parseNum(groupSeed),
        playoff_seed: parseNum(playoffSeed),
        roster_locked_at: rosterLockedAt || null,
      });
      if (error) {
        setError(error);
        return;
      }
      onSaved("Team assignment updated.");
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "The assignment could not be updated.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !submitting && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto border-border bg-card-2 sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Pencil className="h-5 w-5 text-primary" /> Edit Team Assignment
          </DialogTitle>
          <DialogDescription>
            Edit group, seed, and roster-lock details. Team, season, and record
            identity cannot be changed.
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-1 gap-2 rounded-md border border-border bg-card p-3 text-sm sm:grid-cols-2">
          <div>
            <p className="text-[10px] font-bold uppercase text-muted">Team</p>
            <p className="truncate font-semibold text-foreground">
              {seasonTeam.team.name}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase text-muted">
              Publication
            </p>
            <p className="truncate font-semibold capitalize text-foreground">
              {seasonTeam.publication_state}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="space-y-2">
            <Label htmlFor="eta-group">Group Code</Label>
            <Input
              id="eta-group"
              value={groupCode}
              onChange={(e) => setGroupCode(e.target.value)}
              disabled={submitting}
              placeholder="Optional (e.g. A)"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="eta-gseed">Group Seed</Label>
              <Input
                id="eta-gseed"
                type="number"
                min={0}
                value={groupSeed}
                onChange={(e) => setGroupSeed(e.target.value)}
                disabled={submitting}
                placeholder="Optional"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="eta-pseed">Playoff Seed</Label>
              <Input
                id="eta-pseed"
                type="number"
                min={0}
                value={playoffSeed}
                onChange={(e) => setPlayoffSeed(e.target.value)}
                disabled={submitting}
                placeholder="Optional"
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="eta-lock">Roster Locked Date/Time</Label>
            <Input
              id="eta-lock"
              type="datetime-local"
              value={rosterLockedAt}
              onChange={(e) => setRosterLockedAt(e.target.value)}
              disabled={submitting}
            />
            <p className="text-xs text-muted">
              When set, the roster is considered locked. Leave blank to unlock.
            </p>
          </div>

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
