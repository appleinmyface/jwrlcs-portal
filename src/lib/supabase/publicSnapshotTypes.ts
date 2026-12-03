/**
 * Normalized public league snapshot types (UUID-keyed).
 *
 * These types model the live published Supabase data the public portal reads.
 * All relationships are by stable UUID — never by display name, gamer tag,
 * Discord username, team name, or abbreviation. Private columns (platform_user_id,
 * replay fingerprints, audit data, parser payloads) are intentionally absent.
 *
 * The snapshot is loaded by ./publicSnapshot and consumed by the pure selectors
 * in ../league/publicStats. Nothing here makes network requests.
 */

export interface PubSeason {
  award_settings?: { scheduled_series?: number; improvement_period?: "previous_season" } | null;
  award_winners?: Record<string, string> | null;
  roster_lock_at?: string | null;
  id: string;
  name: string;
  season_number: number | null;
  status: string | null;
}

export interface PubTeam {
  id: string;
  name: string;
  slug: string | null;
  abbreviation: string;
  logo_url: string | null;
  primary_color: string | null;
  secondary_color: string | null;
}

export interface PubSeasonTeam {
  id: string;
  season_id: string;
  team_id: string;
  group_code: string | null;
  group_seed: number | null;
  playoff_seed: number | null;
}

export interface PubPlayer {
  updated_at?: string | null;
  id: string;
  display_name: string;
  slug: string | null;
  discord_username: string | null;
  official_jwrl_rating: number | null;
  country_code: string | null;
}

/** Public-facing game account. platform_user_id is deliberately excluded. */
export interface PubAccount {
  id: string;
  player_id: string;
  platform: string;
  current_username: string;
  tracker_url: string | null;
  is_primary: boolean;
  verified_at: string | null;
}

export interface PubMembership {
  updated_at?: string | null;
  id: string;
  season_id: string;
  season_team_id: string;
  player_id: string;
  membership_role: string | null;
  membership_status: string | null;
  is_captain: boolean;
  joined_at: string | null;
  ended_at: string | null;
}

export interface PubMatch {
  id: string;
  season_id: string;
  match_code: string;
  phase: string;
  group_code: string | null;
  round_number: number | null;
  round_name: string | null;
  bracket_side: string | null;
  bracket_position: number | null;
  home_season_team_id: string | null;
  away_season_team_id: string | null;
  home_source_match_id: string | null;
  away_source_match_id: string | null;
  home_source_outcome: string | null;
  away_source_outcome: string | null;
  is_bracket_reset: boolean;
  best_of: number;
  scheduled_at: string | null;
  status: string;
  home_series_wins: number | null;
  away_series_wins: number | null;
  winner_season_team_id: string | null;
  completed_at: string | null;
  publication_state: string;
  notes: string | null;
}

export interface PubGame {
  id: string;
  match_id: string;
  game_number: number;
  blue_season_team_id: string | null;
  orange_season_team_id: string | null;
  blue_score: number | null;
  orange_score: number | null;
  winner_season_team_id: string | null;
  status: string;
  played_at: string | null;
  duration_seconds: number | null;
  overtime_seconds: number | null;
  publication_state: string;
  /**
   * How this game's result was recorded (migration
   * 20261021173607_mixed_series_and_demolition_corrections). "replay" =
   * parsed replay, "manual" = administrator-entered from a scoreboard, "import"
   * = legacy import, "corrected" = admin-corrected. Absent (undefined) for
   * pre-migration rows — rendered as "Recorded — legacy source unspecified".
   */
  result_source?: string | null;
}

export interface PubStat {
  id: string;
  game_id: string;
  player_id: string;
  season_team_id: string | null;
  score: number;
  goals: number;
  assists: number;
  saves: number;
  shots: number;
  is_mvp: boolean;
  /**
   * Verified demolitions inflicted (0.3.0 / migration 004). `null` =
   * unavailable/unsupported/unknown/absent (never defaulted to 0); `0` = a
   * verified real zero. Absent (undefined) before migration 004 is applied or
   * when the column is not yet selected — selectors treat undefined as null.
   */
  demolitions_inflicted?: number | null;
  /** Verified demolitions taken (0.3.0 / migration 004). Same semantics. */
  demolitions_taken?: number | null;
  /**
   * Per-field provenance (migration
   * 20261021173607_mixed_series_and_demolition_corrections). "parser_verified",
   * "manual", "admin_corrected", "unknown", or null. Used to show small source
   * labels; never administrator identities, reasons, or raw parser data.
   */
  demolitions_inflicted_source?: string | null;
  demolitions_taken_source?: string | null;
}

export interface PubTransaction {
  id: string;
  roster_membership_id?: string | null;
  season_id: string;
  /** Live column is effective_at (not effective_date). */
  effective_at: string | null;
  transaction_type: string | null;
  player_id: string | null;
  /**
   * Live columns are from_season_team_id / to_season_team_id — these contain
   * season_teams.id values (NOT global teams.id). Resolve through
   * season_teams → teams. A signing has from_season_team_id = null.
   */
  from_season_team_id: string | null;
  to_season_team_id: string | null;
  /** Live column is publication_state (not status). */
  publication_state: string | null;
  published_at: string | null;
  /** Live column is summary (not public_description). */
  summary: string | null;
  /** Live jsonb column — may contain destination_role etc. */
  details: unknown;
  /** Batch id grouping related movements (e.g. one multi-player trade). */
  transaction_batch_id: string | null;
}

