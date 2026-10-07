/**
 * Season-team removal mutations — count dependencies, delete a draft
 * assignment, and unpublish. Membership removal lives in ./rosterRemovals.
 *
 * All writes use the authenticated Supabase client and rely on existing Row
 * Level Security policies. No service-role key, secret, or Edge Function.
 * Audit entries are created by existing database triggers.
 *
 * DELETION SAFETY: every dependency query is fail-closed. A failed query is
 * NEVER converted to zero, and a failed check blocks deletion entirely.
 */
import { getSupabaseClient } from "./client";
import { mapRosterError } from "./rosterMutations";

export interface SeasonTeamDeps {
  deps: Record<string, number>;
  total: number;
  error: string | null;
}

/** True when an error means the relation/column genuinely does not exist. */
function isMissingRelation(message: string | undefined): boolean {
  return /PGRST205|42703|42P01|relation .* does not exist|column .* does not exist/i.test(
    message ?? "",
  );
}

/**
 * Count all dependent records that reference a season_teams assignment, so the
 * admin can be warned before permanent deletion. Only draft assignments with
 * zero dependencies may be hard-deleted. Fail-closed: any query error blocks
 * deletion and is never converted to zero.
 */
export async function countSeasonTeamDependencies(
  seasonTeamId: string,
): Promise<SeasonTeamDeps> {
  const supabase = getSupabaseClient();
  if (!supabase)
    return { deps: {}, total: 0, error: "Database is not configured." };
  const deps: Record<string, number> = {
    roster_memberships: 0,
    matches_home: 0,
    matches_away: 0,
    matches_winner: 0,
    games_blue: 0,
    games_orange: 0,
    games_winner: 0,
    player_game_statistics: 0,
    transactions_from: 0,
    transactions_to: 0,
    power_ranking_entries: 0,
  };

  // Run each count query in sequence. Fail-closed: a real query error returns
  // immediately and blocks deletion. A relation/column that genuinely does not
  // exist in this project (PGRST205/42703/42P01) is treated as zero references.
  const queries: Array<{
    key: string;
    run: () => PromiseLike<{ count: number | null; error: unknown }>;
  }> = [
    {
      key: "roster_memberships",
      run: () =>
        supabase
          .from("roster_memberships")
          .select("id", { count: "exact", head: true })
          .eq("season_team_id", seasonTeamId),
    },
    {
      key: "matches_home",
      run: () =>
        supabase
          .from("matches")
          .select("id", { count: "exact", head: true })
          .eq("home_season_team_id", seasonTeamId),
    },
    {
      key: "matches_away",
      run: () =>
        supabase
          .from("matches")
          .select("id", { count: "exact", head: true })
          .eq("away_season_team_id", seasonTeamId),
    },
    {
      key: "matches_winner",
      run: () =>
        supabase
          .from("matches")
          .select("id", { count: "exact", head: true })
          .eq("winner_season_team_id", seasonTeamId),
    },
    {
      key: "games_blue",
      run: () =>
        supabase
          .from("games")
          .select("id", { count: "exact", head: true })
          .eq("blue_season_team_id", seasonTeamId),
    },
    {
      key: "games_orange",
      run: () =>
        supabase
          .from("games")
          .select("id", { count: "exact", head: true })
          .eq("orange_season_team_id", seasonTeamId),
    },
    {
      key: "games_winner",
      run: () =>
        supabase
          .from("games")
          .select("id", { count: "exact", head: true })
          .eq("winner_season_team_id", seasonTeamId),
    },
    {
      key: "player_game_statistics",
      run: () =>
        supabase
          .from("player_game_statistics")
          .select("id", { count: "exact", head: true })
          .eq("season_team_id", seasonTeamId),
    },
    {
      key: "transactions_from",
      run: () =>
        supabase
          .from("transactions")
          .select("id", { count: "exact", head: true })
          .eq("from_season_team_id", seasonTeamId),
    },
    {
      key: "transactions_to",
      run: () =>
        supabase
          .from("transactions")
          .select("id", { count: "exact", head: true })
          .eq("to_season_team_id", seasonTeamId),
    },
    {
      key: "power_ranking_entries",
      run: () =>
        supabase
          .from("power_ranking_entries")
          .select("id", { count: "exact", head: true })
          .eq("team_id", seasonTeamId),
    },
  ];

  let total = 0;
  for (const { key, run } of queries) {
    const res = await run();
    const e = res.error as { code?: string; message?: string } | null;
    if (e) {
      if (e.code === "42501")
        return {
          deps,
          total: 0,
          error:
            "Your administrator session is not authorized to perform this action.",
        };
      if (isMissingRelation(e.message)) {
        deps[key] = 0;
        continue;
      }
      return { deps, total: 0, error: e.message ?? "Dependency check failed." };
    }
    deps[key] = res.count ?? 0;
    total += res.count ?? 0;
  }
  return { deps, total, error: null };
}

