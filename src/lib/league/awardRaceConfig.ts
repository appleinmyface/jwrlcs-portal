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
   * "allStar" selects the top N per group; "teamOffense"/"teamDefense" rank
   * teams by the shared offensive/defensive rating model.
   */
  variant?: ActiveAwardKind;
  /**
   * For All-Star awards: the group code this panel selects from ("A" | "B").
   */
  groupCode?: "A" | "B";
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
  | "allStarGroupA"
  | "allStarGroupB"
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
 * candidate list; All-Star and team-award variants expose typed facets (group,
 * offensive/defensive) that the UI renders into panels.
 */
export type ActiveAwardKind =
  "candidate" | "allStar" | "teamOffense" | "teamDefense";

/** Bump when any definition changes. */
export const AWARD_RACE_VERSION = "2026-11-07-v1";

/** The featured award shown as the large card at the top of the race. */
export const FEATURED_AWARD_ID: AwardId = "regularSeasonMvp";

/**
 * Number of players selected per All-Star group panel (the projected All-Star
 * game roster). Each group selects the top five eligible players by their
 * All-Star race score.
 */
export const ALL_STAR_SLOTS = 5;

/**
 * Shared display limit for ordinary ranked award races (MVP, Offensive Engine,
 * Defensive Player, Best Playmaker, Best Second Man, …). Up to this many
 * qualifying candidates are shown per card. Scores are always computed against
 * the full eligible population BEFORE this limit is applied, so changing the
 * number displayed never changes anyone's score. Ordinary award races may
 * include multiple players from the same league team; only All-Star selection
 * enforces one-per-team representation.
 */
export const AWARD_DISPLAY_LIMIT = 5;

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
    id: "allStarGroupA",
    status: "active",
    name: "Group A All-Stars",
    description:
      "The top five eligible Group A players by All-Star race score — the projected All-Star game roster. Live projections from published regular-season results.",
    accent: "AS",
    minGames: 10,
    minSeries: 3,
    usesMvpPopulation: true,
    variant: "allStar",
    groupCode: "A",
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
    id: "allStarGroupB",
    status: "active",
    name: "Group B All-Stars",
    description:
      "The top five eligible Group B players by All-Star race score — the projected All-Star game roster. Live projections from published regular-season results.",
    accent: "AS",
    minGames: 10,
    minSeries: 3,
    usesMvpPopulation: true,
    variant: "allStar",
    groupCode: "B",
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
  {
    id: "bestSubstitute",
    status: "informational",
    name: "Best Substitute of the Season",
    accent: "6TH",
    reason:
      "Requires verified substitute status at the time of each appearance.",
    guard: "Historical substitute status is not inferred from today's roster.",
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
