/**
 * PlayoffMatchCard — one bracket node rendered as a match card.
 *
 * Visual 2.0: distinct participant states — confirmed team, projected seeded
 * team, winner-of/loser-of source, TBD, completed winner, eliminated. Side
 * accent colors (cyan upper / magenta lower / gold grand final). Winner side
 * gets a subtle gold glow. Placeholder/source rows use dashed muted styling
 * clearly different from confirmed teams.
 */
import { Link } from "react-router-dom";
import type {
  BracketSlot,
  BracketParticipant,
} from "@/lib/supabase/playoffTypes";
import type { SnapshotIndexes } from "@/lib/supabase/publicSnapshotTypes";
import {
  teamNameForSeasonTeam,
  teamAbbrevForSeasonTeam,
  teamLogoForSeasonTeam,
  teamColorForSeasonTeam,
  teamSlugForSeasonTeam,
} from "@/lib/league/publicStats";
import TeamLogo from "@/components/common/TeamLogo";
import { cn } from "@/lib/utils";

export interface PlayoffMatchCardProps {
  slot: BracketSlot;
  indexes: SnapshotIndexes;
  compact?: boolean;
}

function participantName(
  p: BracketParticipant,
  indexes: SnapshotIndexes,
): string {
  if (p.kind === "team") {
    return teamNameForSeasonTeam(p.seasonTeamId, indexes);
  }
  return p.label;
}

function TeamSide({
  participant,
  seedLabel,
  indexes,
  winner,
  loser,
}: {
  participant: BracketParticipant;
  seedLabel: string | null;
  indexes: SnapshotIndexes;
  winner: boolean;
  loser: boolean;
}) {
  if (participant.kind === "team") {
    const seasonTeamId = participant.seasonTeamId;
    const name = teamNameForSeasonTeam(seasonTeamId, indexes);
    const slug = teamSlugForSeasonTeam(seasonTeamId, indexes);
    const color = teamColorForSeasonTeam(seasonTeamId, indexes);
    return (
      <Link
        to={`/teams/${slug ?? seasonTeamId}`}
        className={cn(
          "flex min-w-0 flex-1 items-center gap-2 hover:text-primary",
          winner && "text-foreground",
          loser && "text-muted",
        )}
      >
        <TeamLogo
          name={name}
          abbreviation={teamAbbrevForSeasonTeam(seasonTeamId, indexes)}
          logoUrl={teamLogoForSeasonTeam(seasonTeamId, indexes)}
          color={color}
          size="sm"
          className="h-8 w-8 shrink-0"
        />
        <span className="min-w-0">
          <span
            className={cn(
              "block truncate text-sm font-semibold",
              winner
                ? "text-foreground"
                : loser
                  ? "text-muted"
                  : "text-foreground",
            )}
          >
            {name}
          </span>
          <span className="flex items-center gap-1.5">
            {seedLabel && (
              <span className="text-[10px] font-bold uppercase text-primary">
                {seedLabel}
              </span>
            )}
            {loser && (
              <span className="text-[10px] font-bold uppercase text-destructive">
                Eliminated
              </span>
            )}
          </span>
        </span>
      </Link>
    );
  }
  // source or tbd placeholder — clearly different from a confirmed team.
  const isSource = participant.kind === "source";
  const label = participant.label;
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2">
      <span
        className={cn(
          "flex h-8 w-8 shrink-0 items-center justify-center rounded-md border bg-card-2 text-[9px] font-bold",
          isSource
            ? "border-dashed border-primary/30 text-primary/70"
            : "border-dashed border-border text-muted",
        )}
        aria-hidden="true"
      >
        {isSource ? "→" : "?"}
      </span>
      <span
        className={cn(
          "truncate text-xs font-medium",
          isSource ? "text-secondary" : "text-muted",
        )}
      >
        {label}
      </span>
    </div>
  );
}

