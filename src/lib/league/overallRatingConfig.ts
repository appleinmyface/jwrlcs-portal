/**
 * JWRL Overall — typed configuration for the season performance rating.
 *
 * The Overall is a transparent, weighted composite of four category scores
 * (each 0–100), mapped onto a 50–100 display scale. It is NOT a skill rating
 * and NOT a probability/confidence measure. Weights and constants live here so
 * the model is auditable in one place.
 *
 * Category weights (sum = 100):
 *  - Individual performance:        55%
 *  - Contextual individual contribution: 25%
 *  - Authoritative JWRL MMR:        20%
 *
 * Team success is EXCLUDED from the player Overall. A player is not rewarded or
 * penalised for their team's wins/losses, standings position, recent form, power
 * score, or championships. Team results remain visible as ordinary statistics but
 * never enter the Overall calculation or its explanation. Only the player's own
 * production, contribution in their actual appearances, and authoritative MMR
 * baseline matter.
 *
 * Contextual contribution measures the player's OWN contribution in their actual
 * appearances (goal involvement, individual shares of team production, assists
 * relative to teammate goals with a small-sample prior, historical teammate
 * context). These are individual contribution measures, not team-success rewards;
 * a player is not rewarded merely because their teammates perform poorly.
 *
 * Display mapping:
 *   Overall = round(clamp(50 + 0.5 × composite, 50, 100))
 *
 * This places approximately league-average performance near 75 rather than 50,
 * so an average player is not presented as a "50 Overall". The best player is
 * NOT forced to 100 and the population is NOT rescaled so that someone must
 * reach it. Sorting uses the unrounded composite; the rounded Overall is only
 * for display.
 *
 * Eligibility (per the spec):
 *  - At least 4 distinct eligible played games in the selected season.
 *  - 4–9 games → "Provisional"; ≥10 games → full rating.
 *  - Only eligible published regular-season results (spectators, voided,
 *    duplicates, and unpublished results are excluded upstream by the
 *    snapshot selectors).
 *
 * Small-sample moderation:
 *  - Per-game counting rates use a 5-game league-average prior:
 *      adjustedRate = (playerTotal + 5 × leagueRate) / (knownGames + 5)
 *  - Shooting percentage uses an attempt-based prior:
 *      adjustedPct = (playerGoals + 4 × leaguePct/100 × priorShots) /
 *                    (playerShots + priorShots), with priorShots = 40.
 *  - Assisted-teammate-goal share uses a 10-game league-average prior:
 *      adjustedShare = (playerAssists + 10 × leagueAssistedTeammateRate) /
 *                      (teammateGoals + 10)
 *    Zero teammate goals means an unavailable assist opportunity (null), not
 *    0% playmaking. One assist on one teammate goal is 100% observed coverage
 *    with a tiny sample — the prior pulls it toward the league rather than
 *    treating it as elite playmaking.
 *
 * League comparisons use tie-aware percentiles over the full eligible
 * population. A non-discriminating metric (no variation) yields a neutral 50.
 * Missing data is never zero; an unavailable component contributes neutral 50
 * and is disclosed, never redistributed into the player's strongest statistic.
 *
 * Demolitions require ≥4 known demo games AND ≥60% coverage before they may
 * distinguish a player; otherwise the demo sub-component is neutral 50 with a
 * "limited coverage" disclosure.
 *
 * Nothing here mutates stored data, MMR, awards, archetypes, power rankings,
 * parser behavior, or league results.
 */
export const OVERALL_CONFIG = {
  /** Minimum distinct eligible played games to be rated at all. */
  minGames: 4,
  /** Below this many games the rating is shown with a "Provisional" label. */
  provisionalGames: 10,
  /** Below this many eligible players the comparison pool is "limited". */
  limitedPoolThreshold: 6,
  /** Methodology version — shown in the breakdown so the model is auditable. */
  modelVersion: "v2.0",

  categoryWeights: {
    individual: 55,
    contribution: 25,
    mmr: 20,
  } as const,

  /** Within-profile weights for the individual-performance category. */
  individualProfiles: {
    attack: { goalsPerGame: 50, shotsPerGame: 20, shootingPct: 30 },
    creation: {
      assistsPerGame: 40,
      adjustedAssistShare: 35,
      goalInvolvement: 25,
    },
    defensive: { savesPerGame: 70, demosInflictedPerGame: 30 },
  } as const,

  /** Combine the three profiles: strongest 50%, second 30%, third 20%. */
  profileCombination: { strongest: 50, second: 30, third: 20 } as const,

  /** Contribution sub-weights (sum = 100). */
  contributionWeights: {
    goalInvolvement: 40,
    strongestShare: 35,
    secondShare: 25,
  } as const,

  /** Small-sample priors. */
  priors: {
    /** Games of league-average rate blended into per-game counting rates. */
    perGamePriorGames: 5,
    /** Shots blended into shooting percentage (attempt-based prior). */
    shootingPriorShots: 40,
    /** League shooting % weight (as a fraction of priorShots). */
    shootingPriorLeagueWeight: 4,
    /** Teammate-goal games blended into the assisted-teammate-goal share. */
    assistSharePriorGames: 10,
  } as const,

  /** Demolition coverage requirements before demos may distinguish a player. */
  demoCoverage: {
    minKnownGames: 4,
    minCoverageFraction: 0.6,
  } as const,

  /** Shooting-percentage eligibility: need this many shots to be meaningful. */
  shootingMinShots: 20,

  /** Display mapping: Overall = round(clamp(50 + 0.5 × composite, 50, 100)). */
  display: { base: 50, scale: 0.5, min: 50, max: 100 } as const,
} as const;

