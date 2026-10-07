/**
 * Player-management mutations — player CRUD and game-account management.
 *
 * All writes use the authenticated Supabase client and rely on existing Row
 * Level Security policies. No service-role key, secret, or Edge Function is
 * used. Audit entries are created by existing database triggers.
 */
import { getSupabaseClient } from "./client";
import { isSupabaseConfigured } from "./config";
import {
  checkPlayerConflicts,
  checkGlobalAccountConflict,
  fetchPrimaryAccount,
  validateGameAccountForm,
  type AdminPlayer,
  type GameAccountFormValues,
  type PlayerFormValues,
  type PlayerGameAccount,
  type Platform,
  type PublicationState,
} from "./playerShared";

function buildPlayerRow(values: PlayerFormValues) {
  const now = new Date().toISOString();
  const isPublishing = values.publication_state === "published";
  const discord = values.discord_username.trim();
  return {
    display_name: values.display_name.trim(),
    slug: values.slug.trim().toLowerCase(),
    discord_username: discord ? discord : null,
    official_jwrl_rating:
      values.official_jwrl_rating === null ||
      values.official_jwrl_rating === undefined ||
      !Number.isFinite(values.official_jwrl_rating)
        ? null
        : values.official_jwrl_rating,
    country_code: values.country_code.trim() || null,
    is_active: values.is_active,
    publication_state: values.publication_state,
    published_at: isPublishing ? now : null,
  };
}

export async function createPlayer(
  values: PlayerFormValues,
): Promise<{ error: string | null; player: AdminPlayer | null }> {
  if (!isSupabaseConfigured)
    return { error: "Database is not configured.", player: null };
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured.", player: null };

  const conflict = await checkPlayerConflicts(values);
  if (conflict) return { error: conflict, player: null };

  const { data, error } = await supabase
    .from("players")
    .insert(buildPlayerRow(values))
    .select()
    .single();
  if (error) return { error: error.message, player: null };
  return { error: null, player: (data as AdminPlayer) ?? null };
}

export async function updatePlayer(
  id: string,
  values: PlayerFormValues,
): Promise<{ error: string | null; player: AdminPlayer | null }> {
  if (!isSupabaseConfigured)
    return { error: "Database is not configured.", player: null };
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured.", player: null };

  const conflict = await checkPlayerConflicts(values, id);
  if (conflict) return { error: conflict, player: null };

  const { data, error } = await supabase
    .from("players")
    .update(buildPlayerRow(values))
    .eq("id", id)
    .select()
    .single();
  if (error) return { error: error.message, player: null };
  return { error: null, player: (data as AdminPlayer) ?? null };
}

/**
 * Create a player profile and optionally a primary game account in one
 * workflow. If the account insert fails, the newly created player row is
 * rolled back. Never reports success unless every requested operation
 * succeeds. Account fields are validated and checked for global conflicts
 * (platform + platform_user_id, active platform + current_username) before
 * any insert.
 */
export async function createPlayerWithAccount(
  values: PlayerFormValues,
  account: GameAccountFormValues | null,
): Promise<{
  error: string | null;
  player: AdminPlayer | null;
  account: PlayerGameAccount | null;
}> {
  if (!isSupabaseConfigured)
    return {
      error: "Database is not configured.",
      player: null,
      account: null,
    };
  const supabase = getSupabaseClient();
  if (!supabase)
    return {
      error: "Database is not configured.",
      player: null,
      account: null,
    };

  // Validate account fields if an account is being added.
  if (account) {
    const vErr = validateGameAccountForm(account);
    if (vErr) return { error: vErr, player: null, account: null };
    const conflict = await checkGlobalAccountConflict(
      account.platform,
      account.platform_user_id,
      account.current_username,
    );
    if (conflict) return { error: conflict, player: null, account: null };
  }

  // 1. Insert the player.
  const { data: pData, error: pErr } = await supabase
    .from("players")
    .insert(buildPlayerRow(values))
    .select()
    .single();
  if (pErr) return { error: pErr.message, player: null, account: null };
  const player = pData as AdminPlayer;

  // 2. If no account requested, done.
  if (!account) return { error: null, player, account: null };

  // 3. Insert the primary game account.
  const acctPayload = {
    ...buildAccountRow(account),
    player_id: player.id,
    is_primary: true,
    is_active: true,
    is_public: account.is_public,
  };
  const { data: aData, error: aErr } = await supabase
    .from("player_game_accounts")
    .insert(acctPayload)
    .select()
    .single();

  if (aErr) {
    // Roll back the player row.
    await supabase.from("players").delete().eq("id", player.id);
    return { error: aErr.message, player: null, account: null };
  }
  return { error: null, player, account: (aData as PlayerGameAccount) ?? null };
}

