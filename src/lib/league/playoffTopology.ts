/**
 * Authoritative double-elimination bracket topology.
 *
 * One constant describing all 15 nodes and their fixed source wiring. The
 * selector consumes this to build projected source placeholders and to map
 * official `public.matches` rows (identified by bracket_side + round_number +
 * bracket_position) onto the correct node.
 *
 * There is no reseeding. Upper and Lower rounds may share round_number and
 * bracket_position, so every node is keyed by bracket_side + round_number +
 * bracket_position via playoffNodeKey().
 */
import type { BracketSide, BracketRound } from "@/lib/supabase/playoffTypes";
import { playoffNodeKey } from "@/lib/supabase/playoffTypes";

/** A source feeding into a node — either a seed (initial round) or a prior node. */
export type TopologySource =
  | {
      type: "seed";
      group: "A" | "B";
      rank: number;
    }
  | {
      type: "node";
      /** Node code this source comes from, e.g. "UB-QF1". */
      sourceCode: string;
      /** Whether this slot receives the winner or loser of the source node. */
      outcome: "winner" | "loser";
      /** The bracket_side of the source node (for keying). */
      sourceSide: BracketSide;
      sourceRound: number;
      sourcePosition: number;
    };

export interface TopologyNode {
  /** Stable key, e.g. "upper:1:1". */
  key: string;
  /** Short display code, e.g. "UB-QF1". */
  code: string;
  /** Friendly round label. */
  roundName: string;
  /** Bracket round identifier. */
  round: BracketRound;
  side: BracketSide;
  roundNumber: number;
  bracketPosition: number;
  home: TopologySource;
  away: TopologySource;
  /** True only for the conditional bracket-reset Grand Final 2. */
  isConditionalReset: boolean;
}

/** Source label for a node source, e.g. "Winner of UB-QF1" / "Loser of UB-QF1". */
export function sourceLabel(code: string, outcome: "winner" | "loser"): string {
  return `${outcome === "winner" ? "Winner" : "Loser"} of ${code}`;
}

/** All 15 topology nodes in a stable, typed structure. */
export interface Topology {
  upper: {
    qf1: TopologyNode;
    qf2: TopologyNode;
    qf3: TopologyNode;
    qf4: TopologyNode;
    sf1: TopologyNode;
    sf2: TopologyNode;
    final: TopologyNode;
  };
  lower: {
    r1m1: TopologyNode;
    r1m2: TopologyNode;
    r2m1: TopologyNode;
    r2m2: TopologyNode;
    sf: TopologyNode;
    final: TopologyNode;
  };
  grandFinal: {
    gf1: TopologyNode;
    gf2: TopologyNode;
  };
}

function node(
  side: BracketSide,
  roundNumber: number,
  bracketPosition: number,
  code: string,
  roundName: string,
  round: BracketRound,
  home: TopologySource,
  away: TopologySource,
  isConditionalReset = false,
): TopologyNode {
  return {
    key: playoffNodeKey(side, roundNumber, bracketPosition),
    code,
    roundName,
    round,
    side,
    roundNumber,
    bracketPosition,
    home,
    away,
    isConditionalReset,
  };
}

const seed = (group: "A" | "B", rank: number): TopologySource => ({
  type: "seed",
  group,
  rank,
});

const fromNode = (
  sourceCode: string,
  outcome: "winner" | "loser",
  sourceSide: BracketSide,
  sourceRound: number,
  sourcePosition: number,
): TopologySource => ({
  type: "node",
  sourceCode,
  outcome,
  sourceSide,
  sourceRound,
  sourcePosition,
});

/**
 * The authoritative eight-team double-elimination topology.
 *
 * UPPER BRACKET
 *   UB-QF1: A1 vs B4
 *   UB-QF2: B2 vs A3
 *   UB-QF3: B1 vs A4
 *   UB-QF4: A2 vs B3
 *   UB-SF1: Winner UB-QF1 vs Winner UB-QF2
 *   UB-SF2: Winner UB-QF3 vs Winner UB-QF4
 *   UB-F:   Winner UB-SF1 vs Winner UB-SF2
 *
 * LOWER BRACKET
 *   LB-R1M1: Loser UB-QF1 vs Loser UB-QF2
 *   LB-R1M2: Loser UB-QF3 vs Loser UB-QF4
 *   LB-R2M1: Winner LB-R1M1 vs Loser UB-SF2
 *   LB-R2M2: Winner LB-R1M2 vs Loser UB-SF1
 *   LB-SF:   Winner LB-R2M1 vs Winner LB-R2M2
 *   LB-F:    Winner LB-SF vs Loser UB-F
 *
 * GRAND FINALS
 *   GF1: Winner UB-F vs Winner LB-F
 *   GF2: Winner UB-F vs Winner LB-F  (bracket reset, if necessary)
 */
