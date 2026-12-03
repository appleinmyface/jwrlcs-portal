/**
 * GroupStandingsTable — one group's full-width standings container.
 *
 * Renders Rank, Team (logo + responsive name link), Series W–L, Series %,
 * Games W–L, Game %, Game Diff, GF, GA, GD, Recent Form, and Playoff Status.
 *
 * Visual 2.0: colored group header (cyan for A, purple for B), qualification
 * summary, rank medallions (gold for 1st), team-color row accent, a clearly
 * visible dashed "Playoff Cutoff" divider after position 4, and a compact
 * empty-state card (not a giant blank rectangle) when a group has no teams.
 *
 * The table uses the full available content width. Long team names use the
 * ResponsiveTeamIdentity component (abbreviation fallback, never a UUID).
 * Standings values come from the authoritative selector/RPC — this component
 * never recomputes tiebreakers.
 */
import { ShieldCheck } from "lucide-react";
import type { GroupStanding } from "@/lib/supabase/playoffTypes";
import type {
  SnapshotIndexes,
  PubMatch,
} from "@/lib/supabase/publicSnapshotTypes";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  teamNameForSeasonTeam,
  teamAbbrevForSeasonTeam,
  teamLogoForSeasonTeam,
  teamColorForSeasonTeam,
  teamSlugForSeasonTeam,
} from "@/lib/league/publicStats";
import ResponsiveTeamIdentity from "@/components/public/ResponsiveTeamIdentity";
import StandingsQualificationBadge from "@/components/public/StandingsQualificationBadge";
import MobileStandingCard from "@/components/public/MobileStandingCard";
import type {
  GroupOutlookResult,
  TeamOutlook,
} from "@/lib/league/playoffOutlook";
import {
  qualificationForRank,
  recentFormForTeam,
  fmtStandingsPct,
  fmtSigned,
  rankMedalClass,
  isGroupComplete,
} from "@/lib/league/standingsDisplay";
import { cn } from "@/lib/utils";

export interface GroupStandingsTableProps {
  groupCode: "A" | "B";
  compact?: boolean;
  standings: GroupStanding[];
  indexes: SnapshotIndexes;
  /** True when an official playoff bracket exists. */
  hasOfficialBracket: boolean;
  /** Completed matches for the selected season (for form + completion). */
  matches?: PubMatch[];
  /** Calculated playoff outlook (from the engine). Shared desktop + mobile. */
  outlook?: GroupOutlookResult | null;
}

/** Build a season-team-id → TeamOutlook lookup map from the engine result. */
function outlookByTeam(
  result: GroupOutlookResult | null | undefined,
): Map<string, TeamOutlook> {
  if (!result) return new Map();
  return new Map(result.teams.map((t) => [t.seasonTeamId, t]));
}

