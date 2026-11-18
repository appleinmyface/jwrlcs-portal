/**
 * Player Archetype & Team Play Style — typed configuration module.
 *
 * Classifies combinations of statistical *tendencies* (not overall skill) by
 * comparing a player/team against the eligible population in the selected
 * season. Each profile has a name, a short neutral description, explicit
 * weighted criteria, and minimum defining gates. The numeric result is called
 * "Profile match" — never accuracy/confidence/skill.
 *
 * Design constraints (from the integration spec):
 *  - Compare players against eligible players; teams against eligible teams.
 *    Never mix populations.
 *  - "low X" means 100 − percentile(X): a tendency measure, not superiority.
 *  - Shooting percentage = total goals / total shots (never averaged).
 *  - Null demolition values = unavailable; zero = a verified zero.
 *  - Archetypes requiring unavailable metrics are ineligible (weights never
 *    redistributed). Non-discriminating metrics get a neutral percentile and
 *    cannot satisfy a defining high/low condition.
 *  - No tactical inferences (positioning, rotations, baiting, evasion).
 *
 * The catalog arrays (PLAYER_ARCHETYPES / TEAM_PLAY_STYLES) live in
 * ./archetypeCatalog so this module stays focused on types, helpers, and the
 * shared QUAL thresholds. Both are re-exported below for convenience.
 */
import type { PlayerSeasonStats } from "./playerStats";
import type { TeamSeasonStats, TeamPerformanceStats } from "./teamStats";
import { shootingPercentage } from "./publicStatsHelpers";

export { PLAYER_ARCHETYPES, TEAM_PLAY_STYLES } from "./archetypeCatalog";

/* ── metric vocabulary ─────────────────────────────────────────────────── */

export type PlayerMetric =
  | "G" // goals / game
  | "A" // assists / game
  | "S" // saves / game
  | "H" // shots / game
  | "E" // shooting percentage (goals/shots)
  | "D" // demos inflicted / game
  | "T"; // demos taken / game

export type TeamMetric =
  | "G" // goals / game
  | "C" // goals conceded / game
  | "A" // assists / game
  | "S" // saves / game
  | "H" // shots / game
  | "E" // shooting percentage
  | "D" // demos inflicted / game
  | "T"; // demos taken / game

export type Metric = PlayerMetric | TeamMetric;

/** A component weight: { metric, weight, direction: "high" | "low" }. */
export interface WeightComponent {
  metric: Metric;
  /** 0–100; rows total 100 in the spec table. */
  weight: number;
  /** "high" = percentile; "low" = 100 − percentile. */
  direction: "high" | "low";
}

export interface ArchetypeDef {
  name: string;
  description: string;
  weights: WeightComponent[];
  /**
   * When true (Complete Player / Complete Unit), ALL components must reach the
   * 60th-percentile gate instead of the standard weight-based gate.
   */
  requiresAll?: boolean;
}

/* ── profile result ───────────────────────────────────────────────────── */

export interface ArchetypeScore {
  archetype: ArchetypeDef;
  /** 0–100 weighted match score. */
  match: number;
  /** Percentile (0–100) of each component actually used by this archetype. */
  componentPercentiles: {
    metric: Metric;
    percentile: number;
    weight: number;
    direction: "high" | "low";
  }[];
}

export interface OneManArmyContext {
  playerId: string;
  playerSlug: string | null;
  playerName: string;
  goalAssistShare: number;
  scoreShare: number;
  leadMargin: number;
  nextPlayerName: string | null;
  nextGoalAssistShare: number | null;
  seriesCount: number;
  gamesPlayed: number;
}

export interface ThreeHeadedAttackContext {
  starterCount: number;
  topShare: number;
  starterShares: { playerId: string; playerName: string; share: number }[];
  gamesPlayed: number;
}

export interface ArchetypeAssignment {
  archetype: ArchetypeDef | null;
  match: number;
  /** Secondary tendency within 5 match points of the primary (else null). */
  secondary: ArchetypeDef | null;
  secondaryMatch: number | null;
  /** "developing" | "provisional" | "assigned" */
  status: "developing" | "provisional" | "assigned";
  /** Per-component percentiles for the "why this fits" explanation. */
  components: {
    metric: Metric;
    percentile: number;
    weight: number;
    direction: "high" | "low";
  }[];
  /** Whether any component metric was unavailable (null), so the profile is
   *  only based on the non-null metrics. */
  unavailableMetrics: Metric[];
  /** Per-metric league benchmarks for the defining-statistics display. */
  benchmarks?: LeagueBenchmark[];
  /** Teammate context from shared-game lineups (null when no shared games). */
  teammate?: TeammateContext | null;
  /** Official MMR context relative to teammates. */
  mmr?: MmrContext | null;
  /** Why no archetype qualified (for the fallback disclosure). */
  fallbackReason?: string;
  /**
   * Contribution trait — an optional, independent classification of how
   * production is distributed across the lineup (One Man Army /
   * Three-Headed Attack). Evaluated separately from the primary playing
   * style; never competes for the primary slot. Null when no trait
   * qualifies or when lineup context is unavailable.
   */
  contributionTrait?: ContributionTrait | null;
}