/**
 * Permanently delete a season_teams assignment. Owner-only. Allowed for rows
 * with zero dependencies (verified by the caller via countSeasonTeamDependencies)
 * regardless of publication_state (draft, published, or unpublished). The
 * DELETE is NOT filtered by publication_state. A real returned deleted row is
 * required before reporting success. Never deletes the teams franchise,
 * seasons, players, or audit_log.
 */
export async function permanentlyDeleteSeasonTeam(
  seasonTeamId: string,
): Promise<{ error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };
  const { data, error } = await supabase
    .from("season_teams")
    .delete()
    .eq("id", seasonTeamId)
    .select("id")
    .single();
  if (error) {
    if (error.code === "23503" || /foreign key|violates/i.test(error.message))
      return {
        error:
          "This team assignment contains roster or competition history and cannot be permanently deleted.",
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
        "The team assignment could not be deleted. The safety checks could not be completed. Nothing was deleted.",
    };
  }
  return { error: null };
}

/**
 * @deprecated Use permanentlyDeleteSeasonTeam (owner-only, no publication-state
 * filter). Kept as a thin alias for any existing callers.
 */
export async function deleteSeasonTeam(
  seasonTeamId: string,
): Promise<{ error: string | null }> {
  return permanentlyDeleteSeasonTeam(seasonTeamId);
}

/**
 * Unpublish a season-team assignment without deleting any history. Updates
 * season_teams to unpublished and clears published_at. Active roster
 * memberships are handled individually by the admin, never in bulk here.
 * Returns the updated row; throws/maps errors so failures are never silent.
 */
export async function unpublishSeasonTeam(
  seasonTeamId: string,
): Promise<{ error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };
  const { data, error } = await supabase
    .from("season_teams")
    .update({ publication_state: "unpublished", published_at: null })
    .eq("id", seasonTeamId)
    .select("id, publication_state, published_at")
    .single();
  if (error) {
    if (error.code === "42501")
      return {
        error:
          "Your administrator session is not authorized to perform this action.",
      };
    return { error: mapRosterError(error) };
  }
  if (!data) return { error: "The team assignment could not be unpublished." };
  return { error: null };
}

/**
 * Publish or republish a season-team assignment. Sets publication_state to
 * published and published_at to the current timestamp. Returns the updated
 * row; throws/maps errors so failures are never silent.
 */
export async function publishSeasonTeam(
  seasonTeamId: string,
): Promise<{ error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };
  const { data, error } = await supabase
    .from("season_teams")
    .update({
      publication_state: "published",
      published_at: new Date().toISOString(),
    })
    .eq("id", seasonTeamId)
    .select("id, publication_state, published_at")
    .single();
  if (error) {
    if (error.code === "42501")
      return {
        error:
          "Your administrator session is not authorized to perform this action.",
      };
    return { error: mapRosterError(error) };
  }
  if (!data) return { error: "The team assignment could not be published." };
  return { error: null };
}

