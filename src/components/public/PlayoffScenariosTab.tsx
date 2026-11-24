/**
 * PlayoffScenariosTab — one card per team describing its playoff situation.
 *
 * Consumes the outlook results already calculated by the Standings page
 * (`computeGroupOutlook`) — no separate calculation or second standings
 * sorter. Displays the engine's classification, remaining opponents and
 * series format, and the engine's own explanation. Finish bounds are shown
 * only when the engine established them; unsupported claims are never
 * generated.
 *
 * "No remaining series" is shown when the team has no unplayed fixtures.
 * Clinching playoffs guarantees qualification; the final seed may still
 * change — stated once near the section heading, not per card.
 */
import { useState } from "react";
import { Link } from "react-router-dom";
import { CalendarX, ChevronRight } from "lucide-react";
import type { GroupStanding } from "@/lib/supabase/playoffTypes";
import type {
  SnapshotIndexes,
  PubMatch,
} from "@/lib/supabase/publicSnapshotTypes";
import type {
  GroupOutlookResult,
  TeamOutlook,
} from "@/lib/league/playoffOutlook";
import {
  teamNameForSeasonTeam,
  teamAbbrevForSeasonTeam,
  teamLogoForSeasonTeam,
  teamColorForSeasonTeam,
  teamSlugForSeasonTeam,
} from "@/lib/league/publicStats";
import StandingsQualificationBadge from "@/components/public/StandingsQualificationBadge";
import ResponsiveTeamIdentity from "@/components/public/ResponsiveTeamIdentity";
import { cn } from "@/lib/utils";
import {
  generatePositionPathExplanations,
  formatPositionPathExplanation,
} from "@/lib/league/playoffOutlookPaths";

export interface PlayoffScenariosTabProps {
  groupCode: "A" | "B";
  standings: GroupStanding[];
  indexes: SnapshotIndexes;
  outlook: GroupOutlookResult | null;
  /** All season matches — used to resolve remaining opponents' formats. */
  matches: PubMatch[];
}

/** Build a season-team-id → TeamOutlook lookup from the engine result. */
function outlookByTeam(
  result: GroupOutlookResult | null | undefined,
): Map<string, TeamOutlook> {
  if (!result) return new Map();
  return new Map(result.teams.map((t) => [t.seasonTeamId, t]));
}

/** Remaining uncompleted regular-season matches involving a team. */
function remainingMatchesForTeam(
  seasonTeamId: string,
  matches: PubMatch[],
  groupTeamIds: Set<string>,
): Array<{ opponentId: string; bestOf: number | null }> {
  const out: Array<{ opponentId: string; bestOf: number | null }> = [];
  for (const m of matches) {
    if ((m.status ?? "").toLowerCase() === "completed") continue;
    if (m.phase && m.phase.toLowerCase() === "playoff") continue;
    const home = m.home_season_team_id;
    const away = m.away_season_team_id;
    if (!home || !away) continue;
    if (!groupTeamIds.has(home) || !groupTeamIds.has(away)) continue;
    if (home !== seasonTeamId && away !== seasonTeamId) continue;
    out.push({
      opponentId: home === seasonTeamId ? away : home,
      bestOf: m.best_of ?? null,
    });
  }
  return out;
}

function formatBestOf(bestOf: number | null): string {
  if (bestOf == null || bestOf < 1) return "Series";
  return `Best of ${bestOf}`;
}

