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
  | "assistsPerGame"
  | "adjustedDemos"
  | "savesPer100"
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

export const TEAM_RATING_MODEL_VERSION = "team-hybrid-v2";

export const OFFENSIVE_WEIGHTS: readonly TeamRatingWeight[] = [
  { metric: "goalsScoredPerGame", weight: 45, direction: "high" },
  { metric: "assistsPerGame", weight: 20, direction: "high" },
  { metric: "shotsPerGame", weight: 20, direction: "high" },
  { metric: "shootingPct", weight: 10, direction: "high" },
  { metric: "adjustedDemos", weight: 5, direction: "high" },
];
export const DEFENSIVE_WEIGHTS: readonly TeamRatingWeight[] = [
  { metric: "goalsConcededPerGame", weight: 50, direction: "low" },
  { metric: "opponentShotsPerGame", weight: 25, direction: "low" },
  { metric: "savesPer100", weight: 20, direction: "high" },
  { metric: "adjustedDemos", weight: 5, direction: "high" },
];
/* ── sample / coverage thresholds ─────────────────────────────────────── */

/** Minimum completed regular-season games a team must have to qualify. */
export const TEAM_RATING_MIN_GAMES = 12;
/** Minimum distinct completed regular-season series a team must have. */
export const TEAM_RATING_MIN_SERIES = 4;
/** Minimum matched games for the core metrics. */
export const TEAM_RATING_MIN_MEASURED_GAMES = 12;
/** Minimum coverage (matched / official games, %) for core metrics. */
export const TEAM_RATING_MIN_COVERAGE_PCT = 80;

/* ── display labels (read by the profile's scoring explanation) ───────── */

export const METRIC_LABELS: Record<TeamRatingMetric, string> = {
  goalsScoredPerGame: "Goals / Game",
  shotsPerGame: "Shots / Game",
  shootingPct: "Adjusted Shooting %",
  goalsConcededPerGame: "Goals Conceded / Game",
  opponentShotsPerGame: "Opponent Shots / Game",
  assistsPerGame: "Assists / Game",
  savesPer100: "Saves / 100 Opponent Shots",
  adjustedDemos: "Adjusted Demos / Game",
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

export const TEAM_SCORING_EXPLANATION =
  "Ratings combine 25% tie-aware percentile and 75% magnitude against the league-wide qualified population. Equal values are neutral at 50.";
export const TEAM_COVERAGE_EXPLANATION =
  "Each award requires 12 matched games across four series, 80% core coverage and three qualified teams. Demolitions use a verified league baseline and six-game prior. Playoff qualification is optional for these two team awards.";
