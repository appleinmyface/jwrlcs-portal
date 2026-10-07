/**
 * CSV + Supabase mappers for the public data-access layer.
 *
 * CSV rows use the legacy CSV column names (first_name, discord_tag, …).
 * Supabase rows use the real production column names (display_name,
 * official_jwrl_rating, …). Gamer tag / platform / tracker come from the
 * active primary player_game_account, injected by the caller.
 */
import type {
  Player,
  Team,
  Match,
  Standing,
  PlayoffMatch,
  Announcement,
  Transaction,
  PowerRankingEdition,
} from "../types";

type Row = Record<string, unknown>;

/* ── Supabase row interfaces (real production columns) ── */

export interface SupabasePlayerRow {
  id: string;
  display_name: string;
  slug: string | null;
  discord_username: string | null;
  official_jwrl_rating: number | null;
  country_code: string | null;
  is_active: boolean;
  publication_state: string | null;
  published_at: string | null;
}

export interface SupabaseGameAccountRow {
  id: string;
  player_id: string;
  platform: string;
  platform_user_id: string;
  current_username: string;
  tracker_url: string | null;
  is_primary: boolean;
  is_active: boolean;
  is_public: boolean;
  verified_at: string | null;
}

export interface SupabaseTeamRow {
  id: string;
  name: string;
  slug: string | null;
  abbreviation: string | null;
  logo_url: string | null;
  primary_color: string | null;
  secondary_color: string | null;
  is_active: boolean;
  publication_state: string | null;
  published_at: string | null;
}

export interface SupabaseSeasonTeamRow {
  id: string;
  season_id: string;
  team_id: string;
  group_code: string | null;
  group_seed: number | null;
  playoff_seed: number | null;
  publication_state: string | null;
  published_at: string | null;
}

export interface SupabaseRosterMembershipRow {
  id: string;
  season_id: string;
  season_team_id: string;
  player_id: string;
  membership_role: string | null;
  membership_status: string | null;
  is_captain: boolean;
  joined_at: string | null;
  ended_at: string | null;
  publication_state: string | null;
  published_at: string | null;
}

/* ── CSV mappers (legacy column names) ── */

export function mapCsvPlayer(r: Row): Player {
  return {
    first_name: String(r.first_name ?? ""),
    discord_tag: String(r.discord_tag ?? ""),
    gamer_tag: String(r.gamer_tag ?? ""),
    platform: r.platform ? String(r.platform) : "",
    mmr: typeof r.mmr === "number" ? r.mmr : null,
    availability: r.availability ? String(r.availability) : "",
    tracker_url: r.tracker_url ? String(r.tracker_url) : "",
  };
}

export function mapCsvTeam(r: Row): Team {
  return {
    season: String(r.season_name ?? r.season ?? "Season 8"),
    team_id: String(r.id ?? r.slug ?? r.team_id ?? ""),
    team_name: String(r.name ?? r.team_name ?? ""),
    abbreviation: String(r.abbreviation ?? ""),
    logo_url: r.logo_url ? String(r.logo_url) : "",
    primary_color: r.primary_color ? String(r.primary_color) : "#365B9C",
    captain_tag: String(r.captain_tag ?? ""),
    is_open_slot: Boolean(r.is_open_slot ?? false),
  };
}

/* ── Supabase mappers (production column names) ── */

/**
 * Pick the best public game account for a player.
 * Priority: active primary verified → active primary → active verified → any active.
 */
export function pickAccount(
  accounts: SupabaseGameAccountRow[],
): SupabaseGameAccountRow | undefined {
  if (accounts.length === 0) return undefined;
  const active = accounts.filter((a) => a.is_active);
  const pool = active.length ? active : accounts;
  return (
    pool.find((a) => a.is_primary && a.verified_at) ??
    pool.find((a) => a.is_primary) ??
    pool.find((a) => a.verified_at) ??
    pool[0]
  );
}

/**
 * Map a Supabase player + its chosen game account into the public Player type.
 * display_name always becomes the visible name; optional missing fields
 * become "" (rendered as "—" by the UI). Never returns an empty name when
 * display_name exists.
 */
export function mapSupabasePlayer(
  p: SupabasePlayerRow,
  account: SupabaseGameAccountRow | undefined,
): Player {
  return {
    first_name: String(p.display_name ?? ""),
    discord_tag: p.discord_username ? String(p.discord_username) : "",
    gamer_tag: account?.current_username
      ? String(account.current_username)
      : "",
    platform: account?.platform ? String(account.platform) : "",
    mmr:
      typeof p.official_jwrl_rating === "number"
        ? p.official_jwrl_rating
        : null,
    availability: "",
    tracker_url: account?.tracker_url ? String(account.tracker_url) : "",
  };
}

/**
 * Map a Supabase team row into the public Team type. Captain display_name is
 * resolved separately from roster_memberships and injected by the caller.
 */
export function mapSupabaseTeam(
  t: SupabaseTeamRow,
  captainDisplayName = "",
): Team {
  return {
    season: "Season 8",
    team_id: String(t.id ?? ""),
    team_name: String(t.name ?? ""),
    abbreviation: String(t.abbreviation ?? ""),
    logo_url: t.logo_url ? String(t.logo_url) : "",
    primary_color: t.primary_color ? String(t.primary_color) : "#365B9C",
    captain_tag: captainDisplayName,
    is_open_slot: false,
  };
}

/* ── Generic table mappers (used by both sources where shapes match) ── */

