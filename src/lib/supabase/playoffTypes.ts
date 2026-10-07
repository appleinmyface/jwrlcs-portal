/**
 * Playoff types — exact contracts for the deployed Supabase backend.
 *
 * These mirror the live `get_group_standings` and `generate_playoff_bracket`
 * RPC responses. The frontend never writes playoff matches directly; the only
 * generation operation is a single `generate_playoff_bracket` RPC call using
 * the authenticated administrator session. No service-role key is used.
 *
 * The bracket is an eight-team DOUBLE-ELIMINATION format. Official playoff
 * nodes are identified by bracket_side + round_number + bracket_position
 * (never by round_number + bracket_position alone, because upper and lower
 * bracket rounds can share the same round_number and bracket_position).
 */

/** One team's group-stage standing row from get_group_standings. */
export interface GroupStanding {
  season_team_id: string;
  season_id: string;
  group_code: "A" | "B";
  group_rank: number;
  qualified_for_playoffs: boolean;
  series_played: number;
  series_wins: number;
  series_losses: number;
  series_win_percentage: number;
  games_played: number;
  game_wins: number;
  game_losses: number;
  game_differential: number;
  game_win_percentage: number;
  goals_for: number;
  goals_against: number;
  goal_differential: number;
}

/** Full get_group_standings response. Empty groups are valid (not errors). */
export interface GroupStandingsResponse {
  season_id: string;
  source_match_count: number;
  ranking_order: string[];
  group_a: GroupStanding[];
  group_b: GroupStanding[];
}

/** A qualified team with its global playoff seed. */
export interface QualifiedPlayoffTeam {
  season_team_id: string;
  group_code: "A" | "B";
  group_rank: number;
  playoff_seed: number;
}

/** One generated upper-quarterfinal match. */
export interface GeneratedUpperQuarterfinal {
  match_id: string;
  match_code: string;
  bracket_side: "upper";
  bracket_position: number;
  home_season_team_id: string;
  away_season_team_id: string;
  best_of: number;
}

/**
 * Full generate_playoff_bracket response (double-elimination).
 * The backend guarantees 14 matches, with a maximum 15th bracket-reset match.
 */
export interface GeneratePlayoffBracketResult {
  season_id: string;
  bracket_format: "double_elimination";
  bracket_generated: true;
  qualified_teams: QualifiedPlayoffTeam[];
  upper_quarterfinals: GeneratedUpperQuarterfinal[];
  guaranteed_match_count: 14;
  maximum_match_count: 15;
  reset_enabled: true;
  source_match_count: number;
  created_at: string;
}

/** Which side of the double-elimination bracket a match belongs to. */
export type BracketSide = "upper" | "lower" | "grand_final";

/** Whether a source slot feeds the winner or the loser of its source match. */
export type SourceOutcome = "winner" | "loser";

/** A published playoff match row (subset of public.matches columns). */
export interface PlayoffMatchRow {
  id: string;
  season_id: string;
  match_code: string;
  phase: string;
  round_number: number | null;
  round_name: string | null;
  bracket_side: BracketSide | null;
  bracket_position: number | null;
  home_season_team_id: string | null;
  away_season_team_id: string | null;
  home_source_match_id: string | null;
  away_source_match_id: string | null;
  home_source_outcome: SourceOutcome | null;
  away_source_outcome: SourceOutcome | null;
  is_bracket_reset: boolean;
  best_of: number;
  scheduled_at: string | null;
  completed_at: string | null;
  status: string;
  home_series_wins: number | null;
  away_series_wins: number | null;
  winner_season_team_id: string | null;
  publication_state: string;
  published_at: string | null;
}

/** Explicit columns selected from public.matches for playoff queries. */
export const PLAYOFF_MATCH_COLUMNS = [
  "id",
  "season_id",
  "match_code",
  "phase",
  "round_number",
  "round_name",
  "bracket_side",
  "bracket_position",
  "home_season_team_id",
  "away_season_team_id",
  "home_source_match_id",
  "away_source_match_id",
  "home_source_outcome",
  "away_source_outcome",
  "is_bracket_reset",
  "best_of",
  "scheduled_at",
  "completed_at",
  "status",
  "home_series_wins",
  "away_series_wins",
  "winner_season_team_id",
  "publication_state",
  "published_at",
].join(", ");

