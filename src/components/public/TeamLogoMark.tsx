/**
 * TeamLogoMark — stable-width team logo for leaderboard rows.
 *
 * ~20–24px, object-contain, reserved width to prevent layout shift.
 * Descriptive alt when no nearby team name provides context; decorative
 * empty alt otherwise. Initials / team-color fallback when no logo.
 */
import TeamLogo from "@/components/common/TeamLogo";
import {
  teamNameForSeasonTeam,
  teamAbbrevForSeasonTeam,
  teamLogoForSeasonTeam,
  teamColorForSeasonTeam,
} from "@/lib/league/publicStats";
import type { SnapshotIndexes } from "@/lib/supabase/publicSnapshotTypes";

export interface TeamLogoMarkProps {
  seasonTeamId: string | null | undefined;
  indexes: SnapshotIndexes;
  /** When a team name is rendered right beside the logo, the logo alt can be decorative. */
  decorative?: boolean;
  className?: string;
}

export function TeamLogoMark({
  seasonTeamId,
  indexes,
  decorative = false,
  className,
}: TeamLogoMarkProps) {
  const name = teamNameForSeasonTeam(seasonTeamId, indexes);
  return (
    <TeamLogo
      name={name}
      abbreviation={teamAbbrevForSeasonTeam(seasonTeamId, indexes)}
      logoUrl={teamLogoForSeasonTeam(seasonTeamId, indexes)}
      color={teamColorForSeasonTeam(seasonTeamId, indexes)}
      size="sm"
      className={className ?? "h-5 w-5"}
    />
  );
}