export function mapMatch(r: Row): Match {
  return {
    season: String(r.season_name ?? "Season 8"),
    week: typeof r.round_number === "number" ? r.round_number : 0,
    match_id: String(r.id ?? ""),
    team1_id: String(r.home_season_team_id ?? r.home_team_id ?? ""),
    team2_id: String(r.away_season_team_id ?? r.away_team_id ?? ""),
    date: r.scheduled_at ? String(r.scheduled_at).slice(0, 10) : "",
    time: r.scheduled_at ? String(r.scheduled_at).slice(11, 16) : "",
    status: String(r.status ?? "Scheduled"),
    team1_score:
      typeof r.home_series_wins === "number" ? r.home_series_wins : null,
    team2_score:
      typeof r.away_series_wins === "number" ? r.away_series_wins : null,
    stream_url: r.stream_url ? String(r.stream_url) : "",
  };
}

export function mapStanding(r: Row, i: number): Standing {
  return {
    season: String(r.season_name ?? "Season 8"),
    rank: typeof r.rank === "number" ? r.rank : i + 1,
    team_id: String(r.team_id ?? ""),
    series_wins: typeof r.series_wins === "number" ? r.series_wins : 0,
    series_losses: typeof r.series_losses === "number" ? r.series_losses : 0,
    games_won: typeof r.games_won === "number" ? r.games_won : 0,
    games_lost: typeof r.games_lost === "number" ? r.games_lost : 0,
    game_differential:
      typeof r.game_differential === "number" ? r.game_differential : 0,
    goals_for: typeof r.goals_for === "number" ? r.goals_for : 0,
    goals_against: typeof r.goals_against === "number" ? r.goals_against : 0,
    goal_differential:
      typeof r.goal_differential === "number" ? r.goal_differential : 0,
    last_three: Array.isArray(r.last_three) ? (r.last_three as string[]) : [],
    playoff_status: String(r.playoff_status ?? "none"),
    group: String(r.group ?? ""),
  };
}

export function mapPlayoff(r: Row): PlayoffMatch {
  return {
    season: String(r.season_name ?? "Season 8"),
    round: String(r.round ?? ""),
    match_id: String(r.id ?? ""),
    seed1: typeof r.seed1 === "number" ? r.seed1 : null,
    team1_id: String(r.team1_id ?? ""),
    score1: typeof r.score1 === "number" ? r.score1 : null,
    seed2: typeof r.seed2 === "number" ? r.seed2 : null,
    team2_id: String(r.team2_id ?? ""),
    score2: typeof r.score2 === "number" ? r.score2 : null,
    winner_id: String(r.winner_id ?? ""),
    status: String(r.status ?? "Scheduled"),
    date: r.date ? String(r.date) : "",
  };
}

export function mapAnnouncement(r: Row): Announcement {
  return {
    title: String(r.title ?? ""),
    body: String(r.body ?? ""),
    status: String(r.status ?? ""),
    date: r.date ? String(r.date) : "",
    link: r.link ? String(r.link) : "",
    pinned: Boolean(r.pinned ?? false),
  };
}

export function mapTransaction(r: Row): Transaction {
  const type = String(r.transaction_type ?? "");
  const fromSeasonTeamId = r.from_season_team_id
    ? String(r.from_season_team_id)
    : "";
  // A signing has from_season_team_id = null → "Free Agent".
  const isSigning = type.toLowerCase() === "signing";
  return {
    transaction_id: String(r.id ?? ""),
    season: String(r.season_name ?? "Season 8"),
    // Live Supabase column is effective_at; CSV uses date. Prefer effective_at.
    date: r.effective_at
      ? String(r.effective_at)
      : r.effective_date
        ? String(r.effective_date)
        : r.date
          ? String(r.date)
          : "",
    type,
    player: String(r.player_id ?? ""),
    secondary_player: String(r.secondary_player_id ?? ""),
    // Live columns are from_season_team_id / to_season_team_id (season_teams.id).
    previous_team_id: fromSeasonTeamId,
    new_team_id: r.to_season_team_id ? String(r.to_season_team_id) : "",
    // Live column is publication_state (not status).
    status: r.publication_state
      ? String(r.publication_state)
      : r.status
        ? String(r.status)
        : "Completed",
    // Live column is summary (not public_description).
    description: r.summary
      ? String(r.summary)
      : r.public_description
        ? String(r.public_description)
        : "",
    // Mark signings so the UI can render "Free Agent → Team".
    ...(isSigning ? { isSigning: true as const } : {}),
  };
}

export function mapPowerRanking(r: Row): PowerRankingEdition {
  const status = String(r.status ?? "");
  return {
    edition_id: String(r.id ?? ""),
    season: String(r.season_name ?? "Season 8"),
    title: String(r.title ?? ""),
    round_label: String(r.week_label ?? r.week ?? r.edition_number ?? ""),
    publication_date: r.published_at ? String(r.published_at) : "",
    published: status === "published",
    entries: (Array.isArray(r.entries) ? (r.entries as Row[]) : [])
      .map((e) => ({
        team_id: String(e.season_team_id ?? e.team_id ?? ""),
        current_rank: typeof e.rank === "number" ? e.rank : 0,
        previous_rank:
          typeof e.previous_rank === "number" ? e.previous_rank : null,
        record: String(e.record ?? ""),
        commentary: String(e.rationale ?? e.commentary ?? ""),
      }))
      .sort((a, b) => a.current_rank - b.current_rank),
  };
}
