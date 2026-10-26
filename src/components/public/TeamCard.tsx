/**
 * TeamCard — reusable public team card.
 *
 * Card hierarchy (per the directory redesign):
 *  1. Identity — team logo, full name, abbreviation.
 *  2. Play-style badge on its own line (developing styles use a muted label).
 *  3. Prominent series record, compact game differential + roster count.
 *  4. Captain identity (clean icon/text line, not a gold warning box).
 *  5. Roster preview (readable links to player profiles, wraps safely).
 *  6. Recent form + View Team Profile.
 *
 * The "Group" statistic cell is removed — the section heading already
 * communicates the group. Game differential is labelled precisely (not "goal
 * differential"). A globally published team without a published season
 * assignment shows "Not assigned to this season". The entire card is a Link;
 * roster player links stop propagation so they don't nest inside the card link.
 */
import { Link } from "react-router-dom";
import { Star, ChevronRight } from "lucide-react";
import TeamLogo from "@/components/common/TeamLogo";
import { FormStrip } from "@/components/common/FormStrip";
import { ArchetypeBadge } from "@/components/public/ArchetypePanel";
import { cn } from "@/lib/utils";
import {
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
  const captainSlug = stats?.captainPlayerId
    ? playerSlug(stats.captainPlayerId, indexes)
    : null;

  const stopNav = (e: React.MouseEvent) => e.stopPropagation();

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

      {/* Identity */}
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
          <h3 className="text-card-title text-lg font-bold leading-tight text-foreground [display:-webkit-box] [-webkit-line-clamp:2] [-webkit-box-orient:vertical] break-words">
            {team.name}
          </h3>
          <p className="mt-0.5 text-xs text-muted">{team.abbreviation}</p>
        </div>
      </div>

      {/* Play-style badge on its own line */}
      {hasSeason && playStyle && (
        <div className="px-4 pb-2">
          <ArchetypeBadge assignment={playStyle} kind="team" compact />
        </div>
      )}

      {!hasSeason ? (
        <div className="border-t border-border px-4 py-3 text-center">
          <p className="text-xs text-muted">Not assigned to this season</p>
        </div>
      ) : (
        <>
          {/* Prominent series record + compact game diff / roster */}
          <div className="grid grid-cols-3 gap-px overflow-hidden border-y border-border bg-border/40">
            <MiniStat
              label="Series record"
              value={stats ? `${stats.seriesWins}-${stats.seriesLosses}` : "—"}
              prominent
            />
            <MiniStat
              label="Game diff"
              value={stats ? fmtSigned(stats.gameDifferential) : "—"}
            />
            <MiniStat
              label="Roster"
              value={stats ? String(stats.rosterSize) : "—"}
            />
          </div>

          {/* Captain — clean icon/text line */}
          {captainName && (
            <div className="flex items-center gap-1.5 px-4 py-2">
              <Star
                className="h-3.5 w-3.5 shrink-0 text-gold"
                aria-hidden="true"
              />
              <span className="text-xs text-muted">Captain</span>
              {captainSlug ? (
                <Link
                  to={`/players/${captainSlug}`}
                  onClick={stopNav}
                  className="truncate text-xs font-semibold text-foreground hover:text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {captainName}
                </Link>
              ) : (
                <span className="truncate text-xs font-semibold text-foreground">
                  {captainName}
                </span>
              )}
            </div>
          )}

          {/* Roster preview — readable links */}
          {rosterPlayerIds.length > 0 && (
            <div className="px-4 pb-2">
              <div className="flex flex-wrap gap-1.5">
                {rosterPlayerIds.slice(0, 5).map((pid) => {
                  const name = playerDisplayName(pid, indexes);
                  const pslug = playerSlug(pid, indexes);
                  return pslug ? (
                    <Link
                      key={pid}
                      to={`/players/${pslug}`}
                      onClick={stopNav}
                      className="rounded border border-border bg-muted/20 px-1.5 py-0.5 text-[11px] text-secondary transition-colors hover:text-foreground hover:border-primary/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {name}
                    </Link>
                  ) : (
                    <span
                      key={pid}
                      className="rounded border border-border bg-muted/20 px-1.5 py-0.5 text-[11px] text-secondary"
                    >
                      {name}
                    </span>
                  );
                })}
                {rosterPlayerIds.length > 5 && (
                  <span className="rounded border border-border bg-muted/20 px-1.5 py-0.5 text-[11px] text-muted">
                    +{rosterPlayerIds.length - 5}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Recent form */}
          {lastFive.length > 0 && (
            <div className="flex items-center gap-2 px-4 py-2">
              <span className="text-micro text-muted">Series form</span>
              <FormStrip results={lastFive} />
            </div>
          )}
        </>
      )}

      {/* Footer link */}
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

function MiniStat({
  label,
  value,
  prominent = false,
}: {
  label: string;
  value: string;
  prominent?: boolean;
}) {
  return (
    <div className="bg-card-grad px-2 py-2 text-center">
      <p
        className={cn(
          "text-display font-bold tnum",
          prominent ? "text-base text-foreground" : "text-sm text-secondary",
        )}
      >
        {value}
      </p>
      <p className="text-micro text-muted">{label}</p>
    </div>
  );
}

function fmtSigned(n: number): string {
  if (n > 0) return `+${n}`;
  return String(n);
}
