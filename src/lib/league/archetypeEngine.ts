/**
 * Archetype scoring engine — pure functions over the normalized snapshot.
 *
 * Computes season-wide percentile distributions ONCE per snapshot/filter scope
 * (not per card), then assigns the highest-weighted qualifying profile to each
 * player/team. Resolves exact ties using the stable catalog order (the catalog
 * arrays in archetypes.ts are already the tie-priority order).
 *
 * Null demolition handling: an archetype referencing an unavailable (null)
 * demolition metric is ineligible for that subject — weights are never
 * redistributed or coerced to zero. A metric with no variation across the
 * comparison population is non-discriminating (neutral 50th percentile) and
 * can never satisfy a defining high/low gate.
 *
 * Spectators are excluded upstream (they never produce PlayerSeasonStats with
 * gamesPlayed > 0). Team averages use team games, not player appearances;
 * goals conceded come from actual opponent game scores (handled in teamStats).
 */
import type {
  ArchetypeAssignment,
  ArchetypeDef,
  ArchetypeScore,
  LeagueBenchmark,
  Metric,
  MmrContext,
  TeammateContext,
  WeightComponent,
} from "./archetypes";
// Re-export the shared configuration types so this module is the public API for
// the engine; consumers import { ArchetypeAssignment } from "./archetypeEngine".
export type {
  ArchetypeAssignment,
  ArchetypeDef,
  ArchetypeScore,
  LeagueBenchmark,
  Metric,
  MmrContext,
  TeammateContext,
  WeightComponent,
} from "./archetypes";
import {
  PLAYER_ARCHETYPES,
  TEAM_PLAY_STYLES,
  QUAL,
  lowPercentile,
  percentileRank,
} from "./archetypes";
import type { PlayerSeasonStats } from "./playerStats";
import type { TeamSeasonStats } from "./teamStats";
import { shootingPercentage } from "./publicStatsHelpers";

export type PlayerMetricKey = "G" | "A" | "S" | "H" | "E" | "D" | "T";
export type TeamMetricKey = "G" | "C" | "A" | "S" | "H" | "E" | "D" | "T";

export interface PlayerMetricVector {
  playerId: string;
  gamesPlayed: number;
  seriesCount: number;
  available: Set<PlayerMetricKey>;
  values: Record<PlayerMetricKey, number>;
}

export interface TeamMetricVector {
  seasonTeamId: string;
  gamesPlayed: number;
  seriesCount: number;
  available: Set<TeamMetricKey>;
  values: Record<TeamMetricKey, number>;
}

/* ── distributions (computed once per scope) ───────────────────────────── */

export interface PlayerDistributions {
  G: number[];
  A: number[];
  S: number[];
  H: number[];
  E: number[];
  D: number[];
  T: number[];
  eligibleCount: number;
}

export interface TeamDistributions {
  G: number[];
  C: number[];
  A: number[];
  S: number[];
  H: number[];
  E: number[];
  D: number[];
  T: number[];
  eligibleCount: number;
}

/** Build player metric distributions from eligible PlayerSeasonStats. */
export function buildPlayerDistributions(
  statsList: PlayerSeasonStats[],
): PlayerDistributions {
  const dist: PlayerDistributions = {
    G: [],
    A: [],
    S: [],
    H: [],
    E: [],
    D: [],
    T: [],
    eligibleCount: statsList.length,
  };
  for (const s of statsList) {
    if (s.gamesPlayed === 0) continue;
    dist.G.push(s.avgGoals);
    dist.A.push(s.avgAssists);
    dist.S.push(s.avgSaves);
    dist.H.push(s.avgShots);
    dist.E.push(shootingPercentage(s.goals, s.shots));
    if (s.avgDemosInflicted != null) dist.D.push(s.avgDemosInflicted);
    if (s.avgDemosTaken != null) dist.T.push(s.avgDemosTaken);
  }
  return dist;
}

