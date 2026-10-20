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
 */
import type { PlayerSeasonStats } from "./playerStats";
import type { TeamSeasonStats, TeamPerformanceStats } from "./teamStats";
import { shootingPercentage } from "./publicStatsHelpers";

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

/* ── player archetype catalog ──────────────────────────────────────────── */

export const PLAYER_ARCHETYPES: ArchetypeDef[] = [
  {
    name: "Clinical Finisher",
    description: "Combines frequent scoring with efficient finishing.",
    weights: [
      { metric: "G", weight: 40, direction: "high" },
      { metric: "E", weight: 40, direction: "high" },
      { metric: "H", weight: 20, direction: "high" },
    ],
  },
  {
    name: "Volume Striker",
    description: "Produces goals through a high volume of shots.",
    weights: [
      { metric: "G", weight: 40, direction: "high" },
      { metric: "H", weight: 40, direction: "high" },
      { metric: "E", weight: 20, direction: "low" },
    ],
  },
  {
    name: "Offensive Engine",
    description: "Contributes across scoring, setup, and shot production.",
    weights: [
      { metric: "G", weight: 35, direction: "high" },
      { metric: "A", weight: 35, direction: "high" },
      { metric: "H", weight: 30, direction: "high" },
    ],
  },
  {
    name: "Field General",
    description:
      "Combines assist production with saves and a supporting scoring profile.",
    weights: [
      { metric: "A", weight: 45, direction: "high" },
      { metric: "S", weight: 35, direction: "high" },
      { metric: "G", weight: 20, direction: "low" },
    ],
  },
  {
    name: "Creator",
    description:
      "Pairs frequent assists with shot production while scoring less often.",
    weights: [
      { metric: "A", weight: 50, direction: "high" },
      { metric: "H", weight: 30, direction: "high" },
      { metric: "G", weight: 20, direction: "low" },
    ],
  },
  {
    name: "Precision Partner",
    description: "Combines efficient finishing with strong assist production.",
    weights: [
      { metric: "A", weight: 45, direction: "high" },
      { metric: "E", weight: 35, direction: "high" },
      { metric: "G", weight: 20, direction: "high" },
    ],
  },
  {
    name: "Guardian",
    description: "Produces saves and assists with less emphasis on goals.",
    weights: [
      { metric: "S", weight: 55, direction: "high" },
      { metric: "A", weight: 30, direction: "high" },
      { metric: "G", weight: 15, direction: "low" },
    ],
  },
  {
    name: "Counterpuncher",
    description: "Combines a high save rate with efficient scoring.",
    weights: [
      { metric: "S", weight: 40, direction: "high" },
      { metric: "E", weight: 35, direction: "high" },
      { metric: "G", weight: 25, direction: "high" },
    ],
  },
  {
    name: "Two-Way Ace",
    description: "Produces goals and saves at strong rates.",
    weights: [
      { metric: "G", weight: 45, direction: "high" },
      { metric: "S", weight: 45, direction: "high" },
      { metric: "A", weight: 10, direction: "high" },
    ],
  },
  {
    name: "Pressure Valve",
    description: "Combines save production with frequent shots and assists.",
    weights: [
      { metric: "S", weight: 45, direction: "high" },
      { metric: "H", weight: 35, direction: "high" },
      { metric: "A", weight: 20, direction: "high" },
    ],
  },
  {
    name: "Enforcer",
    description: "Pairs physical disruption with assist production.",
    weights: [
      { metric: "D", weight: 50, direction: "high" },
      { metric: "A", weight: 35, direction: "high" },
      { metric: "H", weight: 15, direction: "high" },
    ],
  },
  {
    name: "Siege Breaker",
    description: "Combines demolitions, shot volume, and scoring.",
    weights: [
      { metric: "D", weight: 40, direction: "high" },
      { metric: "H", weight: 35, direction: "high" },
      { metric: "G", weight: 25, direction: "high" },
    ],
  },
  {
    name: "Demolition Finisher",
    description: "Pairs demolitions with frequent, efficient goals.",
    weights: [
      { metric: "D", weight: 40, direction: "high" },
      { metric: "G", weight: 35, direction: "high" },
      { metric: "E", weight: 25, direction: "high" },
    ],
  },
  {
    name: "Disruptive Guardian",
    description: "Combines a high demolition rate with save production.",
    weights: [
      { metric: "D", weight: 45, direction: "high" },
      { metric: "S", weight: 40, direction: "high" },
      { metric: "A", weight: 15, direction: "high" },
    ],
  },
  {
    name: "Contact Creator",
    description:
      "Produces assists and shots while being demolished relatively often.",
    weights: [
      { metric: "A", weight: 40, direction: "high" },
      { metric: "T", weight: 35, direction: "high" },
      { metric: "H", weight: 25, direction: "high" },
    ],
  },
  {
    name: "Battle-Hardened Scorer",
    description:
      "Maintains scoring production while being demolished relatively often.",
    weights: [
      { metric: "G", weight: 40, direction: "high" },
      { metric: "T", weight: 35, direction: "high" },
      { metric: "E", weight: 25, direction: "high" },
    ],
  },
  {
    name: "Low-Contact Finisher",
    description:
      "Combines scoring efficiency with a low recorded demolition-taken rate.",
    weights: [
      { metric: "G", weight: 40, direction: "high" },
      { metric: "E", weight: 35, direction: "high" },
      { metric: "T", weight: 25, direction: "low" },
    ],
  },
  {
    name: "Complete Player",
    description:
      "Contributes strongly across scoring, assists, saves, and demolitions.",
    weights: [
      { metric: "G", weight: 25, direction: "high" },
      { metric: "A", weight: 25, direction: "high" },
      { metric: "S", weight: 25, direction: "high" },
      { metric: "D", weight: 25, direction: "high" },
    ],
    requiresAll: true,
  },
];

