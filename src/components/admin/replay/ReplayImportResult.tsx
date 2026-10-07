/**
 * ReplayImportResult — success panel shown after the single Supabase RPC
 * returns. Displays the counts the database reported, and links back to Match
 * Results or Schedule. Further import attempts for this match are disabled
 * because this screen replaces the review.
 */
import { CheckCircle2, ArrowLeft, CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ReplayImportResultData } from "@/lib/supabase/replayImport";

export interface ReplayImportResultProps {
  result: ReplayImportResultData;
  matchName: string;
  onBackToResults: () => void;
  onBackToSchedule: () => void;
}

export function ReplayImportResultPanel({
  result,
  matchName,
  onBackToResults,
  onBackToSchedule,
}: ReplayImportResultProps) {
  return (
    <div className="space-y-4 rounded-lg border border-success/30 bg-success/5 p-5">
      <div className="flex items-center gap-2 text-success">
        <CheckCircle2 className="h-5 w-5" />
        <h3 className="text-display text-lg font-bold">
          Series Imported Successfully
        </h3>
      </div>
      <p className="text-sm text-secondary">
        {matchName} was finalized and the reviewed games and statistics were
        created.
      </p>
      <dl className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
        <Stat label="Games created" value={result.games_created} />
        <Stat
          label="Player statistics created"
          value={result.player_statistics_created}
        />
        <Stat label="Home series wins" value={result.home_series_wins} />
        <Stat label="Away series wins" value={result.away_series_wins} />
      </dl>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onBackToResults}
          className="touch-target"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Match Results
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onBackToSchedule}
          className="touch-target"
        >
          <CalendarDays className="h-4 w-4" /> Back to Schedule
        </Button>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-md border border-border bg-card-2 px-3 py-2">
      <dt className="text-[10px] uppercase tracking-wide text-muted">
        {label}
      </dt>
      <dd className="text-display text-lg font-bold text-foreground">
        {value}
      </dd>
    </div>
  );
}
