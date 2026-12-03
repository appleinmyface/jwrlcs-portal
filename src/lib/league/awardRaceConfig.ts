/**
 * Award Race configuration — the single typed source of truth for the
 * Statistics page "Awards Race" tab.
 *
 * Statistical award CANDIDATES, not official winners. Final winners are
 * selected by league administrators; this module only computes a live
 * scoreboard-based race from published, completed regular-season games.
 *
 * Version identifier: bump `AWARD_RACE_VERSION` whenever a definition, weight,
 * eligibility rule, or metric changes so consumers can invalidate caches.
 */

/** A weighted metric inside an award race. */
export interface AwardMetric {
  /** Internal metric key resolved by the scoring selector. */
  key: AwardMetricKey;
  /** Human-readable label for the methodology expansion. */
  label: string;
  /** Weight as a percentage of the race score (0–100). */
  weight: number;
  /**
   * "higher" = a higher metric value is better; "lower" = a lower value is
   * better (e.g. goals conceded). Tied populations are neutral at 50.
   */
  direction: "higher" | "lower";
  /**
   * Minimum required samples for this metric before a candidate may qualify.
   * Shooting-percentage awards require >=20 recorded shots; other metrics
   * require no per-metric sample (the global appearance gate applies).
   */
  minSamples?: number;
  /**
   * When true, the metric requires its measured-game count (games with a valid
   * denominator observation) to meet the award's `minGames` gate. Used by
   * appearance-matched ratio metrics (Team Goals Assisted %, Saves per 100
   * Opponent Shots) so a player whose denominator is missing in some games is
   * not qualified on that metric. The demolition metric never sets this —
   * demolition availability never excludes an otherwise qualified candidate.
   */
  minMeasuredGames?: boolean;
}

/** Every metric the scoring selector knows how to compute. */
export type AwardMetricKey =
  | "goalsPerGame"
  | "assistsPerGame"
  | "savesPerGame"
  | "shotsPerGame"
  | "scorePerGame"
  | "shootingPct"
  | "shareTeamGoalsAssists"
  | "shareTeamAssists"
  | "shareTeamSaves"
  | "teamWinPct"
  | "teamGoalsConcededPerGame"
  | "teamGoalsPerGame"
  /**
   * 100 × (player assists) / (authoritative team final score), aggregated over
   * the games the player appeared in. Replaces the old "share of team assists"
   * for the Best Playmaker race.
   */
  | "teamGoalsAssistedPct"
  /**
   * 100 × (player saves) / (opposing team shots), aggregated over the games
   * the player appeared in. A team-opportunity measure for the Defensive
   * Player race — not an individual goalkeeper save %.
   */
  | "savesPer100OpponentShots"
  /** Demolitions inflicted per appearance game with verified demolition data. */
  | "demolitionsInflictedPerGame";

/** The status of a single award race in this release. */
export type AwardStatus =
  /** Active: a competitive ranking is computed from the data. */
  | "active"
  /** Informational: no automated ranking is computed; a notice is shown. */
  | "informational";

/** A weighted, active award race definition. */
export interface ActiveAwardDef {
  id: AwardId;
  status: "active";
  name: string;
  /** One-line descriptor shown under the award name. */
  description: string;
  metrics: AwardMetric[];
  /**
   * Minimum eligible games a candidate must have across the season to qualify.
   */
  minGames: number;
  /** Minimum distinct series (matches) a candidate must have appeared in. */
  minSeries: number;
  /** True when the award reuses the MVP comparison population. */
  usesMvpPopulation?: boolean;
  /** Optional eligibility restriction documented in the methodology block. */
  restriction?: {
    label: string;
    detail: string;
  };
  /** Short text for the award's accent badge (e.g. "MVP"). */
  accent: string;
  /**
   * Result shape the UI renders. Defaults to "candidate" (a ranked list).
   * "allStarClass" selects up to 20 league-wide All-Stars from one ranking and
   * derives First Team (1–5), Second Team (6–10), and All-Star Class (11–20)
   * tiers from that same ordering; "teamOffense"/"teamDefense" rank teams by
   * the shared offensive/defensive rating model.
   */
  variant?: ActiveAwardKind;
  /**
   * Optional full weight set including the demolition component. When every
   * qualified candidate has verified demolition data covering ≥80% of their
   * appearances (and ≥ `minGames` measured games), scoring uses
   * `fullMetrics`; otherwise it falls back to `metrics` (no demolition
   * weight). Qualification always uses `metrics`, so demolition availability
   * never excludes an otherwise qualified candidate. Used by Best Playmaker
   * and Defensive Player of the Season.
   */
  fullMetrics?: AwardMetric[];
}