export interface SeasonTeamEditValues {
  group_code: string | null;
  group_seed: number | null;
  playoff_seed: number | null;
  roster_locked_at: string | null;
}

/**
 * Edit the editable fields of a season-team assignment: group code, group
 * seed, playoff seed, and roster-locked date/time. Identity fields (id,
 * team_id, season_id, created_at) and publication_state/published_at are never
 * changed here — publishing remains a separate confirmed action. Returns the
 * updated row; throws/maps errors.
 */
export async function editSeasonTeam(
  seasonTeamId: string,
  values: SeasonTeamEditValues,
): Promise<{ error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };
  if (values.group_seed !== null && values.group_seed < 0)
    return { error: "Group seed cannot be negative." };
  if (values.playoff_seed !== null && values.playoff_seed < 0)
    return { error: "Playoff seed cannot be negative." };
  const { data, error } = await supabase
    .from("season_teams")
    .update({
      group_code: values.group_code?.trim() || null,
      group_seed: values.group_seed,
      playoff_seed: values.playoff_seed,
      roster_locked_at: values.roster_locked_at
        ? new Date(values.roster_locked_at).toISOString()
        : null,
    })
    .eq("id", seasonTeamId)
    .select(
      "id, group_code, group_seed, playoff_seed, roster_locked_at, publication_state, published_at",
    )
    .single();
  if (error) {
    if (error.code === "42501")
      return {
        error:
          "Your administrator session is not authorized to perform this action.",
      };
    return { error: mapRosterError(error) };
  }
  if (!data) return { error: "The team assignment could not be updated." };
  return { error: null };
}

export interface ForceDeleteResult {
  deleted: boolean;
  deletedMembershipCount: number;
  error: string | null;
}

/**
 * Owner-only RPC that force-deletes a draft season-team assignment together
 * with its unused draft roster memberships. The database function
 * `force_delete_draft_season_team` performs all the work and safety checks
 * server-side; the frontend only invokes it with the authenticated session.
 *
 * No service-role key is used — this relies on the caller's authenticated
 * Supabase session and existing RLS policies. Never reports success unless
 * the RPC returns `deleted: true`.
 */
export async function forceDeleteDraftSeasonTeam(
  seasonTeamId: string,
  confirmationTeamName: string,
): Promise<ForceDeleteResult> {
  const supabase = getSupabaseClient();
  if (!supabase)
    return {
      deleted: false,
      deletedMembershipCount: 0,
      error: "Database is not configured.",
    };

  const { data, error } = await supabase.rpc("force_delete_draft_season_team", {
    p_season_team_id: seasonTeamId,
    p_confirmation_team_name: confirmationTeamName,
  });

  if (error) {
    const code = error.code ?? "";
    if (code === "42501")
      return {
        deleted: false,
        deletedMembershipCount: 0,
        error: "Only the verified owner can force-delete a draft roster.",
      };
    if (code === "23503" || /foreign key|violates/i.test(error.message ?? ""))
      return {
        deleted: false,
        deletedMembershipCount: 0,
        error:
          "This roster contains protected competition history and cannot be force-deleted.",
      };
    const parts = [error.message];
    if (error.details) parts.push(`Details: ${error.details}`);
    if (error.hint) parts.push(`Hint: ${error.hint}`);
    if (code) parts.push(`Code: ${code}`);
    return {
      deleted: false,
      deletedMembershipCount: 0,
      error: parts.join(" · "),
    };
  }

  const result = (data ?? {}) as {
    deleted?: boolean;
    deleted_membership_count?: number;
  };
  if (!result.deleted) {
    return {
      deleted: false,
      deletedMembershipCount: 0,
      error:
        "The typed team name does not match, or the roster could not be force-deleted.",
    };
  }

  return {
    deleted: true,
    deletedMembershipCount: result.deleted_membership_count ?? 0,
    error: null,
  };
}
