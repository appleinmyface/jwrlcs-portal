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
  groupExplanationsByPosition,
  formatPositionPathExplanation,
  formatClauseCondition,
  ordinalSuffix,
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
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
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

  // Deduplicate generic explanation with uncertainty message if identical.
  const explanationIsDuplicate = Boolean(
    teamOutlook?.explanation &&
    teamOutlook?.positionUncertainty &&
    teamOutlook.explanation.trim().toLowerCase() ===
      teamOutlook.positionUncertainty.trim().toLowerCase(),
  );

  // Avoid repeating the qualification badge as a generic paragraph if it adds
  // no useful context beyond what the badge displays.
  const explanationIsGenericBadgeEcho = Boolean(
    teamOutlook?.explanation &&
    (teamOutlook.explanation.startsWith(
      "Clinched playoffs — qualifies under every",
    ) ||
      teamOutlook.explanation.startsWith(
        "Eliminated — cannot reach a qualifying position",
      )),
  );

  return (
    <div
      data-scenario-card=""
      className={cn(
        "surface-card relative flex flex-col justify-between rounded-lg border border-border/60 p-4 transition-colors",
        rank <= 4 && "bg-primary/[0.04]",
      )}
    >
      <span
        className="absolute left-0 top-0 h-full w-1 rounded-l-lg"
        style={{ backgroundColor: color }}
        aria-hidden="true"
      />
      <div>
        {/* 1. Header: Team logo, name, and qualification badge */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span className="tnum text-base font-bold text-foreground sm:text-lg">
              {rank}
            </span>
            <div className="min-w-0 flex-1">
              <ResponsiveTeamIdentity
                name={name}
                abbreviation={abbrev}
                logoUrl={logoUrl}
                color={color}
                to={to}
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="tnum text-xs font-medium text-foreground/80 sm:text-sm">
              Series {standing.series_wins}–{standing.series_losses}
            </span>
            {teamOutlook && (
              <StandingsQualificationBadge
                outlook={teamOutlook.outlook}
                outlookReason={teamOutlook.explanation}
              />
            )}
          </div>
        </div>

        {/* 2. Position & Finishes metadata */}
        <div className="mt-2.5 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs sm:text-sm">
          <span className="text-muted">
            Current position:{" "}
            <span className="font-semibold text-foreground">
              {ordinal(rank)}
            </span>
          </span>
          {teamOutlook && <GroupPositionLine outlook={teamOutlook} />}
        </div>

        {/* 3. Remaining opponents and series format */}
        <div className="mt-2 text-xs text-foreground/80 sm:text-sm">
          {remaining.length === 0 ? (
            <span className="font-medium text-muted">No remaining series</span>
          ) : (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-muted">Remaining:</span>
              {remaining.map((r, idx) => {
                const oppName = teamNameForSeasonTeam(r.opponentId, indexes);
                const oppSlug = teamSlugForSeasonTeam(r.opponentId, indexes);
                return (
                  <span key={idx} className="font-medium">
                    vs{" "}
                    {oppSlug ? (
                      <Link
                        to={`/teams/${oppSlug}`}
                        className="text-foreground underline-offset-2 hover:text-primary hover:underline"
                      >
                        {oppName}
                      </Link>
                    ) : (
                      <span className="text-foreground">{oppName}</span>
                    )}{" "}
                    <span className="text-muted">
                      ({formatBestOf(r.bestOf)})
                    </span>
                  </span>
                );
              })}
            </div>
          )}
        </div>

        {/* 4. Essential uncertainty explanation (deduplicated) */}
        {teamOutlook?.positionUncertainty && !explanationIsDuplicate && (
          <p className="mt-2 text-xs leading-relaxed text-amber-400/90 sm:text-sm">
            {teamOutlook.positionUncertainty}
          </p>
        )}
        {teamOutlook?.explanation &&
          !explanationIsDuplicate &&
          !explanationIsGenericBadgeEcho &&
          !teamOutlook.positionUncertainty && (
            <p className="mt-2 text-xs leading-relaxed text-muted sm:text-sm">
              {teamOutlook.explanation}
            </p>
          )}
      </div>

      {/* 5. Expandable "How your position can change" section */}
      {teamOutlook && (
        <div className="mt-3 border-t border-border/40 pt-2">
          <PositionPathsExplanation
            outlook={teamOutlook}
            indexes={indexes}
            open={pathsOpen}
            onToggle={() => setPathsOpen((v) => !v)}
          />
        </div>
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
      <span className="font-semibold text-foreground">
        · Group position locked: {ordinal(outlook.reachablePositions[0])}
      </span>
    );
  }

  // Exact reachable set available (not locked).
  if (outlook.reachablePositions && outlook.reachablePositions.length > 0) {
    const text = formatReachable(outlook.reachablePositions);
    return (
      <span className="text-muted">
        · Possible finishes:{" "}
        <span className="font-semibold text-foreground">{text}</span>
      </span>
    );
  }

  // Conservative bounds only (e.g. unavailable outlook).
  if (
    outlook.bestFinish != null &&
    outlook.worstFinish != null &&
    outlook.outlook !== "unavailable"
  ) {
    return (
      <span className="text-muted">
        · Projected bounds:{" "}
        <span className="font-semibold text-foreground">
          {ordinal(outlook.bestFinish)}–{ordinal(outlook.worstFinish)}
        </span>
      </span>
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
      <p className="text-xs font-medium text-foreground/75 sm:text-sm">
        Position locked at {ordinal(outlook.reachablePositions[0])} regardless
        of remaining results.
      </p>
    );
  }

  // Unavailable — show the reason rather than fabricating a path.
  if (!outlook.collapsedPaths || outlook.collapsedPaths.length === 0) {
    if (outlook.positionUncertainty) {
      return (
        <p className="text-xs leading-relaxed text-amber-400/90 sm:text-sm">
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

  // Group explanations by final position so multiple alternative clauses
  // for the same finishing position display cleanly with OR separation.
  const groupedByPosition = new Map<number, typeof explanations>();
  for (const exp of explanations ?? []) {
    const list = groupedByPosition.get(exp.position) ?? [];
    list.push(exp);
    groupedByPosition.set(exp.position, list);
  }

  return (
    <div>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex items-center gap-1.5 rounded text-xs font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:text-sm"
      >
        <ChevronRight
          className={cn("h-4 w-4 transition-transform", open && "rotate-90")}
          aria-hidden="true"
        />
        How your position can change
      </button>
      {open && (
        <div className="mt-2.5 space-y-2.5 pl-5 text-xs leading-relaxed text-foreground/85 sm:text-sm">
          {[...groupedByPosition.entries()]
            .sort(([a], [b]) => a - b)
            .map(([pos, clauses]) => {
              if (clauses.length === 1) {
                return (
                  <div
                    key={pos}
                    className="rounded border-l-2 border-primary/40 bg-surface-subtle/50 py-1 pl-2.5"
                  >
                    {formatPositionPathExplanation(clauses[0])}
                  </div>
                );
              }
              return (
                <div
                  key={pos}
                  className="rounded border-l-2 border-primary/40 bg-surface-subtle/50 py-1 pl-2.5 space-y-1"
                >
                  <div className="font-semibold text-foreground">
                    To finish {ordinal(pos)}:
                  </div>
                  {clauses.map((clause, idx) => (
                    <div key={idx} className="flex items-start gap-2 pl-2">
                      {idx > 0 && (
                        <span className="font-bold text-amber-400">OR</span>
                      )}
                      <span className={idx === 0 ? "font-normal" : "flex-1"}>
                        {formatPositionPathExplanation(clause)}
                      </span>
                    </div>
                  ))}
                </div>
              );
            })}
        </div>
      )}
    </div>
  );
}
