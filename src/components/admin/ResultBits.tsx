import type { ResultMatch } from "@/lib/supabase/results";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { teamName, statusClass } from "@/components/admin/resultShared";
import type { PublicationState } from "@/lib/supabase/teams";

const pubClass = (s: PublicationState) =>
  s === "published"
    ? "border-success/30 bg-success/10 text-success"
    : s === "unpublished"
      ? "border-warning/30 bg-warning/10 text-warning"
      : "border-border bg-muted/30 text-muted";

export function ResultMatchCard({
  match,
  onSelect,
}: {
  match: ResultMatch;
  onSelect: () => void;
}) {
  return (
    <Card className="border-border bg-card-grad card-edge">
      <CardContent className="space-y-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="font-mono text-xs text-foreground">
            {match.match_code}
          </p>
          <span
            className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${statusClass(match.status)}`}
          >
            {match.status.replace("_", " ")}
          </span>
        </div>
        <p className="text-sm font-semibold text-foreground">
          {teamName(match, "home")} vs {teamName(match, "away")}
        </p>
        <p className="text-xs text-muted">
          Bo{match.best_of} · {match.phase.replace("_", " ")}
          {match.round_number ? ` · R${match.round_number}` : ""}
        </p>
        <p className="text-xs text-muted">
          {match.scheduled_at
            ? new Date(match.scheduled_at).toLocaleString()
            : "Unscheduled"}
        </p>
        <div className="flex items-center gap-2">
          <span
            className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${pubClass(match.publication_state)}`}
          >
            {match.publication_state}
          </span>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="w-full"
          onClick={onSelect}
        >
          {match.status === "completed"
            ? "View / Correct Result"
            : "Enter Result"}
        </Button>
      </CardContent>
    </Card>
  );
}
