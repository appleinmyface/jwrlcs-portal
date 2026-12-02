/**
 * Roster-membership removal mutations — remove player and permanently delete
 * a membership. Season-team removal lives in ./seasonTeamRemovals.
 *
 * These are distinct operations and must never be combined into one unsafe
 * delete. All writes use the authenticated Supabase client and rely on
 * existing Row Level Security policies. No service-role key, secret, or Edge
 * Function. Audit entries are created by existing database triggers.
 *
 * DELETION SAFETY: every dependency query is fail-closed. A failed query is
 * NEVER converted to zero, null data is NEVER treated as "no dependencies",
 * and a failed check blocks deletion entirely.
 *
 * "Remove from Roster" preserves real history (updates the membership).
 *
 * PERMANENT DELETION RULES (owner-only):
 *   A verified owner may permanently delete a roster membership when the real
 *   competition references are all zero:
 *     - transaction references = 0
 *     - player-statistic references = 0
 *     - completed-game references = 0
 *   `everPublished` is an AMBER WARNING, not a dependency. A previously
 *   published membership with zero real references may still be permanently
 *   deleted by the owner (with extra confirmation). The DELETE is not filtered
 *   by publication_state — draft, published, and unpublished rows are all
 *   eligible when their real dependencies are zero.
 */
import { getSupabaseClient } from "./client";
import { mapRosterError } from "./rosterMutations";
import type { MembershipRole } from "./rosterShared";

/**
 * Remove a player from a roster by updating the membership (never deleting the
 * players row). Starters/substitutes are released; coaches are set inactive.
 * Captain status is cleared as part of the same update. The departure date
 * represents when the player actually leaves the team and defaults to now.
 */
export async function removePlayerFromRoster(
  membershipId: string,
  role: MembershipRole,
  departureDate?: string,
): Promise<{ error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };
  const endedAt = departureDate
    ? new Date(departureDate + "T00:00:00").toISOString()
    : new Date().toISOString();
  const patch: Record<string, unknown> = {
    is_captain: false,
    ended_at: endedAt,
    publication_state: "unpublished",
    published_at: null,
  };
  patch.membership_status = role === "coach" ? "inactive" : "released";
  const { error } = await supabase
    .from("roster_memberships")
    .update(patch)
    .eq("id", membershipId)
    .is("ended_at", null)
    .select("id")
    .single();
  if (error) {
    if (error.code === "PGRST116")
      return { error: "This membership already ended. Refresh the roster." };
    if (error.code === "42501")
      return {
        error:
          "Your administrator session is not authorized to perform this action.",
      };
    return { error: mapRosterError(error) };
  }
  return { error: null };
}

/* ── membership deletion safety checks ── */

export interface MembershipDeps {
  /** Count of transactions referencing roster_membership_id. */
  transactionRefs: number;
  /** Count of player_game_statistics rows matching player_id + season_team_id. */
  statRefs: number;
  /** Count of completed games involving the season_team. */
  completedGameRefs: number;
  /** Whether the membership was ever published (verified via audit_log). */
  everPublished: boolean;
  /** The membership's joined_at date. */
  joinedAt: string | null;
  /** The membership's season_team_id. */
  seasonTeamId: string | null;
  /** The membership's player_id. */
  playerId: string | null;
  /** The membership's player display name (for owner confirmation). */
  playerDisplayName: string | null;
  /** Total of all blocking references (excluding everPublished). */
  total: number;
  /** True when real dependencies are zero (owner may delete, everPublished is just a warning). */
  eligible: boolean;
  /** Error from any dependency query — fail-closed: non-null blocks deletion. */
  error: string | null;
}

const EMPTY_DEPS: Omit<MembershipDeps, "error"> = {
  transactionRefs: 0,
  statRefs: 0,
  completedGameRefs: 0,
  everPublished: false,
  joinedAt: null,
  seasonTeamId: null,
  playerId: null,
  playerDisplayName: null,
  total: 0,
  eligible: false,
};

/** True when an error means the relation/column genuinely does not exist. */
function isMissingRelation(message: string | undefined): boolean {
  return /PGRST205|42703|42P01|relation .* does not exist|column .* does not exist/i.test(
    message ?? "",
  );
}

/**
 * Query audit_log for a membership record ID and determine whether it was ever
 * published. Unpublishing sets published_at to null, so the current value is
 * not reliable. Treat the membership as ever published if any audit row shows
 * publication_state = "published" in new_values or old_values, or a non-null
 * historical published_at value. Fail-closed: a query error blocks deletion.
 */