/**
 * Stable key identifying an official playoff node by bracket_side +
 * round_number + bracket_position. Upper Round 1 Position 1 and Lower Round 1
 * Position 1 are different matches.
 */
export function playoffNodeKey(
  bracketSide: BracketSide,
  roundNumber: number,
  bracketPosition: number,
): string {
  return `${bracketSide}:${roundNumber}:${bracketPosition}`;
}

/** Bracket round identifiers. */
export type BracketRound =
  | "upper_quarterfinal"
  | "upper_semifinal"
  | "upper_final"
  | "lower_round1"
  | "lower_round2"
  | "lower_semifinal"
  | "lower_final"
  | "grand_final";

/**
 * A bracket participant. Future rounds are represented explicitly — a known
 * upper-quarterfinal team is never promoted into a later round. Only an
 * official downstream match row may populate a later round with an actual
 * team. Source participants carry the source node code and whether the slot
 * receives the winner or loser of that source.
 */
export type BracketParticipant =
  | { kind: "team"; seasonTeamId: string; seedLabel?: string }
  | {
      kind: "source";
      sourceCode: string;
      outcome: SourceOutcome;
      label: string;
    }
  | { kind: "tbd"; label: "TBD" };

/** A resolved bracket slot — either an official match or a projected/TBD placeholder. */
export interface BracketSlot {
  /** Stable slot key, e.g. "upper:1:1". */
  key: string;
  /** Short display code, e.g. "UB-QF1", "LB-R2M1", "GF1". */
  code: string;
  /** Friendly round label, e.g. "Upper Quarterfinal". */
  roundName: string;
  /** Bracket round identifier. */
  round: BracketRound;
  /** Bracket side. */
  side: BracketSide;
  /** Round number (1-based within the side). */
  roundNumber: number;
  /** Position within the round (1-based). */
  bracketPosition: number;
  /** Official match row when one exists, else null (projected/TBD). */
  match: PlayoffMatchRow | null;
  /** Home side participant. */
  home: BracketParticipant;
  /** Away side participant. */
  away: BracketParticipant;
  /** Seed label for the home side, e.g. "A1", when known (quarterfinals). */
  homeSeedLabel: string | null;
  awaySeedLabel: string | null;
  /** True only for the conditional bracket-reset Grand Final 2. */
  isConditionalReset: boolean;
}

/** The complete resolved double-elimination bracket (15 nodes). */
export interface ResolvedBracket {
  /** True when at least one official published playoff match exists. */
  isOfficial: boolean;
  upper: {
    qf1: BracketSlot;
    qf2: BracketSlot;
    qf3: BracketSlot;
    qf4: BracketSlot;
    sf1: BracketSlot;
    sf2: BracketSlot;
    final: BracketSlot;
  };
  lower: {
    r1m1: BracketSlot;
    r1m2: BracketSlot;
    r2m1: BracketSlot;
    r2m2: BracketSlot;
    sf: BracketSlot;
    final: BracketSlot;
  };
  grandFinal: {
    gf1: BracketSlot;
    gf2: BracketSlot;
  };
  /** Resolved champion season-team id, or null if not yet decided. */
  championSeasonTeamId: string | null;
  /**
   * True when the lower-bracket entrant won Grand Final 1, requiring a
   * bracket reset (Grand Final 2) to decide the champion.
   */
  resetRequired: boolean;
}

/** Global playoff seed → seed label. */
export const SEED_LABELS: Record<number, string> = {
  1: "A1",
  2: "B1",
  3: "A2",
  4: "B2",
  5: "A3",
  6: "B3",
  7: "A4",
  8: "B4",
};

/** Map a group code + group rank to the global playoff seed. */
export function seedForGroupRank(
  group: "A" | "B",
  rank: number,
): number | null {
  // A1=1, B1=2, A2=3, B2=4, A3=5, B3=6, A4=7, B4=8
  const map: Record<string, number> = {
    "A-1": 1,
    "B-1": 2,
    "A-2": 3,
    "B-2": 4,
    "A-3": 5,
    "B-3": 6,
    "A-4": 7,
    "B-4": 8,
  };
  return map[`${group}-${rank}`] ?? null;
}
