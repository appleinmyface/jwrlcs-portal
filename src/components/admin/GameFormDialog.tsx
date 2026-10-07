import { useState } from "react";
import {
  saveGame,
  validateGameForm,
  GAME_STATUSES,
  type SeasonTeamOption,
  type ResultMatch,
  type AdminGame,
  type GameFormValues,
  type GameStatus,
} from "@/lib/supabase/results";
import type { PublicationState } from "@/lib/supabase/teams";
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

export function GameFormDialog({
  match,
  seasonTeamOptions,
  existingGames,
  editing,
  onClose,
  onSaved,
}: {
  match: ResultMatch;
  seasonTeamOptions: SeasonTeamOption[];
  existingGames: AdminGame[];
  editing: AdminGame | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const home = seasonTeamOptions.find(
    (o) => o.id === match.home_season_team_id,
  );
  const away = seasonTeamOptions.find(
    (o) => o.id === match.away_season_team_id,
  );
  const nextNumber =
    (existingGames.reduce((m, g) => Math.max(m, g.game_number), 0) || 0) + 1;

  const [values, setValues] = useState<GameFormValues>(() =>
    editing
      ? {
          game_number: editing.game_number,
          blue_season_team_id: editing.blue_season_team_id ?? "",
          orange_season_team_id: editing.orange_season_team_id ?? "",
          blue_score: editing.blue_score ?? 0,
          orange_score: editing.orange_score ?? 0,
          overtime_seconds: editing.overtime_seconds ?? 0,
          duration_seconds: editing.duration_seconds,
          played_at: editing.played_at
            ? new Date(editing.played_at).toISOString().slice(0, 16)
            : "",
          status: (GAME_STATUSES as readonly string[]).includes(editing.status)
            ? (editing.status as GameStatus)
            : "completed",
          publication_state: editing.publication_state,
        }
      : {
          game_number: nextNumber,
          blue_season_team_id: match.home_season_team_id ?? "",
          orange_season_team_id: match.away_season_team_id ?? "",
          blue_score: 0,
          orange_score: 0,
          overtime_seconds: 0,
          duration_seconds: null,
          played_at: match.scheduled_at
            ? new Date(match.scheduled_at).toISOString().slice(0, 16)
            : "",
          status: "completed",
          publication_state: "draft",
        },
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof GameFormValues>(k: K, v: GameFormValues[K]) =>
    setValues((p) => ({ ...p, [k]: v }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    const vErr = validateGameForm(values, existingGames, editing?.id);
    if (vErr) {
      setError(vErr);
      return;
    }
    setSubmitting(true);
    const { error } = await saveGame(match.id, values, editing?.id);
    setSubmitting(false);
    if (error) {
      setError(error);
      return;
    }
    onSaved();
  };

  const swap = () =>
    setValues((p) => ({
      ...p,
      blue_season_team_id: p.orange_season_team_id,
      orange_season_team_id: p.blue_season_team_id,
      blue_score: p.orange_score,
      orange_score: p.blue_score,
    }));

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto border-border bg-card sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Pencil className="h-5 w-5 text-primary" />
            {editing
              ? `Edit Game ${editing.game_number}`
              : `Add Game ${values.game_number}`}
          </DialogTitle>
          <DialogDescription>
            Blue/orange default to home/away. You may swap sides. The winner is
            derived from the displayed score.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="g-num">Game Number</Label>
              <Input
                id="g-num"
                type="number"
                min={1}
                value={values.game_number}
                onChange={(e) => set("game_number", Number(e.target.value))}
                disabled={submitting}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="g-status">Status</Label>
              <Select
                value={values.status}
                onValueChange={(v) => set("status", v as GameStatus)}
              >
                <SelectTrigger id="g-status" disabled={submitting}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {GAME_STATUSES.map((s) => (
                    <SelectItem key={s} value={s} className="capitalize">
                      {s.replace("_", " ")}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="g-blue">Blue Team</Label>
              <select
                id="g-blue"
                value={values.blue_season_team_id}
                onChange={(e) => set("blue_season_team_id", e.target.value)}
                disabled={submitting}
                className="flex h-9 w-full rounded-md border border-border bg-card-2 px-3 text-sm text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="">Select…</option>
                {home && (
                  <option value={home.id}>{home.team.name} (Home)</option>
                )}
                {away && (
                  <option value={away.id}>{away.team.name} (Away)</option>
                )}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="g-orange">Orange Team</Label>
              <select
                id="g-orange"
                value={values.orange_season_team_id}
                onChange={(e) => set("orange_season_team_id", e.target.value)}
                disabled={submitting}
                className="flex h-9 w-full rounded-md border border-border bg-card-2 px-3 text-sm text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="">Select…</option>
                {home && (
                  <option value={home.id}>{home.team.name} (Home)</option>
                )}
                {away && (
                  <option value={away.id}>{away.team.name} (Away)</option>
                )}
              </select>
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={swap}
            disabled={submitting}
          >
            Swap Blue/Orange
          </Button>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="g-bscore">Blue Score</Label>
              <Input
                id="g-bscore"
                type="number"
                min={0}
                value={values.blue_score}
                onChange={(e) => set("blue_score", Number(e.target.value))}
                disabled={submitting}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="g-oscore">Orange Score</Label>
              <Input
                id="g-oscore"
                type="number"
                min={0}
                value={values.orange_score}
                onChange={(e) => set("orange_score", Number(e.target.value))}
                disabled={submitting}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="g-ot">Overtime (seconds)</Label>
              <Input
                id="g-ot"
                type="number"
                min={0}
                value={values.overtime_seconds}
                onChange={(e) =>
                  set("overtime_seconds", Number(e.target.value))
                }
                disabled={submitting}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="g-dur">Duration (seconds)</Label>
              <Input
                id="g-dur"
                type="number"
                min={0}
                value={values.duration_seconds ?? ""}
                onChange={(e) =>
                  set(
                    "duration_seconds",
                    e.target.value === "" ? null : Number(e.target.value),
                  )
                }
                disabled={submitting}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="g-played">Played At</Label>
            <Input
              id="g-played"
              type="datetime-local"
              value={values.played_at}
              onChange={(e) => set("played_at", e.target.value)}
              disabled={submitting}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="g-pub">Publication</Label>
            <Select
              value={values.publication_state}
              onValueChange={(v) =>
                set("publication_state", v as PublicationState)
              }
            >
              <SelectTrigger id="g-pub" disabled={submitting}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="draft">Draft</SelectItem>
                <SelectItem value="published">Published</SelectItem>
                <SelectItem value="unpublished">Unpublished</SelectItem>
              </SelectContent>
            </Select>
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
                "Save game"
              ) : (
                "Add game"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
