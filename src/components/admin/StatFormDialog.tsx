import { useMemo, useState } from "react";
import {
  upsertGameStat,
  validateStatForm,
  shootingPercentage,
  STAT_SOURCES,
  type AdminGameBrief,
  type EligiblePlayer,
  type PlayerGameStat,
  type StatFormValues,
  type StatSource,
} from "@/lib/supabase/statistics";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Loader2, Pencil } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  SearchablePlayerSelect,
  toEligibleOptions,
} from "@/components/admin/SearchablePlayerSelect";

export function StatFormDialog({
  game,
  eligible,
  existing,
  editing,
  onClose,
  onSaved,
}: {
  game: AdminGameBrief;
  eligible: EligiblePlayer[];
  existing: PlayerGameStat[];
  editing: PlayerGameStat | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [values, setValues] = useState<StatFormValues>(() =>
    editing
      ? {
          player_id: editing.player_id,
          season_team_id: editing.season_team_id ?? "",
          score: editing.score,
          goals: editing.goals,
          assists: editing.assists,
          saves: editing.saves,
          shots: editing.shots,
          is_mvp: editing.is_mvp,
          source: (STAT_SOURCES as readonly string[]).includes(editing.source)
            ? (editing.source as StatSource)
            : "manual",
        }
      : {
          player_id: "",
          season_team_id: "",
          score: 0,
          goals: 0,
          assists: 0,
          saves: 0,
          shots: 0,
          is_mvp: false,
          source: "manual",
        },
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof StatFormValues>(k: K, v: StatFormValues[K]) =>
    setValues((p) => ({ ...p, [k]: v }));

  // Build the searchable combobox options from the eligible players for this
  // game. When a player is selected, look up the matching eligible row to set
  // both player_id and season_team_id together.
  const playerOptions = useMemo(() => toEligibleOptions(eligible), [eligible]);
  const eligibleById = useMemo(
    () => new Map(eligible.map((e) => [e.player_id, e])),
    [eligible],
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    const vErr = validateStatForm(values);
    if (vErr) {
      setError(vErr);
      return;
    }
    const dup = existing.find(
      (s) => s.player_id === values.player_id && s.id !== editing?.id,
    );
    if (dup) {
      setError("This player already has statistics for this game.");
      return;
    }
    setSubmitting(true);
    const { error } = await upsertGameStat(game.id, values, editing?.id);
    setSubmitting(false);
    if (error) {
      setError(error);
      return;
    }
    onSaved();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto border-border bg-card sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Pencil className="h-5 w-5 text-primary" />
            {editing ? "Edit Statistics" : "Add Player Statistics"}
          </DialogTitle>
          <DialogDescription>
            Game {game.game_number}. Only roster members from this game's teams
            are eligible.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <SearchablePlayerSelect
            labelId="s-player"
            label="Player"
            options={playerOptions}
            value={values.player_id}
            onChange={(pid) => {
              set("player_id", pid);
              const ep = eligibleById.get(pid);
              set("season_team_id", ep?.season_team_id ?? "");
            }}
            disabled={submitting}
          />

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="s-score">Score</Label>
              <Input
                id="s-score"
                type="number"
                min={0}
                value={values.score}
                onChange={(e) => set("score", Number(e.target.value))}
                disabled={submitting}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="s-goals">Goals</Label>
              <Input
                id="s-goals"
                type="number"
                min={0}
                value={values.goals}
                onChange={(e) => set("goals", Number(e.target.value))}
                disabled={submitting}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="s-assists">Assists</Label>
              <Input
                id="s-assists"
                type="number"
                min={0}
                value={values.assists}
                onChange={(e) => set("assists", Number(e.target.value))}
                disabled={submitting}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="s-saves">Saves</Label>
              <Input
                id="s-saves"
                type="number"
                min={0}
                value={values.saves}
                onChange={(e) => set("saves", Number(e.target.value))}
                disabled={submitting}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="s-shots">Shots</Label>
              <Input
                id="s-shots"
                type="number"
                min={0}
                value={values.shots}
                onChange={(e) => set("shots", Number(e.target.value))}
                disabled={submitting}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="s-source">Source</Label>
              <Select
                value={values.source}
                onValueChange={(v) => set("source", v as StatSource)}
              >
                <SelectTrigger id="s-source" disabled={submitting}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STAT_SOURCES.map((s) => (
                    <SelectItem key={s} value={s} className="capitalize">
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              id="s-mvp"
              type="checkbox"
              checked={values.is_mvp}
              onChange={(e) => set("is_mvp", e.target.checked)}
              disabled={submitting}
              className="h-4 w-4 rounded border-border"
            />
            <Label htmlFor="s-mvp">MVP of this game</Label>
          </div>

          <div className="rounded-md border border-border bg-card-2 p-3 text-xs text-muted">
            Shooting percentage preview:{" "}
            <span className="font-mono text-foreground">
              {shootingPercentage(values.goals, values.shots)}
            </span>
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
              ) : editing ? (
                "Save statistics"
              ) : (
                "Add statistics"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
