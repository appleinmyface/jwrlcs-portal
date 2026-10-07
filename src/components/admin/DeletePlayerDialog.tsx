/**
 * DeletePlayerDialog — permanent player deletion with dependency checks,
 * auto-removal of game accounts + username aliases, and protected league
 * history blocking. Fail-closed: a failed dependency query blocks deletion.
 */
import { useEffect, useState } from "react";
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
import { Loader2, Trash2, AlertTriangle, ShieldCheck } from "lucide-react";
import type { AdminPlayer } from "@/lib/supabase/players";
import {
  fetchPlayerRemovalContext,
  isPlayerDeletable,
  deletePlayerPermanently,
  type PlayerRemovalContext,
} from "@/lib/supabase/playerRemovals";

export function DeletePlayerDialog({
  player,
  onClose,
  onDeleted,
}: {
  player: AdminPlayer;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const [ctx, setCtx] = useState<PlayerRemovalContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [ack, setAck] = useState(false);
  const [typed, setTyped] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{
    error: string | null;
    partialCleanup: boolean;
  } | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      setLoadError(null);
      const res = await fetchPlayerRemovalContext(player.id);
      if (!active) return;
      setCtx(res);
      if (res.queryFailed && res.queryError) setLoadError(res.queryError);
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [player.id]);

  const deletable = ctx ? isPlayerDeletable(ctx) : false;
  const nameMatches = typed.trim() === player.display_name;
  const canConfirm = deletable && ack && nameMatches && !submitting;

  const handleConfirm = async () => {
    if (submitting) return;
    setSubmitting(true);
    setResult(null);
    const res = await deletePlayerPermanently(player.id);
    setSubmitting(false);
    if (res.error) {
      setResult({ error: res.error, partialCleanup: res.partialCleanup });
      // After a partial cleanup, refresh the underlying detail so the admin
      // sees the current DB state.
      if (res.partialCleanup) {
        const fresh = await fetchPlayerRemovalContext(player.id);
        setCtx(fresh);
      }
      return;
    }
    onDeleted();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !submitting && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto border-border bg-card sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-destructive">
            <Trash2 className="h-5 w-5" /> Permanently Delete Player
          </DialogTitle>
          <DialogDescription>
            This action cannot be undone. Verify the dependencies below before
            confirming.
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="flex items-center justify-center py-8 text-muted">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Checking
            dependencies…
          </div>
        ) : (
          <div className="space-y-4">
            {loadError && (
              <Alert variant="destructive">
                <AlertDescription>
                  Dependency check failed: {loadError}. Deletion is blocked.
                </AlertDescription>
              </Alert>
            )}

            <dl className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-card-2 p-4 text-sm">
              <div>
                <dt className="text-xs text-muted">Player</dt>
                <dd className="font-semibold text-foreground">
                  {player.display_name}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Slug</dt>
                <dd className="truncate font-semibold text-foreground">
                  {player.slug}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Publication</dt>
                <dd className="font-semibold text-foreground">
                  {player.publication_state}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Status</dt>
                <dd className="font-semibold text-foreground">
                  {player.is_active ? "Active" : "Inactive"}
                </dd>
              </div>
            </dl>

            {ctx && (
              <div className="space-y-2 rounded-lg border border-border bg-card-2 p-4 text-sm">
                <p className="text-xs font-bold uppercase tracking-wide text-muted">
                  Dependency check
                </p>
                <DepRow
                  label="Roster references (protected)"
                  count={ctx.counts.rosterMemberships}
                  isProtected
                />
                <DepRow
                  label="Statistic references (protected)"
                  count={ctx.counts.playerGameStatistics}
                  isProtected
                />
                <DepRow
                  label="Transaction references (protected)"
                  count={ctx.counts.transactions}
                  isProtected
                />
                <DepRow
                  label="Platform accounts (auto-removed)"
                  count={ctx.counts.playerGameAccounts}
                />
                <DepRow
                  label="Username aliases (auto-removed)"
                  count={ctx.counts.usernameAliases}
                />
              </div>
            )}

            {ctx && deletable ? (
              <Alert className="border-warning/30 bg-warning/10">
                <AlertTriangle
                  className="h-4 w-4 text-warning"
                  aria-hidden="true"
                />
                <AlertDescription className="text-secondary">
                  This permanently deletes the player profile, platform
                  accounts, and username aliases. It does not delete league
                  history. Players with roster, statistic, or transaction
                  history cannot be deleted.
                </AlertDescription>
              </Alert>
            ) : ctx && !ctx.queryFailed ? (
              <Alert variant="destructive">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                <AlertDescription>
                  This player has protected league history and cannot be
                  permanently deleted. Deactivate or unpublish the player
                  instead.
                </AlertDescription>
              </Alert>
            ) : null}

            {result?.error && (
              <Alert variant="destructive">
                <AlertDescription>{result.error}</AlertDescription>
              </Alert>
            )}

            {ctx && deletable && (
              <div className="space-y-3">
                <label className="flex items-start gap-2 text-sm text-secondary">
                  <input
                    type="checkbox"
                    checked={ack}
                    onChange={(e) => setAck(e.target.checked)}
                    disabled={submitting}
                    className="mt-0.5 h-4 w-4 rounded border-border accent-destructive"
                  />
                  <span>
                    I understand this permanently deletes the player profile and
                    its platform accounts, and cannot be undone.
                  </span>
                </label>
                <div className="space-y-1.5">
                  <Label htmlFor="delete-player-confirm">
                    Type the player's display name to confirm:{" "}
                    <span className="font-bold text-foreground">
                      {player.display_name}
                    </span>
                  </Label>
                  <Input
                    id="delete-player-confirm"
                    value={typed}
                    onChange={(e) => setTyped(e.target.value)}
                    disabled={submitting}
                    autoComplete="off"
                    placeholder={player.display_name}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={handleConfirm}
            disabled={!canConfirm}
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Trash2 className="h-4 w-4" />
            )}
            Permanently Delete
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DepRow({
  label,
  count,
  isProtected,
}: {
  label: string;
  count: number;
  isProtected?: boolean;
}) {
  const blocked = isProtected && count > 0;
  return (
    <div className="flex items-center justify-between">
      <span className="text-muted">{label}</span>
      <span
        className={`font-bold ${
          blocked
            ? "text-destructive"
            : isProtected
              ? "text-success"
              : "text-foreground"
        }`}
      >
        {count}
      </span>
    </div>
  );
}