/** Build team metric distributions from eligible TeamSeasonStats (+ perf). */
export function buildTeamDistributions(
  entries: {
    stats: TeamSeasonStats;
    perf: {
      goalsAgainst: number;
      assists: number;
      saves: number;
      shots: number;
      playerGoals: number;
      avgDemosInflicted: number | null;
      avgDemosTaken: number | null;
    };
  }[],
): TeamDistributions {
  const dist: TeamDistributions = {
    G: [],
    C: [],
    A: [],
    S: [],
    H: [],
    E: [],
    D: [],
    T: [],
    eligibleCount: entries.length,
  };
  for (const { stats, perf } of entries) {
    if (stats.gamesPlayed === 0) continue;
    const gp = stats.gamesPlayed;
    dist.G.push(stats.goalsFor / gp);
    dist.C.push(perf.goalsAgainst / gp);
    dist.A.push(perf.assists / gp);
    dist.S.push(perf.saves / gp);
    dist.H.push(perf.shots / gp);
    dist.E.push(shootingPercentage(perf.playerGoals, perf.shots));
    if (perf.avgDemosInflicted != null) dist.D.push(perf.avgDemosInflicted);
    if (perf.avgDemosTaken != null) dist.T.push(perf.avgDemosTaken);
  }
  return dist;
}

/* ── subject metric extraction ─────────────────────────────────────────── */

export function playerMetricVector(
  stats: PlayerSeasonStats,
): PlayerMetricVector {
  const available = new Set<PlayerMetricKey>();
  const values: Record<PlayerMetricKey, number> = {
    G: 0,
    A: 0,
    S: 0,
    H: 0,
    E: 0,
    D: 0,
    T: 0,
  };
  if (stats.gamesPlayed > 0) {
    values.G = stats.avgGoals;
    values.A = stats.avgAssists;
    values.S = stats.avgSaves;
    values.H = stats.avgShots;
    values.E = shootingPercentage(stats.goals, stats.shots);
    available.add("G");
    available.add("A");
    available.add("S");
    available.add("H");
    available.add("E");
  }
  if (stats.avgDemosInflicted != null) {
    values.D = stats.avgDemosInflicted;
    available.add("D");
  }
  if (stats.avgDemosTaken != null) {
    values.T = stats.avgDemosTaken;
    available.add("T");
  }
  return {
    playerId: stats.playerId,
    gamesPlayed: stats.gamesPlayed,
    seriesCount: stats.seriesPlayed,
    available,
    values,
  };
}

export function teamMetricVector(
  stats: TeamSeasonStats,
  perf: {
    goalsAgainst: number;
    assists: number;
    saves: number;
    shots: number;
    playerGoals: number;
    avgDemosInflicted: number | null;
    avgDemosTaken: number | null;
  } | null,
): TeamMetricVector {
  const available = new Set<TeamMetricKey>();
  const values: Record<TeamMetricKey, number> = {
    G: 0,
    C: 0,
    A: 0,
    S: 0,
    H: 0,
    E: 0,
    D: 0,
    T: 0,
  };
  const gp = stats.gamesPlayed;
  if (gp > 0) {
    values.G = stats.goalsFor / gp;
    values.C = (perf?.goalsAgainst ?? stats.goalsAgainst) / gp;
    values.E = shootingPercentage(
      perf?.playerGoals ?? stats.goalsFor,
      perf?.shots ?? stats.goalsFor,
    );
    available.add("G");
    available.add("C");
    if (perf) {
      values.A = perf.assists / gp;
      values.S = perf.saves / gp;
      values.H = perf.shots / gp;
      available.add("A");
      available.add("S");
      available.add("H");
      available.add("E");
    }
  }
  if (perf?.avgDemosInflicted != null) {
    values.D = perf.avgDemosInflicted;
    available.add("D");
  }
  if (perf?.avgDemosTaken != null) {
    values.T = perf.avgDemosTaken;
    available.add("T");
  }
  return {
    seasonTeamId: stats.seasonTeamId,
    gamesPlayed: gp,
    seriesCount: stats.seriesPlayed,
    available,
    values,
  };
}

