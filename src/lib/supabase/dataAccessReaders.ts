/**
 * Supabase readers for the public data-access layer.
 *
 * Each reader queries published records, joins related tables in TypeScript by
 * stable UUIDs (no fragile nested relationship syntax), and returns null rows
 * on failure or empty result so the caller can fall back to CSV. A real error
 * sets `degraded = true` and is surfaced, never converted into an empty
 * success list.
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
import type {
  SupabasePlayerRow,
  SupabaseGameAccountRow,
  SupabaseTeamRow,
  SupabaseSeasonTeamRow,
  SupabaseRosterMembershipRow,
} from "./dataAccessMappers";
import {
  pickAccount,
  mapSupabasePlayer,
  mapSupabaseTeam,
  mapMatch,
  mapStanding,
  mapPlayoff,
  mapAnnouncement,
  mapTransaction,
  mapPowerRanking,
} from "./dataAccessMappers";

type SupabaseClient = NonNullable<
  ReturnType<typeof import("./client").getSupabaseClient>
>;
type Row = Record<string, unknown>;

export interface ReadResult<T> {
  rows: T[] | null;
  error: string | null;
}

/**
 * Read one table. Returns null rows when the read failed OR returned zero rows
 * (zero rows = "not imported yet" → fall back to CSV). A real error sets
 * `degraded = true`. Never converts a failed query into an empty success list.
 */
export async function readTable<T>(
  query: PromiseLike<{ data: unknown; error: { message: string } | null }>,
  map: (r: Row, i: number) => T,
  degradedRef: { degraded: boolean },
): Promise<ReadResult<T>> {
  try {
    const { data, error } = await query;
    if (error) {
      degradedRef.degraded = true;
      return { rows: null, error: error.message };
    }
    if (!data || (Array.isArray(data) && data.length === 0))
      return { rows: null, error: null };
    return { rows: (data as Row[]).map((r, i) => map(r, i)), error: null };
  } catch (e) {
    degradedRef.degraded = true;
    return { rows: null, error: (e as Error).message };
  }
}

/**
 * Load published players + their active primary game accounts, joined in
 * TypeScript by player_id. A failed account query is surfaced as an error
 * but does not blank the player list — players still show their display_name.
 */
export async function loadSupabasePlayers(
  supabase: SupabaseClient,
  degradedRef: { degraded: boolean },
): Promise<ReadResult<Player>> {
  const playerCols =
    "id, display_name, slug, discord_username, official_jwrl_rating, country_code, is_active, publication_state, published_at";

  const { data: pData, error: pErr } = await supabase
    .from("players")
    .select(playerCols)
    .eq("is_active", true)
    .eq("publication_state", "published")
    .order("display_name", { ascending: true });

  if (pErr) {
    degradedRef.degraded = true;
    return { rows: null, error: pErr.message };
  }
  if (!pData || pData.length === 0) return { rows: null, error: null };

  const players = pData as SupabasePlayerRow[];
  const playerIds = players.map((p) => p.id);

  const { data: aData, error: aErr } = await supabase
    .from("player_game_accounts")
    .select(
      "id, player_id, platform, platform_user_id, current_username, tracker_url, is_primary, is_active, is_public, verified_at",
    )
    .in("player_id", playerIds)
    .eq("is_active", true);

  if (aErr) {
    degradedRef.degraded = true;
    const rows = players.map((p) => mapSupabasePlayer(p, undefined));
    return { rows, error: aErr.message };
  }

  const accountsByPlayer = new Map<string, SupabaseGameAccountRow[]>();
  for (const a of (aData ?? []) as SupabaseGameAccountRow[]) {
    const list = accountsByPlayer.get(a.player_id) ?? [];
    list.push(a);
    accountsByPlayer.set(a.player_id, list);
  }

  const rows = players.map((p) =>
    mapSupabasePlayer(p, pickAccount(accountsByPlayer.get(p.id) ?? [])),
  );
  return { rows, error: null };
}

/**
 * Load published teams + Season 8 season_teams assignments + published captain
 * memberships, joined by stable UUIDs. Captain display_name is injected into
 * each team's captain_tag. A failed season_teams/membership query is non-fatal
 * for the team list — teams still render; captain resolves to TBD.
 */