export const TOPOLOGY: Topology = {
  upper: {
    qf1: node(
      "upper",
      1,
      1,
      "UB-QF1",
      "Upper Quarterfinal",
      "upper_quarterfinal",
      seed("A", 1),
      seed("B", 4),
    ),
    qf2: node(
      "upper",
      1,
      2,
      "UB-QF2",
      "Upper Quarterfinal",
      "upper_quarterfinal",
      seed("B", 2),
      seed("A", 3),
    ),
    qf3: node(
      "upper",
      1,
      3,
      "UB-QF3",
      "Upper Quarterfinal",
      "upper_quarterfinal",
      seed("B", 1),
      seed("A", 4),
    ),
    qf4: node(
      "upper",
      1,
      4,
      "UB-QF4",
      "Upper Quarterfinal",
      "upper_quarterfinal",
      seed("A", 2),
      seed("B", 3),
    ),
    sf1: node(
      "upper",
      2,
      1,
      "UB-SF1",
      "Upper Semifinal",
      "upper_semifinal",
      fromNode("UB-QF1", "winner", "upper", 1, 1),
      fromNode("UB-QF2", "winner", "upper", 1, 2),
    ),
    sf2: node(
      "upper",
      2,
      2,
      "UB-SF2",
      "Upper Semifinal",
      "upper_semifinal",
      fromNode("UB-QF3", "winner", "upper", 1, 3),
      fromNode("UB-QF4", "winner", "upper", 1, 4),
    ),
    final: node(
      "upper",
      3,
      1,
      "UB-F",
      "Upper Final",
      "upper_final",
      fromNode("UB-SF1", "winner", "upper", 2, 1),
      fromNode("UB-SF2", "winner", "upper", 2, 2),
    ),
  },
  lower: {
    r1m1: node(
      "lower",
      1,
      1,
      "LB-R1M1",
      "Lower Round 1",
      "lower_round1",
      fromNode("UB-QF1", "loser", "upper", 1, 1),
      fromNode("UB-QF2", "loser", "upper", 1, 2),
    ),
    r1m2: node(
      "lower",
      1,
      2,
      "LB-R1M2",
      "Lower Round 1",
      "lower_round1",
      fromNode("UB-QF3", "loser", "upper", 1, 3),
      fromNode("UB-QF4", "loser", "upper", 1, 4),
    ),
    r2m1: node(
      "lower",
      2,
      1,
      "LB-R2M1",
      "Lower Round 2",
      "lower_round2",
      fromNode("LB-R1M1", "winner", "lower", 1, 1),
      fromNode("UB-SF2", "loser", "upper", 2, 2),
    ),
    r2m2: node(
      "lower",
      2,
      2,
      "LB-R2M2",
      "Lower Round 2",
      "lower_round2",
      fromNode("LB-R1M2", "winner", "lower", 1, 2),
      fromNode("UB-SF1", "loser", "upper", 2, 1),
    ),
    sf: node(
      "lower",
      3,
      1,
      "LB-SF",
      "Lower Semifinal",
      "lower_semifinal",
      fromNode("LB-R2M1", "winner", "lower", 2, 1),
      fromNode("LB-R2M2", "winner", "lower", 2, 2),
    ),
    final: node(
      "lower",
      4,
      1,
      "LB-F",
      "Lower Final",
      "lower_final",
      fromNode("LB-SF", "winner", "lower", 3, 1),
      fromNode("UB-F", "loser", "upper", 3, 1),
    ),
  },
  grandFinal: {
    gf1: node(
      "grand_final",
      1,
      1,
      "GF1",
      "Grand Final",
      "grand_final",
      fromNode("UB-F", "winner", "upper", 3, 1),
      fromNode("LB-F", "winner", "lower", 4, 1),
    ),
    gf2: node(
      "grand_final",
      2,
      1,
      "GF2",
      "Bracket Reset",
      "grand_final",
      fromNode("UB-F", "winner", "upper", 3, 1),
      fromNode("LB-F", "winner", "lower", 4, 1),
      true,
    ),
  },
};

/** Flat list of all 15 topology nodes in display order. */
export const ALL_TOPOLOGY_NODES: TopologyNode[] = [
  TOPOLOGY.upper.qf1,
  TOPOLOGY.upper.qf2,
  TOPOLOGY.upper.qf3,
  TOPOLOGY.upper.qf4,
  TOPOLOGY.upper.sf1,
  TOPOLOGY.upper.sf2,
  TOPOLOGY.upper.final,
  TOPOLOGY.lower.r1m1,
  TOPOLOGY.lower.r1m2,
  TOPOLOGY.lower.r2m1,
  TOPOLOGY.lower.r2m2,
  TOPOLOGY.lower.sf,
  TOPOLOGY.lower.final,
  TOPOLOGY.grandFinal.gf1,
  TOPOLOGY.grandFinal.gf2,
];

/** Map of topology node key → TopologyNode for O(1) lookup. */
export const TOPOLOGY_BY_KEY: Map<string, TopologyNode> = new Map(
  ALL_TOPOLOGY_NODES.map((n) => [n.key, n]),
);

/** Map of topology node code → TopologyNode. */
export const TOPOLOGY_BY_CODE: Map<string, TopologyNode> = new Map(
  ALL_TOPOLOGY_NODES.map((n) => [n.code, n]),
);