/* ── helpers ──────────────────────────────────────────────────────────── */

function populationFor(
  dist: PlayerDistributions | TeamDistributions,
  metric: Metric,
): number[] {
  return (dist as unknown as Record<string, number[]>)[metric] ?? [];
}

/** Effective percentile for a component (low = 100 − pct). */
function effectivePct(
  comp: WeightComponent,
  value: number | undefined,
  population: number[],
): number {
  if (value == null) return 0;
  const pct = percentileRank(value, population);
  return comp.direction === "low" ? lowPercentile(pct) : pct;
}

/** A high-direction component needs a positive underlying value. */
function isPositiveHigh(
  comp: WeightComponent,
  value: number | undefined,
): boolean {
  if (comp.direction !== "high") return true;
  return value != null && value > 0;
}

/** Whether a gate is met, accounting for non-discriminating populations. */
function meetsGate(
  comp: WeightComponent,
  value: number | undefined,
  population: number[],
  gate: number,
): boolean {
  if (value == null) return false;
  if (gate <= 0) return true;
  if (new Set(population).size <= 1) return false; // non-discriminating
  return effectivePct(comp, value, population) >= gate;
}

/* ── scoring ──────────────────────────────────────────────────────────── */

export function scoreArchetype(
  arch: ArchetypeDef,
  values: Record<string, number>,
  available: Set<string>,
  dist: PlayerDistributions | TeamDistributions,
): ArchetypeScore | null {
  for (const c of arch.weights) {
    if (!available.has(c.metric)) return null; // ineligible
  }
  let sum = 0;
  const components: ArchetypeScore["componentPercentiles"] = [];
  for (const c of arch.weights) {
    const v = values[c.metric];
    const pop = populationFor(dist, c.metric);
    const pct = percentileRank(v ?? 0, pop);
    const eff = c.direction === "low" ? lowPercentile(pct) : pct;
    sum += (eff * c.weight) / 100;
    components.push({
      metric: c.metric,
      percentile: Math.round(pct * 10) / 10,
      weight: c.weight,
      direction: c.direction,
    });
  }
  return {
    archetype: arch,
    match: Math.round(sum * 10) / 10,
    componentPercentiles: components,
  };
}

/** Full qualification gate check for a scored archetype. */
export function archetypeQualifies(
  score: ArchetypeScore,
  values: Record<string, number>,
  dist: PlayerDistributions | TeamDistributions,
): boolean {
  const arch = score.archetype;
  const maxW = Math.max(...arch.weights.map((w) => w.weight));

  if (arch.requiresAll) {
    for (const c of arch.weights) {
      if (
        !meetsGate(
          c,
          values[c.metric],
          populationFor(dist, c.metric),
          QUAL.completeGate,
        )
      )
        return false;
    }
    return score.match >= QUAL.matchFloor;
  }

  // Highest-weight: at least one tied-highest reaches the highest gate.
  const highest = arch.weights.filter((w) => w.weight === maxW);
  if (
    !highest.some((c) =>
      meetsGate(
        c,
        values[c.metric],
        populationFor(dist, c.metric),
        QUAL.highestWeightGate,
      ),
    )
  )
    return false;

  for (const c of arch.weights) {
    if (c.weight >= 30 && c.weight < maxW) {
      if (
        !meetsGate(
          c,
          values[c.metric],
          populationFor(dist, c.metric),
          QUAL.componentGate,
        )
      )
        return false;
    }
    if (!isPositiveHigh(c, values[c.metric])) return false;
  }
  return score.match >= QUAL.matchFloor;
}

/* ── top-level assignment ─────────────────────────────────────────────── */

export interface AssignOptions {
  provisionalThreshold?: number;
  minGames?: number;
}

const PROVISIONAL_GAMES = 10;

/**
 * Optional context attached to a player archetype assignment: league
 * benchmarks, shared-game teammate context, and official-MMR context. The
 * engine itself only computes the pure statistical classification; these are
 * supplied by the hook (useArchetypes) which has the full snapshot.
 */
