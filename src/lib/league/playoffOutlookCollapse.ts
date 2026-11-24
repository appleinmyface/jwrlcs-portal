/**
 * Path-collapse helpers for the playoff-outlook engine.
 *
 * Given the engine's enumerated terminal nodes, collapses the full outcome
 * sets into the minimum necessary match conditions for each reachable group
 * finish. For each match, the collapse records the SET of outcomes observed
 * across every terminal node that produced the finish. A match is then kept
 * only when that set is a strict subset of all legal outcomes (i.e. at least
 * one outcome is excluded) — meaning the match's result is relevant to the
 * finish. Matches whose observed set equals the full legal set are irrelevant
 * (every outcome still yields the finish) and are omitted.
 *
 * The generator then formats each kept match as an OR-list of its observed
 * outcomes, producing sound explanations: every legal completion consistent
 * with the kept conditions produces the stated position, because omitted
 * matches varied freely without changing the finish.
 */
import type {
  SeriesOutcome,
  PositionPath,
  CollapsedPath,
  RemainingMatch,
  TerminalNode,
} from "@/lib/league/playoffOutlook";
import { legalScorelines } from "@/lib/league/playoffOutlook";

/** Collect every terminal node that produced a given position for a team. */
export function nodesForTeamPosition(
  teamId: string,
  position: number,
  nodes: TerminalNode[],
): TerminalNode[] {
  const out: TerminalNode[] = [];
  for (const node of nodes) {
    if (node.positions.get(teamId) === position) out.push(node);
  }
  return out;
}

/** Canonical key for an outcome: winner id + scoreline (direction-independent). */
function outcomeKey(o: SeriesOutcome): string {
  return `${o.teamId}|${o.teamGames}-${o.opponentGames}`;
}

/** Total number of legal outcomes for a match (both directions × scorelines). */
function totalLegalOutcomes(m: RemainingMatch): number {
  return legalScorelines(m.bestOf).length * 2;
}

/**
 * Collapse a set of terminal nodes (all producing the same position for the
 * same team) into the minimum necessary match conditions.
 *
 * For each remaining match, collect the SET of distinct outcomes observed
 * across the nodes. Keep the match only when its observed set is a strict
 * subset of all legal outcomes (at least one legal outcome is excluded) —
 * meaning the match's result is relevant to the finish. Returns the matchId →
 * observed-outcome-set map of kept conditions.
 */
export function collapsePathsForPosition(
  teamId: string,
  position: number,
  nodes: TerminalNode[],
  remaining: RemainingMatch[],
): Map<string, SeriesOutcome[]> | null {
  const observed = nodesForTeamPosition(teamId, position, nodes);
  if (observed.length === 0) return null;

  const conditions = new Map<string, SeriesOutcome[]>();
  for (const m of remaining) {
    const seen = new Map<string, SeriesOutcome>();
    for (const node of observed) {
      const o = node.outcomes.get(m.matchId);
      if (!o) continue;
      const key = outcomeKey(o);
      if (!seen.has(key)) seen.set(key, o);
    }
    // Keep the match only when at least one legal outcome is excluded —
    // i.e. the match's result is relevant to the finish.
    if (seen.size > 0 && seen.size < totalLegalOutcomes(m)) {
      conditions.set(m.matchId, [...seen.values()]);
    }
  }
  return conditions;
}

/**
 * Build collapsed paths for every reachable position of a team. Returns null
 * when exact positions are unavailable (uncertainty / computation limit).
 */
export function buildCollapsedPaths(
  teamId: string,
  reachablePositions: number[] | null,
  nodes: TerminalNode[],
  remaining: RemainingMatch[],
  completed: boolean,
  isUncertain: boolean,
): CollapsedPath[] | null {
  if (!completed || isUncertain || !reachablePositions) return null;
  const out: CollapsedPath[] = [];
  for (const pos of reachablePositions) {
    const conditions = collapsePathsForPosition(
      teamId,
      pos,
      nodes,
      remaining,
    );
    if (conditions) out.push({ position: pos, conditions });
  }
  return out.length > 0 ? out : null;
}

/**
 * Convert collapsed paths back to PositionPath form (for the legacy
 * positionPaths field). Each condition's first outcome becomes a SeriesOutcome
 * entry (representative).
 */
export function collapsedToPositionPaths(
  collapsed: CollapsedPath[] | null,
): PositionPath[] | null {
  if (!collapsed) return null;
  return collapsed.map((c) => ({
    position: c.position,
    outcomes: [...c.conditions.values()].map((arr) => arr[0]),
  }));
}
