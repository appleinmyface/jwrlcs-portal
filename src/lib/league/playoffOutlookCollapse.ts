/**
 * Path-collapse helpers for the playoff-outlook engine.
 *
 * Given the engine's enumerated terminal nodes, collapses the full outcome
 * sets into the minimum necessary match conditions for each reachable group
 * finish.
 *
 * CRITICAL: A team's finish often depends on the JOINT outcome of multiple
 * remaining matches, not on each match independently. For example, a team may
 * finish 2nd exactly when results are OPPOSITE (A wins AND B loses, OR A loses
 * AND B wins). Each match individually shows all outcomes among successful
 * scenarios, so independently collecting per-match outcome sets would mark
 * both as irrelevant — but the AND relationship is essential. Independently
 * unioned per-match sets accept combinations (both-win, both-lose) that never
 * produced the finish.
 *
 * To preserve these relationships, the collapse groups terminal nodes into
 * CLAUSES using a greedy sound-clause approach:
 *
 *  1. For each reachable position, collect every terminal node producing it.
 *  2. Greedily build clauses: start with one unassigned node, then add other
 *     unassigned producing nodes whose addition keeps the clause SOUND. A
 *     clause is sound when every terminal node (across the entire node set)
 *     accepted by the clause also produces the target position.
 *  3. Within each clause, omit matches whose observed outcome set equals the
 *     full legal set (irrelevant within this clause) — checked for soundness
 *     after each omission.
 *
 * The generator formats each clause as an AND of per-match OR-lists, and
 * multiple clauses as OR between them. This produces sound, complete
 * explanations.
 */
import type {
  SeriesOutcome,
  PositionPath,
  CollapsedPath,
  RemainingMatch,
  TerminalNode,
} from "@/lib/league/playoffOutlook";
import { legalScorelines } from "@/lib/league/playoffOutlook";

/** Canonical key for an outcome: winner id + scoreline (direction-independent). */
function outcomeKey(o: SeriesOutcome): string {
  return `${o.teamId}|${o.teamGames}-${o.opponentGames}`;
}

/** Total number of legal outcomes for a match (both directions × scorelines). */
function totalLegalOutcomes(m: RemainingMatch): number {
  return legalScorelines(m.bestOf).length * 2;
}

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

/** Internal clause accumulator: matchId → { outcome key → representative }. */
interface ClauseAccum {
  outcomeReps: Map<string, Map<string, SeriesOutcome>>;
}

function newClauseAccum(): ClauseAccum {
  return { outcomeReps: new Map() };
}

function accumAddNode(acc: ClauseAccum, node: TerminalNode): void {
  for (const [matchId, o] of node.outcomes) {
    const key = outcomeKey(o);
    if (!acc.outcomeReps.has(matchId)) {
      acc.outcomeReps.set(matchId, new Map());
    }
    acc.outcomeReps.get(matchId)!.set(key, o);
  }
}

function accumClone(acc: ClauseAccum): ClauseAccum {
  const clone = newClauseAccum();
  for (const [matchId, reps] of acc.outcomeReps) {
    clone.outcomeReps.set(matchId, new Map(reps));
  }
  return clone;
}

/**
 * Whether a terminal node is accepted by a clause accumulator: for every
 * match in the accumulator, the node's outcome for that match is among the
 * accumulator's observed outcomes.
 */
function nodeAccepted(acc: ClauseAccum, node: TerminalNode): boolean {
  for (const [matchId, reps] of acc.outcomeReps) {
    const o = node.outcomes.get(matchId);
    if (!o) return false;
    if (!reps.has(outcomeKey(o))) return false;
  }
  return true;
}

/**
 * Whether a clause accumulator is SOUND: every terminal node (across the
 * entire node set) accepted by the accumulator also produces the target
 * position for the target team. If any accepted node does NOT produce the
 * position, the clause is unsound (it accepts completions that don't yield
 * the finish).
 */
function isClauseSound(
  acc: ClauseAccum,
  allNodes: TerminalNode[],
  teamId: string,
  position: number,
): boolean {
  for (const node of allNodes) {
    if (nodeAccepted(acc, node) && node.positions.get(teamId) !== position) {
      return false;
    }
  }
  return true;
}