export type OverallConfig = typeof OVERALL_CONFIG;

/** Status of an Overall rating for a player. */
export type OverallStatus =
  | "unrated" // < minGames
  | "provisional" // minGames..provisionalGames-1
  | "rated"; // >= provisionalGames

/** How the MMR baseline was sourced, for honest labelling. */
export type MmrBaseline =
  | "season" // genuine season baseline available
  | "current" // authoritative current value only
  | "missing"; // no reliable rating

/** A single category score with its weight and supporting detail. */
export interface OverallCategoryScore {
  /** Category key. */
  key: "individual" | "contribution" | "mmr";
  /** Display label. */
  label: string;
  /** 0–100 component score (neutral 50 when unavailable). */
  score: number;
  /** Category weight (0–100, sums to 100 across categories). */
  weight: number;
  /** Whether this category had enough evidence (false → neutral 50). */
  available: boolean;
  /** Human-readable note (coverage, source, etc.). */
  note: string;
}

/** A per-metric league comparison for the breakdown display. */
export interface OverallMetricComparison {
  /** Display label, e.g. "Goals / Game". */
  label: string;
  /** Player's actual rate/value. */
  value: number;
  /** Pooled league average for this metric. */
  leagueAverage: number;
  /** Tie-aware percentile (0–100); 50 when non-discriminating. */
  percentile: number;
  /** Number of qualified players in the comparison population. */
  qualifiedCount: number;
  /** Whether this metric was available for the player. */
  available: boolean;
}

/** Full Overall rating result for one player. */
export interface OverallRating {
  playerId: string;
  /** Unrounded composite (0–100) — used for sorting. */
  composite: number;
  /** Rounded display Overall (50–100). */
  overall: number;
  status: OverallStatus;
  /** "limited" when the comparison pool is small (< limitedPoolThreshold). */
  poolSize: number;
  poolLimited: boolean;
  /** Eligible games played (distinct completed games). */
  gamesPlayed: number;
  /** Per-category scores. */
  categories: OverallCategoryScore[];
  /** Per-metric league comparisons for the individual category. */
  metricComparisons: OverallMetricComparison[];
  /** Team-contribution context (shares + leads). */
  contribution: {
    goalInvolvement: number | null;
    goalShare: number | null;
    assistShare: number | null;
    saveShare: number | null;
    demoShare: number | null;
    /** Teammate goals across the player's shared games (team goals − player goals). */
    teammateGoals: number | null;
    /** Sample-adjusted assisted-teammate-goal share (assist-share with a 10-game prior). */
    adjustedAssistShare: number | null;
    leadsOffense: boolean;
    leadsDefense: boolean;
    leadsPhysical: boolean;
    sharedGames: number;
    note: string;
  } | null;
  /** MMR context. */
  mmr: {
    rating: number | null;
    baseline: MmrBaseline;
    percentile: number;
    qualifiedCount: number;
    position: "highest" | "joint-highest" | "middle" | "lowest" | null;
    ratedTeammates: number;
    note: string;
  } | null;
  /** Eligibility / sample note for the header. */
  eligibilityNote: string;
  /** Coverage flags for the disclosure. */
  coverage: {
    gamesPlayed: number;
    seriesPlayed: number;
    demoInflictedKnownGames: number;
    demoInflictedCoverage: number | null;
    demoTakenKnownGames: number;
    demoTakenCoverage: number | null;
    shootingEligible: boolean;
    mmrBaseline: MmrBaseline;
  };
}
