/**
 * ReplayImportConfirmDialog — confirmation before the single Supabase RPC.
 *
 * Summarizes what the atomic import_replay_series call will do, so the
 * administrator confirms before any league data is written. Cancel performs no
 * write. "Import and Finalize Series" triggers the single rpc() call owned by
 * AdminReplayImport (the same handler used by both the final-review button and
 * the sticky-summary button).
 */
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";

export interface ReplayImportConfirmDialogProps {
  open: boolean;
  matchName: string;
  matchCode: string;
  bestOf: number;
  seriesScore: { home: number; away: number };
  gamesCount: number;
  playerStatRows: number;
  overridesCount: number;
  publicationState: string;
  importing: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ReplayImportConfirmDialog({
  open,
  matchName,
  matchCode,
  bestOf,
  seriesScore,
  gamesCount,
  playerStatRows,
  overridesCount,
  publicationState,
  importing,
  onCancel,
  onConfirm,
}: ReplayImportConfirmDialogProps) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && !importing && onCancel()}>
      <DialogContent className="border-border bg-card sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Import and finalize this series?</DialogTitle>
          <DialogDescription>
            {matchName} · {matchCode} · Best-of-{bestOf}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 text-sm">
          <div className="rounded-md border border-border bg-card-2 p-3">
            <p className="text-[10px] uppercase tracking-wide text-muted">
              Final mapped series score
            </p>
            <p className="text-display text-lg font-bold text-foreground">
              {seriesScore.home} – {seriesScore.away}
            </p>
          </div>

          <dl className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-md border border-border bg-card-2 px-2 py-1.5">
              <dt className="text-[10px] uppercase tracking-wide text-muted">
                Games
              </dt>
              <dd className="font-semibold text-foreground">{gamesCount}</dd>
            </div>
            <div className="rounded-md border border-border bg-card-2 px-2 py-1.5">
              <dt className="text-[10px] uppercase tracking-wide text-muted">
                Player-statistic rows
              </dt>
              <dd className="font-semibold text-foreground">
                {playerStatRows}
              </dd>
            </div>
            <div className="rounded-md border border-border bg-card-2 px-2 py-1.5">
              <dt className="text-[10px] uppercase tracking-wide text-muted">
                Manual overrides
              </dt>
              <dd className="font-semibold text-foreground">
                {overridesCount}
              </dd>
            </div>
            <div className="rounded-md border border-border bg-card-2 px-2 py-1.5">
              <dt className="text-[10px] uppercase tracking-wide text-muted">
                Publication
              </dt>
              <dd className="font-semibold capitalize text-foreground">
                {publicationState}
              </dd>
            </div>
          </dl>

          <p className="text-xs text-secondary">
            Importing will create the reviewed games and player statistics, mark
            this match completed, and prevent these replay files from being
            imported again.
          </p>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={onCancel}
            disabled={importing}
            className="touch-target"
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={onConfirm}
            disabled={importing}
            className="touch-target"
          >
            {importing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Importing…
              </>
            ) : (
              "Import and Finalize Series"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
