/**
 * Player-management data layer — queries only.
 *
 * Shared types, constants, and validation live in ./playerShared (no circular
 * dependency). Mutations live in ./playerMutations and are re-exported here so
 * existing callers can import everything from this module.
 *
 * All reads use the authenticated Supabase client and rely on existing Row
 * Level Security policies. Uses the existing production tables exactly:
 *   players, player_game_accounts, player_username_aliases
 *
 * Platform account IDs are the stable identity. We never merge players using
 * fuzzy gamer-tag matching.
 */
import { getSupabaseClient } from "./client";
import { isSupabaseConfigured } from "./config";
import type {
  AdminPlayer,
  PlayerGameAccount,
  PlayerUsernameAlias,
} from "./playerShared";

// Re-export shared types/constants/validation so existing imports keep working.
export {
  type PublicationState,
  type Platform,
  PLATFORMS,
  PUBLICATION_STATES,
  type AdminPlayer,
  type PlayerGameAccount,
  type PlayerUsernameAlias,
  type PlayerFormValues,
  type GameAccountFormValues,
  slugify,
  validatePlayerForm,
  validateGameAccountForm,
  fetchPrimaryAccount,
} from "./playerShared";

/* ── queries ── */

export async function fetchAllPlayers(): Promise<{
  players: AdminPlayer[] | null;
  error: string | null;
}> {
  if (!isSupabaseConfigured)
    return { players: null, error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase) return { players: null, error: "Database is not configured." };

  const { data, error } = await supabase
    .from("players")
    .select("*")
    .order("display_name", { ascending: true });
  if (error) return { players: null, error: error.message };
  return { players: (data as AdminPlayer[]) ?? [], error: null };
}

export async function fetchPlayerDetail(playerId: string): Promise<{
  player: AdminPlayer | null;
  accounts: PlayerGameAccount[];
  aliases: PlayerUsernameAlias[];
  error: string | null;
}> {
  if (!isSupabaseConfigured)
    return {
      player: null,
      accounts: [],
      aliases: [],
      error: "Database is not configured.",
    };
  const supabase = getSupabaseClient();
  if (!supabase)
    return {
      player: null,
      accounts: [],
      aliases: [],
      error: "Database is not configured.",
    };

  const { data: player, error: pErr } = await supabase
    .from("players")
    .select("*")
    .eq("id", playerId)
    .maybeSingle();
  if (pErr)
    return { player: null, accounts: [], aliases: [], error: pErr.message };
  if (!player)
    return {
      player: null,
      accounts: [],
      aliases: [],
      error: "Player not found.",
    };

  const { data: accounts, error: aErr } = await supabase
    .from("player_game_accounts")
    .select("*")
    .eq("player_id", playerId)
    .order("is_primary", { ascending: false })
    .order("created_at", { ascending: true });
  if (aErr)
    return {
      player: player as AdminPlayer,
      accounts: [],
      aliases: [],
      error: aErr.message,
    };

  const { data: aliases } = await supabase
    .from("player_username_aliases")
    .select("*")
    .eq("player_id", playerId)
    .order("recorded_at", { ascending: false, nullsFirst: false });

  return {
    player: player as AdminPlayer,
    accounts: (accounts as PlayerGameAccount[]) ?? [],
    aliases: (aliases as PlayerUsernameAlias[]) ?? [],
    error: null,
  };
}

// Re-export mutations so callers can import everything from this module.
export {
  createPlayer,
  updatePlayer,
  createPlayerWithAccount,
  updatePlayerWithAccount,
  setPlayerActive,
  setPlayerPublication,
  deletePlayer,
  createGameAccount,
  updateGameAccount,
  setGameAccountActive,
  verifyGameAccount,
  deleteGameAccount,
} from "./playerMutations";