export function GroupStandingsTable({
  groupCode,
  standings,
  indexes,
  hasOfficialBracket,
  compact = false,
  matches = [],
  outlook,
}: GroupStandingsTableProps) {
  const outlookMap = outlookByTeam(outlook);
  const isMobile = useIsMobile();
  if (standings.length === 0) {
    return (
      <div className="surface-card flex max-h-[210px] flex-col items-center justify-center px-5 py-8 text-center">
        <ShieldCheck className="mb-2 h-8 w-8 text-muted" aria-hidden="true" />
        <p className="text-sm font-semibold text-foreground">
          No published teams in Group {groupCode} yet
        </p>
        <p className="mt-1 max-w-xs text-xs text-muted">
          Standings for Group {groupCode} will populate once teams are assigned
          and published to this season.
        </p>
      </div>
    );
  }

  const headerAccent =
    groupCode === "A"
      ? "border-primary/30 bg-primary/[0.06]"
      : "border-purple/30 bg-purple/[0.06]";

  const groupComplete = isGroupComplete(standings, matches);
  const qualifiedCount = standings.filter((s) => s.group_rank <= 4).length;

  return (
    <div className="surface-card">
      {/* Group header */}
      <div
        className={cn(
          "flex items-center justify-between border-b border-border px-4 py-3",
          headerAccent,
        )}
      >
        <div className="flex items-center gap-2">
          <span
            className={cn(
              "inline-block h-2.5 w-2.5 rounded-full",
              groupCode === "A" ? "bg-primary" : "bg-purple",
            )}
            aria-hidden="true"
          />
          <h3 className="text-display text-base font-bold text-foreground">
            Group {groupCode}
          </h3>
          <span className="text-xs font-medium text-muted">
            {standings.length} {standings.length === 1 ? "team" : "teams"}
          </span>
        </div>
        <span className="text-xs font-medium text-muted">
          {qualifiedCount}{" "}
          {hasOfficialBracket ? "qualified" : "in playoff position"}
        </span>
      </div>

      {/* Desktop / tablet table — full width */}
      {!isMobile && (
        <div className="scroll-x">
          <table className="w-full text-sm">
            <caption className="sr-only">
              Group {groupCode} standings, sorted by rank.
            </caption>
            <thead className="bg-card-2 text-left text-xs uppercase tracking-wide text-muted">
              <tr>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  Rank
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  Team
                </th>
                <th
                  scope="col"
                  className="px-3 py-2.5 text-center font-semibold"
                >
                  Series W–L
                </th>
                {!compact && (
                  <th
                    scope="col"
                    className="px-3 py-2.5 text-center font-semibold"
                  >
                    Series Win %
                  </th>
                )}
                <th
                  scope="col"
                  className="px-3 py-2.5 text-center font-semibold"
                >
                  Games W–L
                </th>
                {!compact && (
                  <th
                    scope="col"
                    className="px-3 py-2.5 text-center font-semibold"
                  >
                    Game Win %
                  </th>
                )}
                <th
                  scope="col"
                  className="px-3 py-2.5 text-right font-semibold"
                >
                  Game Diff
                </th>
                {!compact && (
                  <th
                    scope="col"
                    className="px-3 py-2.5 text-right font-semibold"
                  >
                    <span title="Goals For">GF</span>
                  </th>
                )}
                {!compact && (
                  <th
                    scope="col"
                    className="px-3 py-2.5 text-right font-semibold"
                  >
                    <span title="Goals Against">GA</span>
                  </th>
                )}
                <th
                  scope="col"
                  className="px-3 py-2.5 text-right font-semibold"
                >
                  Goal Diff
                </th>
                <th
                  scope="col"
                  className="px-3 py-2.5 text-center font-semibold"
                >
                  Form
                </th>
                <th
                  scope="col"
                  className="px-3 py-2.5 text-center font-semibold"
                >
                  Playoff outlook
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {standings.map((s, i) => {
                const rank = i + 1;
                const name = teamNameForSeasonTeam(s.season_team_id, indexes);
                const abbrev = teamAbbrevForSeasonTeam(
                  s.season_team_id,
                  indexes,
                );
                const color = teamColorForSeasonTeam(s.season_team_id, indexes);
                const logoUrl = teamLogoForSeasonTeam(
                  s.season_team_id,
                  indexes,
                );
                const slug = teamSlugForSeasonTeam(s.season_team_id, indexes);
                const to = slug ? `/teams/${slug}` : "#";
                const inTopFour = rank <= 4;
                const info = qualificationForRank(rank, groupComplete);
                const form = recentFormForTeam(s.season_team_id, matches);
                const showCutoff = rank === 4 && standings.length > 4;
                const teamOutlook = outlookMap.get(s.season_team_id);

                return (
                  <StandingRow
                    key={s.season_team_id}
                    standing={s}
                    compact={compact}
                    rank={rank}
                    name={name}
                    abbrev={abbrev}
                    color={color}
                    logoUrl={logoUrl}
                    to={to}
                    inTopFour={inTopFour}
                    info={info}
                    form={form}
                    showCutoff={showCutoff}
                    outlook={teamOutlook?.outlook ?? undefined}
                    outlookReason={teamOutlook?.explanation}
                  />
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Expanded columns use abbreviated metric names. */}
      {!isMobile && !compact && (
        <div className="border-t border-border/50 px-4 py-2 text-[10px] text-muted">
          <span className="font-semibold text-secondary">GF</span> Goals For ·{" "}
          <span className="font-semibold text-secondary">GA</span> Goals Against
          · <span className="font-semibold text-secondary">Game Diff</span>{" "}
          (games won − games lost) ·{" "}
          <span className="font-semibold text-secondary">Goal Diff</span> (goals
          for − goals against). Percentages to one decimal; positive
          differentials shown with +.
        </div>
      )}

      {/* Mobile cards */}
      {isMobile && (
        <ul className="divide-y divide-border/50">
          {standings.map((s, i) => {
            const rank = i + 1;
            const teamOutlook = outlookMap.get(s.season_team_id);
            return (
              <li key={s.season_team_id}>
                <MobileStandingCard
                  standing={s}
                  rank={rank}
                  indexes={indexes}
                  matches={matches}
                  groupComplete={groupComplete}
                  outlook={teamOutlook?.outlook ?? undefined}
                  outlookReason={teamOutlook?.explanation}
                />
                {rank === 4 && standings.length > 4 && (
                  <CutoffDivider compact />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function StandingRow({
  standing,
  compact,
  rank,
  name,
  abbrev,
  color,
  logoUrl,
  to,
  inTopFour,
  info,
  form,
  showCutoff,
  outlook,
  outlookReason,
}: {
  standing: GroupStanding;
  compact: boolean;
  rank: number;
  name: string;
  abbrev: string;
  color: string;
  logoUrl?: string;
  to: string;
  inTopFour: boolean;
  info: ReturnType<typeof qualificationForRank>;
  form: ReturnType<typeof recentFormForTeam>;
  showCutoff: boolean;
  outlook?: import("@/lib/league/playoffOutlook").PlayoffOutlook;
  outlookReason?: string;
}) {
  return (
    <>
      <tr
        className={cn(
          "group relative transition-colors hover:bg-muted/20",
          inTopFour && "bg-primary/[0.05]",
        )}
      >
        {/* Team-color row accent — a left border on the rank cell, NOT an
            extra <td>, so header/body column counts stay aligned. */}
        <td
          className="relative px-3 py-2.5 text-center"
          style={{ boxShadow: `inset 2px 0 0 0 ${color}` }}
        >
          <span className={rankMedalClass(rank - 1)}>{rank}</span>
        </td>
        <td className="px-3 py-2.5">
          <ResponsiveTeamIdentity
            name={name}
            abbreviation={abbrev}
            logoUrl={logoUrl}
            color={color}
            to={to}
          />
        </td>
        <td className="px-3 py-2.5 text-center tnum text-foreground">
          {standing.series_wins}-{standing.series_losses}
        </td>
        {!compact && (
          <td className="px-3 py-2.5 text-center tnum text-secondary">
            {fmtStandingsPct(standing.series_win_percentage)}
          </td>
        )}
        <td className="px-3 py-2.5 text-center tnum text-secondary">
          {standing.game_wins}-{standing.game_losses}
        </td>
        {!compact && (
          <td className="px-3 py-2.5 text-center tnum text-secondary">
            {fmtStandingsPct(standing.game_win_percentage)}
          </td>
        )}
        <td className="px-3 py-2.5 text-right tnum text-secondary">
          {fmtSigned(standing.game_differential)}
        </td>
        {!compact && (
          <td className="px-3 py-2.5 text-right tnum text-secondary">
            {standing.goals_for}
          </td>
        )}
        {!compact && (
          <td className="px-3 py-2.5 text-right tnum text-secondary">
            {standing.goals_against}
          </td>
        )}
        <td className="px-3 py-2.5 text-right tnum text-secondary">
          {fmtSigned(standing.goal_differential)}
        </td>
        <td className="px-3 py-2.5 text-center">
          <FormStrip form={form} />
        </td>
        <td className="px-3 py-2.5 text-center">
          <StandingsQualificationBadge
            info={info}
            outlook={outlook}
            outlookReason={outlookReason}
          />
        </td>
      </tr>
      {showCutoff && (
        <tr className="sm:table-row">
          <td colSpan={compact ? 8 : 12} className="p-0">
            <CutoffDivider />
          </td>
        </tr>
      )}
    </>
  );
}

function FormStrip({ form }: { form: ReturnType<typeof recentFormForTeam> }) {
  if (form.length === 0) {
    return <span className="text-xs text-muted">—</span>;
  }
  return (
    <div className="flex justify-center gap-1">
      {form.map((f, i) => (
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
      ))}
    </div>
  );
}

function CutoffDivider({ compact = false }: { compact?: boolean }) {
  return (
    <div
      data-playoff-cutoff
      className={cn(
        "border-t-2 border-dashed border-primary/40 text-center",
        compact ? "px-3 py-1.5" : "px-4 py-2",
      )}
    >
      <span className="text-[10px] font-bold uppercase tracking-wide text-primary">
        Playoff Cutoff
      </span>
    </div>
  );
}
