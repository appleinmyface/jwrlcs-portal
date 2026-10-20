/**
 * PlayerCard — reusable public player card.
 *
 * Information priority: Name → Tournament MMR → Current team → Per-game
 * statistics → Recent form → Gamer account metadata. The entire card is
 * clickable (with nested links suppressed via stopPropagation where needed).
 * A player without games shows "No games played" instead of six zero cells.
 * MMR stays prominent in both modes. platform_user_id is never exposed.
 */
import { Link } from "react-router-dom";
import { Star, Gamepad2, ChevronRight } from "lucide-react";
import TeamLogo from "@/components/common/TeamLogo";
import { PlayerCardStatGrid } from "@/components/public/PlayerCardStatGrid";
import { FormStrip } from "@/components/common/FormStrip";
import { ArchetypeBadge } from "@/components/public/ArchetypePanel";
import { cn } from "@/lib/utils";
import {
  teamNameForSeasonTeam,
  teamAbbrevForSeasonTeam,
  teamLogoForSeasonTeam,
  teamColorForSeasonTeam,
  type PlayerLeaderRow,
} from "@/lib/league/publicStats";
import {
  buildPerfCards,
  fmtMmr,
  type StatDisplayMode,
} from "@/lib/league/statDisplay";
import type { ArchetypeAssignment } from "@/lib/league/archetypes";
import type { SnapshotIndexes } from "@/lib/supabase/publicSnapshotTypes";

export interface PlayerCardProps {
  player: PlayerLeaderRow;
  indexes: SnapshotIndexes;
  lastFive: ("W" | "L")[];
  mode: StatDisplayMode;
  /** Official JWRL rating (Tournament MMR) from the player record. */
  mmr: number | null;
  /** Season-wide archetype assignment (primary badge only on listings). */
  archetype?: ArchetypeAssignment;
}

export function PlayerCard({
  player,
  indexes,
  lastFive,
  mode,
  mmr,
  archetype,
}: PlayerCardProps) {
  const teamName = teamNameForSeasonTeam(player.teamId, indexes);
  const hasTeam = !!player.teamId && teamName !== "TBD";
  const slug = player.slug ?? player.playerId;
  const hasGames = player.gamesPlayed > 0;

  const perfCards = buildPerfCards(
    {
      gamesPlayed: player.gamesPlayed,
      totalScore: player.totalScore,
      goals: player.goals,
      assists: player.assists,
      saves: player.saves,
      shots: player.shots,
      shootingPercentage: player.shootingPercentage,
    } as Parameters<typeof buildPerfCards>[0],
    mode,
  );

  return (
    <Link
      to={`/players/${slug}`}
      className={cn(
        "group surface-card hover-lift relative flex flex-col overflow-hidden",
        !hasTeam && "border-dashed",
      )}
      aria-label={`${player.displayName} player profile`}
    >
      {hasTeam && (
        <span
          className="absolute left-0 top-0 h-full w-1 transition-opacity group-hover:opacity-100"
          style={{
            backgroundColor: teamColorForSeasonTeam(player.teamId, indexes),
          }}
          aria-hidden="true"
        />
      )}

      {/* Header: avatar + name + MMR */}
      <div className="flex items-start gap-3 p-4 pl-2">
        <div className="shrink-0 transition-transform duration-200 group-hover:scale-[1.06]">
          {hasTeam ? (
            <TeamLogo
              name={teamName}
              abbreviation={teamAbbrevForSeasonTeam(player.teamId, indexes)}
              logoUrl={teamLogoForSeasonTeam(player.teamId, indexes)}
              color={teamColorForSeasonTeam(player.teamId, indexes)}
              size="md"
              className="h-12 w-12"
            />
          ) : (
            <span className="flex h-12 w-12 items-center justify-center rounded-md border border-dashed border-border bg-card-2 font-display text-base font-bold text-muted">
              {player.displayName.slice(0, 2).toUpperCase()}
            </span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <h3 className="truncate text-card-title text-lg font-bold text-foreground">
              {player.displayName}
            </h3>
            {player.mvps > 0 && (
              <Star
                className="h-3.5 w-3.5 shrink-0 text-gold"
                aria-hidden="true"
              />
            )}
            {archetype && (
              <ArchetypeBadge
                assignment={archetype}
                kind="player"
                compact
                className="ml-auto"
              />
            )}
          </div>
          {hasTeam ? (
            <p className="mt-0.5 truncate text-xs text-secondary">{teamName}</p>
          ) : (
            <p className="mt-0.5 text-xs text-muted">Free Agent</p>
          )}
          {player.role && (
            <p className="mt-0.5 capitalize text-[11px] text-muted">
              {player.role}
            </p>
          )}
        </div>
        {/* Tournament MMR block — gradient highlighted */}
        <div className="shrink-0 rounded-md border border-primary/30 bg-gradient-to-br from-primary/15 to-purple/10 px-2.5 py-1.5 text-center">
          <p className="text-[8px] uppercase tracking-wide text-primary">MMR</p>
          <p className="text-display text-base font-bold tnum text-cyan-bright">
            {fmtMmr(mmr)}
          </p>
        </div>
      </div>

      {/* Gamer tag / platform (secondary) */}
      {(player.gamerTag || player.platform) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 pb-2 text-[11px] text-muted">
          {player.gamerTag && (
            <span className="inline-flex items-center gap-1">
              <Gamepad2 className="h-3 w-3" /> {player.gamerTag}
            </span>
          )}
          {player.platform && (
            <span className="rounded border border-border bg-muted/20 px-1.5 py-0.5 uppercase">
              {player.platform}
            </span>
          )}
        </div>
      )}

      {/* Performance grid */}
      {!hasGames ? (
        <p className="px-4 py-3 text-xs text-muted">No games played</p>
      ) : (
        <>
          <p className="px-4 pb-1 text-[10px] uppercase tracking-wide text-muted">
            {player.gamesPlayed} game{player.gamesPlayed === 1 ? "" : "s"}{" "}
            played
          </p>
          <PlayerCardStatGrid cards={perfCards} />
        </>
      )}

      {/* Recent form */}
      {hasGames && lastFive.length > 0 && (
        <div className="flex items-center gap-2 px-4 py-2">
          <span className="text-[10px] uppercase tracking-wide text-muted">
            Form
          </span>
          <FormStrip results={lastFive} />
        </div>
      )}

      {/* Footer link with arrow reveal on hover */}
      <div className="mt-auto flex items-center justify-end gap-1 border-t border-border/50 px-4 py-2 text-[11px] font-medium text-muted transition-colors group-hover:text-primary">
        <span>View Profile</span>
        <ChevronRight
          className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
          aria-hidden="true"
        />
      </div>
    </Link>
  );
}
