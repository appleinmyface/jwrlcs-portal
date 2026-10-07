/**
 * SeasonTeamPublicationDialog — Publish, Unpublish, or Republish a season-team
 * assignment. Before claiming public visibility, verifies the parent season and
 * franchise team are also published and shows the exact blocker if not.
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
import type { SeasonTeam } from "@/lib/supabase/rosters";
import {
  publishSeasonTeam,
  unpublishSeasonTeam,
  checkPublicationChain,
} from "@/lib/supabase/rosters";

type Action = "publish" | "unpublish" | "republish";

export function SeasonTeamPublicationDialog({
  seasonTeam,
  action,
  onClose,
  onDone,
}: {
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
      ? "Unpublish Team Roster"
      : action === "republish"
        ? "Republish Team Roster"
        : "Publish Team Roster";

  useEffect(() => {
    let active = true;
    if (!isPublish) return;
    (async () => {
      const res = await checkPublicationChain({
        seasonId: seasonTeam.season_id,
        teamId: seasonTeam.team_id,
      });
      if (!active) return;
      setBlocker(res.ok ? null : res.blocker);
    })();
    return () => {
      active = false;
    };
  }, [isPublish, seasonTeam.season_id, seasonTeam.team_id]);

  const submit = async () => {
    setBusy(true);
    setError(null);
    const { error } = isPublish
      ? await publishSeasonTeam(seasonTeam.id)
      : await unpublishSeasonTeam(seasonTeam.id);
    setBusy(false);
    if (error) {
      setError(error);
      return;
    }
    onDone(isPublish ? "Team roster published." : "Team roster unpublished.");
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
            <strong className="text-foreground">{seasonTeam.team.name}</strong>{" "}
            · currently{" "}
            <span className="capitalize">{seasonTeam.publication_state}</span>
          </DialogDescription>
        </DialogHeader>

        {isPublish && blocker && (
          <Alert variant="destructive">
            <AlertDescription>
              {blocker} Publish the parent record first, or the roster will not
              be publicly visible.
            </AlertDescription>
          </Alert>
        )}
        {isPublish && !blocker && (
          <p className="text-sm text-muted">
            The parent season and franchise team are published. Publishing will
            make this team roster publicly visible.
          </p>
        )}
        {!isPublish && (
          <p className="text-sm text-muted">
            Unpublishing hides this team roster from public pages. All roster
            and match history is preserved.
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