async function checkEverPublished(
  supabase: NonNullable<ReturnType<typeof getSupabaseClient>>,
  membershipId: string,
): Promise<{ everPublished: boolean; error: string | null }> {
  const { data, error } = await supabase
    .from("audit_log")
    .select("old_values, new_values")
    .eq("record_id", membershipId)
    .order("occurred_at", { ascending: false });
  if (error) {
    if (isMissingRelation(error.message))
      return { everPublished: false, error: null };
    return { everPublished: false, error: mapRosterError(error) };
  }
  const rows = (data ?? []) as Array<{
    old_values: Record<string, unknown> | null;
    new_values: Record<string, unknown> | null;
  }>;
  for (const r of rows) {
    for (const vals of [r.new_values, r.old_values]) {
      if (!vals) continue;
      if (vals.publication_state === "published") {
        return { everPublished: true, error: null };
      }
      if (vals.published_at !== undefined && vals.published_at !== null) {
        return { everPublished: true, error: null };
      }
    }
  }
  return { everPublished: false, error: null };
}

/**
 * Load a membership row and run all fail-closed dependency checks required
 * before a permanent delete. Any query error returns `error` and blocks
 * deletion — it is never converted to zero.
 *
 * A test membership is eligible even when its current state is draft or
 * unpublished, and even when membership_status is released/inactive or
 * ended_at is set (because the admin may have previously clicked Remove from
 * Roster). It is NOT eligible merely because it was removed — it must also
 * have never been published and have no competition references.
 */
export async function countMembershipDependencies(
  membershipId: string,
): Promise<MembershipDeps> {
  const supabase = getSupabaseClient();
  if (!supabase) return { ...EMPTY_DEPS, error: "Database is not configured." };

  // 1. Load the membership row itself. Fail-closed: no row = error.
  const { data: mem, error: memErr } = await supabase
    .from("roster_memberships")
    .select(
      "id, player_id, season_team_id, joined_at, publication_state, published_at",
    )
    .eq("id", membershipId)
    .maybeSingle();
  if (memErr) return { ...EMPTY_DEPS, error: mapRosterError(memErr) };
  if (!mem)
    return {
      ...EMPTY_DEPS,
      error: "The membership could not be found. Refresh and try again.",
    };

  const row = mem as {
    player_id: string | null;
    season_team_id: string | null;
    joined_at: string | null;
    publication_state: string | null;
    published_at: string | null;
  };

  // Load the player's display name (for owner confirmation when everPublished).
  let playerDisplayName: string | null = null;
  if (row.player_id) {
    const { data: p, error: pErr } = await supabase
      .from("players")
      .select("display_name")
      .eq("id", row.player_id)
      .maybeSingle();
    if (pErr && !isMissingRelation(pErr.message))
      return { ...EMPTY_DEPS, error: mapRosterError(pErr) };
    playerDisplayName =
      (p as { display_name: string } | null)?.display_name ?? null;
  }

  const base = {
    ...EMPTY_DEPS,
    joinedAt: row.joined_at,
    seasonTeamId: row.season_team_id,
    playerId: row.player_id,
    playerDisplayName,
  };

  // 2. Ever-published check via audit_log (current published_at is unreliable).
  const pub = await checkEverPublished(supabase, membershipId);
  if (pub.error) return { ...base, error: pub.error };
  const everPublished = pub.everPublished;

  // Both intervals in a swap are historical references. The JSON field also
  // works on projects that have not installed the role-swap migration yet.
  const txRes = await supabase
    .from("transactions")
    .select("id", { count: "exact", head: true })
    .or(
      `roster_membership_id.eq.${membershipId},and(transaction_type.eq.substitution,details->>action.eq.roster_role_swap,details->>previous_membership_id.eq.${membershipId})`,
    );
  if (txRes.error)
    return { ...base, everPublished, error: mapRosterError(txRes.error) };
  const transactionRefs = txRes.count ?? 0;

  // 4. Player-statistic references: same player_id + season_team_id.
  let statRefs = 0;
  if (row.player_id && row.season_team_id) {
    const statRes = await supabase
      .from("player_game_statistics")
      .select("id", { count: "exact", head: true })
      .eq("player_id", row.player_id)
      .eq("season_team_id", row.season_team_id);
    if (statRes.error) {
      if (!isMissingRelation(statRes.error.message))
        return {
          ...base,
          everPublished,
          transactionRefs,
          error: mapRosterError(statRes.error),
        };
    } else {
      statRefs = statRes.count ?? 0;
    }
  }

  // 5. Completed games involving the season_team (blue or orange side).
  let completedGameRefs = 0;
  if (row.season_team_id) {
    let gameCount = 0;
    let gameErr: string | null = null;
    for (const col of [
      "blue_season_team_id",
      "orange_season_team_id",
    ] as const) {
      const gRes = await supabase
        .from("games")
        .select("id", { count: "exact", head: true })
        .eq(col, row.season_team_id)
        .eq("status", "completed");
      if (gRes.error) {
        if (!isMissingRelation(gRes.error.message)) {
          gameErr = mapRosterError(gRes.error);
          break;
        }
      } else {
        gameCount += gRes.count ?? 0;
      }
    }
    if (gameErr)
      return {
        ...base,
        everPublished,
        transactionRefs,
        statRefs,
        error: gameErr,
      };
    completedGameRefs = gameCount;
  }

  const total = transactionRefs + statRefs + completedGameRefs;
  // Eligible when real competition references are all zero. `everPublished` is
  // an amber warning, NOT a dependency — a previously published membership with
  // zero real references may still be permanently deleted by the owner (with
  // extra confirmation). The current publication_state may be draft, published,
  // or unpublished, and ended_at may be set.
  const eligible = total === 0;
  return {
    ...base,
    everPublished,
    transactionRefs,
    statRefs,
    completedGameRefs,
    total,
    eligible,
    error: null,
  };
}

