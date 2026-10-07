/**
 * Player permanent-deletion data layer.
 *
 * Removes a player profile together with its automatically-removable identity
 * records (game accounts + username aliases), while protecting real league
 * history (roster memberships, player game statistics, transactions).
 *
 * All writes use the authenticated Supabase client and existing Row Level
 * Security. No service-role key, secret, Edge Function, or manual audit inserts
 * are used — audit entries are created by existing database triggers.
 */
import { getSupabaseClient } from "./client";
import { isSupabaseConfigured } from "./config";
import type { PlayerGameAccount } from "./playerShared";

export interface PlayerDependencyCounts {
  /** Protected: roster_memberships.player_id */
  rosterMemberships: number;
  /** Protected: player_game_statistics.player_id */
  playerGameStatistics: number;
  /** Protected: transactions.player_id */
  transactions: number;
  /** Auto-removable: player_game_accounts.player_id */
  playerGameAccounts: number;
  /** Auto-removable: username aliases linked through game account IDs */
  usernameAliases: number;
}

export interface PlayerRemovalContext {
  counts: PlayerDependencyCounts;
  accounts: PlayerGameAccount[];
  /** True when any protected dependency query failed (fail-closed). */
  queryFailed: boolean;
  queryError: string | null;
}

export interface PlayerDeletionResult {
  error: string | null;
  deletedPlayerId: string | null;
  deletedAccountIds: string[];
  deletedAliasIds: string[];
  /** Partial-cleanup state if the final player delete failed. */
  partialCleanup: boolean;
}

function mapDbError(error: {
  code?: string;
  message: string;
  details?: string;
  hint?: string;
}): string {
  if (error.code === "23503")
    return "This player is referenced by league history and cannot be deleted.";
  if (error.code === "42501")
    return "Your administrator session is not authorized to delete players.";
  return [error.message, error.details, error.hint].filter(Boolean).join(" — ");
}

/**
 * Load all dependency counts and game accounts for a player.
 * Fail-closed: any failed protected-dependency query sets queryFailed=true and
 * blocks deletion. Never converts a failed query into zero.
 */
export async function fetchPlayerRemovalContext(
  playerId: string,
): Promise<PlayerRemovalContext> {
  if (!isSupabaseConfigured)
    return {
      counts: emptyCounts(),
      accounts: [],
      queryFailed: true,
      queryError: "Database is not configured.",
    };
  const supabase = getSupabaseClient();
  if (!supabase)
    return {
      counts: emptyCounts(),
      accounts: [],
      queryFailed: true,
      queryError: "Database is not configured.",
    };

  const counts = emptyCounts();
  let queryFailed = false;
  let queryError: string | null = null;

  // Protected: roster_memberships
  const { count: rosterCount, error: rErr } = await supabase
    .from("roster_memberships")
    .select("id", { count: "exact", head: true })
    .eq("player_id", playerId);
  if (rErr) {
    queryFailed = true;
    queryError = rErr.message;
  } else {
    counts.rosterMemberships = rosterCount ?? 0;
  }

  // Protected: player_game_statistics
  const { count: statCount, error: sErr } = await supabase
    .from("player_game_statistics")
    .select("id", { count: "exact", head: true })
    .eq("player_id", playerId);
  if (sErr) {
    queryFailed = true;
    queryError = sErr.message;
  } else {
    counts.playerGameStatistics = statCount ?? 0;
  }

  // Protected: transactions
  const { count: txCount, error: tErr } = await supabase
    .from("transactions")
    .select("id", { count: "exact", head: true })
    .eq("player_id", playerId);
  if (tErr) {
    queryFailed = true;
    queryError = tErr.message;
  } else {
    counts.transactions = txCount ?? 0;
  }

  // Auto-removable: player_game_accounts (full rows, needed for alias lookup)
  const { data: accounts, error: aErr } = await supabase
    .from("player_game_accounts")
    .select("*")
    .eq("player_id", playerId);
  if (aErr) {
    queryFailed = true;
    queryError = aErr.message;
    return {
      counts,
      accounts: [],
      queryFailed,
      queryError,
    };
  }
  const accountRows = (accounts as PlayerGameAccount[]) ?? [];
  counts.playerGameAccounts = accountRows.length;

  // Auto-removable: username aliases linked through those account IDs
  const accountIds = accountRows.map((a) => a.id);
  if (accountIds.length > 0) {
    const { count: aliasCount, error: alErr } = await supabase
      .from("player_username_aliases")
      .select("id", { count: "exact", head: true })
      .in("player_game_account_id", accountIds);
    if (alErr) {
      queryFailed = true;
      queryError = alErr.message;
    } else {
      counts.usernameAliases = aliasCount ?? 0;
    }
  }

  return { counts, accounts: accountRows, queryFailed, queryError };
}

