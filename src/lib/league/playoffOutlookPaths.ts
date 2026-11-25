/**
 * "How your position can change" explanation generator.
 *
 * Derives concise, data-backed explanations from the playoff-outlook engine's
 * collapsed position paths. Never uses team strength, current position, or
 * hardcoded team-specific rules — every condition comes from a calculated
 * outcome set.
 *
 * Each kept match is formatted as an OR-list of its observed outcomes (the
 * outcomes that produced this finish). The generated condition is sound:
 * every legal completion consistent with the kept conditions produces the
 * stated position, because omitted matches varied freely without changing the
 * finish.
 *
 * Scorelines are formatted from the named team's perspective: if the team
 * won, "beat Opponent 4–2"; if it lost, "lost to Opponent 2–4". Other teams'
 * results are phrased from the winner's perspective.
 */
import type { CollapsedPath, SeriesOutcome } from "@/lib/league/playoffOutlook";

/** One explanation for how a team reaches a specific group finish. */
export interface PositionPathExplanation {
  position: number;
  /** The team's own series result(s), e.g. "beat Eternity 4–0 or 4–1". Empty if idle. */
  ownResult: string;
  /** Other series results required, e.g. "Eternity beats Swoll 4–2". */
  otherResults: string[];
}

/** Grouped position explanations for a single finish: multiple alternative clauses joined by OR. */
export interface GroupedPositionExplanation {
  position: number;
  /** Each clause represents one alternative path. */
  clauses: PositionPathExplanation[];
}

/** Ordinal suffix for a 1-based position number. */
export function ordinalSuffix(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/**
 * Format a single series outcome from a given team's perspective.
 *
 * @param o The series outcome (recorded from the winner's perspective).
 * @param perspectiveTeamId The team whose viewpoint to use.
 * @param nameFor season-team-id → display name resolver.
 * @returns "beat Opp 4–2", "lost to Opp 2–4", or null if the team is not a
 * participant.
 */
function formatOutcomeFromPerspective(
  o: SeriesOutcome,
  perspectiveTeamId: string,
  nameFor: (seasonTeamId: string) => string,
): string | null {
  const oppName = nameFor(o.opponentId);
  if (o.teamId === perspectiveTeamId) {
    // The perspective team is the recorded winner.
    return o.won
      ? `beat ${oppName} ${o.teamGames}–${o.opponentGames}`
      : `lost to ${oppName} ${o.teamGames}–${o.opponentGames}`;
  }
  if (o.opponentId === perspectiveTeamId) {
    // The perspective team is the recorded loser — invert the scoreline.
    return o.won
      ? `lost to ${nameFor(o.teamId)} ${o.opponentGames}–${o.teamGames}`
      : `beat ${nameFor(o.teamId)} ${o.opponentGames}–${o.teamGames}`;
  }
  return null;
}

/**
 * Format another team's series result from the winner's perspective.
 * e.g. "Eternity beats Swoll 4–2" or "Eternity loses to Swoll 2–4".
 */
function formatOtherOutcome(
  o: SeriesOutcome,
  nameFor: (seasonTeamId: string) => string,
): string {
  const subjectName = nameFor(o.teamId);
  const oppName = nameFor(o.opponentId);
  return o.won
    ? `${subjectName} beats ${oppName} ${o.teamGames}–${o.opponentGames}`
    : `${subjectName} loses to ${oppName} ${o.teamGames}–${o.opponentGames}`;
}

/** Join a list of phrases with "or". */
function orJoin(items: string[]): string {
  if (items.length === 0) return "";
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} or ${items[1]}`;
  return `${items.slice(0, -1).join(", ")} or ${items[items.length - 1]}`;
}

/**
 * Format one match's outcome set from the perspective team's viewpoint.
 * Groups outcomes into "beat Opp X–Y" / "lost to Opp X–Y" alternatives.
 */
function formatMatchFromPerspective(
  outcomes: SeriesOutcome[],
  perspectiveTeamId: string,
  nameFor: (seasonTeamId: string) => string,
): string | null {
  const own = outcomes
    .map((o) => formatOutcomeFromPerspective(o, perspectiveTeamId, nameFor))
    .filter((s): s is string => s != null);
  if (own.length > 0) return orJoin(own);
  return null;
}

/** Format one match's outcome set from the winner's perspective (other teams). */
function formatMatchAsOther(
  outcomes: SeriesOutcome[],
  nameFor: (seasonTeamId: string) => string,
): string {
  return orJoin(outcomes.map((o) => formatOtherOutcome(o, nameFor)));
}

/**
 * Generate concise "how your position can change" explanations for each
 * reachable group finish, from the named team's perspective.
 *
 * @param teamId The team whose perspective to explain.
 * @param collapsedPaths The team's collapsedPaths (null → returns null).
 * @param nameFor A function resolving season-team-id → display name.
 * @returns One explanation per reachable position, or null when unavailable.
 */
export function generatePositionPathExplanations(
  teamId: string,
  collapsedPaths: CollapsedPath[] | null,
  nameFor: (seasonTeamId: string) => string,
): PositionPathExplanation[] | null {
  if (!collapsedPaths || collapsedPaths.length === 0) return null;

  return collapsedPaths.map((path) => {
    const own: string[] = [];
    const others: string[] = [];

    for (const outcomes of path.conditions.values()) {
      const ownText = formatMatchFromPerspective(outcomes, teamId, nameFor);
      if (ownText) {
        own.push(ownText);
      } else {
        others.push(formatMatchAsOther(outcomes, nameFor));
      }
    }

    return {
      position: path.position,
      ownResult: own.join("; "),
      otherResults: others,
    };
  });
}

/**
 * Render a PositionPathExplanation as a human-readable sentence.
 * Scorelines are from the named team's perspective.
 */
export function formatPositionPathExplanation(
  exp: PositionPathExplanation,
): string {
  const pos = ordinalSuffix(exp.position);
  const parts: string[] = [];
  if (exp.ownResult) {
    parts.push(exp.ownResult);
  }
  if (exp.otherResults.length > 0) {
    parts.push(exp.otherResults.join("; "));
  }
  if (parts.length === 0) {
    return `Finishes ${pos} regardless of remaining results.`;
  }
  const condition = parts.join(" and ");
  return `Finishes ${pos} with ${condition}.`;
}

/**
 * Format only the condition portion of a clause (without the "Finishes Nth with" prefix).
 * Useful when presenting multiple alternative clauses for the same position.
 */
export function formatClauseCondition(exp: PositionPathExplanation): string {
  const parts: string[] = [];
  if (exp.ownResult) {
    parts.push(exp.ownResult);
  }
  if (exp.otherResults.length > 0) {
    parts.push(exp.otherResults.join("; "));
  }
  if (parts.length === 0) {
    return "regardless of remaining results";
  }
  return parts.join(" and ");
}

/**
 * Group explanations by finishing position so alternative paths to the same
 * position can be presented with an explicit OR separator.
 */
export function groupExplanationsByPosition(
  explanations: PositionPathExplanation[],
): GroupedPositionExplanation[] {
  const byPos = new Map<number, PositionPathExplanation[]>();
  for (const exp of explanations) {
    const list = byPos.get(exp.position) ?? [];
    list.push(exp);
    byPos.set(exp.position, list);
  }
  return [...byPos.entries()]
    .sort(([a], [b]) => a - b)
    .map(([position, clauses]) => ({ position, clauses }));
}
