/**
 * ClearTestRosterDialog — owner-only bulk permanent deletion of every
 * eligible membership for a season team. Requires a destructive checkbox and
 * exact team-name confirmation. Delegates to clearTestRoster, which runs
 * fail-closed dependency checks and only deletes memberships with zero real
 * competition references.
 */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Eraser } from "lucide-react";
import type { SeasonTeam } from "@/lib/supabase/rosters";
import { clearTestRoster } from "@/lib/supabase/rosters";

export function ClearTestRosterDialog({
  seasonTeam,
  onClose,
  onDone,
}: {
  seasonTeam: SeasonTeam;
  onClose: () => void;
  onDone: (msg: string) => void;
}) {
  const [ack, setAck] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const nameMatches = name.trim() === seasonTeam.team.name;

  const submit = async () => {
    setBusy(true);
    setError(null);
    const res = await clearTestRoster(seasonTeam.id);
    setBusy(false);
    if (!res.deleted) {
      setError(res.error ?? "The test roster could not be cleared.");
      return;
    }
    onDone(`Cleared ${res.deletedCount} membership(s).`);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="w-full max-w-md rounded-lg border border-destructive/40 bg-card p-5 shadow-xl">
        <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-destructive">
          <Eraser className="h-4 w-4" /> Clear Test Roster
        </div>
        <p className="text-xs text-muted">
          This permanently deletes every eligible membership for{" "}
          {seasonTeam.team.name} with zero real competition references. The team
          franchise, player profiles, Season 8, the season-team assignment, and
          audit history are not deleted. Protected memberships will remain.
        </p>
        <div className="mt-3 flex items-start gap-2">
          <input
            id="clear-ack"
            type="checkbox"
            checked={ack}
            onChange={(e) => setAck(e.target.checked)}
            disabled={busy}
            className="mt-0.5 h-4 w-4 rounded border-border"
          />
          <label htmlFor="clear-ack" className="text-xs font-normal text-muted">
            I understand this permanently deletes all eligible memberships for
            this team.
          </label>
        </div>
        <div className="mt-3 space-y-1">
          <label htmlFor="clear-name" className="text-xs text-muted">
            Type the team name{" "}
            <strong className="text-foreground">{seasonTeam.team.name}</strong>{" "}
            to confirm
          </label>
          <input
            id="clear-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={busy}
            autoComplete="off"
            placeholder={seasonTeam.team.name}
            className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-base text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
        {error && (
          <Alert variant="destructive" className="mt-3">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <Button
            variant="outline"
            onClick={() => {
              setAck(false);
              setName("");
              setError(null);
              onClose();
            }}
            disabled={busy}
          >
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={busy || !ack || !nameMatches}
            onClick={submit}
          >
            {busy ? "Clearing…" : "Clear test roster"}
          </Button>
        </div>
      </div>
    </div>
  );
}
