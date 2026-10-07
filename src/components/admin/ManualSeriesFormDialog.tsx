/**
 * ManualSeriesFormDialog — complete a match from a manual series score WITHOUT
 * entering individual games or player statistics.
 *
 * Updates the existing `matches` row only (home_series_wins, away_series_wins,
 * winner_season_team_id, status=completed, completed_at, publication_state,
 * published_at, notes). No `games` or player-statistic rows are created.
 *
 * Validation enforces the best-of threshold: the winner must have exactly
 * floor(best_of/2)+1 wins; the loser 0..threshold-1; scores cannot tie or
 * exceed the threshold.
 */
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  saveManualSeries,
  validateManualSeries,
  type ManualSeriesValues,
  type ResultMatch,
  type SeasonTeamOption,
} from "@/lib/supabase/results";
import type { PublicationState } from "@/lib/supabase/teams";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Loader2, Calculator, X } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { teamName } from "@/components/admin/resultShared";

export function ManualSeriesFormDialog({
  match,
  seasonTeamOptions,
  onClose,
  onSaved,
}: {
  match: ResultMatch;
  seasonTeamOptions: SeasonTeamOption[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const navigate = useNavigate();
  const home = seasonTeamOptions.find(
    (o) => o.id === match.home_season_team_id,
  );
  const away = seasonTeamOptions.find(
    (o) => o.id === match.away_season_team_id,
  );
  const threshold = Math.floor(match.best_of / 2) + 1;

  const [values, setValues] = useState<ManualSeriesValues>({
    home_season_team_id: match.home_season_team_id ?? "",
    away_season_team_id: match.away_season_team_id ?? "",
    best_of: match.best_of,
    home_series_wins: 0,
    away_series_wins: 0,
    completed_at: match.scheduled_at
      ? new Date(match.scheduled_at).toISOString().slice(0, 16)
      : new Date().toISOString().slice(0, 16),
    publication_state: "draft",
    notes: "",
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof ManualSeriesValues>(
    k: K,
    v: ManualSeriesValues[K],
  ) => setValues((p) => ({ ...p, [k]: v }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    const vErr = validateManualSeries(values);
    if (vErr) {
      setError(vErr);
      return;
    }
    setSubmitting(true);
    const { error: sErr } = await saveManualSeries(match.id, values);
    setSubmitting(false);
    if (sErr) {
      setError(sErr);
      return;
    }
    onSaved();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !submitting && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto border-border bg-card sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Calculator className="h-5 w-5 text-primary" />
            Enter Series Score Manually
          </DialogTitle>
          <DialogDescription>
            Complete this match without entering individual games. No game or
            player-statistic rows are created.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="grid grid-cols-2 gap-3 rounded-md border border-border bg-card-2 p-3 text-center">
            <div>
              <p className="text-[10px] uppercase text-muted">Home</p>
              <p className="truncate text-sm font-semibold text-foreground">
                {teamName(match, "home")}
              </p>
            </div>
            <div>
              <p className="text-[10px] uppercase text-muted">Away</p>
              <p className="truncate text-sm font-semibold text-foreground">
                {teamName(match, "away")}
              </p>
            </div>
          </div>

          <p className="text-xs text-muted">
            Best-of-{match.best_of} — the winner must reach exactly {threshold}{" "}
            wins.
          </p>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="ms-home">
                {home?.team.name ?? "Home"} Series Wins
              </Label>
              <Input
                id="ms-home"
                type="number"
                min={0}
                max={threshold}
                value={values.home_series_wins}
                onChange={(e) =>
                  set("home_series_wins", Number(e.target.value))
                }
                disabled={submitting}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ms-away">
                {away?.team.name ?? "Away"} Series Wins
              </Label>
              <Input
                id="ms-away"
                type="number"
                min={0}
                max={threshold}
                value={values.away_series_wins}
                onChange={(e) =>
                  set("away_series_wins", Number(e.target.value))
                }
                disabled={submitting}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="ms-completed">Completed Date</Label>
              <Input
                id="ms-completed"
                type="datetime-local"
                value={values.completed_at}
                onChange={(e) => set("completed_at", e.target.value)}
                disabled={submitting}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ms-pub">Publication State</Label>
              <Select
                value={values.publication_state}
                onValueChange={(v) =>
                  set("publication_state", v as PublicationState)
                }
              >
                <SelectTrigger id="ms-pub" disabled={submitting}>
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
            <Label htmlFor="ms-notes">Notes (optional)</Label>
            <Textarea
              id="ms-notes"
              value={values.notes}
              onChange={(e) => set("notes", e.target.value)}
              rows={3}
              disabled={submitting}
              placeholder="Optional notes about this series result."
            />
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
              <X className="h-4 w-4" /> Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Saving…
                </>
              ) : (
                "Save series result"
              )}
            </Button>
          </DialogFooter>
        </form>

        <p className="text-center text-[11px] text-muted">
          Prefer replay parsing?{" "}
          <button
            type="button"
            className="font-semibold text-primary underline-offset-2 hover:underline"
            onClick={() => navigate(`/admin/replay-import?matchId=${match.id}`)}
          >
            Upload replays instead
          </button>
        </p>
      </DialogContent>
    </Dialog>
  );
}