export interface PlayerAssignContext {
  benchmarks?: LeagueBenchmark[];
  teammate?: TeammateContext | null;
  mmr?: MmrContext | null;
}

export function assignPlayerArchetype(
  stats: PlayerSeasonStats,
  distributions: PlayerDistributions,
  opts: AssignOptions = {},
  ctx: PlayerAssignContext = {},
): ArchetypeAssignment {
  const minGames = opts.minGames ?? 5;
  const vec = playerMetricVector(stats);

  if (stats.gamesPlayed < minGames || distributions.eligibleCount < 6) {
    return {
      archetype: null,
      match: 0,
      secondary: null,
      secondaryMatch: null,
      status: "developing",
      components: [],
      unavailableMetrics: unavailablePlayer(stats),
      benchmarks: ctx.benchmarks,
      teammate: ctx.teammate ?? null,
      mmr: ctx.mmr ?? null,
      fallbackReason: developingReason(stats, distributions, minGames),
    };
  }

  const qualifying = PLAYER_ARCHETYPES.map((a) =>
    scoreArchetype(a, vec.values, vec.available as Set<string>, distributions),
  )
    .filter((s): s is ArchetypeScore => s !== null)
    .filter((s) => archetypeQualifies(s, vec.values, distributions))
    .sort((a, b) => b.match - a.match);

  return finalize(
    qualifying,
    stats.gamesPlayed,
    unavailablePlayer(stats),
    ctx,
    qualifying.length === 0 ? noQualifyReason(stats, distributions) : undefined,
  );
}

export function assignTeamPlayStyle(
  stats: TeamSeasonStats,
  perf: {
    goalsAgainst: number;
    assists: number;
    saves: number;
    shots: number;
    playerGoals: number;
    avgDemosInflicted: number | null;
    avgDemosTaken: number | null;
  } | null,
  distributions: TeamDistributions,
  opts: AssignOptions = {},
): ArchetypeAssignment {
  const minGames = opts.minGames ?? 5;
  const vec = teamMetricVector(stats, perf);

  if (
    stats.gamesPlayed < minGames ||
    stats.seriesPlayed < 2 ||
    distributions.eligibleCount < 4
  ) {
    return {
      archetype: null,
      match: 0,
      secondary: null,
      secondaryMatch: null,
      status: "developing",
      components: [],
      unavailableMetrics: unavailableTeam(stats, perf),
      fallbackReason: teamDevelopingReason(stats, distributions, minGames),
    };
  }

  const qualifying = TEAM_PLAY_STYLES.map((a) =>
    scoreArchetype(a, vec.values, vec.available as Set<string>, distributions),
  )
    .filter((s): s is ArchetypeScore => s !== null)
    .filter((s) => archetypeQualifies(s, vec.values, distributions))
    .sort((a, b) => b.match - a.match);

  return finalize(
    qualifying,
    stats.gamesPlayed,
    unavailableTeam(stats, perf),
    {},
    qualifying.length === 0
      ? teamNoQualifyReason(stats, distributions)
      : undefined,
  );
}

function finalize(
  qualifying: ArchetypeScore[],
  gamesPlayed: number,
  unavailable: Metric[],
  ctx: PlayerAssignContext = {},
  fallbackReason?: string,
): ArchetypeAssignment {
  if (qualifying.length === 0) {
    return {
      archetype: null,
      match: 0,
      secondary: null,
      secondaryMatch: null,
      status: gamesPlayed < PROVISIONAL_GAMES ? "provisional" : "assigned",
      components: [],
      unavailableMetrics: unavailable,
      benchmarks: ctx.benchmarks,
      teammate: ctx.teammate ?? null,
      mmr: ctx.mmr ?? null,
      fallbackReason,
    };
  }
  const primary = qualifying[0];
  let secondary: ArchetypeDef | null = null;
  let secondaryMatch: number | null = null;
  if (qualifying.length > 1 && primary.match - qualifying[1].match <= 5) {
    secondary = qualifying[1].archetype;
    secondaryMatch = qualifying[1].match;
  }
  return {
    archetype: primary.archetype,
    match: primary.match,
    secondary,
    secondaryMatch,
    status: gamesPlayed < PROVISIONAL_GAMES ? "provisional" : "assigned",
    components: primary.componentPercentiles,
    unavailableMetrics: unavailable,
    benchmarks: ctx.benchmarks,
    teammate: ctx.teammate ?? null,
    mmr: ctx.mmr ?? null,
  };
}

