/**
 * MatchHero — the matchup hero for the match-detail page.
 *
 * Larger logos + full team names, center VS (upcoming) or actual series score
 * (completed/partial), compact metadata + status/date line. Subtle
 * team-color side accents on the dark navy hero. Winner name accent for
 * completed matches. Mobile-safe: names wrap, both teams visible.
 */
import TeamLogo from "@/components/common/TeamLogo";
import {
  teamAbbrevForSeasonTeam,
  teamLogoForSeasonTeam,
  teamColorForSeasonTeam,
} from "@/lib/league/publicStats";
import type { TeamComparisonData } from "@/lib/league/matchComparison";
import type { SnapshotIndexes } from "@/lib/supabase/publicSnapshotTypes";
import type { MatchHeroMeta } from "./types";
import { cn } from "@/lib/utils";

export function MatchHero({
  comparison,
  indexes,
  meta,
}: {
  comparison: TeamComparisonData;
  indexes: SnapshotIndexes;
  meta: MatchHeroMeta;
}) {
  const homeColor = teamColorForSeasonTeam(
    comparison.homeSeasonTeamId,
    indexes,
  );
  const awayColor = teamColorForSeasonTeam(
    comparison.awaySeasonTeamId,
    indexes,
  );
  return (
    <section
      className="relative overflow-hidden rounded-xl border border-border bg-hero-glow"
      aria-label={`${comparison.homeName} versus ${comparison.awayName}`}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 w-1.5"
        style={{ background: `${homeColor}66` }}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0 w-1.5"
        style={{ background: `${awayColor}66` }}
      />
      <div className="px-4 py-5 sm:px-6">
        <div className="mb-4 flex flex-col items-center gap-1 text-center">
          <p className="text-micro text-muted">{meta.metaLine}</p>
          <p className="text-xs font-medium text-secondary">
            {meta.statusLine}
          </p>
        </div>
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 sm:gap-6">
          <HeroTeam
            name={comparison.homeName}
            abbrev={teamAbbrevForSeasonTeam(
              comparison.homeSeasonTeamId,
              indexes,
            )}
            logoUrl={teamLogoForSeasonTeam(
              comparison.homeSeasonTeamId,
              indexes,
            )}
            color={homeColor}
            align="left"
            isWinner={meta.winnerName === comparison.homeName}
          />
          <HeroCenter label={meta.centerLabel} isScore={meta.centerIsScore} />
          <HeroTeam
            name={comparison.awayName}
            abbrev={teamAbbrevForSeasonTeam(
              comparison.awaySeasonTeamId,
              indexes,
            )}
            logoUrl={teamLogoForSeasonTeam(
              comparison.awaySeasonTeamId,
              indexes,
            )}
            color={awayColor}
            align="right"
            isWinner={meta.winnerName === comparison.awayName}
          />
        </div>
      </div>
    </section>
  );
}

function HeroTeam({
  name,
  abbrev,
  logoUrl,
  color,
  align,
  isWinner,
}: {
  name: string;
  abbrev: string;
  logoUrl?: string;
  color: string;
  align: "left" | "right";
  isWinner?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex min-w-0 items-center gap-3 sm:gap-4",
        align === "right" && "flex-row-reverse text-right",
      )}
    >
      <TeamLogo
        name={name}
        abbreviation={abbrev}
        logoUrl={logoUrl}
        color={color}
        size="xl"
        className="shrink-0"
      />
      <span
        className={cn(
          "min-w-0 text-balance text-lg font-bold leading-tight text-foreground sm:text-2xl",
          isWinner && "text-success",
        )}
      >
        {name}
      </span>
    </div>
  );
}

function HeroCenter({ label, isScore }: { label: string; isScore: boolean }) {
  return (
    <div className="flex shrink-0 flex-col items-center px-1">
      {isScore ? (
        <span className="text-display text-3xl font-extrabold tnum text-foreground sm:text-4xl">
          {label}
        </span>
      ) : (
        <span className="text-display text-2xl font-extrabold tracking-widest text-muted sm:text-3xl">
          {label}
        </span>
      )}
    </div>
  );
}
