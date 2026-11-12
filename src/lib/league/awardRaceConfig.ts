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
  | "teamGoalsPerGame";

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
   * "allStar" selects the top N per group; "honorTeam" selects league-wide
   * First/Second Team All-Star honors with a one-player-per-team cap;
   * "teamOffense"/"teamDefense" rank teams by the shared offensive/defensive
   * rating model.
   */
  variant?: ActiveAwardKind;
  /**
   * For honor-team All-Star awards: which honor team this panel selects
   * ("first" | "second"). First Team has stronger visual emphasis.
   */
  honorTeam?: "first" | "second";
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
  | "allStarFirstTeam"
  | "allStarSecondTeam"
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
  | "fortitude"
  | "bestSubstitute";

export type AwardDef = ActiveAwardDef | InformationalAwardDef;

/**
 * The kind of result an active award produces. Most awards return a ranked
 * candidate list; All-Star and team-award variants expose typed facets
 * (offensive/defensive) that the UI renders into panels. "honorTeam" selects
 * league-wide First/Second Team All-Star honors with a one-player-per-team cap.
 */
export type ActiveAwardKind =
  | "candidate"
  | "allStar"
  | "honorTeam"
  | "teamOffense"
  | "teamDefense"
  | "substitute";

/** Bump when any definition changes. */
export const AWARD_RACE_VERSION = "2026-11-12-v1";

/** The featured award shown as the large card at the top of the race. */
export const FEATURED_AWARD_ID: AwardId = "regularSeasonMvp";

/**
 * Number of selections per All-Star honor team. First Team All-Star and
 * Second Team All-Star each select up to this many eligible players
 * league-wide. Five is a hard maximum per honor team, including when scores
 * are tied.
 */
export const ALL_STAR_SLOTS = 5;

/**
 * Maximum number of distinct league teams that may be represented on one
 * honor team. At most one player from each league team may appear on a given
 * honor team; a league team may have one player on First Team and a different
 * player on Second Team.
 */
export const ALL_STAR_MAX_TEAMS_PER_HONOR = 5;

/** All-Star Starter slots (positions 1–3 within a group). */
export const ALL_STAR_STARTER_SLOTS = 3;

/** All-Star Reserve slots (positions 4–5 within a group). */
export const ALL_STAR_RESERVE_SLOTS = 2;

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
    id: "allStarFirstTeam",
    status: "active",
    name: "First Team All-star",
    description:
      "Up to five league-wide season honors by the dedicated All-star race score. Maximum one player per league team. Live projections from published regular-season results.",
    accent: "1ST",
    minGames: ALL_STAR_MIN_GAMES,
    minSeries: ALL_STAR_MIN_SERIES,
    variant: "honorTeam",
    honorTeam: "first",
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
    id: "allStarSecondTeam",
    status: "active",
    name: "Second Team All-star",
    description:
      "Up to five additional league-wide season honors by the dedicated All-star race score. Maximum one player per league team; a player cannot be selected to both teams. Live projections from published regular-season results.",
    accent: "2ND",
    minGames: ALL_STAR_MIN_GAMES,
    minSeries: ALL_STAR_MIN_SERIES,
    variant: "honorTeam",
    honorTeam: "second",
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
      "Saves volume plus team defensive results. Saves and team defensive stats are statistical indicators — they do not isolate individual defensive quality.",
    accent: "DEF",
    minGames: 10,
    minSeries: 3,
    metrics: [
      {
        key: "savesPerGame",
        label: "Saves / Game",
        weight: 60,
        direction: "higher",
      },
      {
        key: "teamGoalsConcededPerGame",
        label: "Team Goals Conceded / Game",
        weight: 25,
        direction: "lower",
      },
      {
        key: "shareTeamSaves",
        label: "Share of Team Saves",
        weight: 15,
        direction: "higher",
      },
    ],
  },
  {
    id: "bestPlaymaker",
    status: "active",
    name: "Best Playmaker",
    description:
      "Assist creation and the share of the team's assists the player drives.",
    accent: "PLAY",
    minGames: 10,
    minSeries: 3,
    metrics: [
      {
        key: "assistsPerGame",
        label: "Assists / Game",
        weight: 55,
        direction: "higher",
      },
      {
        key: "shareTeamAssists",
        label: "Share of Team Assists",
        weight: 25,
        direction: "higher",
      },
      {
        key: "teamGoalsPerGame",
        label: "Team Goals / Game (appearances)",
        weight: 20,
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
      "Requires a defined comparison baseline and sufficient comparable games.",
  },
  {
    id: "clutchPlayer",
    status: "informational",
    name: "Clutch Player of the Season",
    accent: "CLUTCH",
    reason:
      "Requires verified clutch-event data. Overtime and decisive-goal attribution are not yet available for this race.",
    guard:
      "Clutch goals are not inferred from final scores or replay duration.",
  },
  {
    id: "underdogTeam",
    status: "informational",
    name: "Underdog Team",
    accent: "DOG",
    reason:
      "Requires preserved preseason expectations and a defined results-comparison model.",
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
    id: "fortitude",
    status: "informational",
    name: "Fortitude Award",
    accent: "FORT",
    reason: "Award criteria pending.",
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
