/**
 * MobileStandingCard — a single team's standings row on small screens.
 *
 * Shows rank, logo, team name/abbreviation, series record, game record, and
 * qualification status by default. Expands to reveal series %, game %, GF,
 * GA, GD, and recent form. The playoff cutoff is rendered by the parent list
 * after the 4th team. Full team name is always available accessibly.
 */
import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown } from "lucide-react";
import type { GroupStanding } from "@/lib/supabase/playoffTypes";
import type {
  SnapshotIndexes,
  PubMatch,
} from "@/lib/supabase/publicSnapshotTypes";
import type { PlayoffOutlook } from "@/lib/league/playoffOutlook";
import {
  teamNameForSeasonTeam,
  teamAbbrevForSeasonTeam,
  teamLogoForSeasonTeam,
  teamColorForSeasonTeam,
  teamSlugForSeasonTeam,
} from "@/lib/league/publicStats";
import ResponsiveTeamIdentity from "@/components/public/ResponsiveTeamIdentity";
import StandingsQualificationBadge from "@/components/public/StandingsQualificationBadge";
import {
  qualificationForRank,
  recentFormForTeam,
  fmtStandingsPct,
  fmtSigned,
  rankMedalClass,
} from "@/lib/league/standingsDisplay";
import { cn } from "@/lib/utils";

interface Props {
  standing: GroupStanding;
  rank: number;
  indexes: SnapshotIndexes;
  matches: PubMatch[];
  groupComplete: boolean;
  /** Calculated playoff outlook from the engine. */
  outlook?: PlayoffOutlook;
  /** Optional explanation (used for the unavailable state). */
  outlookReason?: string;
}

export default function MobileStandingCard({
  standing,
  rank,
  indexes,
  matches,
  groupComplete,
  outlook,
  outlookReason,
}: Props) {
  const [open, setOpen] = useState(false);
  const name = teamNameForSeasonTeam(standing.season_team_id, indexes);
  const abbrev = teamAbbrevForSeasonTeam(standing.season_team_id, indexes);
  const color = teamColorForSeasonTeam(standing.season_team_id, indexes);
  const logoUrl = teamLogoForSeasonTeam(standing.season_team_id, indexes);
  const slug = teamSlugForSeasonTeam(standing.season_team_id, indexes);
  const to = slug ? `/teams/${slug}` : "#";
  const info = qualificationForRank(rank, groupComplete);
  const form = recentFormForTeam(standing.season_team_id, matches);
  const inTopFour = rank <= 4;

  return (
    <div className={cn("relative px-3 py-3", inTopFour && "bg-primary/[0.05]")}>
      <span
        className="absolute left-0 top-0 h-full w-0.5"
        style={{ backgroundColor: color }}
        aria-hidden="true"
      />
      <div className="flex items-center gap-3">
        <span className={rankMedalClass(rank - 1)}>{rank}</span>
        <div className="min-w-0 flex-1">
          <ResponsiveTeamIdentity
            name={name}
            abbreviation={abbrev}
            logoUrl={logoUrl}
            color={color}
            to={to}
          />
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label={`${open ? "Collapse" : "Expand"} ${name} standings details`}
          className="ml-1 inline-flex h-9 w-9 items-center justify-center rounded text-muted transition-colors hover:bg-muted/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronDown
            className={cn("h-4 w-4 transition-transform", open && "rotate-180")}
            aria-hidden="true"
          />
        </button>
      </div>

      <div className="mt-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 text-xs">
          <span className="tnum text-foreground">
            <span className="text-muted">Series </span>
            {standing.series_wins}-{standing.series_losses}
          </span>
          <span className="tnum text-secondary">
            <span className="text-muted">Games </span>
            {standing.game_wins}-{standing.game_losses}
          </span>
        </div>
        <div className="flex flex-col items-end gap-1">
          <StandingsQualificationBadge
            info={info}
            outlook={outlook}
            outlookReason={outlookReason}
          />
          {outlook === "unavailable" && outlookReason && (
            <span className="max-w-[12rem] text-right text-[10px] leading-tight text-muted">
              {outlookReason}
            </span>
          )}
        </div>
      </div>

      {open && (
        <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 border-t border-border/50 pt-3 text-xs">
          <DetailRow
            label="Series %"
            value={fmtStandingsPct(standing.series_win_percentage)}
          />
          <DetailRow
            label="Game %"
            value={fmtStandingsPct(standing.game_win_percentage)}
          />
          <DetailRow label="GF" value={String(standing.goals_for)} />
          <DetailRow label="GA" value={String(standing.goals_against)} />
          <DetailRow
            label="Goal Diff"
            value={fmtSigned(standing.goal_differential)}
          />
          <DetailRow
            label="Game Diff"
            value={fmtSigned(standing.game_differential)}
          />
          <div className="col-span-2 mt-1">
            <span className="text-muted">Form </span>
            <div className="mt-1 flex gap-1">
              {form.length === 0 ? (
                <span className="text-muted">—</span>
              ) : (
                form.map((f, i) => (
                  <span
                    key={i}
                    title={f.label}
                    className={cn(
                      "inline-flex h-5 w-5 items-center justify-center rounded text-[10px] font-bold",
                      f.result === "W"
                        ? "bg-success/20 text-success"
                        : "bg-loss/20 text-loss",
                    )}
                  >
                    {f.result}
                    <span className="sr-only">{f.label}</span>
                  </span>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-muted">{label}</span>
      <span className="tnum font-semibold text-foreground">{value}</span>
    </div>
  );
}
