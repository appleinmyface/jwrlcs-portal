/**
 * Team offensive/defensive statistical rating configuration — the single typed
 * source of truth for the calculation AND the profile's scoring explanation.
 *
 * These are RELATIVE statistical ratings computed across the whole league
 * (both groups) from published, completed regular-season games. They are
 * separate from player award scoring, Power Scores, and team archetype
 * classification. They are NOT opponent-adjusted and do not measure every
 * aspect of team play.
 *
 * Bump `TEAM_RATING_MODEL_VERSION` whenever a weight, metric, threshold, or
 * eligibility rule changes so consumers can invalidate caches.
 */

export type TeamRatingMetric =
  | "goalsScoredPerGame"
  | "shotsPerGame"
  | "shootingPct"
  | "goalsConcededPerGame"
  | "opponentShotsPerGame"
  | "opponentShootingPct";

export type TeamRatingKind = "offensive" | "defensive";

export type RatingDirection = "high" | "low";

export interface TeamRatingWeight {
  /** Metric key resolved by the calculation selector. */
  metric: TeamRatingMetric;
  /** Weight as a percentage of the 100-point rating (weights sum to 100). */
  weight: number;
  /** "high" = a higher value is better; "low" = a lower value is better. */
  direction: RatingDirection;
}

export const TEAM_RATING_MODEL_VERSION = "2026-11-13-offdef-v1";

/**
 * Offensive rating weights (sum to 100). Higher is better for all three.
 * Shooting % is goals / shots — not save volume; high save counts alone do not
 * distinguish strong defense from sustained pressure, so saves never enter the
 * defensive formula.
 */
export const OFFENSIVE_WEIGHTS: readonly TeamRatingWeight[] = [
  { metric: "goalsScoredPerGame", weight: 55, direction: "high" },
  { metric: "shotsPerGame", weight: 25, direction: "high" },
  { metric: "shootingPct", weight: 20, direction: "high" },
];

/**
 * Defensive rating weights (sum to 100). Lower is better for all three.
 * Goals conceded/game carries the most weight; opponent shooting % the least.
 * Saves are supporting context only — never a weighted defensive component.
 */
export const DEFENSIVE_WEIGHTS: readonly TeamRatingWeight[] = [
  { metric: "goalsConcededPerGame", weight: 60, direction: "low" },
  { metric: "opponentShotsPerGame", weight: 25, direction: "low" },
  { metric: "opponentShootingPct", weight: 15, direction: "low" },
];

/* ── sample / coverage thresholds ─────────────────────────────────────── */

/** Minimum completed regular-season games a team must have to qualify. */
export const TEAM_RATING_MIN_GAMES = 6;
/** Minimum distinct completed regular-season series a team must have. */
export const TEAM_RATING_MIN_SERIES = 2;
/** Minimum measured games for EVERY weighted metric. */
export const TEAM_RATING_MIN_MEASURED_GAMES = 6;
/** Minimum coverage (measured / eligible games, %) for every weighted metric. */
export const TEAM_RATING_MIN_COVERAGE_PCT = 80;

/* ── display labels (read by the profile's scoring explanation) ───────── */

export const METRIC_LABELS: Record<TeamRatingMetric, string> = {
  goalsScoredPerGame: "Goals / Game",
  shotsPerGame: "Shots / Game",
  shootingPct: "Shooting %",
  goalsConcededPerGame: "Goals Conceded / Game",
  opponentShotsPerGame: "Opponent Shots / Game",
  opponentShootingPct: "Opponent Shooting %",
};

export const RATING_KIND_LABELS: Record<TeamRatingKind, string> = {
  offensive: "Offensive Rating",
  defensive: "Defensive Rating",
};

export const WEIGHTS_BY_KIND: Record<
  TeamRatingKind,
  readonly TeamRatingWeight[]
> = {
  offensive: OFFENSIVE_WEIGHTS,
  defensive: DEFENSIVE_WEIGHTS,
};
