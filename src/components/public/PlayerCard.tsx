/**
 * PlayerCard — reusable public player card.
 *
 * Information hierarchy (per the directory redesign):
 *  1. Identity — avatar/team logo, player name, captain indicator, official MMR.
 *  2. Roster context — team name + role.
 *  3. Play-style badge — archetype on its own row (long labels wrap).
 *  4. Performance summary — Goals/Assists/Saves/Demos (2×2 grid).
 *  5. Supporting details — form, platform/gamertag, View Profile.
 *
 * The entire card is a Link to the profile. The "More stats" disclosure is a
 * button that stops propagation so it never navigates. Names wrap to two lines
 * rather than being truncated to a few characters; the archetype never pushes
 * the name or MMR out of place. A player without games shows "No games played"
 * instead of zero averages. Official MMR is labelled as the league rating, not
 * the player's current ranked MMR.
 */
import { useState } from "react";
import { Link } from "react-router-dom";
import { Star, Gamepad2, ChevronRight, ChevronDown } from "lucide-react";
import TeamLogo from "@/components/common/TeamLogo";
import { FormStrip } from "@/components/common/FormStrip";
import { ArchetypeBadge } from "@/components/public/ArchetypePanel";
import { OverallBadge } from "@/components/public/OverallBadge";
import { cn } from "@/lib/utils";
import {
  teamNameForSeasonTeam,
  teamAbbrevForSeasonTeam,
  teamLogoForSeasonTeam,
  teamColorForSeasonTeam,
  playerDisplayName,
  type PlayerLeaderRow,
} from "@/lib/league/publicStats";
import {
  buildPerfCards,
  fmtMmr,
  fmtDemo,
  fmtDemoAvg,
  type StatDisplayMode,
} from "@/lib/league/statDisplay";
import { fmtNum, fmtPct } from "@/lib/league/publicStatsHelpers";
import type { ArchetypeAssignment } from "@/lib/league/archetypes";
import type { OverallRating } from "@/lib/league/overallRatingConfig";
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
  /** Season-wide JWRL Overall rating (separate from archetype). */
  overall?: OverallRating | null;
}

