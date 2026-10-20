/**
 * TeamCard — reusable public team card.
 *
 * Shows a published team with its selected-season group, series record, game
 * differential, captain, active roster count, roster preview, last-five form,
 * latest result, upcoming match. The entire card is clickable. A globally
 * published team without a published season assignment shows "Not assigned to
 * this season" instead of being falsely presented as a participant.
 */
import { Link } from "react-router-dom";
import { Star, ChevronRight } from "lucide-react";
import TeamLogo from "@/components/common/TeamLogo";
import { FormStrip } from "@/components/common/FormStrip";
import { ArchetypeBadge } from "@/components/public/ArchetypePanel";
import { cn } from "@/lib/utils";
import {
  teamNameForSeasonTeam,
  teamAbbrevForSeasonTeam,
  playerDisplayName,
  playerSlug,
  type TeamSeasonStats,
} from "@/lib/league/publicStats";
import type { ArchetypeAssignment } from "@/lib/league/archetypes";
import type {
  PubTeam,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";

export interface TeamCardProps {
  team: PubTeam;
  seasonTeamId: string | null;
  stats: TeamSeasonStats | null;
  indexes: SnapshotIndexes;
  rosterPlayerIds: string[];
  lastFive: ("W" | "L")[];
  /** Season-wide play-style assignment (primary badge only on listings). */
  playStyle?: ArchetypeAssignment;
}

export function TeamCard({
  team,
  seasonTeamId,
  stats,
  indexes,
  rosterPlayerIds,
  lastFive,
  playStyle,
}: TeamCardProps) {
  const slug = team.slug ?? team.id;
  const hasSeason = !!seasonTeamId && !!stats;
  const captainName = stats?.captainPlayerId
    ? playerDisplayName(stats.captainPlayerId, indexes)
    : null;

  return (
    <Link
      to={`/teams/${slug}`}
      className={cn(
        "group surface-card hover-lift relative flex flex-col overflow-hidden",
        !hasSeason && "border-dashed",
      )}
      aria-label={`${team.name} team profile`}
    >
      {hasSeason && (
        <span
          className="absolute left-0 top-0 h-full w-1 transition-opacity group-hover:opacity-100"
          style={{ backgroundColor: team.primary_color ?? "#365B9C" }}
          aria-hidden="true"
        />
      )}
      <div className="flex items-center gap-3 p-4 pl-2">
        <div className="transition-transform duration-200 group-hover:scale-[1.06]">
          <TeamLogo
            name={team.name}
            abbreviation={team.abbreviation}
            logoUrl={team.logo_url ?? undefined}
            color={team.primary_color ?? "#365B9C"}
            size="lg"
            className="h-14 w-14"
          />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-card-title text-lg font-bold text-foreground">
            {team.name}
          </h3>
          <div className="flex items-center gap-1.5">
            <p className="text-xs text-muted">{team.abbreviation}</p>
            {hasSeason && playStyle && (
              <ArchetypeBadge
                assignment={playStyle}
                kind="team"
                compact
                className="ml-auto"
              />
            )}
          </div>
        </div>
      </div>

      {!hasSeason ? (
        <div className="border-t border-border px-4 py-3 text-center">
          <p className="text-xs text-muted">Not assigned to this season</p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-px overflow-hidden border-y border-border bg-border/40">
            <MiniStat
              label="Series"
              value={stats ? `${stats.seriesWins}-${stats.seriesLosses}` : "—"}
            />
            <MiniStat
              label="Game Diff"
              value={stats ? fmtSigned(stats.gameDifferential) : "—"}
            />
            <MiniStat
              label="Roster"
              value={stats ? String(stats.rosterSize) : "—"}
            />
            <MiniStat label="Group" value={stats?.groupCode ?? "—"} />
          </div>

          {captainName && (
            <div className="mx-4 mt-3 flex items-center gap-1.5 rounded-md border border-gold/30 bg-gold/[0.07] px-2.5 py-1.5">
              <Star
                className="h-3.5 w-3.5 shrink-0 text-gold"
                aria-hidden="true"
              />
              <span className="truncate text-xs text-secondary">
                Captain:{" "}
                <span className="font-semibold text-foreground">
                  {captainName}
                </span>
              </span>
            </div>
          )}

          {rosterPlayerIds.length > 0 && (
            <div className="mx-4 mt-2 flex flex-wrap gap-1">
              {rosterPlayerIds.slice(0, 5).map((pid) => {
                const name = playerDisplayName(pid, indexes);
                const pslug = playerSlug(pid, indexes);
                return (
                  <span
                    key={pid}
                    className="rounded border border-border bg-muted/20 px-1.5 py-0.5 text-[10px] text-secondary"
                  >
                    {name}
                  </span>
                );
              })}
              {rosterPlayerIds.length > 5 && (
                <span className="rounded border border-border bg-muted/20 px-1.5 py-0.5 text-[10px] text-muted">
                  +{rosterPlayerIds.length - 5}
                </span>
              )}
            </div>
          )}

          {lastFive.length > 0 && (
            <div className="flex items-center gap-2 px-4 py-2">
              <span className="text-[10px] uppercase tracking-wide text-muted">
                Form
              </span>
              <FormStrip results={lastFive} />
            </div>
          )}
        </>
      )}

      {/* Footer link with arrow reveal on hover */}
      <div className="mt-auto flex items-center justify-end gap-1 border-t border-border/50 px-4 py-2 text-[11px] font-medium text-muted transition-colors group-hover:text-primary">
        <span>View Team Profile</span>
        <ChevronRight
          className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
          aria-hidden="true"
        />
      </div>
    </Link>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-card-grad px-2 py-2 text-center">
      <p className="text-display text-sm font-bold tnum text-foreground">
        {value}
      </p>
      <p className="text-[9px] uppercase tracking-wide text-muted">{label}</p>
    </div>
  );
}

function fmtSigned(n: number): string {
  if (n > 0) return `+${n}`;
  return String(n);
}