/** An informational award card — no automated ranking is fabricated. */
export interface InformationalAwardDef {
  id: AwardId;
  status: "informational";
  name: string;
  accent: string;
  /** Why this award is informational in this release (exact missing data). */
  reason: string;
  /** Explicit "do not" guard for the methodology expansion. */
  guard?: string;
}

export type AwardId =
  | "regularSeasonMvp"
  | "allStarClass"
  | "offensiveTeamOfSeason"
  | "defensiveTeamOfSeason"
  | "offensiveEngine"
  | "defensivePlayer"
  | "bestPlaymaker"
  | "bestSecondMan"
  | "mostImproved"
  | "clutchPlayer"
  | "underdogTeam"
  | "bestTeamCaptain"
  | "draftSteal"
  | "bestSubstitute";

export type AwardDef = ActiveAwardDef | InformationalAwardDef;

/**
 * The kind of result an active award produces. Most awards return a ranked
 * candidate list; "allStarClass" produces the league-wide JWRLCS All-Star
 * Class (up to 20 players) from one ranking, with First Team (1–5), Second
 * Team (6–10), and All-Star (11–20) tiers derived from that same ordering.
 */
export type ActiveAwardKind =
  "candidate" | "allStarClass" | "teamOffense" | "teamDefense" | "substitute";

/** Bump when any definition changes. */
export const AWARD_RACE_VERSION = "2026-11-12-v2";

/** The featured award shown as the large card at the top of the race. */
export const FEATURED_AWARD_ID: AwardId = "regularSeasonMvp";

/**
 * Maximum number of players in the JWRLCS All-Star Class — the league-wide
 * All-Star recognition drawn from one ranking. Twenty is a hard maximum,
 * including when scores are tied. First Team (1–5) and Second Team (6–10) are
 * subsets of this class; positions 11–20 are All-Stars without a team
 * designation. There is no one-player-per-league-team restriction.
 */
export const ALL_STAR_CLASS_SIZE = 20;

/** First Team All-JWRLCS tier size — positions 1–5 of the All-Star Class. */
export const ALL_STAR_FIRST_TEAM_SIZE = 5;

/** Second Team All-JWRLCS tier size — positions 6–10 of the All-Star Class. */
export const ALL_STAR_SECOND_TEAM_SIZE = 5;

/** Backwards-compatible alias for the per-tier size (5). */
export const ALL_STAR_SLOTS = ALL_STAR_FIRST_TEAM_SIZE;

/**
 * Shared display limit for ordinary ranked award races (MVP, Offensive Engine,
 * Defensive Player, Best Playmaker, Best Second Man, …). Up to this many
 * qualifying candidates are shown per card. Scores are always computed against
 * the full eligible population BEFORE this limit is applied, so changing the
 * number displayed never changes anyone's score.
 */
export const AWARD_DISPLAY_LIMIT = 5;

/* ── All-Star of the Season configuration ───────────────────────────────── */

/**
 * Minimum eligible games / series for the All-Star race (shared MVP-style
 * appearance gate — the requested changes concern selection and scoring, not
 * lowering the appearance threshold).
 */
export const ALL_STAR_MIN_GAMES = 10;
export const ALL_STAR_MIN_SERIES = 3;

/**
 * Composite component weights for the dedicated All-Star race score. They
 * sum to 100:
 *  - 40% individual statistical performance.
 *  - 30% contribution to team performance.
 *  - 20% consistency.
 *  - 10% measurable role and opponent context.
 *
 * The individual-performance component is itself divided across balanced
 * sub-metrics (goals, assists, saves, shooting, score, goal participation);
 * the sub-weights below sum to 100 and are scaled by the 40% parent weight.
 * No team wins, standings, captain designation, or MMR enter the individual
 * component. Raw team win-rate influence is capped at ALL_STAR_TEAM_WIN_CAP
 * points of the complete 100-point score.
 */
export const ALL_STAR_WEIGHTS = {
  individualPerformance: 40,
  teamPerformance: 30,
  consistency: 20,
  roleContext: 10,
} as const;

/** Sub-weights for the individual-performance component (sum to 100). */
export const ALL_STAR_INDIVIDUAL_SUBWEIGHTS = {
  individualGoals: 28,
  individualAssists: 22,
  individualSaves: 15,
  individualShooting: 12,
  individualScore: 13,
  individualGoalPart: 10,
} as const;

