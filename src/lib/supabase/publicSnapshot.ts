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
import { readPublicPages, readPublicChildren } from "./publicReads";
import { loadSeasonStats } from "./loadSeasonStats";
import { getSupabaseClient } from "./client";
import { isSupabaseConfigured } from "./config";
import type {
  PublicSnapshot,
  PublicSnapshotResult,
  PubSeason,
  PubTeam,
  PubSeasonTeam,
  PubPlayer,
  PubMembership,
  PubMatch,
  PubGame,
} from "./publicSnapshotTypes";

type SupaClient = NonNullable<ReturnType<typeof getSupabaseClient>>;

/** Resolve the selected season id from published seasons (latest season_number). */
function pickSelectedSeason(
  seasons: PubSeason[], seasonId?: string, useLatestForMissing = false,
): string | null {
  if (seasonId && seasons.some((s) => s.id === seasonId)) return seasonId;
  if (seasonId && !useLatestForMissing) return null;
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
  seasonId?: string, useLatestForMissing = false,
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
    const { seasons, error: seasonError } = await readPublishedSeasons(supabase);
    if (seasonError) return { snapshot: null, error: seasonError, usingCsv: false };
    const selectedSeasonId = pickSelectedSeason(seasons, seasonId, useLatestForMissing);
    if (!selectedSeasonId) {
      if (seasonId && !useLatestForMissing)
        return { snapshot: null, error: "The selected season is unavailable.", usingCsv: false };
      return {
        snapshot: emptySnapshot(),
        error: null,
        usingCsv: false,
      };
    }

    const [teamsRes, playersRes, stRes, memRes, matchesRes] = await Promise.all([
      readPublicPages((start, end) => supabase.from("teams")
        .select("id, name, slug, abbreviation, logo_url, primary_color, secondary_color", { count: "exact" })
        .eq("is_active", true).eq("publication_state", "published")
        .order("name").order("id").range(start, end)),
      readPublicPages((start, end) => supabase.from("players")
        .select("id, display_name, slug, discord_username, official_jwrl_rating, country_code, updated_at", { count: "exact" })
        .eq("is_active", true).eq("publication_state", "published")
        .order("display_name").order("id").range(start, end)),
      readPublicPages((start, end) => supabase.from("season_teams")
        .select("id, season_id, team_id, group_code, group_seed, playoff_seed", { count: "exact" })
        .eq("season_id", selectedSeasonId).eq("publication_state", "published")
        .order("id").range(start, end)),
      readPublicPages((start, end) => supabase.from("roster_memberships")
        .select("id, season_id, season_team_id, player_id, membership_role, membership_status, is_captain, joined_at, ended_at, updated_at", { count: "exact" })
        .eq("season_id", selectedSeasonId).eq("publication_state", "published")
        .order("id").range(start, end)),
      readPublicPages((start, end) => supabase.from("matches")
        .select("id, season_id, match_code, phase, group_code, round_number, round_name, bracket_side, bracket_position, home_season_team_id, away_season_team_id, home_source_match_id, away_source_match_id, home_source_outcome, away_source_outcome, is_bracket_reset, best_of, scheduled_at, status, home_series_wins, away_series_wins, winner_season_team_id, completed_at, publication_state, notes", { count: "exact" })
        .eq("season_id", selectedSeasonId).eq("publication_state", "published")
        .order("scheduled_at", { ascending: true, nullsFirst: false }).order("id").range(start, end)),
    ]);
    const coreError = teamsRes.error ?? playersRes.error ?? stRes.error ?? memRes.error ?? matchesRes.error;
    if (coreError) return { snapshot: null, error: coreError.message, usingCsv: false };
    const teams: PubTeam[] = teamsRes.data;
    const players: PubPlayer[] = playersRes.data;
    const seasonTeams: PubSeasonTeam[] = stRes.data;
    const memberships: PubMembership[] = memRes.data;
    const matches: PubMatch[] = matchesRes.data;

    // 6. Games whose match_id belongs to those matches.
    const gameColumns = "id, match_id, game_number, blue_season_team_id, orange_season_team_id, blue_score, orange_score, winner_season_team_id, status, played_at, duration_seconds, overtime_seconds, publication_state";
    let includeResultSource = true;
    const gamesRes = await readPublicChildren(matches.map(m => m.id), batch =>
      readPublicPages(async (start, end) => {
        const read = () => supabase.from("games")
          .select(includeResultSource ? gameColumns + ", result_source" : gameColumns, { count: "exact" })
          .in("match_id", batch).eq("publication_state", "published")
          .order("game_number").order("id").range(start, end).returns<PubGame[]>();
        const page = await read();
        if (includeResultSource && page.error && /result_source/i.test(page.error.message)) {
          includeResultSource = false;
          return await read();
        }
        return page;
      }),
    );
    if (gamesRes.error) return { snapshot: null, error: gamesRes.error.message, usingCsv: false };
    const games = gamesRes.data.sort((a, b) => a.game_number - b.game_number || a.id.localeCompare(b.id));

    const stats = await loadSeasonStats(
      supabase,
      games.map((g) => g.id),
    );

    // Accounts and transactions are supplemental. Discard an incomplete set
    // but preserve the rest of the snapshot and its existing error notice.
    const [accountsRes, transactionsRes] = await Promise.all([
      readPublicChildren(players.map(p => p.id), batch =>
        readPublicPages((start, end) => supabase.from("player_game_accounts")
          .select("id, player_id, platform, current_username, tracker_url, is_primary, verified_at", { count: "exact" })
          .in("player_id", batch).eq("is_active", true).eq("is_public", true)
          .order("id").range(start, end))),
      readPublicPages((start, end) => supabase.from("transactions")
        .select("id, season_id, transaction_batch_id, transaction_type, player_id, from_season_team_id, to_season_team_id, roster_membership_id, occurred_at, effective_at, summary, details, publication_state, published_at, created_at", { count: "exact" })
        .eq("season_id", selectedSeasonId).eq("publication_state", "published")
        .not("published_at", "is", null)
        .order("effective_at", { ascending: false, nullsFirst: false }).order("id").range(start, end)),
    ]);
    const supplementalError = accountsRes.error?.message ?? transactionsRes.error?.message ?? null;
    const snapshot: PublicSnapshot = {
      seasons, selectedSeasonId, teams, seasonTeams, players, memberships, matches, games, stats,
      accounts: accountsRes.data,
      transactions: transactionsRes.data,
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
  return readPublishedSeasons(supabase);
}

async function readPublishedSeasons(supabase: SupaClient) {
  const result = await readPublicPages((start, end) => supabase.from("seasons")
    .select("id, name, season_number, status, roster_lock_at, award_winners:rules->award_winners, award_settings:rules->additional_awards", { count: "exact" })
    .eq("publication_state", "published")
    .order("season_number", { ascending: false, nullsFirst: false }).order("id").range(start, end));
  return { seasons: result.data as PubSeason[], error: result.error?.message ?? null };
}

export { pickSelectedSeason };
export type { SupaClient };
