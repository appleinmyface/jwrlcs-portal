/**
 * Public league snapshot loader.
 *
 * Loads the current published season and all related records from Supabase,
 * joined in TypeScript by stable UUIDs. Reads use the anonymous browser client
 * and rely entirely on existing Row Level Security policies — no service-role
 * key, no second client, no direct writes.
 *
 * Loading order follows the dependency graph:
 *   1. published seasons → resolve selected season
 *   2. published teams + players (independent)
 *   3. season_teams for the selected season
 *   4. roster_memberships for the selected season
 *   5. matches for the selected season
 *   6. games whose match_id belongs to those matches
 *   7. player_game_statistics whose game_id belongs to those games
 *   8. public active player_game_accounts for the loaded players
 *   9. published transactions for the selected season
 *
 * Important schema notes:
 *   - games has no season_id → resolved through match_id.
 *   - player_game_statistics has no publication_state → never filtered on it;
 *     RLS already checks its parent game and player.
 *   - player_game_accounts filtered to public + active; platform_user_id is
 *     never selected or exposed.
 *   - replay_imports / audit_log are private and never queried here.
 *   - Empty `.in(...)` arrays are skipped to avoid PostgREST errors.
 *
 * A query error is surfaced (never silently converted to an empty success
 * list). A successful query returning zero rows is a valid empty result.
 */
import { getSupabaseClient } from "./client";
import { isSupabaseConfigured } from "./config";
import type {
  PublicSnapshot,
  PublicSnapshotResult,
  PubSeason,
  PubTeam,
  PubSeasonTeam,
  PubPlayer,
  PubAccount,
  PubMembership,
  PubMatch,
  PubGame,
  PubStat,
  PubTransaction,
} from "./publicSnapshotTypes";

type SupaClient = NonNullable<ReturnType<typeof getSupabaseClient>>;

/** Resolve the selected season id from published seasons (latest season_number). */
function pickSelectedSeason(seasons: PubSeason[]): string | null {
  if (seasons.length === 0) return null;
  const sorted = [...seasons].sort(
    (a, b) => (b.season_number ?? 0) - (a.season_number ?? 0),
  );
  return sorted[0].id;
}

/**
 * Load the full normalized public snapshot. When Supabase is not configured,
 * returns usingCsv=true so callers can fall back to the legacy CSV layer.
 */