export async function loadSupabaseTeams(
  supabase: SupabaseClient,
  degradedRef: { degraded: boolean },
): Promise<ReadResult<Team>> {
  const teamCols =
    "id, name, slug, abbreviation, logo_url, primary_color, secondary_color, is_active, publication_state, published_at";

  const { data: tData, error: tErr } = await supabase
    .from("teams")
    .select(teamCols)
    .eq("is_active", true)
    .eq("publication_state", "published")
    .order("name", { ascending: true });

  if (tErr) {
    degradedRef.degraded = true;
    return { rows: null, error: tErr.message };
  }
  if (!tData || tData.length === 0) return { rows: null, error: null };

  const teams = tData as SupabaseTeamRow[];
  const teamIds = teams.map((t) => t.id);

  const { data: stData, error: stErr } = await supabase
    .from("season_teams")
    .select(
      "id, season_id, team_id, group_code, group_seed, playoff_seed, publication_state, published_at",
    )
    .in("team_id", teamIds)
    .eq("publication_state", "published");

  const seasonTeams = stErr ? [] : ((stData ?? []) as SupabaseSeasonTeamRow[]);
  if (stErr) degradedRef.degraded = true;

  const seasonTeamIds = seasonTeams.map((s) => s.id);

  const captainByTeam = new Map<string, string>();
  if (seasonTeamIds.length > 0) {
    const { data: mData, error: mErr } = await supabase
      .from("roster_memberships")
      .select(
        "id, season_id, season_team_id, player_id, membership_role, membership_status, is_captain, joined_at, ended_at, publication_state, published_at",
      )
      .in("season_team_id", seasonTeamIds)
      .eq("publication_state", "published")
      .eq("is_captain", true)
      .is("ended_at", null);

    if (mErr) {
      degradedRef.degraded = true;
    } else {
      const memberships = (mData ?? []) as SupabaseRosterMembershipRow[];
      const captainPlayerIds = memberships
        .filter(
          (m) =>
            m.membership_status === "active" && m.membership_role === "starter",
        )
        .map((m) => m.player_id);

      if (captainPlayerIds.length > 0) {
        const { data: capPlayers } = await supabase
          .from("players")
          .select("id, display_name, publication_state")
          .in("id", captainPlayerIds)
          .eq("publication_state", "published");
        const capMap = new Map<string, string>();
        for (const cp of (capPlayers ?? []) as {
          id: string;
          display_name: string;
        }[]) {
          capMap.set(cp.id, cp.display_name);
        }
        const stToCaptain = new Map<string, string>();
        for (const m of memberships) {
          if (
            m.membership_status === "active" &&
            m.membership_role === "starter"
          ) {
            const name = capMap.get(m.player_id);
            if (name) stToCaptain.set(m.season_team_id, name);
          }
        }
        const teamToSeasonTeam = new Map<string, string>();
        for (const st of seasonTeams) {
          if (!teamToSeasonTeam.has(st.team_id))
            teamToSeasonTeam.set(st.team_id, st.id);
        }
        for (const [teamId, stId] of teamToSeasonTeam) {
          const cap = stToCaptain.get(stId);
          if (cap) captainByTeam.set(teamId, cap);
        }
      }
    }
  }

  const rows = teams.map((t) =>
    mapSupabaseTeam(t, captainByTeam.get(t.id) ?? ""),
  );
  return { rows, error: null };
}

/** Build the standard set of generic table readers for the remaining tables. */
export function buildGenericReaders(
  supabase: SupabaseClient,
  degradedRef: { degraded: boolean },
) {
  return {
    schedule: readTable<Match>(
      supabase
        .from("matches")
        .select("*")
        .eq("publication_state", "published")
        .order("scheduled_at", { ascending: true }),
      mapMatch,
      degradedRef,
    ),
    standings: readTable<Standing>(
      supabase.from("standings_view").select("*"),
      mapStanding,
      degradedRef,
    ),
    playoffs: readTable<PlayoffMatch>(
      supabase.from("playoff_matches").select("*"),
      mapPlayoff,
      degradedRef,
    ),
    announcements: readTable<Announcement>(
      supabase.from("announcements").select("*"),
      mapAnnouncement,
      degradedRef,
    ),
    transactions: readTable<Transaction>(
      supabase
        .from("transactions")
        .select(
          "id, season_id, transaction_batch_id, transaction_type, player_id, from_season_team_id, to_season_team_id, occurred_at, effective_at, summary, details, publication_state, published_at",
        )
        .eq("publication_state", "published")
        .not("published_at", "is", null)
        .order("effective_at", { ascending: false, nullsFirst: false }),
      mapTransaction,
      degradedRef,
    ),
    powerRankings: readTable<PowerRankingEdition>(
      supabase
        .from("power_ranking_editions")
        .select("*, entries:power_ranking_entries(*)")
        .eq("status", "published")
        .not("published_at", "is", null),
      mapPowerRanking,
      degradedRef,
    ),
  };
}
