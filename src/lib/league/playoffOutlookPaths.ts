/**
 * "How your position can change" explanation generator.
 *
 * Derives concise, data-backed explanations from the playoff-outlook engine's
 * enumerated position paths. Never uses team strength, current position, or
 * hardcoded team-specific rules — every condition comes from a calculated
 * outcome set.
 */
import type { PositionPath } from "@/lib/league/playoffOutlook";

/** One explanation for how a team reaches a specific group finish. */
export interface PositionPathExplanation {
  position: number;
  /** The team's own series result, e.g. "beat Eternity 4–0". Empty if idle. */
  ownResult: string;
  /** Other series results required, e.g. "Eternity beats Swoll 4–2". */
  otherResults: string[];
}

/** Ordinal suffix for a 1-based position number. */
function ordinalSuffix(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/**
 * Generate concise "how your position can change" explanations for each
 * reachable group finish. Derives conditions from the enumerated outcome
 * paths — never from team strength or current position.
 *
 * @param teamId The team whose perspective to explain.
 * @param paths The team's positionPaths (null → returns null).
 * @param nameFor A function resolving season-team-id → display name.
 * @returns One explanation per reachable position, or null when unavailable.
 */
export function generatePositionPathExplanations(
  teamId: string,
  paths: PositionPath[] | null,
  nameFor: (seasonTeamId: string) => string,
): PositionPathExplanation[] | null {
  if (!paths || paths.length === 0) return null;

  return paths.map((path) => {
    const own: string[] = [];
    const others: string[] = [];

    for (const o of path.outcomes) {
      const oppName = nameFor(o.opponentId);
      const scoreline = `${o.teamGames}–${o.opponentGames}`;
      if (o.teamId === teamId) {
        own.push(
          o.won
            ? `beat ${oppName} ${scoreline}`
            : `lost to ${oppName} ${scoreline}`,
        );
      } else {
        const subjectName = nameFor(o.teamId);
        others.push(
          o.won
            ? `${subjectName} beats ${oppName} ${scoreline}`
            : `${subjectName} loses to ${oppName} ${scoreline}`,
        );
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
