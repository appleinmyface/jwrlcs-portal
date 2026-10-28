/**
 * SeasonSnapshot — paired series record, game record, power-rank position, and
 * recent series form. Records shown as W–L; sample counts travel in a muted
 * sub-line. Recent-form markers reveal opponent + series score on keyboard
 * focus, touch, and hover (accessible title/label) — never hover-only.
 */
import { Link } from "react-router-dom";
import {
  teamAbbrevForSeasonTeam,
  teamNameForSeasonTeam,
} from "@/lib/league/publicStats";
import type {
  TeamComparisonData,
  FormEntry,
} from "@/lib/league/matchComparison";
import type { SnapshotIndexes } from "@/lib/supabase/publicSnapshotTypes";
import { cn } from "@/lib/utils";

export function SeasonSnapshot({
  comparison,
  indexes,
}: {
  comparison: TeamComparisonData;
  indexes: SnapshotIndexes;
}) {
  return (
    <section className="rounded-xl border border-border bg-card-grad card-edge p-4">
      <h3 className="mb-3 text-section-title text-foreground">
        Season Snapshot
      </h3>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <SnapshotPair
          label="Series Record"
          left={`${comparison.homeSeriesWins}-${comparison.homeSeriesLosses}`}
          right={`${comparison.awaySeriesWins}-${comparison.awaySeriesLosses}`}
          sub={`${comparison.homeSeries} series · ${comparison.awaySeries} series`}
        />
        <SnapshotPair
          label="Game Record"
          left={`${comparison.homeGameWins}-${comparison.homeGameLosses}`}
          right={`${comparison.awayGameWins}-${comparison.awayGameLosses}`}
          sub={`${comparison.homeGames} games · ${comparison.awayGames} games`}
        />
        <SnapshotPair
          label="Power Rank"
          left={
            comparison.homePowerRank != null
              ? `#${comparison.homePowerRank}`
              : "—"
          }
          right={
            comparison.awayPowerRank != null
              ? `#${comparison.awayPowerRank}`
              : "—"
          }
          sub={
            comparison.powerRankingEditionLabel
              ? `${comparison.powerRankingEditionLabel}`
              : "no published ranking"
          }
        />
      </div>
      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FormList
          name={comparison.homeName}
          form={comparison.homeForm}
          indexes={indexes}
        />
        <FormList
          name={comparison.awayName}
          form={comparison.awayForm}
          indexes={indexes}
        />
      </div>
    </section>
  );
}

function SnapshotPair({
  label,
  left,
  right,
  sub,
}: {
  label: string;
  left: string;
  right: string;
  sub: string;
}) {
  return (
    <div className="rounded-lg border border-border/60 bg-card-2/40 p-3">
      <p className="mb-2 text-center text-micro text-muted">{label}</p>
      <div className="grid grid-cols-2 gap-2">
        <p className="text-center text-display text-xl font-bold tnum text-foreground">
          {left}
        </p>
        <p className="text-center text-display text-xl font-bold tnum text-foreground">
          {right}
        </p>
      </div>
      <p className="mt-1.5 text-center text-[10px] text-muted">{sub}</p>
    </div>
  );
}

function FormList({
  name,
  form,
  indexes,
}: {
  name: string;
  form: FormEntry[];
  indexes: SnapshotIndexes;
}) {
  return (
    <div>
      <p className="mb-2 truncate text-xs font-bold uppercase tracking-wide text-foreground">
        {name} — Recent Form
      </p>
      {form.length === 0 ? (
        <p className="text-xs text-muted">No completed series yet.</p>
      ) : (
        <ul className="flex flex-wrap gap-1.5">
          {form.map((f) => (
            <FormMarker key={f.matchId} entry={f} indexes={indexes} />
          ))}
        </ul>
      )}
    </div>
  );
}

function FormMarker({
  entry,
  indexes,
}: {
  entry: FormEntry;
  indexes: SnapshotIndexes;
}) {
  const oppName = entry.opponentSeasonTeamId
    ? teamNameForSeasonTeam(entry.opponentSeasonTeamId, indexes)
    : "Opponent";
  const tooltip = `${entry.result} vs ${oppName} (${entry.scoreLabel})`;
  return (
    <li>
      <Link
        to={`/matches/${entry.matchId}`}
        title={tooltip}
        aria-label={tooltip}
        className={cn(
          "inline-flex h-7 min-w-7 items-center justify-center rounded px-1.5 text-xs font-bold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          entry.result === "W"
            ? "bg-success/20 text-success hover:bg-success/30"
            : "bg-destructive/20 text-destructive hover:bg-destructive/30",
        )}
      >
        {entry.result}
      </Link>
    </li>
  );
}

// Re-export so teamAbbrevForSeasonTeam stays tree-shakeable if unused later.
export { teamAbbrevForSeasonTeam };
