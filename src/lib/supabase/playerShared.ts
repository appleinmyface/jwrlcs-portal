/**
 * Shared player types, constants, and validation.
 *
 * This module has no dependency on ./players or ./playerMutations, which breaks
 * the circular import that previously prevented `createPlayer` from resolving
 * at module-link time. Both ./players (queries) and ./playerMutations
 * (mutations) import from here.
 */
import { getSupabaseClient } from "./client";

export type PublicationState = "draft" | "published" | "unpublished";

export type Platform =
  "epic" | "steam" | "playstation" | "xbox" | "nintendo" | "other";

export const PLATFORMS: Platform[] = [
  "epic",
  "steam",
  "playstation",
  "xbox",
  "nintendo",
  "other",
];

export const PUBLICATION_STATES: PublicationState[] = [
  "draft",
  "published",
  "unpublished",
];

export interface AdminPlayer {
  id: string;
  display_name: string;
  slug: string;
  discord_username: string | null;
  official_jwrl_rating: number | null;
  country_code: string | null;
  is_active: boolean;
  publication_state: PublicationState;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PlayerGameAccount {
  id: string;
  player_id: string;
  platform: Platform;
  platform_user_id: string;
  current_username: string;
  tracker_url: string | null;
  is_primary: boolean;
  is_active: boolean;
  is_public: boolean;
  verified_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PlayerUsernameAlias {
  id: string;
  player_id: string;
  username: string;
  platform: Platform | null;
  recorded_at: string | null;
}

export interface PlayerFormValues {
  display_name: string;
  slug: string;
  discord_username: string;
  official_jwrl_rating: number | null;
  country_code: string;
  is_active: boolean;
  publication_state: PublicationState;
}

export interface GameAccountFormValues {
  platform: Platform;
  platform_user_id: string;
  current_username: string;
  tracker_url: string;
  is_primary: boolean;
  is_active: boolean;
  is_public: boolean;
  /** Administrator-controlled verification flag (maps to verified_at). */
  verified: boolean;
}

/* ── validation ── */

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const COUNTRY_RE = /^[A-Z]{2}$/;

export function slugify(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export function validatePlayerForm(values: PlayerFormValues): string | null {
  const name = values.display_name.trim();
  if (!name) return "Display name is required.";
  if (name.length > 100) return "Display name must be 100 characters or fewer.";

  const slug = values.slug.trim();
  if (!slug) return "Slug is required.";
  if (!SLUG_RE.test(slug))
    return "Slug must be lowercase letters, numbers, and hyphens.";

  const discord = values.discord_username.trim();
  if (discord && discord.length > 100)
    return "Discord username must be 100 characters or fewer.";

  if (
    values.official_jwrl_rating !== null &&
    values.official_jwrl_rating !== undefined
  ) {
    if (!Number.isFinite(values.official_jwrl_rating))
      return "Official JWRL rating must be a number.";
    if (values.official_jwrl_rating < 0)
      return "Official JWRL rating cannot be negative.";
  }

  const cc = values.country_code.trim();
  if (cc && !COUNTRY_RE.test(cc))
    return "Country code must be exactly two uppercase letters (e.g. US).";

  if (!PUBLICATION_STATES.includes(values.publication_state))
    return "Invalid publication state.";

  return null;
}

export function validateGameAccountForm(
  values: GameAccountFormValues,
): string | null {
  if (!PLATFORMS.includes(values.platform)) return "Invalid platform.";
  if (!values.platform_user_id.trim())
    return "Platform account ID is required.";
  if (!values.current_username.trim()) return "Current username is required.";

  if (values.tracker_url.trim()) {
    try {
      const u = new URL(values.tracker_url.trim());
      if (u.protocol !== "https:" && u.protocol !== "http:")
        return "Tracker URL must be a valid http(s) URL.";
    } catch {
      return "Tracker URL must be a valid URL.";
    }
  }
  return null;
}

export async function checkPlayerConflicts(
  values: PlayerFormValues,
  excludeId?: string,
): Promise<string | null> {
  const supabase = getSupabaseClient();
  if (!supabase) return null;
  const nameLower = values.display_name.trim().toLowerCase();
  const slug = values.slug.trim().toLowerCase();
  const discord = values.discord_username.trim();

  // Check slug + display_name conflicts.
  const { data, error } = await supabase
    .from("players")
    .select("id, display_name, slug")
    .or(`display_name.ilike.${nameLower},slug.ilike.${slug}`);
  if (error || !data) return null;
  const conflict = (data as AdminPlayer[]).find((p) => p.id !== excludeId);
  if (conflict) {
    if (conflict.display_name?.toLowerCase() === nameLower)
      return `A player named "${conflict.display_name}" already exists.`;
    if (conflict.slug?.toLowerCase() === slug)
      return `Slug "${values.slug}" is already in use.`;
  }

  // Check discord_username uniqueness (case-insensitive, normalized).
  if (discord) {
    const { data: dData, error: dErr } = await supabase
      .from("players")
      .select("id, display_name, discord_username")
      .ilike("discord_username", discord);
    if (!dErr && dData) {
      const dConflict = (dData as AdminPlayer[]).find(
        (p) =>
          p.id !== excludeId &&
          (p.discord_username ?? "").toLowerCase() === discord.toLowerCase(),
      );
      if (dConflict)
        return `Discord username "${discord}" is already used by "${dConflict.display_name}".`;
    }
  }

  return null;
}

/**
 * Check for a global game-account conflict (platform + platform_user_id) or
 * an active duplicate platform + current_username across ALL players.
 * Used by the create/edit form to prevent duplicate accounts.
 * Returns a human-readable error string, or null if no conflict.
 */
export async function checkGlobalAccountConflict(
  platform: Platform,
  platformUserId: string,
  currentUsername: string,
  excludeAccountId?: string,
): Promise<string | null> {
  const supabase = getSupabaseClient();
  if (!supabase) return null;
  const pid = platformUserId.trim();

  // platform + platform_user_id conflict (global, any player).
  const { data: idData, error: idErr } = await supabase
    .from("player_game_accounts")
    .select("id, player_id, platform, platform_user_id, current_username")
    .eq("platform", platform)
    .eq("platform_user_id", pid);
  if (!idErr && idData) {
    const c = (idData as PlayerGameAccount[]).find(
      (a) => a.id !== excludeAccountId,
    );
    if (c)
      return `An account with platform "${platform}" and ID "${pid}" already exists.`;
  }

  // active platform + current_username conflict (global).
  const uname = currentUsername.trim();
  if (uname) {
    const { data: uData, error: uErr } = await supabase
      .from("player_game_accounts")
      .select("id, platform, current_username, is_active")
      .eq("platform", platform)
      .eq("current_username", uname)
      .eq("is_active", true);
    if (!uErr && uData) {
      const c = (uData as PlayerGameAccount[]).find(
        (a) => a.id !== excludeAccountId,
      );
      if (c)
        return `An active account with platform "${platform}" and gamer tag "${uname}" already exists.`;
    }
  }
  return null;
}

/**
 * Load the best primary game account for a player (for pre-populating the
 * edit form). Priority: active primary verified → active primary → active
 * verified → any active.
 */
export async function fetchPrimaryAccount(
  playerId: string,
): Promise<PlayerGameAccount | null> {
  const supabase = getSupabaseClient();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("player_game_accounts")
    .select("*")
    .eq("player_id", playerId)
    .eq("is_active", true)
    .order("is_primary", { ascending: false })
    .order("verified_at", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: true });
  if (error || !data || data.length === 0) return null;
  const accounts = data as PlayerGameAccount[];
  return (
    accounts.find((a) => a.is_primary && a.verified_at) ??
    accounts.find((a) => a.is_primary) ??
    accounts.find((a) => a.verified_at) ??
    accounts[0] ??
    null
  );
}