/* ── team play-style catalog ───────────────────────────────────────────── */

export const TEAM_PLAY_STYLES: ArchetypeDef[] = [
  {
    name: "Lockdown",
    description:
      "Plays low-scoring games while conceding relatively few goals.",
    weights: [
      { metric: "C", weight: 60, direction: "low" },
      { metric: "G", weight: 40, direction: "low" },
    ],
  },
  {
    name: "Fortress",
    description:
      "Combines low concession rates with substantial save production.",
    weights: [
      { metric: "C", weight: 55, direction: "low" },
      { metric: "S", weight: 30, direction: "high" },
      { metric: "G", weight: 15, direction: "low" },
    ],
  },
  {
    name: "Counterstrike",
    description: "Combines limited concessions with efficient scoring.",
    weights: [
      { metric: "C", weight: 40, direction: "low" },
      { metric: "E", weight: 35, direction: "high" },
      { metric: "G", weight: 25, direction: "high" },
    ],
  },
  {
    name: "Juggernaut",
    description: "Scores frequently while limiting opposition goals.",
    weights: [
      { metric: "G", weight: 45, direction: "high" },
      { metric: "C", weight: 40, direction: "low" },
      { metric: "H", weight: 15, direction: "high" },
    ],
  },
  {
    name: "Clinical Attack",
    description: "Combines frequent goals with efficient finishing.",
    weights: [
      { metric: "G", weight: 40, direction: "high" },
      { metric: "E", weight: 40, direction: "high" },
      { metric: "A", weight: 20, direction: "high" },
    ],
  },
  {
    name: "Shot Storm",
    description: "Generates heavy shot volume with less efficient conversion.",
    weights: [
      { metric: "H", weight: 50, direction: "high" },
      { metric: "G", weight: 30, direction: "high" },
      { metric: "E", weight: 20, direction: "low" },
    ],
  },
  {
    name: "Connected Offense",
    description:
      "Combines strong assist totals with scoring and shot production.",
    weights: [
      { metric: "A", weight: 45, direction: "high" },
      { metric: "G", weight: 35, direction: "high" },
      { metric: "H", weight: 20, direction: "high" },
    ],
  },
  {
    name: "Precision Collective",
    description:
      "Combines assists and efficient finishing without heavy shot volume.",
    weights: [
      { metric: "A", weight: 40, direction: "high" },
      { metric: "E", weight: 40, direction: "high" },
      { metric: "H", weight: 20, direction: "low" },
    ],
  },
  {
    name: "Siege Crew",
    description: "Combines physical disruption with sustained shot production.",
    weights: [
      { metric: "D", weight: 40, direction: "high" },
      { metric: "H", weight: 35, direction: "high" },
      { metric: "G", weight: 25, direction: "high" },
    ],
  },
  {
    name: "Wrecking Crew",
    description: "Pairs a high demolition rate with assists and goals.",
    weights: [
      { metric: "D", weight: 45, direction: "high" },
      { metric: "A", weight: 35, direction: "high" },
      { metric: "G", weight: 20, direction: "high" },
    ],
  },
  {
    name: "Iron Wall",
    description: "Combines low concessions, demolitions, and saves.",
    weights: [
      { metric: "C", weight: 45, direction: "low" },
      { metric: "D", weight: 35, direction: "high" },
      { metric: "S", weight: 20, direction: "high" },
    ],
  },
  {
    name: "Scrappy Contender",
    description: "Produces demolitions and saves in a lower-scoring profile.",
    weights: [
      { metric: "D", weight: 40, direction: "high" },
      { metric: "S", weight: 35, direction: "high" },
      { metric: "G", weight: 25, direction: "low" },
    ],
  },
  {
    name: "Shootout Squad",
    description: "Scores frequently in games where opponents also score often.",
    weights: [
      { metric: "G", weight: 45, direction: "high" },
      { metric: "C", weight: 40, direction: "high" },
      { metric: "H", weight: 15, direction: "high" },
    ],
  },
  {
    name: "End-to-End",
    description: "Combines high shot and save rates with frequent concessions.",
    weights: [
      { metric: "H", weight: 35, direction: "high" },
      { metric: "S", weight: 35, direction: "high" },
      { metric: "C", weight: 30, direction: "high" },
    ],
  },
  {
    name: "Under Siege",
    description:
      "Records many saves and concessions while producing fewer shots.",
    weights: [
      { metric: "S", weight: 40, direction: "high" },
      { metric: "C", weight: 35, direction: "high" },
      { metric: "H", weight: 25, direction: "low" },
    ],
  },
  {
    name: "Searching for the Finish",
    description: "Generates shots but converts them into relatively few goals.",
    weights: [
      { metric: "E", weight: 45, direction: "low" },
      { metric: "G", weight: 30, direction: "low" },
      { metric: "H", weight: 25, direction: "high" },
    ],
  },
  {
    name: "Low-Event",
    description:
      "Produces relatively few shots and goals while also conceding few goals.",
    weights: [
      { metric: "H", weight: 35, direction: "low" },
      { metric: "G", weight: 30, direction: "low" },
      { metric: "C", weight: 35, direction: "low" },
    ],
  },
  {
    name: "Complete Unit",
    description:
      "Combines scoring, assists, low concessions, and physical production.",
    weights: [
      { metric: "G", weight: 25, direction: "high" },
      { metric: "A", weight: 25, direction: "high" },
      { metric: "C", weight: 25, direction: "low" },
      { metric: "D", weight: 25, direction: "high" },
    ],
    requiresAll: true,
  },
];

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

/** Default qualification thresholds (percentile gates + match floor). */
export const QUAL = {
  /** Components with weight >= 30 must reach this percentile. */
  componentGate: 60,
  /** The highest-weight component must reach this percentile. */
  highestWeightGate: 70,
  /** Weighted match score floor. */
  matchFloor: 65,
  /** Complete Player / Complete Unit: all four components must reach. */
  completeGate: 60,
} as const;
