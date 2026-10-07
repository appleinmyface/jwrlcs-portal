/**
 * MatchScheduleCard — a single matchup card for the regular-season schedule.
 *
 * Shows home/away team logos + names, final score or "vs", a single metadata
 * line ("Week 1 · Group A"), best-of shown once, and a status badge that
 * distinguishes "Awaiting scheduling" (undated) from "Scheduled" (dated).
 * Completed matches highlight the winner and link to Match Details. Long team
 * names truncate safely while the full name remains available via title.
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

export default function MatchScheduleCard({
  match,
  indexes,
  weekLabel,
}: Props) {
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
  const dateStr = completed
    ? formatMatchDate(match.completed_at)
    : formatMatchDate(match.scheduled_at);
  const statusLabel = awaiting
    ? "Awaiting scheduling"
    : friendlyStatus(match.status);

  return (
    <Link
      to={`/matches/${match.id}`}
      className={cn(
        "block rounded-lg border bg-card-grad card-edge p-4 transition-all hover:-translate-y-0.5 hover:border-primary/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        completed ? "border-border" : "border-dashed border-border",
      )}
    >
      {/* One metadata line: Week 1 · Group A */}
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="truncate text-[10px] font-medium uppercase tracking-wide text-muted">
          {weekLabel}
          {match.group_code ? ` · Group ${match.group_code}` : ""}
        </span>
        <StatusBadge
          label={statusLabel}
          status={match.status}
          awaiting={awaiting}
        />
      </div>
      <div className="flex items-center justify-between gap-3">
        <TeamSide
          name={homeName}
          abbrev={homeAbbrev}
          logoUrl={teamLogoForSeasonTeam(match.home_season_team_id, indexes)}
          color={teamColorForSeasonTeam(match.home_season_team_id, indexes)}
          winner={homeIsWinner}
        />
        <div className="flex shrink-0 items-center gap-2">
          {completed ? (
            <span className="text-display text-xl font-bold tnum text-foreground">
              {homeWins} <span className="text-muted">–</span> {awayWins}
            </span>
          ) : (
            <span className="text-xs font-medium text-muted">vs</span>
          )}
        </div>
        <TeamSide
          name={awayName}
          abbrev={awayAbbrev}
          logoUrl={teamLogoForSeasonTeam(match.away_season_team_id, indexes)}
          color={teamColorForSeasonTeam(match.away_season_team_id, indexes)}
          winner={awayIsWinner}
          rightAlign
        />
      </div>
      {/* Best-of shown once + date/time */}
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="text-[10px] font-medium uppercase tracking-wide text-muted">
          BO{match.best_of}
        </span>
        <p className="text-xs text-muted tnum">{dateStr}</p>
      </div>
    </Link>
  );
}

function TeamSide({
  name,
  abbrev,
  logoUrl,
  color,
  winner,
  rightAlign,
}: {
  name: string;
  abbrev: string;
  logoUrl?: string;
  color: string;
  winner?: boolean;
  rightAlign?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-1 items-center gap-2",
        rightAlign && "flex-row-reverse text-right",
        winner && "opacity-100",
      )}
      title={name}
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
          "truncate text-sm font-semibold",
          winner ? "text-foreground" : "text-foreground/90",
        )}
      >
        {name}
      </span>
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
    ? "border-warning/30 bg-warning/15 text-warning"
    : s === "completed"
      ? "border-success/30 bg-success/15 text-success"
      : s === "in_progress" || s === "live"
        ? "border-warning/30 bg-warning/15 text-warning"
        : s === "cancelled" || s === "canceled"
          ? "border-loss/30 bg-loss/15 text-loss"
          : "border-border bg-muted/30 text-muted";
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
