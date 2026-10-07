/**
 * Type definitions for the JWRLCS statistics system.
 *
 * Two raw CSV sources feed every calculation:
 *   - games.csv            → GameRecord (one individual Rocket League game)
 *   - player_game_stats.csv → PlayerGameStat (one player's stats in one game)
 *
 * All totals, averages, leaderboards, team totals and series summaries are
 * derived from these raw records at runtime — never hard-coded.
 *
 * Stable IDs:
 *   - player_id  → the player's discord_tag (the stable identifier in players.csv)
 *   - team_id    → T01..T10 (from teams.csv)
 *   - match_id   → from schedule.csv
 */

/** One individual Rocket League game within a match/series. */
export interface GameRecord {
  season_id: string;
  match_id: string;
  game_number: number;
  played_at: string; // ISO date or human-readable date
  round_number: number | null;
  stage: string; // "Regular Season" | "Playoffs" | ""
  group_name: string; // "A" | "B" | ""
  team_a_id: string;
  team_b_id: string;
  team_a_score: number;
  team_b_score: number;
  overtime: boolean;
  map: string;
  status: string; // "Completed" | "Scheduled" | ...
}

/** One player's statistics from one individual game. */
export interface PlayerGameStat {
  season_id: string;
  match_id: string;
  game_number: number;
  team_id: string;
  player_id: string; // discord_tag
  score: number;
  goals: number;
  assists: number;
  saves: number;
  shots: number;
}

/** Aggregated player totals across all qualifying games. */
export interface PlayerStatTotals {
  player_id: string;
  gamer_tag: string;
  team_id: string; // most-recent / applicable team
  team_name: string;
  team_abbreviation: string;
  games_played: number;
  score: number;
  goals: number;
  assists: number;
  saves: number;
  shots: number;
  // per-game
  points_per_game: number;
  goals_per_game: number;
  assists_per_game: number;
  saves_per_game: number;
  shots_per_game: number;
  shooting_percentage: number | null; // null → "—" when shots === 0
}

/** Aggregated team totals, summed from player-game records + game results. */
export interface TeamStatTotals {
  team_id: string;
  team_name: string;
  team_abbreviation: string;
  games_played: number;
  game_wins: number;
  game_losses: number;
  score: number;
  goals: number;
  goals_against: number;
  goal_differential: number;
  assists: number;
  saves: number;
  shots: number;
  // per-game
  points_per_game: number;
  goals_per_game: number;
  assists_per_game: number;
  saves_per_game: number;
  shots_per_game: number;
  shooting_percentage: number | null;
}

/** A single game's scoreboard for one team, used on the match-details page. */
export interface GameScoreboardRow {
  player_id: string;
  gamer_tag: string;
  score: number;
  goals: number;
  assists: number;
  saves: number;
  shots: number;
}

/** A fully resolved individual game for the match-details page. */
export interface ResolvedGame {
  game_number: number;
  team_a_id: string;
  team_b_id: string;
  team_a_name: string;
  team_b_name: string;
  team_a_score: number;
  team_b_score: number;
  winner_id: string | null; // null if tie (shouldn't happen in RL)
  overtime: boolean;
  map: string;
  status: string;
  team_a_board: GameScoreboardRow[];
  team_b_board: GameScoreboardRow[];
  team_a_totals: GameScoreboardRow;
  team_b_totals: GameScoreboardRow;
  has_stats: boolean;
}

/** Series summary aggregating all games in a match. */
export interface SeriesSummary {
  match_id: string;
  team_a_id: string;
  team_b_id: string;
  team_a_name: string;
  team_b_name: string;
  team_a_series_score: number; // games won
  team_b_series_score: number;
  team_a_totals: GameScoreboardRow;
  team_b_totals: GameScoreboardRow;
  games_played: number;
}

export type StatCategory =
  | "score"
  | "points_per_game"
  | "goals"
  | "goals_per_game"
  | "assists"
  | "assists_per_game"
  | "saves"
  | "saves_per_game"
  | "shots"
  | "shots_per_game"
  | "shooting_percentage";

export interface LeaderboardCategory {
  key: StatCategory;
  label: string;
  per_game: boolean;
  is_percentage: boolean;
}

/** Validation issue for a single row. */
export interface ValidationIssue {
  severity: "error" | "warning";
  source: "games" | "player_game_stats";
  match_id: string;
  game_number: number | null;
  player_id?: string;
  message: string;
}

/** Result of validating + loading the raw stats data. */
export interface ValidationReport {
  issues: ValidationIssue[];
  error_count: number;
  warning_count: number;
  valid_games: number;
  valid_stat_rows: number;
  last_updated: string | null; // most recent played_at among completed games
}
