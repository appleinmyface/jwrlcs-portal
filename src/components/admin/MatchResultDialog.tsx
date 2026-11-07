import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  fetchGames,
  saveGame,
  deleteGame,
  setGamePublication,
  finalizeMatch,
  reopenMatch,
  computeSeriesSummary,
  type SeasonTeamOption,
  type ResultMatch,
  type AdminGame,
} from "@/lib/supabase/results";
import type { PublicationState } from "@/lib/supabase/teams";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Loader2,
  Pencil,
  Trash2,
  Lock,
  Unlock,
  Eye,
  EyeOff,
  Upload,
  Calculator,
  Gamepad2,
  FileSpreadsheet,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { SimpleConfirm } from "@/components/admin/PlayerBits";
import { GameFormDialog } from "@/components/admin/GameFormDialog";
import { ManualSeriesFormDialog } from "@/components/admin/ManualSeriesFormDialog";
import { teamName, statusClass } from "@/components/admin/resultShared";

const pubClass = (s: PublicationState) =>
  s === "published"
    ? "border-success/30 bg-success/10 text-success"
    : s === "unpublished"
      ? "border-warning/30 bg-warning/10 text-warning"
      : "border-border bg-muted/30 text-muted";

type ConfirmKind = "finalize" | "reopen" | "delete" | "publish" | "unpublish";
type ConfirmState = {
  kind: ConfirmKind;
  game?: AdminGame;
};

