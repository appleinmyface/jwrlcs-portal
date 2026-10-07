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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2, X, CalendarPlus } from "lucide-react";
import {
  createMatch,
  updateMatch,
  validateMatchForm,
  MATCH_PHASES,
  SCHEDULE_STATUSES,
  type AdminMatch,
  type MatchFormValues,
  type MatchPhase,
  type ScheduleStatus,
  type SeasonTeamOption,
} from "@/lib/supabase/schedule";
import type { PublicationState } from "@/lib/supabase/teams";

const EMPTY = (seasonId: string): MatchFormValues => ({
  season_id: seasonId,
  match_code: "",
  phase: "group",
  group_code: "",
  round_number: null,
  round_name: "",
  home_season_team_id: "",
  away_season_team_id: "",
  best_of: 7,
  scheduled_at: "",
  status: "scheduled",
  notes: "",
  publication_state: "draft",
});

export function MatchFormDialog({
  seasonId,
  seasonTeamOptions,
  editing,
  onClose,
  onSaved,
}: {
  seasonId: string;
  seasonTeamOptions: SeasonTeamOption[];
  editing: AdminMatch | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [values, setValues] = useState<MatchFormValues>(() =>
    editing
      ? {
          season_id: editing.season_id,
          match_code: editing.match_code,
          phase: editing.phase,
          group_code: editing.group_code ?? "",
          round_number: editing.round_number,
          round_name: editing.round_name ?? "",
          home_season_team_id: editing.home_season_team_id ?? "",
          away_season_team_id: editing.away_season_team_id ?? "",
          best_of: editing.best_of,
          scheduled_at: editing.scheduled_at
            ? new Date(editing.scheduled_at).toISOString().slice(0, 16)
            : "",
          status: (SCHEDULE_STATUSES as readonly string[]).includes(
            editing.status,
          )
            ? (editing.status as ScheduleStatus)
            : "scheduled",
          notes: editing.notes ?? "",
          publication_state: editing.publication_state,
        }
      : EMPTY(seasonId),
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof MatchFormValues>(k: K, v: MatchFormValues[K]) =>
    setValues((p) => ({ ...p, [k]: v }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    const vErr = validateMatchForm(values);
    if (vErr) {
      setError(vErr);
      return;
    }
    setSubmitting(true);
    const res = editing
      ? await updateMatch(editing.id, values)
      : await createMatch(values);
    setSubmitting(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    onSaved();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto border-border bg-card sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarPlus className="h-5 w-5 text-primary" />
            {editing ? "Edit Match" : "Create Match"}
          </DialogTitle>
          <DialogDescription>
            Schedule management cannot mark a match completed — that belongs to
            a later phase.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="m-code">Match Code</Label>
              <Input
                id="m-code"
                required
                value={values.match_code}
                onChange={(e) => set("match_code", e.target.value)}
                placeholder="S8-R1-01"
                disabled={submitting}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="m-phase">Phase</Label>
              <Select
                value={values.phase}
                onValueChange={(v) => set("phase", v as MatchPhase)}
              >
                <SelectTrigger id="m-phase" disabled={submitting}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MATCH_PHASES.map((p) => (
                    <SelectItem key={p} value={p} className="capitalize">
                      {p.replace("_", " ")}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="m-group">Group Code</Label>
              <Input
                id="m-group"
                value={values.group_code}
                onChange={(e) => set("group_code", e.target.value)}
                placeholder="Optional"
                disabled={submitting}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="m-round">Round Number</Label>
              <Input
                id="m-round"
                type="number"
                min={0}
                value={values.round_number ?? ""}
                onChange={(e) =>
                  set(
                    "round_number",
                    e.target.value === "" ? null : Number(e.target.value),
                  )
                }
                disabled={submitting}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="m-roundname">Round Name</Label>
              <Input
                id="m-roundname"
                value={values.round_name}
                onChange={(e) => set("round_name", e.target.value)}
                placeholder="Optional"
                disabled={submitting}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="m-home">Home Team (season)</Label>
              <select
                id="m-home"
                required
                value={values.home_season_team_id}
                onChange={(e) => set("home_season_team_id", e.target.value)}
                disabled={submitting}
                className="flex h-9 w-full rounded-md border border-border bg-card-2 px-3 text-sm text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="">Select…</option>
                {seasonTeamOptions.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.team.name}
                    {o.group_code ? ` (${o.group_code})` : ""}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="m-away">Away Team (season)</Label>
              <select
                id="m-away"
                required
                value={values.away_season_team_id}
                onChange={(e) => set("away_season_team_id", e.target.value)}
                disabled={submitting}
                className="flex h-9 w-full rounded-md border border-border bg-card-2 px-3 text-sm text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="">Select…</option>
                {seasonTeamOptions.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.team.name}
                    {o.group_code ? ` (${o.group_code})` : ""}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="m-bestof">Best Of</Label>
              <Input
                id="m-bestof"
                type="number"
                min={1}
                max={15}
                step={2}
                value={values.best_of}
                onChange={(e) => set("best_of", Number(e.target.value))}
                disabled={submitting}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="m-status">Status</Label>
              <Select
                value={values.status}
                onValueChange={(v) => set("status", v as ScheduleStatus)}
              >
                <SelectTrigger id="m-status" disabled={submitting}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SCHEDULE_STATUSES.map((s) => (
                    <SelectItem key={s} value={s} className="capitalize">
                      {s.replace("_", " ")}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="m-pub">Publication</Label>
              <Select
                value={values.publication_state}
                onValueChange={(v) =>
                  set("publication_state", v as PublicationState)
                }
              >
                <SelectTrigger id="m-pub" disabled={submitting}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="draft">Draft</SelectItem>
                  <SelectItem value="published">Published</SelectItem>
                  <SelectItem value="unpublished">Unpublished</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="m-when">Scheduled Date & Time</Label>
            <Input
              id="m-when"
              type="datetime-local"
              value={values.scheduled_at}
              onChange={(e) => set("scheduled_at", e.target.value)}
              disabled={submitting}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="m-notes">Notes</Label>
            <Input
              id="m-notes"
              value={values.notes}
              onChange={(e) => set("notes", e.target.value)}
              disabled={submitting}
            />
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
                  <Loader2 className="h-4 w-4 animate-spin" /> Saving…
                </>
              ) : editing ? (
                "Save changes"
              ) : (
                "Create match"
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
