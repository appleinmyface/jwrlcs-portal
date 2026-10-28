/**
 * MatchScheduleCard — a single matchup card for the regular-season schedule.
 *
 * Two stacked team rows give long names room to wrap (Aspect Gaming, Banana
 * Mancakes) instead of truncating. Completed matches show the actual series
 * score aligned right with subtle winner emphasis; upcoming matches show a
 * neutral "VS"; scheduled matches show the date/time; unscheduled matches
 * show "Awaiting scheduling". Best-of is a small secondary label. The
 * section already establishes the group/week, so the card does not repeat it.
 */
import { Link } from "react-router-dom";
import type { PubMatch } from "@/lib/supabase/publicSnapshotTypes";
import type { SnapshotIndexes } from "@/lib/supabase/publicSnapshotTypes";
import {
  teamNameForSeasonTeam,
  teamAbbrevForSeasonTeam,
  teamLogoForSeasonTeam,
  teamColorForSeasonTeam,
  isCompletedMatch,
} from "@/lib/league/publicStats";
import {
  friendlyStatus,
  formatMatchDate,
  isAwaitingScheduling,
} from "@/lib/league/scheduleSelectors";
import TeamLogo from "@/components/common/TeamLogo";
import { cn } from "@/lib/utils";

interface Props {
  match: PubMatch;
  indexes: SnapshotIndexes;
  weekLabel?: string;
}

export default function MatchScheduleCard({ match, indexes }: Props) {
  const completed = isCompletedMatch(match);
  const awaiting = !completed && isAwaitingScheduling(match);
  const homeName = teamNameForSeasonTeam(match.home_season_team_id, indexes);
  const awayName = teamNameForSeasonTeam(match.away_season_team_id, indexes);
  const homeAbbrev = teamAbbrevForSeasonTeam(
    match.home_season_team_id,
    indexes,
  );
  const awayAbbrev = teamAbbrevForSeasonTeam(
    match.away_season_team_id,
    indexes,
  );
  const homeWins = match.home_series_wins ?? 0;
  const awayWins = match.away_series_wins ?? 0;
  const homeIsWinner =
    completed && match.winner_season_team_id === match.home_season_team_id;
  const awayIsWinner =
    completed && match.winner_season_team_id === match.away_season_team_id;
  const statusLabel = awaiting
    ? "Awaiting scheduling"
    : friendlyStatus(match.status);

  // Date labelling: completed → "Completed <time>"; scheduled → "Scheduled <time>".
  let dateLine = "";
  if (completed && match.completed_at) {
    dateLine = `Completed ${formatMatchDate(match.completed_at)}`;
  } else if (!awaiting && match.scheduled_at) {
    dateLine = `Scheduled ${formatMatchDate(match.scheduled_at)}`;
  } else {
    dateLine = "Awaiting scheduling";
  }

  return (
    <Link
      to={`/matches/${match.id}`}
      className={cn(
        "block rounded-lg border bg-card-grad card-edge p-4 transition-all hover:-translate-y-0.5 hover:border-primary/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        completed ? "border-border" : "border-dashed border-border",
      )}
    >
      {/* Status badge + best-of (small secondary label) */}
      <div className="mb-2 flex items-center justify-between gap-2">
        <StatusBadge
          label={statusLabel}
          status={match.status}
          awaiting={awaiting}
        />
        <span className="text-[10px] font-medium uppercase tracking-wide text-muted">
          BO{match.best_of}
        </span>
      </div>

      {/* Two stacked team rows with right-aligned scores. */}
      <div className="space-y-1.5">
        <TeamRow
          name={homeName}
          abbrev={homeAbbrev}
          logoUrl={teamLogoForSeasonTeam(match.home_season_team_id, indexes)}
          color={teamColorForSeasonTeam(match.home_season_team_id, indexes)}
          score={completed ? homeWins : null}
          winner={homeIsWinner}
        />
        <TeamRow
          name={awayName}
          abbrev={awayAbbrev}
          logoUrl={teamLogoForSeasonTeam(match.away_season_team_id, indexes)}
          color={teamColorForSeasonTeam(match.away_season_team_id, indexes)}
          score={completed ? awayWins : null}
          winner={awayIsWinner}
        />
      </div>

      {/* Neutral VS for upcoming matches, no fake 0–0. */}
      {!completed && (
        <div className="mt-2 text-center text-[11px] font-semibold uppercase tracking-wide text-muted">
          VS
        </div>
      )}

      {/* Date/time line — labelled as scheduled or completed. */}
      <p
        className={cn(
          "mt-2 text-xs tnum",
          awaiting ? "text-muted" : "text-secondary",
        )}
      >
        {dateLine}
      </p>
    </Link>
  );
}

function TeamRow({
  name,
  abbrev,
  logoUrl,
  color,
  score,
  winner,
}: {
  name: string;
  abbrev: string;
  logoUrl?: string;
  color: string;
  score: number | null;
  winner?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex items-center gap-2 rounded-md px-1.5 py-1",
        winner && "bg-success/[0.07]",
      )}
    >
      <TeamLogo
        name={name}
        abbreviation={abbrev}
        logoUrl={logoUrl}
        color={color}
        size="sm"
      />
      <span
        className={cn(
          "min-w-0 flex-1 break-words text-sm font-semibold",
          winner ? "text-foreground" : "text-foreground/90",
        )}
        title={name}
      >
        {name}
      </span>
      {score != null && (
        <span
          className={cn(
            "shrink-0 text-display text-lg font-bold tnum",
            winner ? "text-foreground" : "text-secondary",
          )}
        >
          {score}
        </span>
      )}
    </div>
  );
}

function StatusBadge({
  label,
  status,
  awaiting,
}: {
  label: string;
  status: string;
  awaiting: boolean;
}) {
  const s = (status ?? "").toLowerCase();
  const cls = awaiting
    ? "border-border bg-muted/20 text-muted"
    : s === "completed"
      ? "border-success/30 bg-success/15 text-success"
      : s === "in_progress" || s === "live"
        ? "border-warning/30 bg-warning/15 text-warning"
        : s === "cancelled" || s === "canceled"
          ? "border-loss/30 bg-loss/15 text-loss"
          : "border-primary/30 bg-primary/10 text-primary";
  return (
    <span
      className={cn(
        "shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide",
        cls,
      )}
    >
      {label}
    </span>
  );
}
