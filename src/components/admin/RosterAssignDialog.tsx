import { useState } from "react";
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
import { Loader2, X, ClipboardList } from "lucide-react";
import {
  assignSeasonTeam,
  validateSeasonTeamForm,
  type AdminTeamRef,
  type SeasonTeamFormValues,
} from "@/lib/supabase/rosters";

/** Dialog to assign an existing team to a season via season_teams. */
export function AssignTeamDialog({
  seasonId,
  availableTeams,
  onClose,
  onAssigned,
}: {
  seasonId: string;
  availableTeams: AdminTeamRef[];
  onClose: () => void;
  onAssigned: () => void;
}) {
  const [values, setValues] = useState<SeasonTeamFormValues>({
    team_id: "",
    group_code: "",
    group_seed: null,
    playoff_seed: null,
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    const vErr = validateSeasonTeamForm(values);
    if (vErr) {
      setError(vErr);
      return;
    }
    setSubmitting(true);
    const { error } = await assignSeasonTeam(seasonId, values);
    setSubmitting(false);
    if (error) {
      setError(error);
      return;
    }
    onAssigned();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto border-border bg-card sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ClipboardList className="h-5 w-5 text-primary" /> Assign Team to
            Season
          </DialogTitle>
          <DialogDescription>
            Adds an existing team record to this season. Group/seed are optional
            until finalized.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="space-y-2">
            <Label htmlFor="st-team">Team</Label>
            <select
              id="st-team"
              required
              value={values.team_id}
              onChange={(e) =>
                setValues((p) => ({ ...p, team_id: e.target.value }))
              }
              disabled={submitting}
              className="flex h-9 w-full rounded-md border border-border bg-card-2 px-3 text-sm text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="">Select a team…</option>
              {availableTeams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="st-group">Group Code</Label>
            <Input
              id="st-group"
              value={values.group_code}
              onChange={(e) =>
                setValues((p) => ({ ...p, group_code: e.target.value }))
              }
              placeholder="Optional (e.g. A)"
              disabled={submitting}
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="st-gseed">Group Seed</Label>
              <Input
                id="st-gseed"
                type="number"
                min={0}
                value={values.group_seed ?? ""}
                onChange={(e) =>
                  setValues((p) => ({
                    ...p,
                    group_seed:
                      e.target.value === "" ? null : Number(e.target.value),
                  }))
                }
                disabled={submitting}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="st-pseed">Playoff Seed</Label>
              <Input
                id="st-pseed"
                type="number"
                min={0}
                value={values.playoff_seed ?? ""}
                onChange={(e) =>
                  setValues((p) => ({
                    ...p,
                    playoff_seed:
                      e.target.value === "" ? null : Number(e.target.value),
                  }))
                }
                disabled={submitting}
              />
            </div>
          </div>
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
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
                  <Loader2 className="h-4 w-4 animate-spin" /> Assigning…
                </>
              ) : (
                "Assign team"
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
