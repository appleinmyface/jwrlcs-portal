/**
 * MembershipPublicationDialog — Publish, Unpublish, or Republish a single
 * roster membership. Before claiming public visibility, verifies the full
 * parent chain (season, team, season-team assignment, and player profile) is
 * published and shows the exact blocker if not.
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
import { Loader2, EyeOff, Send } from "lucide-react";
import type { RosterMembership, SeasonTeam } from "@/lib/supabase/rosters";
import {
  setMembershipPublication,
  checkPublicationChain,
} from "@/lib/supabase/rosters";

type Action = "publish" | "unpublish" | "republish";

export function MembershipPublicationDialog({
  membership,
  seasonTeam,
  action,
  onClose,
  onDone,
}: {
  membership: RosterMembership;
  seasonTeam: SeasonTeam;
  action: Action;
  onClose: () => void;
  onDone: (msg: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blocker, setBlocker] = useState<string | null>(null);

  const isPublish = action === "publish" || action === "republish";
  const title =
    action === "unpublish"
      ? "Unpublish Membership"
      : action === "republish"
        ? "Republish Membership"
        : "Publish Membership";

  useEffect(() => {
    let active = true;
    if (!isPublish) return;
    (async () => {
      const res = await checkPublicationChain({
        seasonId: seasonTeam.season_id,
        teamId: seasonTeam.team_id,
        seasonTeamId: seasonTeam.id,
        playerId: membership.player_id,
      });
      if (!active) return;
      setBlocker(res.ok ? null : res.blocker);
    })();
    return () => {
      active = false;
    };
  }, [
    isPublish,
    seasonTeam.season_id,
    seasonTeam.team_id,
    seasonTeam.id,
    membership.player_id,
  ]);

  const submit = async () => {
    setBusy(true);
    setError(null);
    const { error } = await setMembershipPublication(
      membership.id,
      isPublish ? "published" : "unpublished",
    );
    setBusy(false);
    if (error) {
      setError(error);
      return;
    }
    onDone(isPublish ? "Membership published." : "Membership unpublished.");
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-w-md border-border bg-card">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {isPublish ? (
              <Send className="h-5 w-5 text-primary" />
            ) : (
              <EyeOff className="h-5 w-5 text-warning" />
            )}
            {title}
          </DialogTitle>
          <DialogDescription>
            <strong className="text-foreground">
              {membership.player?.display_name ?? "Player"}
            </strong>{" "}
            · {seasonTeam.team.name} · currently{" "}
            <span className="capitalize">{membership.publication_state}</span>
          </DialogDescription>
        </DialogHeader>

        {isPublish && blocker && (
          <Alert variant="destructive">
            <AlertDescription>
              {blocker} Publish the parent record first, or the membership will
              not be publicly visible.
            </AlertDescription>
          </Alert>
        )}
        {isPublish && !blocker && (
          <p className="text-sm text-muted">
            The full parent chain is published. Publishing will make this
            membership publicly visible.
          </p>
        )}
        {!isPublish && (
          <p className="text-sm text-muted">
            Unpublishing hides this membership from public pages. Roster history
            is preserved.
          </p>
        )}

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant={isPublish ? "default" : "outline"}
            disabled={busy}
            onClick={submit}
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : isPublish ? (
              "Confirm publish"
            ) : (
              "Confirm unpublish"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