export default function PlayoffScenariosTab({
  groupCode,
  standings,
  indexes,
  outlook,
  matches,
}: PlayoffScenariosTabProps) {
  const outlookMap = outlookByTeam(outlook);
  const groupTeamIds = new Set(standings.map((s) => s.season_team_id));

  if (standings.length === 0) {
    return (
      <div className="surface-card flex flex-col items-center justify-center px-5 py-8 text-center">
        <CalendarX className="mb-2 h-8 w-8 text-muted" aria-hidden="true" />
        <p className="text-sm font-semibold text-foreground">
          No published teams in Group {groupCode} yet
        </p>
        <p className="mt-1 max-w-xs text-xs text-muted">
          Playoff scenarios for Group {groupCode} will populate once teams are
          assigned and published to this season.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {standings.map((s, i) => {
        const rank = i + 1;
        const teamOutlook = outlookMap.get(s.season_team_id);
        const remaining = remainingMatchesForTeam(
          s.season_team_id,
          matches,
          groupTeamIds,
        );
        return (
          <ScenarioCard
            key={s.season_team_id}
            standing={s}
            rank={rank}
            indexes={indexes}
            teamOutlook={teamOutlook}
            remaining={remaining}
          />
        );
      })}
    </div>
  );
}

function ScenarioCard({
  standing,
  rank,
  indexes,
  teamOutlook,
  remaining,
}: {
  standing: GroupStanding;
  rank: number;
  indexes: SnapshotIndexes;
  teamOutlook: TeamOutlook | undefined;
  remaining: Array<{ opponentId: string; bestOf: number | null }>;
}) {
  const name = teamNameForSeasonTeam(standing.season_team_id, indexes);
  const abbrev = teamAbbrevForSeasonTeam(standing.season_team_id, indexes);
  const color = teamColorForSeasonTeam(standing.season_team_id, indexes);
  const logoUrl = teamLogoForSeasonTeam(standing.season_team_id, indexes);
  const slug = teamSlugForSeasonTeam(standing.season_team_id, indexes);
  const to = slug ? `/teams/${slug}` : "#";
  const [pathsOpen, setPathsOpen] = useState(false);

  return (
    <div
      data-scenario-card=""
      className={cn(
        "surface-card relative px-4 py-3",
        rank <= 4 && "bg-primary/[0.04]",
      )}
    >
      <span
        className="absolute left-0 top-0 h-full w-0.5"
        style={{ backgroundColor: color }}
        aria-hidden="true"
      />
      <div className="flex flex-wrap items-center gap-3">
        <span className="tnum text-sm font-bold text-foreground">{rank}</span>
        <div className="min-w-0 flex-1">
          <ResponsiveTeamIdentity
            name={name}
            abbreviation={abbrev}
            logoUrl={logoUrl}
            color={color}
            to={to}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="tnum text-xs text-secondary">
            Series {standing.series_wins}-{standing.series_losses}
          </span>
          {teamOutlook && (
            <StandingsQualificationBadge
              outlook={teamOutlook.outlook}
              outlookReason={teamOutlook.explanation}
            />
          )}
        </div>
      </div>

      {/* Current group position — standings position, not a bracket seed. */}
      <p className="mt-1 text-[11px] text-muted">
        Current group position: {ordinal(rank)}
      </p>

      {/* Remaining opponents + format */}
      <div className="mt-2 text-xs text-muted">
        {remaining.length === 0 ? (
          <span>No remaining series</span>
        ) : (
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {remaining.map((r, idx) => {
              const oppName = teamNameForSeasonTeam(r.opponentId, indexes);
              const oppSlug = teamSlugForSeasonTeam(r.opponentId, indexes);
              return (
                <span key={idx}>
                  vs{" "}
                  {oppSlug ? (
                    <Link
                      to={`/teams/${oppSlug}`}
                      className="font-medium text-secondary underline-offset-2 hover:underline"
                    >
                      {oppName}
                    </Link>
                  ) : (
                    <span className="font-medium text-secondary">
                      {oppName}
                    </span>
                  )}{" "}
                  <span className="text-muted-foreground">
                    ({formatBestOf(r.bestOf)})
                  </span>
                </span>
              );
            })}
          </div>
        )}
      </div>

      {/* Engine explanation — always visible, never hover-only */}
      {teamOutlook?.explanation && (
        <p className="mt-2 text-xs leading-relaxed text-muted">
          {teamOutlook.explanation}
        </p>
      )}

      {/* Group position / reachable finishes */}
      {teamOutlook && <GroupPositionLine outlook={teamOutlook} />}

      {/* How your position can change — expandable path explanations */}
      {teamOutlook && (
        <PositionPathsExplanation
          outlook={teamOutlook}
          indexes={indexes}
          open={pathsOpen}
          onToggle={() => setPathsOpen((v) => !v)}
        />
      )}
    </div>
  );
}

/** Ordinal suffix for a 1-based position number. */
function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/** Format an exact reachable-positions set as an English list of ordinals. */
function formatReachable(positions: number[]): string {
  if (positions.length === 0) return "";
  const sorted = [...positions].sort((a, b) => a - b);
  if (sorted.length === 1) return ordinal(sorted[0]);
  if (sorted.length === 2)
    return `${ordinal(sorted[0])} or ${ordinal(sorted[1])}`;
  const head = sorted.slice(0, -1).map(ordinal).join(", ");
  return `${head} or ${ordinal(sorted[sorted.length - 1])}`;
}

/**
 * Group position / reachable finishes line. These are group standings
 * positions, distinct from official playoff bracket seeds.
 */
function GroupPositionLine({ outlook }: { outlook: TeamOutlook }) {
  // Locked position — single proven reachable finish.
  if (outlook.positionLocked && outlook.reachablePositions) {
    return (
      <p className="mt-1 text-[11px] font-medium text-secondary">
        Group position locked: {ordinal(outlook.reachablePositions[0])}
      </p>
    );
  }

  // Exact reachable set available (not locked).
  if (outlook.reachablePositions && outlook.reachablePositions.length > 0) {
    const text = formatReachable(outlook.reachablePositions);
    const lo = outlook.reachablePositions[0];
    const hi =
      outlook.reachablePositions[outlook.reachablePositions.length - 1];
    const bounds = lo === hi ? ordinal(lo) : `${ordinal(lo)}–${ordinal(hi)}`;
    return (
      <p className="mt-1 text-[11px] text-muted">
        Possible group finish: {text}
        <span className="text-muted-foreground">
          {" "}
          (highest {ordinal(lo)}, lowest {ordinal(hi)}; range {bounds})
        </span>
      </p>
    );
  }

  // Unavailable exact set — show the engine's uncertainty reason, or
  // conservative bounds labeled as bounds (not exact finishes).
  if (outlook.positionUncertainty) {
    return (
      <p className="mt-1 text-[11px] text-muted">
        {outlook.positionUncertainty}
      </p>
    );
  }

  // Conservative bounds only (e.g. unavailable outlook).
  if (
    outlook.bestFinish != null &&
    outlook.worstFinish != null &&
    outlook.outlook !== "unavailable"
  ) {
    return (
      <p className="mt-1 text-[11px] text-muted">
        Projected finish bounds: {ordinal(outlook.bestFinish)}–
        {ordinal(outlook.worstFinish)}
      </p>
    );
  }

  return null;
}

/**
 * Expandable "How your position can change" section. Derives concise
 * scoreline-based explanations from the engine's enumerated position paths.
 * Never generates unsupported claims from current position or team strength.
 */
function PositionPathsExplanation({
  outlook,
  indexes,
  open,
  onToggle,
}: {
  outlook: TeamOutlook;
  indexes: SnapshotIndexes;
  open: boolean;
  onToggle: () => void;
}) {
  // Locked position — no movement possible.
  if (outlook.positionLocked && outlook.reachablePositions) {
    return (
      <p className="mt-1 text-[11px] font-medium text-muted">
        Position locked at {ordinal(outlook.reachablePositions[0])} regardless
        of remaining results.
      </p>
    );
  }

  // Unavailable — show the reason rather than fabricating a path.
  if (!outlook.collapsedPaths || outlook.collapsedPaths.length === 0) {
    if (outlook.positionUncertainty) {
      return (
        <p className="mt-1 text-[11px] text-muted">
          {outlook.positionUncertainty}
        </p>
      );
    }
    return null;
  }

  const explanations = generatePositionPathExplanations(
    outlook.seasonTeamId,
    outlook.collapsedPaths,
    (id) => teamNameForSeasonTeam(id, indexes),
  );

  return (
    <div className="mt-2">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex items-center gap-1 text-[11px] font-medium text-secondary underline-offset-2 hover:underline"
      >
        <ChevronRight
          className={cn("h-3 w-3 transition-transform", open && "rotate-90")}
          aria-hidden="true"
        />
        How your position can change
      </button>
      {open && (
        <ul className="mt-1 space-y-1 text-[11px] leading-relaxed text-muted">
          {explanations?.map((exp, i) => (
            <li key={i}>{formatPositionPathExplanation(exp)}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
