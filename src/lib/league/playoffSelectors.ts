/**
 * Playoff pure selectors (no network requests).
 *
 * Builds the resolved double-elimination bracket from official playoff
 * matches (authoritative once any exist) or from projected group standings
 * (read-only, before an official bracket is generated). Resolves team display
 * values through the existing season-team → team helpers. Never fabricates a
 * team — missing seeds render TBD.
 *
 * A completed, published result fills each destination independently while
 * the other side is pending. Official downstream rows take precedence.
 *
 * Official nodes are identified by bracket_side + round_number +
 * bracket_position (via playoffNodeKey), so upper and lower rounds that share
 * round_number/bracket_position never collide.
 */
import type {
  GroupStandingsResponse,
  GroupStanding,
  PlayoffMatchRow,
  BracketSlot,
  ResolvedBracket,
  BracketParticipant,
  SourceOutcome,
} from "@/lib/supabase/playoffTypes";
import {
  SEED_LABELS,
  seedForGroupRank,
  playoffNodeKey,
} from "@/lib/supabase/playoffTypes";
import {
  TOPOLOGY,
  TOPOLOGY_BY_KEY,
  sourceLabel,
  type TopologyNode,
  type TopologySource,
} from "./playoffTopology";

/** Find a group standing by group code + rank (1-based). */
export function seedStanding(
  standings: GroupStandingsResponse,
  group: "A" | "B",
  rank: number,
): GroupStanding | null {
  const list = group === "A" ? standings.group_a : standings.group_b;
  return list.find((s) => s.group_rank === rank) ?? null;
}

/** Resolve a season-team id for a projected seed, or null if the seed is missing. */
function projectedSeasonTeamId(
  standings: GroupStandingsResponse,
  group: "A" | "B",
  rank: number,
): string | null {
  const s = seedStanding(standings, group, rank);
  return s?.season_team_id ?? null;
}

/** Seed label for a seed source, e.g. "A1". */
function seedLabelFor(group: "A" | "B", rank: number): string | null {
  const seed = seedForGroupRank(group, rank);
  return seed != null ? SEED_LABELS[seed] : null;
}

function completedResult(match?: PlayoffMatchRow) {
  if (match?.status !== "completed" || match.publication_state !== "published") return null;
  const { home_season_team_id: home, away_season_team_id: away, winner_season_team_id: winner } = match;
  if (!home || !away || home === away || (winner !== home && winner !== away)) return null;
  return { winner, loser: winner === home ? away : home };
}

/** Build a participant from a topology source, given standings + official matches. */
function resolveSource(
  source: TopologySource,
  standings: GroupStandingsResponse | null,
  officialByKey: Map<string, PlayoffMatchRow>,
): BracketParticipant {
  if (source.type === "seed") {
    const id = standings
      ? projectedSeasonTeamId(standings, source.group, source.rank)
      : null;
    if (id) {
      return {
        kind: "team",
        seasonTeamId: id,
        seedLabel: seedLabelFor(source.group, source.rank) ?? undefined,
      };
    }
    return { kind: "tbd", label: "TBD" };
  }
  const key = playoffNodeKey(source.sourceSide, source.sourceRound, source.sourcePosition);
  const result = completedResult(officialByKey.get(key));
  if (result) return { kind: "team", seasonTeamId: result[source.outcome] };

  const label = sourceLabel(source.sourceCode, source.outcome);
  return {
    kind: "source",
    sourceCode: source.sourceCode,
    outcome: source.outcome,
    label,
  };
}