export async function loadPublicSnapshot(
  seasonId?: string,
): Promise<PublicSnapshotResult> {
  if (!isSupabaseConfigured) {
    return { snapshot: null, error: null, usingCsv: true };
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { snapshot: null, error: null, usingCsv: true };
  }

  try {
    // 1. Published seasons.
    const { data: sData, error: sErr } = await supabase
      .from("seasons")
      .select("id, name, season_number, status")
      .eq("publication_state", "published")
      .order("season_number", { ascending: false, nullsFirst: false });
    if (sErr) return { snapshot: null, error: sErr.message, usingCsv: false };
    const seasons = (sData ?? []) as PubSeason[];
    const selectedSeasonId = seasonId ?? pickSelectedSeason(seasons);
    if (!selectedSeasonId) {
      return {
        snapshot: emptySnapshot(),
        error: null,
        usingCsv: false,
      };
    }

    // 2. Published teams + players (independent, concurrent).
    const [teamsRes, playersRes] = await Promise.all([
      supabase
        .from("teams")
        .select(
          "id, name, slug, abbreviation, logo_url, primary_color, secondary_color",
        )
        .eq("is_active", true)
        .eq("publication_state", "published")
        .order("name", { ascending: true }),
      supabase
        .from("players")
        .select(
          "id, display_name, slug, discord_username, official_jwrl_rating, country_code",
        )
        .eq("is_active", true)
        .eq("publication_state", "published")
        .order("display_name", { ascending: true }),
    ]);
    if (teamsRes.error)
      return { snapshot: null, error: teamsRes.error.message, usingCsv: false };
    if (playersRes.error)
      return {
        snapshot: null,
        error: playersRes.error.message,
        usingCsv: false,
      };
    const teams = (teamsRes.data ?? []) as PubTeam[];
    const players = (playersRes.data ?? []) as PubPlayer[];

    // 3 & 4. season_teams + roster_memberships for the selected season.
    const [stRes, memRes] = await Promise.all([
      supabase
        .from("season_teams")
        .select("id, season_id, team_id, group_code, group_seed, playoff_seed")
        .eq("season_id", selectedSeasonId)
        .eq("publication_state", "published"),
      supabase
        .from("roster_memberships")
        .select(
          "id, season_id, season_team_id, player_id, membership_role, membership_status, is_captain, joined_at, ended_at",
        )
        .eq("season_id", selectedSeasonId)
        .eq("publication_state", "published"),
    ]);
    if (stRes.error)
      return { snapshot: null, error: stRes.error.message, usingCsv: false };
    if (memRes.error)
      return { snapshot: null, error: memRes.error.message, usingCsv: false };
    const seasonTeams = (stRes.data ?? []) as PubSeasonTeam[];
    const memberships = (memRes.data ?? []) as PubMembership[];

    // 5. Matches for the selected season.
    const { data: mData, error: mErr } = await supabase
      .from("matches")
      .select(
        "id, season_id, match_code, phase, group_code, round_number, round_name, bracket_side, bracket_position, home_season_team_id, away_season_team_id, home_source_match_id, away_source_match_id, home_source_outcome, away_source_outcome, is_bracket_reset, best_of, scheduled_at, status, home_series_wins, away_series_wins, winner_season_team_id, completed_at, publication_state, notes",
      )
      .eq("season_id", selectedSeasonId)
      .eq("publication_state", "published")
      .order("scheduled_at", { ascending: true, nullsFirst: false });
    if (mErr) return { snapshot: null, error: mErr.message, usingCsv: false };
    const matches = (mData ?? []) as PubMatch[];

    // 6. Games whose match_id belongs to those matches.
    const matchIds = matches.map((m) => m.id);
    let games: PubGame[] = [];
    if (matchIds.length > 0) {
      const { data: gData, error: gErr } = await supabase
        .from("games")
        .select(
          "id, match_id, game_number, blue_season_team_id, orange_season_team_id, blue_score, orange_score, winner_season_team_id, status, played_at, duration_seconds, overtime_seconds, publication_state, result_source",
        )
        .in("match_id", matchIds)
        .eq("publication_state", "published")
        .order("game_number", { ascending: true });
      if (gErr) {
        // result_source (migration 20261021173607) may be absent on a
        // not-yet-migrated project. Retry the select without it so the core
        // snapshot still loads; provenance labels fall back to "Recorded".
        const msg = gErr.message ?? "";
        if (/result_source|42703/i.test(msg)) {
          const { data: gData2, error: gErr2 } = await supabase
            .from("games")
            .select(
              "id, match_id, game_number, blue_season_team_id, orange_season_team_id, blue_score, orange_score, winner_season_team_id, status, played_at, duration_seconds, overtime_seconds, publication_state",
            )
            .in("match_id", matchIds)
            .eq("publication_state", "published")
            .order("game_number", { ascending: true });
          if (gErr2)
            return { snapshot: null, error: gErr2.message, usingCsv: false };
          games = (gData2 ?? []) as PubGame[];
        } else {
          return { snapshot: null, error: gErr.message, usingCsv: false };
        }
      } else {
        games = (gData ?? []) as PubGame[];
      }
    }

    // 7. player_game_statistics whose game_id belongs to those games.
    //    The demolitions columns are added by migration 004 and are nullable;
    //    they are selected defensively so a not-yet-migrated or column-less
    //    project (0 rows for the column) does not break the public snapshot.
    //    A read error for those columns is non-fatal — the core five-stat
    //    snapshot is already complete; demolitions are an optional aggregate.
    const gameIds = games.map((g) => g.id);
    let stats: PubStat[] = [];
    if (gameIds.length > 0) {
      const { data: statData, error: statErr } = await supabase
        .from("player_game_statistics")
        .select(
          "id, game_id, player_id, season_team_id, score, goals, assists, saves, shots, is_mvp, demolitions_inflicted, demolitions_taken, demolitions_inflicted_source, demolitions_taken_source",
        )
        .in("game_id", gameIds);
      if (statErr) {
        // If the error is specifically a missing demolition/provenance column
        // (42703), retry with the five-stat-only select so a not-yet-migrated
        // project still loads. Any other error fails the snapshot as before.
        const msg = statErr.message ?? "";
        if (
          /demolitions_inflicted|demolitions_taken|result_source|42703/i.test(
            msg,
          )
        ) {
          const { data: statData2, error: statErr2 } = await supabase
            .from("player_game_statistics")
            .select(
              "id, game_id, player_id, season_team_id, score, goals, assists, saves, shots, is_mvp",
            )
            .in("game_id", gameIds);
          if (statErr2)
            return { snapshot: null, error: statErr2.message, usingCsv: false };
          stats = (statData2 ?? []) as PubStat[];
        } else {
          return { snapshot: null, error: statErr.message, usingCsv: false };
        }
      } else {
        stats = (statData ?? []) as PubStat[];
      }
    }

    // Required core snapshot is complete. Build it now so an optional
    // supplemental-query failure can never blank the public portal.
    const coreSnapshot: PublicSnapshot = {
      seasons,
      selectedSeasonId,
      teams,
      seasonTeams,
      players,
      accounts: [],
      memberships,
      matches,
      games,
      stats,
      transactions: [],
    };

    // 8. Public active player_game_accounts (optional). A failure here must
    //    not break the core snapshot — accounts are display-only. The error
    //    is surfaced separately via supplementalError.
    const playerIds = players.map((p) => p.id);
    let accounts: PubAccount[] = [];
    let supplementalError: string | null = null;
    if (playerIds.length > 0) {
      const { data: aData, error: aErr } = await supabase
        .from("player_game_accounts")
        .select(
          "id, player_id, platform, current_username, tracker_url, is_primary, verified_at",
        )
        .in("player_id", playerIds)
        .eq("is_active", true)
        .eq("is_public", true);
      if (aErr) {
        supplementalError = aErr.message;
      } else {
        accounts = (aData ?? []) as PubAccount[];
      }
    }

    // 9. Published transactions for the selected season (optional). The live
    //    columns are effective_at, from_season_team_id, to_season_team_id
    //    (season_teams.id values, NOT global team ids), publication_state,
    //    summary, details. A signing has from_season_team_id = null and must
    //    NOT be discarded. A failure here must not break the core snapshot —
    //    transactions are display-only.
    const { data: tData, error: tErr } = await supabase
      .from("transactions")
      .select(
        "id, season_id, transaction_batch_id, transaction_type, player_id, from_season_team_id, to_season_team_id, roster_membership_id, occurred_at, effective_at, summary, details, publication_state, published_at, created_at",
      )
      .eq("season_id", selectedSeasonId)
      .eq("publication_state", "published")
      .not("published_at", "is", null)
      .order("effective_at", { ascending: false, nullsFirst: false });
    let transactions: PubTransaction[] = [];
    if (tErr) {
      supplementalError = supplementalError ?? tErr.message;
    } else {
      transactions = (tData ?? []) as PubTransaction[];
    }

    const snapshot: PublicSnapshot = {
      ...coreSnapshot,
      accounts,
      transactions,
    };
    // A supplemental failure is surfaced as an error so callers can show a
    // targeted "temporarily unavailable" notice, but the core snapshot is
    // still returned (not null) so every page remains usable.
    return { snapshot, error: supplementalError, usingCsv: false };
  } catch (e) {
    return {
      snapshot: null,
      error: (e as Error).message || "Failed to load league data.",
      usingCsv: false,
    };
  }
}

function emptySnapshot(): PublicSnapshot {
  return {
    seasons: [],
    selectedSeasonId: null,
    teams: [],
    seasonTeams: [],
    players: [],
    accounts: [],
    memberships: [],
    matches: [],
    games: [],
    stats: [],
    transactions: [],
  };
}

/** Load a single published season's snapshot by season id (for season selectors). */
export async function loadPublicSnapshotForSeasons(): Promise<{
  seasons: PubSeason[];
  error: string | null;
}> {
  if (!isSupabaseConfigured) return { seasons: [], error: null };
  const supabase = getSupabaseClient();
  if (!supabase) return { seasons: [], error: null };
  const { data, error } = await supabase
    .from("seasons")
    .select("id, name, season_number, status")
    .eq("publication_state", "published")
    .order("season_number", { ascending: false, nullsFirst: false });
  if (error) return { seasons: [], error: error.message };
  return { seasons: (data ?? []) as PubSeason[], error: null };
}

export { pickSelectedSeason };
export type { SupaClient };
