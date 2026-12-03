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
      <table className="scouting-records">
        <thead><tr><th scope="col">Season</th><th scope="col">{comparison.homeName}</th><th scope="col">{comparison.awayName}</th></tr></thead>
        <tbody>
          <tr><th scope="row">Series W–L</th><td>{comparison.homeSeriesWins}–{comparison.homeSeriesLosses}</td><td>{comparison.awaySeriesWins}–{comparison.awaySeriesLosses}</td></tr>
          <tr><th scope="row">Games W–L</th><td>{comparison.homeGameWins}–{comparison.homeGameLosses}</td><td>{comparison.awayGameWins}–{comparison.awayGameLosses}</td></tr>
          <tr><th scope="row">Power rank</th><td>{comparison.homePowerRank ?? "—"}</td><td>{comparison.awayPowerRank ?? "—"}</td></tr>
        </tbody>
      </table>
      {comparison.powerRankingEditionLabel && <p className="mt-2 text-xs text-muted">Rankings · {comparison.powerRankingEditionLabel}</p>}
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