/** Build a BracketSlot from a topology node. */
function buildSlot(
  n: TopologyNode,
  standings: GroupStandingsResponse | null,
  officialByKey: Map<string, PlayoffMatchRow>,
): BracketSlot {
  const match = officialByKey.get(n.key) ?? null;
  // Both finals use the same entrants, but a reset only opens after a lower-side win.
  let sources = officialByKey;
  if (n.isConditionalReset && !match) {
    const first = officialByKey.get(TOPOLOGY.grandFinal.gf1.key);
    const result = completedResult(first);
    if (!result || result.winner !== first?.away_season_team_id) sources = new Map();
  }
  const slot: BracketSlot = {
    key: n.key,
    code: n.code,
    roundName: n.roundName,
    round: n.round,
    side: n.side,
    roundNumber: n.roundNumber,
    bracketPosition: n.bracketPosition,
    match,
    home: resolveSource(n.home, standings, sources),
    away: resolveSource(n.away, standings, sources),
    homeSeedLabel: null,
    awaySeedLabel: null,
    isConditionalReset: n.isConditionalReset,
  };

  // For seed sources, attach the seed label to the participant + slot.
  if (n.home.type === "seed") {
    slot.homeSeedLabel = seedLabelFor(n.home.group, n.home.rank);
  }
  if (n.away.type === "seed") {
    slot.awaySeedLabel = seedLabelFor(n.away.group, n.away.rank);
  }

  // When an official match exists, replace placeholders with its actual teams
  // (only when the row actually has a team in that slot). Never infer.
  if (match) {
    if (match.home_season_team_id) {
      slot.home = { kind: "team", seasonTeamId: match.home_season_team_id };
    }
    if (match.away_season_team_id) {
      slot.away = { kind: "team", seasonTeamId: match.away_season_team_id };
    }
  }

  return slot;
}

/** Build the complete 15-node bracket from official matches + projected standings. */
export function resolveBracket(
  matches: PlayoffMatchRow[],
  standings: GroupStandingsResponse | null,
): ResolvedBracket {
  const isOfficial = matches.length > 0;
  // The published bracket owns every official slot, including empty slots.
  if (isOfficial) standings = null;

  // Index official matches by bracket_side + round_number + bracket_position.
  const officialByKey = new Map<string, PlayoffMatchRow>();
  for (const m of matches) {
    if (
      m.bracket_side != null &&
      m.round_number != null &&
      m.bracket_position != null
    ) {
      officialByKey.set(
        playoffNodeKey(m.bracket_side, m.round_number, m.bracket_position),
        m,
      );
    }
  }

  const upper = {
    qf1: buildSlot(TOPOLOGY.upper.qf1, standings, officialByKey),
    qf2: buildSlot(TOPOLOGY.upper.qf2, standings, officialByKey),
    qf3: buildSlot(TOPOLOGY.upper.qf3, standings, officialByKey),
    qf4: buildSlot(TOPOLOGY.upper.qf4, standings, officialByKey),
    sf1: buildSlot(TOPOLOGY.upper.sf1, standings, officialByKey),
    sf2: buildSlot(TOPOLOGY.upper.sf2, standings, officialByKey),
    final: buildSlot(TOPOLOGY.upper.final, standings, officialByKey),
  };
  const lower = {
    r1m1: buildSlot(TOPOLOGY.lower.r1m1, standings, officialByKey),
    r1m2: buildSlot(TOPOLOGY.lower.r1m2, standings, officialByKey),
    r2m1: buildSlot(TOPOLOGY.lower.r2m1, standings, officialByKey),
    r2m2: buildSlot(TOPOLOGY.lower.r2m2, standings, officialByKey),
    sf: buildSlot(TOPOLOGY.lower.sf, standings, officialByKey),
    final: buildSlot(TOPOLOGY.lower.final, standings, officialByKey),
  };
  const grandFinal = {
    gf1: buildSlot(TOPOLOGY.grandFinal.gf1, standings, officialByKey),
    gf2: buildSlot(TOPOLOGY.grandFinal.gf2, standings, officialByKey),
  };

  const { championSeasonTeamId, resetRequired } = resolveChampion(
    grandFinal.gf1,
    grandFinal.gf2,
  );

  return {
    isOfficial,
    upper,
    lower,
    grandFinal,
    championSeasonTeamId,
    resetRequired,
  };
}

/**
 * Resolve the champion under double-elimination rules.
 *
 * The backend guarantees GF1 home = Upper Final winner, GF1 away = Lower
 * Final winner.
 *
 * 1. If GF2 exists and is completed → GF2 winner is champion.
 * 2. Otherwise, if GF1 is completed and GF1 winner is the Upper entrant
 *    (home) → GF1 winner is champion.
 * 3. If GF1 winner is the Lower entrant (away) → no champion yet; a bracket
 *    reset is required (GF2 decides).
 *
 * Never declares the Lower entrant champion after only winning GF1.
 */
