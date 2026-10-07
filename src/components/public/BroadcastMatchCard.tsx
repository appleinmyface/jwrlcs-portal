/**
 * BroadcastMatchCard — large broadcast-style match card for the Home page.
 *
 * Shows both team logos, team names, series score or scheduled time, best-of,
 * phase/status, winner treatment, and links to match details + team profiles.
 *
 * Visual 2.0: team-color split lighting from both edges, much larger central
 * score, gold winner marker, pointer-follow light, and a split background
 * that subtly blends the two team colors toward the center.
 */
import { Link } from "react-router-dom";
import { Trophy, Radio } from "lucide-react";
import type {
  PubMatch,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";
import {
  teamNameForSeasonTeam,
  teamAbbrevForSeasonTeam,
  teamLogoForSeasonTeam,
  teamColorForSeasonTeam,
  teamSlugForSeasonTeam,
} from "@/lib/league/publicStats";
import TeamLogo from "@/components/common/TeamLogo";
import { useCursorLight } from "@/components/common/useCursorLight";
import { displayTeamName } from "@/lib/league/standingsDisplay";
import { cn } from "@/lib/utils";

export interface BroadcastMatchCardProps {
  match: PubMatch;
  indexes: SnapshotIndexes;
}

export function BroadcastMatchCard({
  match,
  indexes,
}: BroadcastMatchCardProps) {
  const ref = useCursorLight<HTMLAnchorElement>();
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
  const homeDisplay = displayTeamName(homeName, homeAbbrev);
  const awayDisplay = displayTeamName(awayName, awayAbbrev);
  const homeColor = teamColorForSeasonTeam(match.home_season_team_id, indexes);
  const awayColor = teamColorForSeasonTeam(match.away_season_team_id, indexes);
  const isCompleted = (match.status ?? "").toLowerCase() === "completed";
  const homeWon =
    isCompleted && match.winner_season_team_id === match.home_season_team_id;
  const awayWon =
    isCompleted && match.winner_season_team_id === match.away_season_team_id;

  return (
    <Link
      ref={ref}
      to={`/matches/${match.id}`}
      className="cursor-light card-featured group relative block overflow-hidden"
    >
      {/* Team-color split lighting from both edges */}
      <div
        className="pointer-events-none absolute inset-0 opacity-40 transition-opacity group-hover:opacity-60"
        aria-hidden="true"
        style={{
          background: `linear-gradient(90deg, ${homeColor}22 0%, transparent 38%, transparent 62%, ${awayColor}22 100%)`,
        }}
      />
      <div className="relative flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6 lg:gap-6">
        {/* Home team */}
        <div className="flex flex-1 items-center justify-end gap-3 sm:gap-4">
          <Link
            to={`/teams/${teamSlugForSeasonTeam(match.home_season_team_id, indexes) ?? ""}`}
            className="min-w-0 text-right"
            onClick={(e) => e.stopPropagation()}
          >
            <p
              className={cn(
                "truncate text-sm font-bold sm:text-lg",
                homeWon ? "text-foreground" : "text-secondary",
              )}
              title={homeName ?? undefined}
            >
              {homeDisplay}
            </p>
          </Link>
          <TeamLogo
            name={homeName}
            abbreviation={teamAbbrevForSeasonTeam(
              match.home_season_team_id,
              indexes,
            )}
            logoUrl={teamLogoForSeasonTeam(match.home_season_team_id, indexes)}
            color={homeColor}
            size="lg"
            className="h-14 w-14 transition-transform duration-200 group-hover:scale-105 sm:h-16 sm:w-16"
          />
        </div>

        {/* Score / time */}
        <div className="flex shrink-0 flex-col items-center px-2">
          {isCompleted ? (
            <p className="text-display text-4xl font-bold tnum text-foreground sm:text-5xl">
              {match.home_series_wins ?? 0}
              <span className="mx-1 text-muted">–</span>
              {match.away_series_wins ?? 0}
            </p>
          ) : (
            <p className="text-display text-xl font-bold text-foreground sm:text-2xl">
              {match.scheduled_at
                ? new Date(match.scheduled_at).toLocaleDateString(undefined, {
                    month: "short",
                    day: "numeric",
                  })
                : "TBD"}
            </p>
          )}
          <span className="mt-1.5 rounded-full border border-border bg-card-2 px-2.5 py-0.5 text-micro text-muted">
            BO{match.best_of}
          </span>
        </div>

        {/* Away team */}
        <div className="flex flex-1 items-center gap-3 sm:gap-4">
          <TeamLogo
            name={awayName}
            abbreviation={teamAbbrevForSeasonTeam(
              match.away_season_team_id,
              indexes,
            )}
            logoUrl={teamLogoForSeasonTeam(match.away_season_team_id, indexes)}
            color={awayColor}
            size="lg"
            className="h-14 w-14 transition-transform duration-200 group-hover:scale-105 sm:h-16 sm:w-16"
          />
          <Link
            to={`/teams/${teamSlugForSeasonTeam(match.away_season_team_id, indexes) ?? ""}`}
            className="min-w-0"
            onClick={(e) => e.stopPropagation()}
          >
            <p
              className={cn(
                "truncate text-sm font-bold sm:text-lg",
                awayWon ? "text-foreground" : "text-secondary",
              )}
              title={awayName ?? undefined}
            >
              {awayDisplay}
            </p>
          </Link>
        </div>
      </div>
      <div className="relative border-t border-border px-5 py-2.5 text-center text-xs text-muted sm:px-6">
        {isCompleted ? (
          <span className="inline-flex items-center gap-1.5">
            <Trophy className="h-3.5 w-3.5 text-gold" aria-hidden="true" />
            <span className="font-semibold text-gold">
              {homeWon ? homeDisplay : awayDisplay} won
            </span>
            ·{" "}
            {match.completed_at
              ? new Date(match.completed_at).toLocaleDateString()
              : "Final"}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5">
            <Radio className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            {match.scheduled_at
              ? new Date(match.scheduled_at).toLocaleString(undefined, {
                  month: "short",
                  day: "numeric",
                  hour: "numeric",
                  minute: "2-digit",
                })
              : "Schedule TBA"}
          </span>
        )}
      </div>
    </Link>
  );
}

export default BroadcastMatchCard;