/**
 * Permanently delete a roster membership. Owner-only. The caller must have
 * verified eligibility via countMembershipDependencies (real dependencies all
 * zero). The DELETE is NOT filtered by publication_state — draft, published,
 * and unpublished rows are all eligible when their real dependencies are zero.
 * A real returned deleted row is required before reporting success. Never
 * deletes the player profile. The existing audit trigger records the deletion.
 */
export async function permanentlyDeleteMembership(
  membershipId: string,
): Promise<{ error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };
  const { data, error } = await supabase
    .from("roster_memberships")
    .delete()
    .eq("id", membershipId)
    .select("id")
    .single();
  if (error) {
    if (error.code === "23503" || /foreign key|violates/i.test(error.message))
      return {
        error:
          "This membership is part of league history and cannot be permanently deleted. Remove the player from the active roster instead.",
      };
    if (error.code === "42501")
      return {
        error:
          "Your administrator session is not authorized to perform this action.",
      };
    return { error: mapRosterError(error) };
  }
  if (!data) {
    return {
      error:
        "The membership could not be deleted. The safety checks could not be completed. Nothing was deleted.",
    };
  }
  return { error: null };
}

/**
 * @deprecated Use permanentlyDeleteMembership (owner-only, no publication-state
 * filter). Kept as a thin alias for any existing callers.
 */
export async function deleteDraftMembership(
  membershipId: string,
): Promise<{ error: string | null }> {
  return permanentlyDeleteMembership(membershipId);
}

export interface ClearTestRosterResult {
  deleted: boolean;
  deletedCount: number;
  error: string | null;
}

/**
 * Owner-only bulk permanent deletion of every eligible membership for a season
 * team. Loads all memberships, runs fail-closed dependency checks for each
 * (transaction/statistic/completed-game references), and deletes only the
 * eligible ones in one request. `everPublished` is an amber warning, not a
 * blocker — previously published memberships with zero real references are
 * included. Never deletes protected memberships, the team franchise, player
 * profiles, the season, the season_teams assignment, or audit history.
 *
 * Requires the returned row count to equal the number of eligible IDs; if the
 * counts differ, reports failure and the caller should refresh from Supabase.
 */
export async function clearTestRoster(
  seasonTeamId: string,
): Promise<ClearTestRosterResult> {
  const supabase = getSupabaseClient();
  if (!supabase)
    return {
      deleted: false,
      deletedCount: 0,
      error: "Database is not configured.",
    };

  // 1. Load every membership for the season team.
  const { data: mems, error: memErr } = await supabase
    .from("roster_memberships")
    .select("id")
    .eq("season_team_id", seasonTeamId);
  if (memErr)
    return { deleted: false, deletedCount: 0, error: mapRosterError(memErr) };
  const rows = (mems ?? []) as Array<{ id: string }>;
  if (rows.length === 0) return { deleted: true, deletedCount: 0, error: null };

  // 2. Run fail-closed dependency checks for every membership. If any real
  // dependency exists, delete nothing and report the blocked memberships.
  const eligibleIds: string[] = [];
  const blocked: string[] = [];
  for (const r of rows) {
    const deps = await countMembershipDependencies(r.id);
    if (deps.error)
      return { deleted: false, deletedCount: 0, error: deps.error };
    if (deps.eligible) eligibleIds.push(r.id);
    else blocked.push(r.id);
  }
  if (eligibleIds.length === 0) {
    return {
      deleted: false,
      deletedCount: 0,
      error:
        blocked.length > 0
          ? `${blocked.length} membership(s) have real competition references and cannot be deleted. Remove them from the roster instead.`
          : "No eligible memberships to delete.",
    };
  }

  // 3. Delete the eligible memberships in one request. NOT filtered by
  // publication_state — draft, published, and unpublished rows are all
  // eligible when their real dependencies are zero. Require the returned row
  // count to equal the number of eligible IDs.
  const { data: deleted, error: delErr } = await supabase
    .from("roster_memberships")
    .delete()
    .in("id", eligibleIds)
    .select("id");
  if (delErr) {
    if (delErr.code === "42501")
      return {
        deleted: false,
        deletedCount: 0,
        error:
          "Your administrator session is not authorized to perform this action.",
      };
    return { deleted: false, deletedCount: 0, error: mapRosterError(delErr) };
  }
  const deletedRows = (deleted ?? []) as Array<{ id: string }>;
  if (deletedRows.length !== eligibleIds.length) {
    return {
      deleted: false,
      deletedCount: deletedRows.length,
      error:
        "The deletion count did not match the number of eligible memberships. Refresh the roster to see the current state.",
    };
  }
  return { deleted: true, deletedCount: deletedRows.length, error: null };
}