/** The complete normalized public snapshot for one selected season. */
export interface PublicSnapshot {
  seasons: PubSeason[];
  selectedSeasonId: string | null;
  teams: PubTeam[];
  seasonTeams: PubSeasonTeam[];
  players: PubPlayer[];
  accounts: PubAccount[];
  memberships: PubMembership[];
  matches: PubMatch[];
  games: PubGame[];
  stats: PubStat[];
  transactions: PubTransaction[];
}

/** Per-table load status so pages can distinguish failure from empty. */
export interface PublicSnapshotResult {
  snapshot: PublicSnapshot | null;
  error: string | null;
  /** True when Supabase is not configured (CSV fallback path). */
  usingCsv: boolean;
}

/** Indexes built from a snapshot for O(1) UUID lookups. */
export interface SnapshotIndexes {
  seasonsById: Map<string, PubSeason>;
  teamsById: Map<string, PubTeam>;
  seasonTeamsById: Map<string, PubSeasonTeam>;
  playersById: Map<string, PubPlayer>;
  accountsByPlayerId: Map<string, PubAccount[]>;
  membershipsByPlayerId: Map<string, PubMembership[]>;
  membershipsBySeasonTeamId: Map<string, PubMembership[]>;
  matchesById: Map<string, PubMatch>;
  matchesBySeasonTeamId: Map<string, PubMatch[]>;
  gamesById: Map<string, PubGame>;
  gamesByMatchId: Map<string, PubGame[]>;
  statisticsByGameId: Map<string, PubStat[]>;
  statisticsByPlayerId: Map<string, PubStat[]>;
  statisticsBySeasonTeamId: Map<string, PubStat[]>;
}

export function buildIndexes(snap: PublicSnapshot): SnapshotIndexes {
  const seasonsById = new Map(snap.seasons.map((s) => [s.id, s]));
  const teamsById = new Map(snap.teams.map((t) => [t.id, t]));
  const seasonTeamsById = new Map(snap.seasonTeams.map((s) => [s.id, s]));
  const playersById = new Map(snap.players.map((p) => [p.id, p]));

  const accountsByPlayerId = new Map<string, PubAccount[]>();
  for (const a of snap.accounts) {
    const list = accountsByPlayerId.get(a.player_id) ?? [];
    list.push(a);
    accountsByPlayerId.set(a.player_id, list);
  }

  const membershipsByPlayerId = new Map<string, PubMembership[]>();
  const membershipsBySeasonTeamId = new Map<string, PubMembership[]>();
  for (const m of snap.memberships) {
    const byP = membershipsByPlayerId.get(m.player_id) ?? [];
    byP.push(m);
    membershipsByPlayerId.set(m.player_id, byP);
    const byT = membershipsBySeasonTeamId.get(m.season_team_id) ?? [];
    byT.push(m);
    membershipsBySeasonTeamId.set(m.season_team_id, byT);
  }

  const matchesById = new Map(snap.matches.map((m) => [m.id, m]));
  const matchesBySeasonTeamId = new Map<string, PubMatch[]>();
  for (const m of snap.matches) {
    if (m.home_season_team_id) {
      const l = matchesBySeasonTeamId.get(m.home_season_team_id) ?? [];
      l.push(m);
      matchesBySeasonTeamId.set(m.home_season_team_id, l);
    }
    if (m.away_season_team_id) {
      const l = matchesBySeasonTeamId.get(m.away_season_team_id) ?? [];
      l.push(m);
      matchesBySeasonTeamId.set(m.away_season_team_id, l);
    }
  }

  const gamesById = new Map(snap.games.map((g) => [g.id, g]));
  const gamesByMatchId = new Map<string, PubGame[]>();
  for (const g of snap.games) {
    const l = gamesByMatchId.get(g.match_id) ?? [];
    l.push(g);
    gamesByMatchId.set(g.match_id, l);
  }

  const statisticsByGameId = new Map<string, PubStat[]>();
  const statisticsByPlayerId = new Map<string, PubStat[]>();
  const statisticsBySeasonTeamId = new Map<string, PubStat[]>();
  for (const s of snap.stats) {
    const byG = statisticsByGameId.get(s.game_id) ?? [];
    byG.push(s);
    statisticsByGameId.set(s.game_id, byG);
    const byP = statisticsByPlayerId.get(s.player_id) ?? [];
    byP.push(s);
    statisticsByPlayerId.set(s.player_id, byP);
    if (s.season_team_id) {
      const byT = statisticsBySeasonTeamId.get(s.season_team_id) ?? [];
      byT.push(s);
      statisticsBySeasonTeamId.set(s.season_team_id, byT);
    }
  }

  return {
    seasonsById,
    teamsById,
    seasonTeamsById,
    playersById,
    accountsByPlayerId,
    membershipsByPlayerId,
    membershipsBySeasonTeamId,
    matchesById,
    matchesBySeasonTeamId,
    gamesById,
    gamesByMatchId,
    statisticsByGameId,
    statisticsByPlayerId,
    statisticsBySeasonTeamId,
  };
}