/**
 * The team-performance component weight for the player's own win-rate
 * contribution. The raw team win-rate influence is capped at this many points
 * of the complete 100-point All-Star score so a strong team record does not
 * automatically elevate every teammate, and an excellent player on a losing
 * team remains competitive.
 */
export const ALL_STAR_TEAM_WIN_CAP = 5;

/** Shrinkage priors for the All-Star model (player-games / shots / opportunities). */
export const ALL_STAR_PRIORS = {
  /** Per-game rate prior (player-games). */
  gamesPrior: 8,
  /** Shooting-efficiency prior (shots). */
  shotsPrior: 20,
  /** Opportunity prior for share-of-teammate-assists / goal participation. */
  opportunityPrior: 4,
  /** Prior games for the role indicator (saves volume shrinkage). */
  rolePrior: 6,
} as const;

/* ── Substitute of the Season configuration ────────────────────────────── */

/**
 * Minimum distinct completed regular-season games a player must have
 * actually participated in AS A SUBSTITUTE to qualify. Two games is
 * sufficient — including two games within the same series. Distinct game IDs
 * are counted; duplicate stat rows never inflate appearances.
 */
export const SUBSTITUTE_MIN_GAMES = 2;

/**
 * Composite component weights for the Substitute of the Season race score.
 * They sum to 100:
 *  - 60% sample-adjusted per-game individual impact (shrunk toward the
 *    league average so a brief appearance does not dominate via inflated
 *    averages).
 *  - 30% total individual production across eligible substitute appearances
 *    (rewards sustained contribution, not just one strong game).
 *  - 10% sample confidence, increasing with games played with diminishing
 *    returns (two games establishes eligibility, not full confidence).
 */
export const SUBSTITUTE_WEIGHTS = {
  perGameImpact: 60,
  totalProduction: 30,
  sampleConfidence: 10,
} as const;

/**
 * Prior games used to shrink a substitute's per-game rates toward the
 * selected season's league average. A configurable prior of six games is the
 * initial setting: adjusted_rate = (observed_total + prior_games ×
 * league_average_rate) / (observed_games + prior_games).
 */
export const SUBSTITUTE_PRIOR_GAMES = 6;

/**
 * Diminishing-return constant for sample confidence:
 * sample_confidence = 100 × substitute_games / (substitute_games + K).
 * Two games establishes eligibility; it does not imply the same statistical
 * confidence as ten games.
 */
export const SUBSTITUTE_SAMPLE_CONFIDENCE_K = 6;

/**
 * Shared broad-contribution metric set (weights sum to 100) used by the MVP
 * race and the All-Star Class race. Extracted once so the two definitions
 * cannot drift.
 */
const MVP_STYLE_METRICS: AwardMetric[] = [
  {
    key: "goalsPerGame",
    label: "Goals / Game",
    weight: 25,
    direction: "higher",
  },
  {
    key: "assistsPerGame",
    label: "Assists / Game",
    weight: 20,
    direction: "higher",
  },
  {
    key: "savesPerGame",
    label: "Saves / Game",
    weight: 15,
    direction: "higher",
  },
  {
    key: "shootingPct",
    label: "Shooting %",
    weight: 10,
    direction: "higher",
    minSamples: 20,
  },
  {
    key: "scorePerGame",
    label: "Score / Game",
    weight: 10,
    direction: "higher",
  },
  {
    key: "shareTeamGoalsAssists",
    label: "Share of Team Goals + Assists",
    weight: 10,
    direction: "higher",
  },
  {
    key: "teamWinPct",
    label: "Team Game-Win %",
    weight: 10,
    direction: "higher",
  },
];