/* ── fallback reason helpers ──────────────────────────────────────────── */

function developingReason(
  stats: PlayerSeasonStats,
  dist: PlayerDistributions,
  minGames: number,
): string {
  if (stats.gamesPlayed < minGames) {
    return `Style developing — ${stats.gamesPlayed}/${minGames} games played.`;
  }
  if (dist.eligibleCount < 6) {
    return `Style developing — only ${dist.eligibleCount} eligible players for comparison.`;
  }
  return "Style developing — more match data needed.";
}

function noQualifyReason(
  stats: PlayerSeasonStats,
  dist: PlayerDistributions,
): string {
  // Distinguish "qualified but fits no specialty" from missing-data cases.
  if (dist.eligibleCount < 6) {
    return "Not enough eligible players to establish a league-relative tendency.";
  }
  const hasVariation =
    dist.G.some((v, _, arr) => arr.some((w) => w !== v)) ||
    dist.A.some((v, _, arr) => arr.some((w) => w !== v)) ||
    dist.S.some((v, _, arr) => arr.some((w) => w !== v));
  if (!hasVariation) {
    return "No statistical separation across the league population this season.";
  }
  return `Eligible (${stats.gamesPlayed} games) but no tendency cleared the qualification gates.`;
}

function teamDevelopingReason(
  stats: TeamSeasonStats,
  dist: TeamDistributions,
  minGames: number,
): string {
  if (stats.gamesPlayed < minGames) {
    return `Style developing — ${stats.gamesPlayed}/${minGames} games played.`;
  }
  if (stats.seriesPlayed < 2) {
    return `Style developing — ${stats.seriesPlayed}/2 series played.`;
  }
  if (dist.eligibleCount < 4) {
    return `Style developing — only ${dist.eligibleCount} eligible teams for comparison.`;
  }
  return "Style developing — more match data needed.";
}

function teamNoQualifyReason(
  stats: TeamSeasonStats,
  dist: TeamDistributions,
): string {
  if (dist.eligibleCount < 4) {
    return "Not enough eligible teams to establish a league-relative tendency.";
  }
  return `Eligible (${stats.gamesPlayed} games) but no tendency cleared the qualification gates.`;
}

function unavailablePlayer(stats: PlayerSeasonStats): Metric[] {
  const out: Metric[] = [];
  if (stats.shots < 20) out.push("E");
  if (stats.avgDemosInflicted == null) out.push("D");
  if (stats.avgDemosTaken == null) out.push("T");
  return out;
}

function unavailableTeam(
  stats: TeamSeasonStats,
  perf: {
    avgDemosInflicted: number | null;
    avgDemosTaken: number | null;
  } | null,
): Metric[] {
  const out: Metric[] = [];
  if (!perf) out.push("A", "S", "H", "E");
  if (perf?.avgDemosInflicted == null) out.push("D");
  if (perf?.avgDemosTaken == null) out.push("T");
  return out;
}

/* ── fallback labels + notes ──────────────────────────────────────────── */

export const PLAYER_FALLBACK = "Balanced Contributor";
export const PLAYER_FALLBACK_DESC =
  "No strong specialization is established from the available statistics. This describes current results, not a skill rating.";
export const TEAM_FALLBACK = "Balanced Approach";
export const TEAM_FALLBACK_DESC =
  "No strong specialization is established from the available statistics. This describes current results, not a skill rating.";

export function developingNote(gamesPlayed: number, minGames: number): string {
  return `Style developing — more match data needed (${gamesPlayed}/${minGames} games).`;
}
