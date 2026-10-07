/**
 * RemoveTeamFromSeasonDialog — remove a season-team assignment or unpublish it.
 *
 * Owner-only "Permanently Delete Season Roster" is available when the
 * assignment has zero dependencies (roster memberships, matches, games,
 * statistics, transactions, power-ranking references). It uses the
 * authenticated Supabase client and existing owner RLS — no RPC dependency.
 * The DELETE is not filtered by publication_state (draft, published, or
 * unpublished rows are all eligible when dependencies are zero). If roster
 * memberships still exist, the owner is told to use Clear Test Roster first.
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
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2, Building2, EyeOff, AlertTriangle } from "lucide-react";
import type { SeasonTeam } from "@/lib/supabase/rosters";
import {
  countSeasonTeamDependencies,
  permanentlyDeleteSeasonTeam,
  unpublishSeasonTeam,
  type SeasonTeamDeps,
} from "@/lib/supabase/rosters";

export function RemoveTeamFromSeasonDialog({
  seasonTeam,
  isOwner,
  onClose,
  onDone,
}: {
  seasonTeam: SeasonTeam;
  isOwner: boolean;
  onClose: () => void;
  onDone: (msg: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deps, setDeps] = useState<SeasonTeamDeps | null>(null);
  const [delAck, setDelAck] = useState(false);
  const [delName, setDelName] = useState("");

  useEffect(() => {
    let active = true;
    (async () => {
      const res = await countSeasonTeamDependencies(seasonTeam.id);
      if (!active) return;
      setDeps(res);
      if (res.error) setError(res.error);
    })();
    return () => {
      active = false;
    };
  }, [seasonTeam.id]);

  const membershipCount =
    deps && !deps.error ? deps.deps.roster_memberships : 0;
  const otherDepsTotal =
    deps && !deps.error
      ? Object.entries(deps.deps)
          .filter(([k]) => k !== "roster_memberships")
          .reduce((sum, [, v]) => sum + (v ?? 0), 0)
      : null;
  const canPermanentlyDelete =
    isOwner &&
    deps !== null &&
    !deps.error &&
    otherDepsTotal === 0 &&
    membershipCount === 0;
  const nameMatches = delName.trim() === seasonTeam.team.name;

  const doUnpublish = async () => {
    setBusy(true);
    setError(null);
    const { error } = await unpublishSeasonTeam(seasonTeam.id);
    setBusy(false);
    if (error) {
      setError(error);
      return;
    }
    onDone("Team roster unpublished.");
  };

  const doPermanentlyDelete = async () => {
    setBusy(true);
    setError(null);
    const { error } = await permanentlyDeleteSeasonTeam(seasonTeam.id);
    setBusy(false);
    if (error) {
      setError(error);
      return;
    }
    onDone("Season roster permanently deleted.");
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-w-lg border-border bg-card">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Building2 className="h-5 w-5 text-warning" /> Remove Team from
            Season
          </DialogTitle>
          <DialogDescription>
            Remove{" "}
            <strong className="text-foreground">{seasonTeam.team.name}</strong>{" "}
            from this season. This deletes the season-team assignment, not the
            franchise record.
          </DialogDescription>
        </DialogHeader>

        {deps === null && !error && (
          <p className="flex items-center gap-2 text-sm text-muted">
            <Loader2 className="h-4 w-4 animate-spin" /> Checking dependencies…
          </p>
        )}

        {deps && !deps.error && (
          <div className="space-y-2">
            <p className="text-sm font-semibold text-foreground">
              Dependency counts:
            </p>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-md border border-border bg-card-2 p-3 text-xs">
              {Object.entries(deps.deps).map(([k, v]) => (
                <div key={k} className="flex justify-between">
                  <span className="text-muted">{k}</span>
                  <span
                    className={v > 0 ? "font-bold text-warning" : "text-muted"}
                  >
                    {v}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {deps && !deps.error && membershipCount > 0 && (
          <Alert className="border-warning/30 bg-warning/10">
            <AlertDescription className="text-warning">
              This team still has {membershipCount} roster membership(s). Use{" "}
              <strong>Clear Test Roster</strong> first to remove eligible
              memberships, or remove players individually.
            </AlertDescription>
          </Alert>
        )}

        {deps &&
          !deps.error &&
          otherDepsTotal !== null &&
          otherDepsTotal > 0 && (
            <Alert variant="destructive">
              <AlertDescription>
                This team assignment contains roster or competition history and
                cannot be permanently deleted.
              </AlertDescription>
            </Alert>
          )}

        {canPermanentlyDelete && (
          <div className="space-y-3 rounded-md border border-destructive/40 bg-destructive/5 p-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-destructive">
              <AlertTriangle className="h-4 w-4" /> Permanently Delete Season
              Roster
            </div>
            <p className="text-xs text-muted">
              This permanently deletes the season-team assignment for{" "}
              {seasonTeam.team.name}. The {seasonTeam.team.name} franchise and
              player profiles remain. This cannot be undone.
            </p>
            <div className="flex items-start gap-2">
              <input
                id="del-ack"
                type="checkbox"
                checked={delAck}
                onChange={(e) => setDelAck(e.target.checked)}
                disabled={busy}
                className="mt-0.5 h-4 w-4 rounded border-border"
              />
              <Label
                htmlFor="del-ack"
                className="text-xs font-normal text-muted"
              >
                I understand this permanently deletes the season-team
                assignment.
              </Label>
            </div>
            <div className="space-y-1">
              <Label htmlFor="del-name" className="text-xs text-muted">
                Type the team name{" "}
                <strong className="text-foreground">
                  {seasonTeam.team.name}
                </strong>{" "}
                to confirm
              </Label>
              <Input
                id="del-name"
                value={delName}
                onChange={(e) => setDelName(e.target.value)}
                disabled={busy}
                autoComplete="off"
                placeholder={seasonTeam.team.name}
                className="text-base"
              />
            </div>
            <Button
              variant="destructive"
              disabled={busy || !delAck || !nameMatches}
              onClick={doPermanentlyDelete}
              className="w-full"
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                "Permanently delete season roster"
              )}
            </Button>
          </div>
        )}

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <DialogFooter className="flex-col gap-2 sm:flex-row sm:justify-between">
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="outline"
            disabled={busy || deps === null || !!deps?.error}
            onClick={doUnpublish}
          >
            <EyeOff className="h-4 w-4" /> Unpublish instead
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