/**
 * Update a player profile and optionally create or update their primary game
 * account. If the player has an existing primary account, it is updated by its
 * stable UUID (no duplicate created). If they have none, a new primary account
 * is created. Account fields are validated and checked for global conflicts
 * excluding the existing account's own ID.
 */
export async function updatePlayerWithAccount(
  id: string,
  values: PlayerFormValues,
  account: GameAccountFormValues | null,
): Promise<{
  error: string | null;
  player: AdminPlayer | null;
  account: PlayerGameAccount | null;
}> {
  if (!isSupabaseConfigured)
    return {
      error: "Database is not configured.",
      player: null,
      account: null,
    };
  const supabase = getSupabaseClient();
  if (!supabase)
    return {
      error: "Database is not configured.",
      player: null,
      account: null,
    };

  // Validate account fields if provided.
  if (account) {
    const vErr = validateGameAccountForm(account);
    if (vErr) return { error: vErr, player: null, account: null };
  }

  // 1. Update the player profile.
  const { data: pData, error: pErr } = await supabase
    .from("players")
    .update(buildPlayerRow(values))
    .eq("id", id)
    .select()
    .single();
  if (pErr) return { error: pErr.message, player: null, account: null };
  const player = pData as AdminPlayer;

  // 2. If no account section, done.
  if (!account) return { error: null, player, account: null };

  // 3. Find existing primary account.
  const existing = await fetchPrimaryAccount(id);

  if (existing) {
    // Update by stable UUID — no duplicate.
    const conflict = await checkGlobalAccountConflict(
      account.platform,
      account.platform_user_id,
      account.current_username,
      existing.id,
    );
    if (conflict) return { error: conflict, player, account: null };

    const patch = {
      platform: account.platform,
      platform_user_id: account.platform_user_id.trim(),
      current_username: account.current_username.trim(),
      tracker_url: account.tracker_url.trim() || null,
      is_primary: true,
      is_active: account.is_active,
      is_public: account.is_public,
      verified_at: account.verified ? new Date().toISOString() : null,
    };
    const { data: aData, error: aErr } = await supabase
      .from("player_game_accounts")
      .update(patch)
      .eq("id", existing.id)
      .select()
      .single();
    if (aErr) return { error: aErr.message, player, account: null };
    return {
      error: null,
      player,
      account: (aData as PlayerGameAccount) ?? null,
    };
  }

  // No existing account — create a new primary.
  const conflict = await checkGlobalAccountConflict(
    account.platform,
    account.platform_user_id,
    account.current_username,
  );
  if (conflict) return { error: conflict, player, account: null };

  const acctPayload = {
    ...buildAccountRow(account),
    player_id: id,
    is_primary: true,
    is_active: true,
    is_public: account.is_public,
  };
  const { data: aData, error: aErr } = await supabase
    .from("player_game_accounts")
    .insert(acctPayload)
    .select()
    .single();
  if (aErr) return { error: aErr.message, player, account: null };
  return { error: null, player, account: (aData as PlayerGameAccount) ?? null };
}

export async function setPlayerActive(
  id: string,
  active: boolean,
): Promise<{ error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };
  const { error } = await supabase
    .from("players")
    .update({ is_active: active })
    .eq("id", id);
  return { error: error ? error.message : null };
}

export async function setPlayerPublication(
  id: string,
  state: PublicationState,
): Promise<{ error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { publication_state: state };
  patch.published_at = state === "published" ? now : null;
  const { error } = await supabase.from("players").update(patch).eq("id", id);
  return { error: error ? error.message : null };
}