export function MatchResultDialog({
  match,
  seasonTeamOptions,
  onClose,
  onRefresh,
}: {
  match: ResultMatch;
  seasonTeamOptions: SeasonTeamOption[];
  onClose: () => void;
  onRefresh: () => void;
}) {
  const navigate = useNavigate();
  const [games, setGames] = useState<AdminGame[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [editingGame, setEditingGame] = useState<AdminGame | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);

  const loadGames = useCallback(async () => {
    setLoading(true);
    setError(null);
    const { games, error } = await fetchGames(match.id);
    if (error) setError(error);
    setGames(games);
    setLoading(false);
  }, [match.id]);

  useEffect(() => {
    loadGames();
  }, [loadGames]);

  const summary = useMemo(
    () =>
      computeSeriesSummary(
        games,
        match.best_of,
        match.home_season_team_id,
        match.away_season_team_id,
      ),
    [games, match],
  );

  const homeName = teamName(match, "home");
  const awayName = teamName(match, "away");
  const threshold = Math.floor(match.best_of / 2) + 1;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto border-border bg-card sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {match.match_code}
          </DialogTitle>
          <DialogDescription>
            {homeName} vs {awayName} · Best-of-{match.best_of} (first to{" "}
            {threshold})
          </DialogDescription>
        </DialogHeader>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <div className="rounded-lg border border-border bg-card-2 p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="text-center">
              <p className="text-xs uppercase text-muted">{homeName}</p>
              <p className="text-display text-2xl font-bold text-foreground">
                {summary.homeWins}
              </p>
            </div>
            <span className="text-sm font-semibold text-muted">vs</span>
            <div className="text-center">
              <p className="text-xs uppercase text-muted">{awayName}</p>
              <p className="text-display text-2xl font-bold text-foreground">
                {summary.awayWins}
              </p>
            </div>
          </div>
          {summary.reason && (
            <p className="mt-2 text-center text-xs text-warning">
              {summary.reason}
            </p>
          )}
          {summary.winnerSeasonTeamId && (
            <p className="mt-2 text-center text-xs font-semibold text-success">
              {summary.winnerSeasonTeamId === match.home_season_team_id
                ? homeName
                : awayName}{" "}
              reached the win threshold.
            </p>
          )}
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-8 text-muted">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading games…
          </div>
        ) : (
          <div className="space-y-2">
            {games.length === 0 && (
              <p className="py-4 text-center text-sm text-muted">
                No games entered yet. Add games in chronological order.
              </p>
            )}
            {games.map((g) => {
              const blue = seasonTeamOptions.find(
                (o) => o.id === g.blue_season_team_id,
              );
              const orange = seasonTeamOptions.find(
                (o) => o.id === g.orange_season_team_id,
              );
              return (
                <div
                  key={g.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-card-2 p-3"
                >
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs text-muted">
                      G{g.game_number}
                    </span>
                    <span className="text-sm text-foreground">
                      {blue?.team.name ?? "—"}{" "}
                      <span className="font-bold text-primary">
                        {g.blue_score ?? 0}
                      </span>
                      <span className="text-muted"> – </span>
                      <span className="font-bold text-primary">
                        {g.orange_score ?? 0}
                      </span>{" "}
                      {orange?.team.name ?? "—"}
                    </span>
                    {g.overtime_seconds ? (
                      <span className="rounded border border-warning/30 bg-warning/10 px-1.5 py-0.5 text-[9px] font-bold uppercase text-warning">
                        OT
                      </span>
                    ) : null}
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase ${statusClass(g.status)}`}
                    >
                      {g.status}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label="Edit game"
                      title="Edit game"
                      onClick={() => {
                        setEditingGame(g);
                        setFormOpen(true);
                      }}
                      className="touch-target inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-card-2 text-muted hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    {g.publication_state === "published" ? (
                      <button
                        type="button"
                        aria-label="Unpublish game"
                        title="Unpublish game"
                        onClick={() =>
                          setConfirm({ kind: "unpublish", game: g })
                        }
                        className="touch-target inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-card-2 text-muted hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <EyeOff className="h-3.5 w-3.5" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        aria-label="Publish game"
                        title="Publish game"
                        onClick={() => setConfirm({ kind: "publish", game: g })}
                        className="touch-target inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-card-2 text-muted hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label="Delete game"
                      title="Delete game"
                      onClick={() => setConfirm({ kind: "delete", game: g })}
                      className="touch-target inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-card-2 text-destructive hover:border-destructive/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Result-entry action area. Four entry actions in a responsive
            two-column grid (single column on narrow screens). Each action is a
            full-width button at least 44px tall with its label fully visible;
            the grid never clips — children shrink within their cell and the
            modal body scrolls vertically if needed. Finalize stays visually
            separate below and explains its outstanding requirements. */}
        <div className="space-y-3 rounded-lg border border-border bg-card-2 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Record this result
          </p>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {/* Primary: upload replays */}
            <Button
              type="button"
              variant="default"
              onClick={() =>
                navigate(`/admin/replay-import?matchId=${match.id}`)
              }
              className="h-auto w-full min-h-[44px] justify-start gap-2 px-3 py-2 text-sm"
            >
              <Upload className="h-4 w-4 shrink-0" />
              <span className="truncate">Upload Replays</span>
            </Button>
            {/* CSV import — reuses the full replay-import CSV workflow, carrying
                the selected match through and opening the CSV chooser. Works
                with zero replay files; the review draft is populated on
                selection and never published until confirmed there. */}
            <Button
              type="button"
              variant="secondary"
              onClick={() =>
                navigate(`/admin/replay-import?matchId=${match.id}&csv=open`)
              }
              className="h-auto w-full min-h-[44px] justify-start gap-2 px-3 py-2 text-sm"
            >
              <FileSpreadsheet className="h-4 w-4 shrink-0" />
              <span className="truncate">Import Stats CSV</span>
            </Button>
            {/* Series score (no games) */}
            <Button
              type="button"
              variant="secondary"
              onClick={() => setManualOpen(true)}
              disabled={match.status === "completed"}
              className="h-auto w-full min-h-[44px] justify-start gap-2 px-3 py-2 text-sm"
            >
              <Calculator className="h-4 w-4 shrink-0" />
              <span className="truncate">Enter Series Score</span>
            </Button>
            {/* Individual game (fallback) */}
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setEditingGame(null);
                setFormOpen(true);
              }}
              disabled={
                match.status === "completed" || games.length >= match.best_of
              }
              className="h-auto w-full min-h-[44px] justify-start gap-2 px-3 py-2 text-sm"
            >
              <Gamepad2 className="h-4 w-4 shrink-0" />
              <span className="truncate">Add Manual Game</span>
            </Button>
          </div>

          {/* Finalize is visually separate from the entry actions. */}
          <div className="mt-1 flex flex-col gap-2 border-t border-border pt-3">
            {match.status === "completed" ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => setConfirm({ kind: "reopen" })}
                className="h-auto w-full min-h-[44px] justify-center gap-2 px-3 py-2 text-sm"
              >
                <Unlock className="h-4 w-4 shrink-0" /> Reopen for Correction
              </Button>
            ) : (
              <Button
                type="button"
                onClick={() => setConfirm({ kind: "finalize" })}
                disabled={!summary.canFinalize}
                className="h-auto w-full min-h-[44px] justify-center gap-2 px-3 py-2 text-sm"
              >
                <Lock className="h-4 w-4 shrink-0" /> Finalize Result
              </Button>
            )}
            {!summary.canFinalize && match.status !== "completed" && (
              <p className="text-xs text-muted">
                {summary.reason ??
                  `Finalize once a team reaches ${threshold} game wins.`}
              </p>
            )}
          </div>
        </div>
      </DialogContent>

      {formOpen && (
        <GameFormDialog
          match={match}
          seasonTeamOptions={seasonTeamOptions}
          existingGames={games}
          editing={editingGame}
          onClose={() => setFormOpen(false)}
          onSaved={() => {
            setFormOpen(false);
            loadGames();
            onRefresh();
          }}
        />
      )}

      {manualOpen && (
        <ManualSeriesFormDialog
          match={match}
          seasonTeamOptions={seasonTeamOptions}
          onClose={() => setManualOpen(false)}
          onSaved={() => {
            setManualOpen(false);
            loadGames();
            onRefresh();
          }}
        />
      )}

      {confirm && (
        <SimpleConfirm
          title={
            confirm.kind === "finalize"
              ? "Finalize match result"
              : confirm.kind === "reopen"
                ? "Reopen match"
                : confirm.kind === "delete"
                  ? "Delete game"
                  : confirm.kind === "publish"
                    ? "Publish game"
                    : "Unpublish game"
          }
          description={
            confirm.kind === "finalize"
              ? `Finalize this match as ${summary.winnerSeasonTeamId === match.home_season_team_id ? homeName : awayName} winning the series ${summary.homeWins}–${summary.awayWins}? This sets the match to completed.`
              : confirm.kind === "reopen"
                ? "Reopen this completed match for correction? The series will return to in progress."
                : confirm.kind === "delete"
                  ? `Delete Game ${confirm.game.game_number}? This cannot be undone.`
                  : confirm.kind === "publish"
                    ? `Publish Game ${confirm.game.game_number}? It will become publicly visible.`
                    : `Unpublish Game ${confirm.game.game_number}? It will no longer be publicly visible.`
          }
          tone={
            confirm.kind === "delete" || confirm.kind === "reopen"
              ? "destructive"
              : "default"
          }
          confirmLabel={
            confirm.kind === "finalize"
              ? "Finalize"
              : confirm.kind === "reopen"
                ? "Reopen"
                : confirm.kind === "delete"
                  ? "Delete"
                  : "Confirm"
          }
          onClose={() => setConfirm(null)}
          onConfirm={async () => {
            if (confirm.kind === "finalize") {
              const { error } = await finalizeMatch(match.id, summary);
              if (error) {
                setError(error);
                return;
              }
            } else if (confirm.kind === "reopen") {
              const { error } = await reopenMatch(match.id);
              if (error) {
                setError(error);
                return;
              }
            } else if (confirm.kind === "delete") {
              const { error } = await deleteGame(confirm.game.id);
              if (error) {
                setError(error);
                return;
              }
            } else {
              const { error } = await setGamePublication(
                confirm.game.id,
                confirm.kind === "publish" ? "published" : "unpublished",
              );
              if (error) {
                setError(error);
                return;
              }
            }
            await loadGames();
            onRefresh();
          }}
        />
      )}
    </Dialog>
  );
}