/**
 * After forming a sound clause, try to omit matches whose observed set equals
 * the full legal set. Each omission is checked for soundness — omitting a
 * match is safe only when the reduced clause remains sound.
 */
function pruneIrrelevant(
  acc: ClauseAccum,
  remaining: RemainingMatch[],
  allNodes: TerminalNode[],
  teamId: string,
  position: number,
): Map<string, SeriesOutcome[]> {
  const conditions = new Map<string, SeriesOutcome[]>();
  for (const m of remaining) {
    const reps = acc.outcomeReps.get(m.matchId);
    if (!reps || reps.size === 0) continue;
    if (reps.size >= totalLegalOutcomes(m)) {
      // Try omitting: check soundness of the reduced clause.
      const reduced = accumClone(acc);
      reduced.outcomeReps.delete(m.matchId);
      if (isClauseSound(reduced, allNodes, teamId, position)) {
        continue; // Irrelevant within this clause — omit.
      }
    }
    conditions.set(m.matchId, [...reps.values()]);
  }
  return conditions;
}

/**
 * Greedily group producing nodes into sound clauses. Each clause starts with
 * one unassigned producing node; additional producing nodes are added when
 * the expanded clause remains sound. Returns one CollapsedPath per clause.
 */
function buildClausesForPosition(
  teamId: string,
  position: number,
  allNodes: TerminalNode[],
  producingNodes: TerminalNode[],
  remaining: RemainingMatch[],
): CollapsedPath[] {
  const results: CollapsedPath[] = [];
  const assigned = new Set<TerminalNode>();

  while (assigned.size < producingNodes.length) {
    // Start a new clause with the first unassigned producing node.
    const first = producingNodes.find((n) => !assigned.has(n));
    if (!first) break;

    const acc = newClauseAccum();
    accumAddNode(acc, first);
    assigned.add(first);

    // Greedily add more producing nodes while the clause stays sound.
    let added = true;
    while (added) {
      added = false;
      for (const node of producingNodes) {
        if (assigned.has(node)) continue;
        const test = accumClone(acc);
        accumAddNode(test, node);
        if (isClauseSound(test, allNodes, teamId, position)) {
          accumAddNode(acc, node);
          assigned.add(node);
          added = true;
        }
      }
    }

    // Prune irrelevant matches within this sound clause.
    const conditions = pruneIrrelevant(
      acc,
      remaining,
      allNodes,
      teamId,
      position,
    );
    results.push({ position, conditions });
  }

  return results;
}

/**
 * Collapse terminal nodes for a position into one or more sound clauses.
 * Returns an array of condition maps (one per clause), or null if no
 * producing nodes exist.
 */
export function collapsePathsForPosition(
  teamId: string,
  position: number,
  nodes: TerminalNode[],
  remaining: RemainingMatch[],
): Map<string, SeriesOutcome[]>[] | null {
  const producing = nodesForTeamPosition(teamId, position, nodes);
  if (producing.length === 0) return null;
  const clauses = buildClausesForPosition(
    teamId,
    position,
    nodes,
    producing,
    remaining,
  );
  return clauses.map((c) => c.conditions);
}

/**
 * Build collapsed paths for every reachable position of a team. Returns null
 * when exact positions are unavailable (uncertainty / computation limit).
 *
 * Each reachable position may produce multiple clauses (CollapsedPath entries
 * with the same position), representing OR alternatives. The generator joins
 * them as OR between clauses.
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
    const clauseConditions = collapsePathsForPosition(
      teamId,
      pos,
      nodes,
      remaining,
    );
    if (!clauseConditions) continue;
    for (const conditions of clauseConditions) {
      out.push({ position: pos, conditions });
    }
  }
  return out.length > 0 ? out : null;
}

/**
 * Convert collapsed paths back to PositionPath form (for the legacy
 * positionPaths field). Each clause's first outcome per match becomes a
 * representative SeriesOutcome entry.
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