export function PlayerCard({
  player,
  indexes,
  lastFive,
  mode,
  mmr,
  archetype,
  overall,
}: PlayerCardProps) {
  const [open, setOpen] = useState(false);
  const teamName = teamNameForSeasonTeam(player.teamId, indexes);
  const hasTeam = !!player.teamId && teamName !== "TBD";
  const slug = player.slug ?? player.playerId;
  const hasGames = player.gamesPlayed > 0;
  const isCaptain = !!player.role && player.role.toLowerCase() === "captain";

  // Primary four summary cards: Goals, Assists, Saves, Demos inflicted.
  // Per Game mode shows per-game rates; Totals shows counting totals. Demos
  // use the verified-sample average (null → "—"), never gamesPlayed.
  const gp = player.gamesPlayed;
  const summary = [
    {
      key: "goals",
      label: mode === "perGame" ? "Goals / Game" : "Goals",
      value:
        mode === "perGame"
          ? fmtNum(gp > 0 ? player.goals / gp : 0, 2)
          : fmtNum(player.goals),
    },
    {
      key: "assists",
      label: mode === "perGame" ? "Assists / Game" : "Assists",
      value:
        mode === "perGame"
          ? fmtNum(gp > 0 ? player.assists / gp : 0, 2)
          : fmtNum(player.assists),
    },
    {
      key: "saves",
      label: mode === "perGame" ? "Saves / Game" : "Saves",
      value:
        mode === "perGame"
          ? fmtNum(gp > 0 ? player.saves / gp : 0, 2)
          : fmtNum(player.saves),
    },
    {
      key: "demos",
      label: mode === "perGame" ? "Demos / Game" : "Demos",
      value:
        mode === "perGame"
          ? fmtDemoAvg(player.avgDemosInflicted)
          : fmtDemo(player.demolitionsInflicted),
    },
  ];

  // Secondary cards in the "More stats" disclosure.
  const more = [
    {
      key: "score",
      label: mode === "perGame" ? "Score / Game" : "Score",
      value:
        mode === "perGame"
          ? fmtNum(gp > 0 ? player.totalScore / gp : 0, 2)
          : fmtNum(player.totalScore),
    },
    {
      key: "shots",
      label: mode === "perGame" ? "Shots / Game" : "Shots",
      value:
        mode === "perGame"
          ? fmtNum(gp > 0 ? player.shots / gp : 0, 2)
          : fmtNum(player.shots),
    },
    {
      key: "pct",
      label: "Shooting %",
      value: fmtPct(player.shootingPercentage),
    },
    {
      key: "taken",
      label: mode === "perGame" ? "Demos Taken / Game" : "Demos Taken",
      value:
        mode === "perGame"
          ? fmtDemoAvg(player.avgDemosTaken)
          : fmtDemo(player.demolitionsTaken),
    },
  ];

  // Demo coverage note when it differs from games played.
  const demoCoverage =
    hasGames &&
    player.demosGamesWithVerified > 0 &&
    player.demosGamesWithVerified !== player.gamesPlayed
      ? `Recorded in ${player.demosGamesWithVerified} of ${player.gamesPlayed} game${player.gamesPlayed === 1 ? "" : "s"}`
      : null;

  const stopNav = (e: React.MouseEvent) => e.stopPropagation();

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

      {/* Row 1: identity + captain + MMR */}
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
            <h3 className="text-card-title text-base font-bold leading-tight text-foreground [display:-webkit-box] [-webkit-line-clamp:2] [-webkit-box-orient:vertical] break-words">
              {player.displayName}
            </h3>
            {isCaptain && (
              <span
                className="inline-flex shrink-0 items-center gap-0.5 text-gold"
                title="Team captain"
                aria-label="Team captain"
              >
                <Star className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            )}
            {player.mvps > 0 && (
              <Star
                className="h-3 w-3 shrink-0 text-gold/70"
                aria-hidden="true"
              />
            )}
          </div>
        </div>
        {/* Official MMR + JWRL Overall — MMR is the league rating, not current
            ranked MMR. Overall is a separate season-performance rating. */}
        <div className="flex shrink-0 items-center gap-1.5">
          <div
            className="rounded-md border border-primary/30 bg-gradient-to-br from-primary/15 to-purple/10 px-2.5 py-1 text-center"
            title="Official JWRL league rating (tournament MMR)"
          >
            <p className="text-[8px] uppercase tracking-wide text-primary">
              JWRL
            </p>
            <p className="text-display text-sm font-bold tnum text-cyan-bright">
              {fmtMmr(mmr)}
            </p>
          </div>
          {overall && (
            <OverallBadge rating={overall} size="sm" className="px-1.5 py-1" />
          )}
        </div>
      </div>

      {/* Row 2: roster context — team + role */}
      <div className="px-4 pb-2">
        {hasTeam ? (
          <p className="truncate text-xs text-secondary">
            {teamName}
            {player.role ? (
              <span className="ml-1.5 text-muted">· {player.role}</span>
            ) : null}
          </p>
        ) : (
          <p className="text-xs text-muted">Free Agent</p>
        )}
      </div>

      {/* Row 3: archetype badge on its own row (long labels wrap here) */}
      {archetype && (
        <div className="px-4 pb-2">
          <ArchetypeBadge assignment={archetype} kind="player" compact />
        </div>
      )}

      {/* Performance summary */}
      {!hasGames ? (
        <p className="px-4 py-3 text-xs text-muted">No games played</p>
      ) : (
        <div className="px-4 pb-3">
          <p className="mb-1.5 text-micro text-muted">
            {mode === "perGame" ? "Per-game averages" : "Season totals"}
            <span className="ml-1.5 normal-case tracking-normal text-muted/80">
              · {player.gamesPlayed} game{player.gamesPlayed === 1 ? "" : "s"}
            </span>
          </p>
          <div className="grid grid-cols-2 gap-1.5">
            {summary.map((c) => (
              <div
                key={c.key}
                className="rounded-md border border-border/60 bg-card-2 px-2.5 py-1.5"
              >
                <p className="text-display text-sm font-bold tnum text-foreground">
                  {c.value}
                </p>
                <p className="text-micro text-muted">{c.label}</p>
              </div>
            ))}
          </div>
          {demoCoverage && (
            <p className="mt-1.5 text-[10px] text-muted">{demoCoverage}</p>
          )}
        </div>
      )}

      {/* Recent form */}
      {hasGames && lastFive.length > 0 && (
        <div className="flex items-center gap-2 px-4 pb-2">
          <span className="text-micro text-muted">Series form</span>
          <FormStrip results={lastFive} />
        </div>
      )}

      {/* More stats disclosure */}
      {hasGames && (
        <div className="px-4 pb-2">
          <button
            type="button"
            onClick={(e) => {
              stopNav(e);
              setOpen((v) => !v);
            }}
            aria-expanded={open}
            className="inline-flex items-center gap-1 rounded text-[11px] font-medium text-muted transition-colors hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ChevronDown
              className={cn(
                "h-3.5 w-3.5 transition-transform",
                open && "rotate-180",
              )}
              aria-hidden="true"
            />
            {open ? "Hide stats" : "More stats"}
          </button>
          {open && (
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              {more.map((c) => (
                <div
                  key={c.key}
                  className="rounded-md border border-border/60 bg-card-2 px-2.5 py-1.5"
                >
                  <p className="text-display text-sm font-bold tnum text-foreground">
                    {c.value}
                  </p>
                  <p className="text-micro text-muted">{c.label}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Secondary account metadata */}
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

      {/* Footer link */}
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
