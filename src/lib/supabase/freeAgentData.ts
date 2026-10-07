/**
 * Free-agent data loading — eligible free agents and destination-team capacity.
 *
 * A player is a free agent when they are a published, active player with NO
 * current unended `proposed` or `active` roster membership in the selected
 * season. Free-agent status is determined from roster_memberships, never from
 * team names or transaction history.
 *
 * Uses the authenticated Supabase client and existing RLS. Stable player +
 * season_team UUIDs only.
 */
import { getSupabaseClient } from "./client";
import { isSupabaseConfigured } from "./config";
import { ROSTER_LIMITS } from "./rosterShared";

export interface FreeAgentPlayer {
  player_id: string;
  display_name: string;
  slug: string | null;
  official_jwrl_rating: number | null;
}

export interface TeamCapacity {
  season_team_id: string;
  currentStarters: number;
  maxStarters: number;
  currentSubs: number;
  maxSubs: number;
  startersFull: boolean;
  subsFull: boolean;
}

/**
 * Load published, active players who have NO current unended `proposed` or
 * `active` membership in the given season — i.e. true free agents.
 */
export async function fetchFreeAgents(
  seasonId: string,
): Promise<{ players: FreeAgentPlayer[]; error: string | null }> {
  if (!isSupabaseConfigured)
    return { players: [], error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase) return { players: [], error: "Database is not configured." };

  // 1. All published, active players. The players table returns `id`; map it
  //    to the friendly `player_id` used by the FreeAgentPlayer shape.
  const { data: pData, error: pErr } = await supabase
    .from("players")
    .select("id, display_name, slug, official_jwrl_rating")
    .eq("is_active", true)
    .eq("publication_state", "published")
    .order("display_name", { ascending: true });
  if (pErr) return { players: [], error: pErr.message };
  const players: FreeAgentPlayer[] = (
    (pData ?? []) as {
      id: string;
      display_name: string;
      slug: string | null;
      official_jwrl_rating: number | null;
    }[]
  ).map((r) => ({
    player_id: r.id,
    display_name: r.display_name,
    slug: r.slug,
    official_jwrl_rating: r.official_jwrl_rating,
  }));

  // 2. All memberships for this season that are `proposed` or `active` and
  //    unended (ended_at is null). Any player appearing here is NOT a free
  //    agent.
  const { data: mData, error: mErr } = await supabase
    .from("roster_memberships")
    .select("player_id")
    .eq("season_id", seasonId)
    .in("membership_status", ["proposed", "active"])
    .is("ended_at", null);
  if (mErr) return { players: [], error: mErr.message };
  const rosteredIds = new Set(
    ((mData ?? []) as { player_id: string }[]).map((r) => r.player_id),
  );

  // 3. A player is a free agent when they are NOT in the rostered set.
  const freeAgents = players.filter((p) => !rosteredIds.has(p.player_id));
  return { players: freeAgents, error: null };
}

/**
 * Load the current starter/substitute capacity for a destination season team.
 * Counts active, unended memberships by role.
 */
export async function fetchTeamCapacity(
  seasonTeamId: string,
): Promise<{ capacity: TeamCapacity | null; error: string | null }> {
  if (!isSupabaseConfigured)
    return { capacity: null, error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase)
    return { capacity: null, error: "Database is not configured." };

  const { data, error } = await supabase
    .from("roster_memberships")
    .select("membership_role")
    .eq("season_team_id", seasonTeamId)
    .in("membership_status", ["proposed", "active"])
    .is("ended_at", null);
  if (error) return { capacity: null, error: error.message };

  const rows = (data ?? []) as { membership_role: string | null }[];
  let currentStarters = 0;
  let currentSubs = 0;
  for (const r of rows) {
    if (r.membership_role === "starter") currentStarters++;
    else if (r.membership_role === "substitute") currentSubs++;
  }
  const maxStarters = ROSTER_LIMITS.starters;
  const maxSubs = ROSTER_LIMITS.substitutes;
  return {
    capacity: {
      season_team_id: seasonTeamId,
      currentStarters,
      maxStarters,
      currentSubs,
      maxSubs,
      startersFull: currentStarters >= maxStarters,
      subsFull: currentSubs >= maxSubs,
    },
    error: null,
  };
}