export function PlayoffMatchCard({
  slot,
  indexes,
}: PlayoffMatchCardProps): React.JSX.Element {
  const match = slot.match;
  const isCompleted = match?.status.toLowerCase() === "completed";
  const homeWins = match?.home_series_wins ?? 0;
  const awayWins = match?.away_series_wins ?? 0;
  const homeWon =
    isCompleted && match?.winner_season_team_id === match?.home_season_team_id;
  const awayWon =
    isCompleted && match?.winner_season_team_id === match?.away_season_team_id;
  const isLower = slot.side === "lower";
  const homeEliminated = isLower && isCompleted && awayWon;
  const awayEliminated = isLower && isCompleted && homeWon;

  const dateStr = match
    ? match.completed_at
      ? new Date(match.completed_at).toLocaleDateString()
      : match.scheduled_at
        ? new Date(match.scheduled_at).toLocaleDateString()
        : "Schedule TBA"
    : "Schedule TBA";

  const homeIsTeam = slot.home.kind === "team";
  const awayIsTeam = slot.away.kind === "team";

  // Side accent by bracket section.
  const sideAccent =
    slot.side === "grand_final"
      ? "border-gold/40"
      : slot.side === "lower"
        ? "border-magenta/30"
        : "border-primary/30";

  const card = (
    <div
      className={cn(
        "flex min-h-[132px] flex-col rounded-lg border bg-card-grad card-edge transition-colors hover:border-primary/50",
        isCompleted ? "border-success/30" : sideAccent,
        slot.side === "grand_final" && "border-gold/40",
        slot.isConditionalReset && !match && "opacity-60",
      )}
    >
      <div className="flex items-center justify-between gap-1.5 border-b border-border px-3 py-1.5">
        <span
          className={cn(
            "text-[10px] font-bold uppercase tracking-wide",
            slot.side === "grand_final"
              ? "text-gold"
              : slot.side === "lower"
                ? "text-magenta"
                : "text-primary",
          )}
        >
          {slot.code}
          {match?.match_code ? ` · ${match.match_code}` : ""}
        </span>
        <div className="flex items-center gap-1">
          {slot.isConditionalReset && !match && (
            <span className="rounded-full border border-warning/30 bg-warning/10 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-warning">
              If Necessary
            </span>
          )}
          {match && (
            <span
              className={cn(
                "rounded-full border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide",
                isCompleted
                  ? "border-success/30 bg-success/15 text-success"
                  : "border-border bg-muted/30 text-muted",
              )}
            >
              {match.status}
            </span>
          )}
        </div>
      </div>
      <div className="flex-1 space-y-1.5 px-3 py-2.5">
        <div
          className={cn(
            "flex items-center gap-2 rounded-md px-1 py-0.5",
            homeWon && "bg-gold/[0.07]",
          )}
        >
          <TeamSide
            participant={slot.home}
            seedLabel={slot.homeSeedLabel}
            indexes={indexes}
            winner={!!homeWon}
            loser={!!homeEliminated}
          />
          {match && homeIsTeam && (
            <span
              className={cn(
                "shrink-0 text-display text-lg font-bold tnum",
                homeWon ? "text-gold" : "text-foreground",
              )}
            >
              {homeWins}
            </span>
          )}
        </div>
        <div
          className={cn(
            "flex items-center gap-2 rounded-md px-1 py-0.5",
            awayWon && "bg-gold/[0.07]",
          )}
        >
          <TeamSide
            participant={slot.away}
            seedLabel={slot.awaySeedLabel}
            indexes={indexes}
            winner={!!awayWon}
            loser={!!awayEliminated}
          />
          {match && awayIsTeam && (
            <span
              className={cn(
                "shrink-0 text-display text-lg font-bold tnum",
                awayWon ? "text-gold" : "text-foreground",
              )}
            >
              {awayWins}
            </span>
          )}
        </div>
      </div>
      <div className="flex items-center justify-between border-t border-border px-3 py-1.5">
        <span className="text-[10px] text-muted">
          {match ? `BO${match.best_of}` : ""}
        </span>
        <span className="text-[10px] tnum text-muted">{dateStr}</span>
      </div>
    </div>
  );

  if (match) {
    const homeName = participantName(slot.home, indexes);
    const awayName = participantName(slot.away, indexes);
    return (
      <Link
        to={`/matches/${match.id}`}
        className="block rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={`${slot.code}: ${homeName} vs ${awayName}`}
      >
        {card}
      </Link>
    );
  }
  return card;
}
