/**
 * Playoff Supabase data layer.
 *
 * Reads published group standings and playoff matches using the anonymous
 * browser client + existing RLS. The only write operation is the single
 * `generate_playoff_bracket` RPC call, made with the authenticated
 * administrator session. No service-role key, no second client, no direct
 * table inserts into matches.
 *
 * Empty groups / empty match results are valid (not query failures). A query
 * error is surfaced as an error and never silently converted to an empty
 * success list.
 */
import type { AdminMatch } from "./schedule";
import { getSupabaseClient } from "./client";
import { isSupabaseConfigured } from "./config";
import type {
  GroupStandingsResponse,
  GroupStanding,
  GeneratePlayoffBracketResult,
  PlayoffMatchRow,
} from "./playoffTypes";
import { PLAYOFF_MATCH_COLUMNS } from "./playoffTypes";

export interface GroupStandingsResult {
  standings: GroupStandingsResponse | null;
  error: string | null;
}

/**
 * Load group standings via the `get_group_standings` RPC.
 * Empty groups are valid and returned as-is (error = null).
 */
export async function loadGroupStandings(
  seasonId: string,
): Promise<GroupStandingsResult> {
  if (!isSupabaseConfigured)
    return { standings: null, error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase)
    return { standings: null, error: "Database is not configured." };

  const { data, error } = await supabase.rpc("get_group_standings", {
    payload: { season_id: seasonId },
  });
  if (error) return { standings: null, error: error.message };

  // Validate the response shape before rendering.
  const res = (data ?? {}) as Partial<GroupStandingsResponse>;
  if (
    !res ||
    typeof res !== "object" ||
    !("group_a" in res) ||
    !("group_b" in res)
  ) {
    return {
      standings: null,
      error: "Unexpected standings response from server.",
    };
  }
  const standings: GroupStandingsResponse = {
    season_id: res.season_id ?? seasonId,
    source_match_count: res.source_match_count ?? 0,
    ranking_order: res.ranking_order ?? [],
    group_a: (res.group_a ?? []) as GroupStanding[],
    group_b: (res.group_b ?? []) as GroupStanding[],
  };
  return { standings, error: null };
}

export interface PlayoffMatchesResult {
  matches: PlayoffMatchRow[];
  error: string | null;
}

/**
 * Load published playoff matches for a season. Filters phase=playoff,
 * publication_state=published, published_at not null, status not cancelled.
 * Ordered by bracket_side, round_number, then bracket_position so upper and
 * lower rounds that share round_number/bracket_position never collide. No
 * SELECT *. Cancelled bracket-reset (GF2) rows are excluded so the public
 * schedule never shows them.
 */
export async function loadPlayoffMatches(
  seasonId: string,
): Promise<PlayoffMatchesResult> {
  if (!isSupabaseConfigured)
    return { matches: [], error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase) return { matches: [], error: "Database is not configured." };

  const { data, error } = await supabase
    .from("matches")
    .select(PLAYOFF_MATCH_COLUMNS)
    .eq("season_id", seasonId)
    .eq("phase", "playoff")
    .eq("publication_state", "published")
    .not("published_at", "is", null)
    .neq("status", "cancelled")
    .order("bracket_side", { ascending: true, nullsFirst: false })
    .order("round_number", { ascending: true, nullsFirst: false })
    .order("bracket_position", { ascending: true, nullsFirst: false });

  if (error) return { matches: [], error: error.message };
  return { matches: (data ?? []) as unknown as PlayoffMatchRow[], error: null };
}

export interface GenerateBracketResult {
  result: GeneratePlayoffBracketResult | null;
  error: string | null;
}

/**
 * Generate the official playoff bracket via a single RPC call. Uses the
 * authenticated administrator session (the browser client carries the bearer
 * token automatically). Does not send best_of — the backend defaults it.
 */
export async function generatePlayoffBracket(
  seasonId: string,
): Promise<GenerateBracketResult> {
  if (!isSupabaseConfigured)
    return { result: null, error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase) return { result: null, error: "Database is not configured." };

  const { data, error } = await supabase.rpc("generate_playoff_bracket", {
    payload: { season_id: seasonId },
  });
  if (error) return { result: null, error: error.message };
  return {
    result: (data ?? null) as GeneratePlayoffBracketResult | null,
    error: null,
  };
}

/**
 * Translate common backend generation errors into friendly administrator text.
 * The original message is preserved by the caller where useful.
 */
export function friendlyBracketError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("season status must be playoffs"))
    return "Change the season status to Playoffs before generating the bracket.";
  if (m.includes("at least four published teams"))
    return "Each group needs at least four published teams.";
  if (m.includes("must be completed and published"))
    return "Complete and publish every active group-stage match first.";
  if (m.includes("at least one completed published group match"))
    return "Every published team must play at least one completed group match.";
  if (m.includes("already exists"))
    return "This season already has an official playoff bracket.";
  if (
    m.includes("permission") ||
    m.includes("unauthorized") ||
    m.includes("admin")
  )
    return "A verified administrator is required.";
  return message;
}

/**
 * Count non-cancelled group-stage matches that are not yet completed.
 * Used by the admin readiness checklist (informational; the RPC is
 * authoritative). Returns -1 on query error so callers can distinguish
 * failure from a valid zero.
 */
export async function countIncompleteGroupMatches(
  seasonId: string,
): Promise<{ count: number; error: string | null }> {
  if (!isSupabaseConfigured)
    return { count: -1, error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase) return { count: -1, error: "Database is not configured." };

  const { data, error } = await supabase
    .from("matches")
    .select("id, status")
    .eq("season_id", seasonId)
    .eq("phase", "group")
    .neq("status", "cancelled");
  if (error) return { count: -1, error: error.message };
  const rows = (data ?? []) as Pick<AdminMatch, "id" | "status">[];
  const incomplete = rows.filter(
    (r) => (r.status ?? "").toLowerCase() !== "completed",
  ).length;
  return { count: incomplete, error: null };
}