export function resolveChampion(
  gf1: BracketSlot,
  gf2: BracketSlot,
): { championSeasonTeamId: string | null; resetRequired: boolean } {
  const gf1Match = gf1.match;
  const gf2Match = gf2.match;

  // GF2 completed → its winner is champion (bracket reset was played).
  if (gf2Match && gf2Match.status.toLowerCase() === "completed") {
    return {
      championSeasonTeamId: gf2Match.winner_season_team_id,
      resetRequired: false,
    };
  }

  if (gf1Match && gf1Match.status.toLowerCase() === "completed") {
    const winner = gf1Match.winner_season_team_id;
    const upperEntrant = gf1Match.home_season_team_id; // Upper Final winner
    const lowerEntrant = gf1Match.away_season_team_id; // Lower Final winner
    if (winner && winner === upperEntrant) {
      return { championSeasonTeamId: winner, resetRequired: false };
    }
    if (winner && winner === lowerEntrant) {
      // Lower bracket entrant won GF1 → bracket reset required.
      return { championSeasonTeamId: null, resetRequired: true };
    }
  }

  return { championSeasonTeamId: null, resetRequired: false };
}

/** Resolve the season-team id for a participant, or null. */
export function participantTeamId(p: BracketParticipant): string | null {
  return p.kind === "team" ? p.seasonTeamId : null;
}

/** Resolve the source label for a participant, or null. */
export function participantSourceLabel(p: BracketParticipant): string | null {
  return p.kind === "source" ? p.label : null;
}

/** Format a percentage value (0–1 or 0–100) as "57.1%". Handles 0 and 1. */
export function fmtPctValue(v: number): string {
  if (!Number.isFinite(v)) return "0.0%";
  // The RPC returns win percentages as 0–1 decimals.
  const pct = v <= 1 ? v * 100 : v;
  return `${pct.toFixed(1)}%`;
}

/** All bracket slots in display order (upper, lower, grand final). */
export function bracketSlots(bracket: ResolvedBracket): BracketSlot[] {
  return [
    bracket.upper.qf1,
    bracket.upper.qf2,
    bracket.upper.qf3,
    bracket.upper.qf4,
    bracket.upper.sf1,
    bracket.upper.sf2,
    bracket.upper.final,
    bracket.lower.r1m1,
    bracket.lower.r1m2,
    bracket.lower.r2m1,
    bracket.lower.r2m2,
    bracket.lower.sf,
    bracket.lower.final,
    bracket.grandFinal.gf1,
    bracket.grandFinal.gf2,
  ];
}

/** Group standings rows sorted by group_rank. */
export function sortedGroup(
  standings: GroupStandingsResponse,
  group: "A" | "B",
): GroupStanding[] {
  const list = group === "A" ? standings.group_a : standings.group_b;
  return [...list].sort((a, b) => a.group_rank - b.group_rank);
}

/** Readiness checklist for bracket generation (informational; RPC is authoritative). */
export interface BracketReadiness {
  seasonStatusIsPlayoffs: boolean;
  groupAHasFour: boolean;
  groupBHasFour: boolean;
  groupMatchesComplete: boolean;
  noExistingBracket: boolean;
  /** True when all checks pass. */
  ready: boolean;
  /** Human-readable list of failing checks. */
  failing: string[];
}

export function computeBracketReadiness(args: {
  seasonStatus: string | null;
  standings: GroupStandingsResponse | null;
  hasOfficialBracket: boolean;
  incompleteGroupMatchCount: number;
}): BracketReadiness {
  const seasonStatusIsPlayoffs =
    (args.seasonStatus ?? "").toLowerCase() === "playoffs";
  const groupAHasFour = (args.standings?.group_a.length ?? 0) >= 4;
  const groupBHasFour = (args.standings?.group_b.length ?? 0) >= 4;
  const groupMatchesComplete = args.incompleteGroupMatchCount === 0;
  const noExistingBracket = !args.hasOfficialBracket;

  const failing: string[] = [];
  if (!seasonStatusIsPlayoffs)
    failing.push("Season status is not set to Playoffs.");
  if (!groupAHasFour) failing.push("Group A has fewer than four ranked teams.");
  if (!groupBHasFour) failing.push("Group B has fewer than four ranked teams.");
  if (!groupMatchesComplete)
    failing.push("Some group-stage matches are not completed and published.");
  if (!noExistingBracket) failing.push("An official bracket already exists.");

  return {
    seasonStatusIsPlayoffs,
    groupAHasFour,
    groupBHasFour,
    groupMatchesComplete,
    noExistingBracket,
    ready: failing.length === 0,
    failing,
  };
}

/** Re-export topology helpers for convenience. */
export { TOPOLOGY_BY_KEY, type SourceOutcome };