export async function deletePlayer(
  id: string,
): Promise<{ error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };
  const { error } = await supabase.from("players").delete().eq("id", id);
  if (error) {
    if (/foreign key|violates/i.test(error.message)) {
      return {
        error:
          "This player is referenced by roster, statistics, or transaction records and cannot be deleted. Deactivate the player instead.",
      };
    }
    return { error: error.message };
  }
  return { error: null };
}

/* ── game accounts ── */

export async function checkAccountConflict(
  playerId: string,
  platform: Platform,
  platformUserId: string,
  excludeId?: string,
): Promise<string | null> {
  const supabase = getSupabaseClient();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("player_game_accounts")
    .select("id, platform, platform_user_id")
    .eq("player_id", playerId)
    .eq("platform", platform)
    .eq("platform_user_id", platformUserId.trim());
  if (error || !data) return null;
  const conflict = (data as PlayerGameAccount[]).find(
    (a) => a.id !== excludeId,
  );
  if (conflict)
    return "An account with this platform and account ID already exists for this player.";
  return null;
}

async function clearOtherPrimary(playerId: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  await supabase
    .from("player_game_accounts")
    .update({ is_primary: false })
    .eq("player_id", playerId)
    .eq("is_primary", true);
}

function buildAccountRow(values: GameAccountFormValues) {
  return {
    platform: values.platform,
    platform_user_id: values.platform_user_id.trim(),
    current_username: values.current_username.trim(),
    tracker_url: values.tracker_url.trim() || null,
    is_primary: values.is_primary,
    is_active: values.is_active,
    is_public: values.is_public,
    verified_at: values.verified ? new Date().toISOString() : null,
  };
}

export async function createGameAccount(
  playerId: string,
  values: GameAccountFormValues,
): Promise<{ error: string | null; account: PlayerGameAccount | null }> {
  if (!isSupabaseConfigured)
    return { error: "Database is not configured.", account: null };
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured.", account: null };

  const vErr = validateGameAccountForm(values);
  if (vErr) return { error: vErr, account: null };

  const conflict = await checkAccountConflict(
    playerId,
    values.platform,
    values.platform_user_id,
  );
  if (conflict) return { error: conflict, account: null };

  if (values.is_primary) await clearOtherPrimary(playerId);

  const { data, error } = await supabase
    .from("player_game_accounts")
    .insert({ ...buildAccountRow(values), player_id: playerId })
    .select()
    .single();
  if (error) return { error: error.message, account: null };
  return { error: null, account: (data as PlayerGameAccount) ?? null };
}

export async function updateGameAccount(
  id: string,
  playerId: string,
  values: GameAccountFormValues,
): Promise<{ error: string | null; account: PlayerGameAccount | null }> {
  if (!isSupabaseConfigured)
    return { error: "Database is not configured.", account: null };
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured.", account: null };

  const vErr = validateGameAccountForm(values);
  if (vErr) return { error: vErr, account: null };

  const conflict = await checkAccountConflict(
    playerId,
    values.platform,
    values.platform_user_id,
    id,
  );
  if (conflict) return { error: conflict, account: null };

  if (values.is_primary) await clearOtherPrimary(playerId);

  const { data, error } = await supabase
    .from("player_game_accounts")
    .update(buildAccountRow(values))
    .eq("id", id)
    .select()
    .single();
  if (error) return { error: error.message, account: null };
  return { error: null, account: (data as PlayerGameAccount) ?? null };
}

export async function setGameAccountActive(
  id: string,
  active: boolean,
): Promise<{ error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };
  const { error } = await supabase
    .from("player_game_accounts")
    .update({ is_active: active })
    .eq("id", id);
  return { error: error ? error.message : null };
}

export async function verifyGameAccount(
  id: string,
): Promise<{ error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };
  const { error } = await supabase
    .from("player_game_accounts")
    .update({ verified_at: new Date().toISOString() })
    .eq("id", id);
  return { error: error ? error.message : null };
}

export async function deleteGameAccount(
  id: string,
): Promise<{ error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };
  const { error } = await supabase
    .from("player_game_accounts")
    .delete()
    .eq("id", id);
  if (error) {
    if (/foreign key|violates/i.test(error.message)) {
      return {
        error:
          "This account is referenced by history records and cannot be deleted. Deactivate it instead.",
      };
    }
    return { error: error.message };
  }
  return { error: null };
}