/** Active, ranked award definitions (weights must each sum to 100). */
export const ACTIVE_AWARDS: ActiveAwardDef[] = [
  {
    id: "regularSeasonMvp",
    status: "active",
    name: "Regular Season MVP",
    description:
      "The broadest regular-season contribution profile across goals, playmaking, defense, and team results.",
    accent: "MVP",
    minGames: 10,
    minSeries: 3,
    metrics: MVP_STYLE_METRICS,
  },
  {
    id: "allStarClass",
    status: "active",
    name: "JWRLCS All-Star Class",
    description:
      "Up to twenty league-wide projected All-Stars from one ranking. Positions 1–5 are also First Team All-JWRLCS; 6–10 are also Second Team All-JWRLCS; 11–20 are All-Stars without a team designation. Provisional — the official ranking formula and participation requirement are not finalized.",
    accent: "AS",
    minGames: ALL_STAR_MIN_GAMES,
    minSeries: ALL_STAR_MIN_SERIES,
    variant: "allStarClass",
    metrics: MVP_STYLE_METRICS,
  },
  {
    id: "offensiveEngine",
    status: "active",
    name: "Offensive Engine",
    description:
      "High-volume attacking output: goals, shots, and shooting efficiency.",
    accent: "OFF",
    minGames: 10,
    minSeries: 3,
    metrics: [
      {
        key: "goalsPerGame",
        label: "Goals / Game",
        weight: 40,
        direction: "higher",
      },
      {
        key: "shotsPerGame",
        label: "Shots / Game",
        weight: 25,
        direction: "higher",
      },
      {
        key: "shootingPct",
        label: "Shooting %",
        weight: 20,
        direction: "higher",
        minSamples: 20,
      },
      {
        key: "assistsPerGame",
        label: "Assists / Game",
        weight: 15,
        direction: "higher",
      },
    ],
  },
  {
    id: "defensivePlayer",
    status: "active",
    name: "Defensive Player of the Season",
    description:
      "Saves volume and save conversion relative to opponent shots, plus team defensive results. Saves and team defensive stats are statistical indicators — they do not isolate individual defensive quality.",
    accent: "DEF",
    minGames: 10,
    minSeries: 3,
    // Fallback (no demolition component): 40/35/25. Used unless every
    // qualified candidate has verified demolition data covering ≥80% of their
    // appearances (see fullMetrics). Demolition availability never excludes
    // an otherwise qualified candidate.
    metrics: [
      {
        key: "savesPerGame",
        label: "Saves / Game",
        weight: 40,
        direction: "higher",
      },
      {
        key: "savesPer100OpponentShots",
        label: "Saves per 100 Opponent Shots",
        weight: 35,
        direction: "higher",
        minMeasuredGames: true,
      },
      {
        key: "teamGoalsConcededPerGame",
        label: "Team Goals Conceded / Game (appearances)",
        weight: 25,
        direction: "lower",
      },
    ],
    // Full weights (with the 5% demolition component): 35/35/25/5.
    fullMetrics: [
      {
        key: "savesPerGame",
        label: "Saves / Game",
        weight: 35,
        direction: "higher",
      },
      {
        key: "savesPer100OpponentShots",
        label: "Saves per 100 Opponent Shots",
        weight: 35,
        direction: "higher",
        minMeasuredGames: true,
      },
      {
        key: "teamGoalsConcededPerGame",
        label: "Team Goals Conceded / Game (appearances)",
        weight: 25,
        direction: "lower",
      },
      {
        key: "demolitionsInflictedPerGame",
        label: "Demolitions Inflicted / Game",
        weight: 5,
        direction: "higher",
      },
    ],
  },
  {
    id: "bestPlaymaker",
    status: "active",
    name: "Best Playmaker",
    description:
      "Assist creation and the percentage of team goals the player assisted, plus the team's attacking output during the player's appearances.",
    accent: "PLAY",
    minGames: 10,
    minSeries: 3,
    // Fallback (no demolition component): 50/30/20.
    metrics: [
      {
        key: "assistsPerGame",
        label: "Assists / Game",
        weight: 50,
        direction: "higher",
      },
      {
        key: "teamGoalsAssistedPct",
        label: "Team Goals Assisted %",
        weight: 30,
        direction: "higher",
        minMeasuredGames: true,
      },
      {
        key: "teamGoalsPerGame",
        label: "Team Goals / Game (appearances)",
        weight: 20,
        direction: "higher",
      },
    ],
    // Full weights (with the 5% demolition component): 45/30/20/5.
    fullMetrics: [
      {
        key: "assistsPerGame",
        label: "Assists / Game",
        weight: 45,
        direction: "higher",
      },
      {
        key: "teamGoalsAssistedPct",
        label: "Team Goals Assisted %",
        weight: 30,
        direction: "higher",
        minMeasuredGames: true,
      },
      {
        key: "teamGoalsPerGame",
        label: "Team Goals / Game (appearances)",
        weight: 20,
        direction: "higher",
      },
      {
        key: "demolitionsInflictedPerGame",
        label: "Demolitions Inflicted / Game",
        weight: 5,
        direction: "higher",
      },
    ],
  },
  {
    id: "bestSecondMan",
    status: "active",
    name: "Best Second Man",
    description:
      "MVP-caliber contribution for a player ranked below their team's highest official MMR. Any player below the highest qualifies; players tied for the highest MMR are excluded.",
    accent: "2ND",
    minGames: 10,
    minSeries: 3,
    usesMvpPopulation: true,
    restriction: {
      label: "Eligibility restricted",
      detail:
        "Candidates must be below their team's highest official MMR. Players tied for the highest official MMR on their roster are excluded. Requires a genuine season roster / MMR snapshot — statistical rank, current Rocket League rank, or guessed historical MMR are not substitutes.",
    },
    metrics: [
      {
        key: "goalsPerGame",
        label: "Goals / Game",
        weight: 25,
        direction: "higher",
      },
      {
        key: "assistsPerGame",
        label: "Assists / Game",
        weight: 20,
        direction: "higher",
      },
      {
        key: "savesPerGame",
        label: "Saves / Game",
        weight: 15,
        direction: "higher",
      },
      {
        key: "shootingPct",
        label: "Shooting %",
        weight: 10,
        direction: "higher",
        minSamples: 20,
      },
      {
        key: "scorePerGame",
        label: "Score / Game",
        weight: 10,
        direction: "higher",
      },
      {
        key: "shareTeamGoalsAssists",
        label: "Share of Team Goals + Assists",
        weight: 10,
        direction: "higher",
      },
      {
        key: "teamWinPct",
        label: "Team Game-Win %",
        weight: 10,
        direction: "higher",
      },
    ],
  },
  {
    id: "bestSubstitute",
    status: "active",
    name: "Best Substitute of the Season",
    description:
      "Substitute contributions balanced for limited appearances: sample-adjusted per-game impact, total production, and sample confidence. Two substitute games qualify.",
    accent: "6TH",
    minGames: SUBSTITUTE_MIN_GAMES,
    minSeries: 1,
    variant: "substitute",
    metrics: [
      {
        key: "scorePerGame",
        label: "Sample-adjusted Score / Game",
        weight: SUBSTITUTE_WEIGHTS.perGameImpact,
        direction: "higher",
      },
      {
        key: "scorePerGame",
        label: "Total Production (score)",
        weight: SUBSTITUTE_WEIGHTS.totalProduction,
        direction: "higher",
      },
      {
        key: "scorePerGame",
        label: "Sample Confidence",
        weight: SUBSTITUTE_WEIGHTS.sampleConfidence,
        direction: "higher",
      },
    ],
  },
];