export function isPlayerDeletable(ctx: PlayerRemovalContext): boolean {
  if (ctx.queryFailed) return false;
  return (
    ctx.counts.rosterMemberships === 0 &&
    ctx.counts.playerGameStatistics === 0 &&
    ctx.counts.transactions === 0
  );
}

/**
 * Permanently delete a player and its auto-removable identity records.
 *
 * Re-checks protected dependencies immediately before deletion. Deletion order:
 *   1. username aliases (by account IDs)
 *   2. player_game_accounts
 *   3. players
 *
 * Reports success only after the player row is returned. If alias/account
 * cleanup succeeds but the final player delete fails, returns partialCleanup
 * with the removed IDs so the UI can refresh and show the current state.
 */
export async function deletePlayerPermanently(
  playerId: string,
): Promise<PlayerDeletionResult> {
  if (!isSupabaseConfigured)
    return {
      error: "Database is not configured.",
      deletedPlayerId: null,
      deletedAccountIds: [],
      deletedAliasIds: [],
      partialCleanup: false,
    };
  const supabase = getSupabaseClient();
  if (!supabase)
    return {
      error: "Database is not configured.",
      deletedPlayerId: null,
      deletedAccountIds: [],
      deletedAliasIds: [],
      partialCleanup: false,
    };

  // Re-check protected dependencies immediately before deletion.
  const ctx = await fetchPlayerRemovalContext(playerId);
  if (ctx.queryFailed) {
    return {
      error:
        "Deletion safety checks could not be completed. Nothing was deleted." +
        (ctx.queryError ? ` (${ctx.queryError})` : ""),
      deletedPlayerId: null,
      deletedAccountIds: [],
      deletedAliasIds: [],
      partialCleanup: false,
    };
  }
  if (
    ctx.counts.rosterMemberships > 0 ||
    ctx.counts.playerGameStatistics > 0 ||
    ctx.counts.transactions > 0
  ) {
    return {
      error:
        "This player is referenced by roster, statistic, or transaction history and cannot be permanently deleted. Deactivate or unpublish the player instead.",
      deletedPlayerId: null,
      deletedAccountIds: [],
      deletedAliasIds: [],
      partialCleanup: false,
    };
  }

  const accountIds = ctx.accounts.map((a) => a.id);
  const deletedAliasIds: string[] = [];
  const deletedAccountIds: string[] = [];

  // 1. Delete username aliases linked through account IDs (skip if none).
  if (accountIds.length > 0) {
    const { data: aliasRows, error: alErr } = await supabase
      .from("player_username_aliases")
      .delete()
      .in("player_game_account_id", accountIds)
      .select("id");
    if (alErr) {
      return {
        error: `Failed to remove username aliases: ${mapDbError(alErr)}`,
        deletedPlayerId: null,
        deletedAccountIds: [],
        deletedAliasIds: [],
        partialCleanup: false,
      };
    }
    for (const r of (aliasRows as { id: string }[]) ?? []) {
      deletedAliasIds.push(r.id);
    }
  }

  // 2. Delete every player_game_accounts row.
  const { data: accountRows, error: aErr } = await supabase
    .from("player_game_accounts")
    .delete()
    .eq("player_id", playerId)
    .select("id");
  if (aErr) {
    return {
      error: `Removed ${deletedAliasIds.length} alias(es) but failed to remove game accounts: ${mapDbError(aErr)}`,
      deletedPlayerId: null,
      deletedAccountIds: deletedAliasIds.length > 0 ? [] : [],
      deletedAliasIds,
      partialCleanup: deletedAliasIds.length > 0,
    };
  }
  for (const r of (accountRows as { id: string }[]) ?? []) {
    deletedAccountIds.push(r.id);
  }

  // 3. Delete the players row.
  const { data: playerRow, error: pErr } = await supabase
    .from("players")
    .delete()
    .eq("id", playerId)
    .select("id, display_name")
    .single();
  if (pErr || !playerRow) {
    const msg = pErr ? mapDbError(pErr) : "Player deletion returned no record.";
    return {
      error: `Removed ${deletedAccountIds.length} account(s) and ${deletedAliasIds.length} alias(es), but the player profile could not be deleted: ${msg}`,
      deletedPlayerId: null,
      deletedAccountIds,
      deletedAliasIds,
      partialCleanup: true,
    };
  }

  return {
    error: null,
    deletedPlayerId: (playerRow as { id: string }).id,
    deletedAccountIds,
    deletedAliasIds,
    partialCleanup: false,
  };
}

function emptyCounts(): PlayerDependencyCounts {
  return {
    rosterMemberships: 0,
    playerGameStatistics: 0,
    transactions: 0,
    playerGameAccounts: 0,
    usernameAliases: 0,
  };
}