/**
 * A contribution trait describing production distribution, independent of the
 * primary playing style. Carries the qualifying trait definition plus the
 * structured context used to render its explanation.
 */
export interface ContributionTrait {
  /** The trait definition (One Man Army or Three-Headed Attack). */
  trait: ArchetypeDef;
  /** Synthetic match score (0–100) for the trait, for display only. */
  match: number;
  /** Detailed context when One Man Army is classified. */
  oneManArmy?: OneManArmyContext | null;
  /** Detailed context when Three-Headed Attack is classified. */
  threeHeadedAttack?: ThreeHeadedAttackContext | null;
}

/* ── league benchmark context ─────────────────────────────────────────── */

/** Per-metric league benchmark for the "defining statistics" display. */
export interface LeagueBenchmark {
  metric: Metric;
  /** The subject's actual per-game value (or shooting %). */
  value: number;
  /** League pooled per-game average (summed values / summed samples). */
  leagueAverage: number;
  /** Tie-aware percentile (0-100) of the subject's value. */
  percentile: number;
  /** Leaderboard rank (1-based) among qualified players; null when unranked. */
  rank: number | null;
  /** Number of qualified players for this metric. */
  qualifiedCount: number;
}

/* ── teammate context ────────────────────────────────────────────────── */

/** Historical teammate context from shared-game lineups. */
export interface TeammateContext {
  /** Games where the player and at least one teammate both have stat rows. */
  sharedGames: number;
  /** Player's share of team goals (0-1); null when team denominator is 0. */
  goalShare: number | null;
  /** Player's share of team assists (0-1); null when team denominator is 0. */
  assistShare: number | null;
  /** Player's share of team shots (0-1); null when team denominator is 0. */
  shotShare: number | null;
  /** Player's share of team saves (0-1); null when team denominator is 0. */
  saveShare: number | null;
  /** (player goals + player assists) / team goals; null when team goals = 0. */
  goalInvolvement: number | null;
  /** True when the player has the highest goal total among teammates. */
  leadsOffense: boolean;
  /** True when the player has the highest save total among teammates. */
  leadsDefense: boolean;
  /** True when the player leads team demo totals (requires demo coverage). */
  leadsPhysical: boolean;
}

/* ── MMR context ─────────────────────────────────────────────────────── */

/** Official MMR context relative to teammates. */
export interface MmrContext {
  /** The player's official JWRL rating. */
  rating: number | null;
  /** Position among rated teammates. */
  position: "highest" | "joint-highest" | "middle" | "lowest" | null;
  /** Number of rated teammates compared against (including the player). */
  ratedTeammates: number;
}

/* ── percentile helpers ────────────────────────────────────────────────── */

/**
 * Tie-aware percentile rank for a single value against a population (sorted
 * ascending). Returns 0–100. If every value is identical (non-discriminating),
 * returns 50 (neutral) — such a metric can never satisfy a high/low gate.
 */
export function percentileRank(value: number, population: number[]): number {
  if (population.length === 0) return 50;
  const sorted = [...population].sort((a, b) => a - b);
  let less = 0;
  let equal = 0;
  for (const v of sorted) {
    if (v < value) less++;
    else if (v === value) equal++;
  }
  if (equal === population.length) return 50; // no variation → neutral
  // Mid-rank: (count below + (count tied − 1)/2) / (n − 1)
  const rank = less + (equal - 1) / 2;
  return (rank / (sorted.length - 1)) * 100;
}

/** "low" percentile = 100 − percentile (tendency, not superiority). */
export function lowPercentile(percentile: number): number {
  return 100 - percentile;
}

/* ── sample requirement thresholds ────────────────────────────────────── */

export interface SampleStatus {
  /** "developing" (basic reqs not met) | "provisional" (<10 games) | "assigned" */
  status: "developing" | "provisional" | "assigned";
  /** Human-readable progress note toward the relevant requirements. */
  note: string;
  /** True when efficiency (shooting %) has enough shots to be meaningful. */
  efficiencyEligible: boolean;
  /** True when each demo metric has enough covered games + coverage. */
  demoInflictedEligible: boolean;
  demoTakenEligible: boolean;
}

/**
 * Default qualification thresholds (percentile gates + match floor).
 *
 * Relaxed from the prior stricter gates to reduce excessive fallbacks while
 * still requiring above-average evidence: the highest-weight component must
 * clear the 65th percentile, significant components (weight ≥ 30) must clear
 * the 55th, and the weighted match score must reach 55. Complete Player /
 * Complete Unit keep a stronger all-component gate (60th percentile).
 */
export const QUAL = {
  /** Components with weight >= 30 must reach this percentile. */
  componentGate: 55,
  /** The highest-weight component must reach this percentile. */
  highestWeightGate: 65,
  /** Weighted match score floor. */
  matchFloor: 55,
  /** Complete Player / Complete Unit: all four components must reach. */
  completeGate: 60,
} as const;