/** Informational awards — shown as cards with the exact missing data noted. */
export const INFORMATIONAL_AWARDS: InformationalAwardDef[] = [
  {
    id: "mostImproved",
    status: "informational",
    name: "Most Improved Player",
    accent: "MIP",
    reason:
      "Administrators select a playoff team’s player and publish the reason for their choice.",
  },
  {
    id: "clutchPlayer",
    status: "informational",
    name: "Clutch Player of the Season",
    accent: "CLUTCH",
    reason:
      "Uses pressure-weighted performances in series-clinching situations.",
    guard:
      "Clutch goals are not inferred from final scores or replay duration.",
  },
  {
    id: "underdogTeam",
    status: "informational",
    name: "Underdog Team",
    accent: "DOG",
    reason:
      "Manually selected from playoff qualifiers after group play, with a published explanation.",
  },
  {
    id: "bestTeamCaptain",
    status: "informational",
    name: "Best Team Captain",
    accent: "C",
    reason: "Leadership award — administrator-selected.",
    guard: "Captains are not ranked by team wins alone.",
  },
  {
    id: "draftSteal",
    status: "informational",
    name: "Draft Steal of the Season",
    accent: "DRAFT",
    reason: "Highest regular-season MVP score among eligible drafted starters below 1600 preseason MMR.",
  },
];

/** Every award definition, active first then informational, in display order. */
export const ALL_AWARDS: AwardDef[] = [
  ...ACTIVE_AWARDS,
  ...INFORMATIONAL_AWARDS,
];

/** Look up an active award definition by id. */
export function getActiveAward(id: AwardId): ActiveAwardDef | undefined {
  return ACTIVE_AWARDS.find((a) => a.id === id);
}

/** Is an award id the featured one? */
export function isFeaturedAward(id: AwardId): boolean {
  return id === FEATURED_AWARD_ID;
}
