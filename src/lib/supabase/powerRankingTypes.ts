/**
 * Live Supabase power-ranking types.
 *
 * Models the automated `power_ranking_editions` + `power_ranking_entries`
 * tables. All fields except ids are optional/nullable because the reader maps
 * defensively. No `any` is used; untyped Supabase responses are cast to these
 * defined interfaces.
 *
 * `power_ranking_editions` uses a `status` column ("draft" | "preview" |
 * "published" | "unpublished") — there is NO `is_published` or
 * `publication_state` column on this table. The `recalculate_team_power_rankings`
 * RPC JSON response, however, may carry a `publication_state` property; that is
 * a separate response shape and is not renamed.
 *
 * `power_ranking_entries` stores the Power Score in `score`/`previous_score`,
 * statistical breakdowns inside the `metrics` jsonb, and coverage in
 * `data_coverage`. The friendly frontend model keeps the names the selectors
 * already use (`power_score`, `previous_power_score`, `stat_coverage`,
 * `component_scores`) and maps them from the real columns in the reader.
 *
 * season_team_id values resolve through season_teams → teams (never by name).
 */

export type PowerRankingEditionStatus =
  "draft" | "preview" | "published" | "unpublished";

/**
 * The ranking type distinguishes a preseason forecast (combined starter MMR)
 * from a regular-season performance ranking. This column exists on the QA
 * staging project (`power_ranking_editions.ranking_type`) but NOT yet on
 * Production. When absent, editions are treated as regular-season.
 */
export type PowerRankingType = "preseason" | "regular_season";

export type RankingTypeFilter = PowerRankingType | "all";

export interface PowerRankingEditionRaw {
  id: string;
  season_id: string | null;
  edition_number: number | null;
  title: string | null;
  status: PowerRankingEditionStatus | string | null;
  /**
   * "preseason" | "regular_season". Present on QA staging; absent on
   * Production (treated as regular_season). Selected defensively.
   */
  ranking_type: PowerRankingType | string | null;
  ranking_date: string | null;
  methodology: unknown;
  published_at: string | null;
  period_start: string | null;
  period_end: string | null;
  calculation_version: string | null;
  generated_automatically: boolean | null;
  source_match_count: number | null;
  source_game_count: number | null;
  calculation_details: unknown;
  created_at: string | null;
  updated_at: string | null;
  /** Not present in the live table; retained for admin display (renders "—"). */
  next_run_at: string | null;
  /** Not present in the live table; retained for admin display (renders "—"). */
  cron_schedule: string | null;
  /** Not present in the live table; retained for compatibility. */
  formula: unknown;
}

export interface PowerRankingEntryRaw {
  preseasonStarters?: {playerId:string;mmr:number}[];
  id: string;
  edition_id: string | null;
  season_team_id: string | null;
  rank: number | null;
  previous_rank: number | null;
  /** Friendly alias mapped from the real `score` column. */
  power_score: number | null;
  /** Friendly alias mapped from the real `previous_score` column. */
  previous_power_score: number | null;
  series_played: number | null;
  series_wins: number | null;
  series_losses: number | null;
  series_win_pct: number | null;
  games_played: number | null;
  games_wins: number | null;
  games_losses: number | null;
  game_win_pct: number | null;
  goals_for: number | null;
  goals_against: number | null;
  goal_differential: number | null;
  goals_per_game: number | null;
  goals_against_per_game: number | null;
  goal_differential_per_game: number | null;
  team_score_per_game: number | null;
  assists_per_game: number | null;
  saves_per_game: number | null;
  shots_per_game: number | null;
  shooting_percentage: number | null;
  strength_of_schedule: number | null;
  /** Friendly alias mapped from the real `data_coverage` column. */
  stat_coverage: number | null;
  /** Parsed from the real `metrics` jsonb (component_scores sub-key if present). */
  component_scores: unknown;
  rationale: string | null;
}

export interface PowerRankingEditionWithEntries extends PowerRankingEditionRaw {
  entries: PowerRankingEntryRaw[];
}

export interface PowerRankingResult {
  editions: PowerRankingEditionWithEntries[];
  error: string | null;
}

/**
 * Defensive fallback methodology matching `team-stat-v1`. Used when the
 * edition does not carry methodology/formula metadata. Weights sum to 100%.
 */
export interface MethodologyWeight {
  key: string;
  label: string;
  weight: number;
}

export const TEAM_STAT_V1_METHODOLOGY: MethodologyWeight[] = [
  { key: "series_win_pct", label: "Series Win Percentage", weight: 30 },
  { key: "game_win_pct", label: "Game Win Percentage", weight: 15 },
  { key: "strength_of_schedule", label: "Strength of Schedule", weight: 10 },
  {
    key: "goal_differential_per_game",
    label: "Goal Differential per Game",
    weight: 15,
  },
  { key: "team_score_per_game", label: "Team Score per Game", weight: 10 },
  { key: "goals_per_game", label: "Goals per Game", weight: 7.5 },
  { key: "assists_per_game", label: "Assists per Game", weight: 5 },
  { key: "saves_per_game", label: "Saves per Game", weight: 5 },
  { key: "shooting_percentage", label: "Shooting Percentage", weight: 2.5 },
];

export const DEFAULT_CALCULATION_VERSION = "team-stat-v1";
