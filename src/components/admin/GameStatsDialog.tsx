import { useCallback, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  fetchEligiblePlayers,
  fetchGameStats,
  deleteGameStat,
  shootingPercentage,
  type AdminGameBrief,
  type EligiblePlayer,
  type PlayerGameStat,
} from "@/lib/supabase/statistics";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Loader2,
  BarChart3,
  Pencil,
  Trash2,
  Plus,
  CheckCircle2,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { SimpleConfirm } from "@/components/admin/PlayerBits";
import { StatFormDialog } from "@/components/admin/StatFormDialog";
import { SavedDemoEditor } from "@/components/admin/SavedDemoEditor";

export function GameStatsDialog({
  game,
  onClose,
}: {
  game: AdminGameBrief;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [stats, setStats] = useState<PlayerGameStat[]>([]);
  const [eligible, setEligible] = useState<EligiblePlayer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingStat, setEditingStat] = useState<PlayerGameStat | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<PlayerGameStat | null>(
    null,
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [{ stats, error: sErr }, { players, error: pErr }] =
      await Promise.all([fetchGameStats(game.id), fetchEligiblePlayers(game)]);
    if (sErr) setError(sErr);
    if (pErr) setError(pErr);
    setStats(stats);
    setEligible(players);
    setLoading(false);
  }, [game]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto border-border bg-card sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-primary" />
            Game {game.game_number} Statistics
          </DialogTitle>
          <DialogDescription>
            Final score: {game.blue_score ?? 0} – {game.orange_score ?? 0}.
            Shooting percentage is calculated by the database and is read-only.
          </DialogDescription>
        </DialogHeader>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-8 text-muted">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading…
          </div>
        ) : stats.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted">
            No player statistics entered yet.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full min-w-[640px] border-collapse text-sm">
              <caption className="sr-only">Player statistics</caption>
              <thead>
                <tr className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wide text-muted">
                  <th className="px-3 py-2 font-semibold">Player</th>
                  <th className="px-3 py-2 text-right font-semibold">Score</th>
                  <th className="px-3 py-2 text-right font-semibold">G</th>
                  <th className="px-3 py-2 text-right font-semibold">A</th>
                  <th className="px-3 py-2 text-right font-semibold">Sv</th>
                  <th className="px-3 py-2 text-right font-semibold">Sh</th>
                  <th className="px-3 py-2 text-right font-semibold">Sh%</th>
                  <th className="px-3 py-2 text-center font-semibold">MVP</th>
                  <th className="px-3 py-2 text-right font-semibold">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {stats.map((s) => (
                  <tr
                    key={s.id}
                    className="border-b border-border/60 last:border-0"
                  >
                    <td className="px-3 py-2 text-foreground">
                      {s.player?.display_name ?? "—"}
                      {s.is_mvp && (
                        <span className="ml-1 text-warning" title="MVP">
                          ★
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-foreground">
                      {s.score}
                    </td>
                    <td className="px-3 py-2 text-right font-mono">
                      {s.goals}
                    </td>
                    <td className="px-3 py-2 text-right font-mono">
                      {s.assists}
                    </td>
                    <td className="px-3 py-2 text-right font-mono">
                      {s.saves}
                    </td>
                    <td className="px-3 py-2 text-right font-mono">
                      {s.shots}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-muted">
                      {shootingPercentage(s.goals, s.shots)}
                    </td>
                    <td className="px-3 py-2 text-center">
                      {s.is_mvp ? (
                        <CheckCircle2 className="mx-auto h-4 w-4 text-warning" />
                      ) : null}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          aria-label="Edit statistics"
                          title="Edit"
                          onClick={() => {
                            setEditingStat(s);
                            setFormOpen(true);
                          }}
                          className="touch-target inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-card-2 text-muted hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label="Delete statistics"
                          title="Delete"
                          onClick={() => setConfirmDelete(s)}
                          className="touch-target inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-card-2 text-destructive hover:border-destructive/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setEditingStat(null);
            setFormOpen(true);
          }}
          disabled={eligible.length === 0}
        >
          <Plus className="h-4 w-4" /> Add Player Statistics
        </Button>
        {eligible.length === 0 && (
          <p className="text-xs text-muted">
            No eligible roster members found for this game's teams. Assign
            active roster members first.
          </p>
        )}

        {/* Saved-game DEM/TAKEN editing through correct_game_demolitions.
            Collects related field edits into one correction request with
            expected_value/expected_source from the latest loaded rows. On
            success it reloads the current rows and invalidates affected
            public-data reads (match, profile, team, leaderboard, archetype)
            respecting draft vs published status. On a stale-value error the
            proposed edits are preserved and current values are reloaded for
            renewed review. On an uncertain timeout the identical request
            body and request_id are retained and retried. The existing
            five-stat editing above is unaffected; this never directly
            updates demo columns. */}
        {stats.length > 0 && (
          <SavedDemoEditor
            gameId={game.id}
            stats={stats}
            onCorrected={async () => {
              await load();
              // Refresh affected match, profile, team, leaderboard, and
              // archetype reads. Respect draft vs published status: the
              // public snapshot is only republished by the backend; here we
              // invalidate the admin + public query caches so the next read
              // reflects the corrected values.
              queryClient.invalidateQueries();
            }}
          />
        )}
      </DialogContent>

      {formOpen && (
        <StatFormDialog
          game={game}
          eligible={eligible}
          existing={stats}
          editing={editingStat}
          onClose={() => setFormOpen(false)}
          onSaved={() => {
            setFormOpen(false);
            load();
          }}
        />
      )}

      {confirmDelete && (
        <SimpleConfirm
          title="Delete player statistics"
          description={`Delete statistics for ${confirmDelete.player?.display_name ?? "this player"}? This cannot be undone.`}
          tone="destructive"
          confirmLabel="Delete"
          onClose={() => setConfirmDelete(null)}
          onConfirm={async () => {
            const { error } = await deleteGameStat(confirmDelete.id);
            if (error) {
              setError(error);
              return;
            }
            await load();
          }}
        />
      )}
    </Dialog>
  );
}
