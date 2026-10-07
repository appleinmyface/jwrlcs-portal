/**
 * Admin account-management data layer.
 *
 * Reads the `administrator_profiles` table (part of the JWRLCS Supabase
 * Foundation, already applied to production) to verify access to the account
 * routes. All authorization is enforced by Row Level Security: a user can only
 * read their own profile, and only owners can read all profiles. The invite
 * action is delegated to the `invite-administrator` Edge Function, which runs
 * with the service-role key server-side.
 *
 * No passwords, tokens, or service-role keys are ever stored or read here.
 */
import { getSupabaseClient } from "./client";
import {
  isSupabaseConfigured,
  supabaseUrl,
  supabasePublishableKey,
} from "./config";

export type AdministratorRole = "owner" | "administrator";

export interface AdministratorProfile {
  user_id: string;
  display_name: string;
  administrator_role: AdministratorRole;
  is_verified: boolean;
  verified_at: string | null;
  disabled_at: string | null;
}

export type AccountAccessStatus =
  | "loading"
  | "unconfigured"
  | "anonymous"
  | "unauthorized"
  | "disabled"
  | "access";

export interface AccountAccess {
  status: AccountAccessStatus;
  profile: AdministratorProfile | null;
  isOwner: boolean;
}

export const RESET_PASSWORD_REDIRECT =
  "https://jwrlcs-league.vibepreview.com/admin/reset-password";

/** Minimum password length enforced on every change/reset. */
export const MIN_PASSWORD_LENGTH = 12;

/**
 * Load the caller's administrator profile and determine their access status.
 * Access is granted only when verified, verified_at set, and not disabled.
 */
export async function loadAccountAccess(): Promise<AccountAccess> {
  if (!isSupabaseConfigured) {
    return { status: "unconfigured", profile: null, isOwner: false };
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { status: "unconfigured", profile: null, isOwner: false };
  }

  const { data: sessionData } = await supabase.auth.getSession();
  const session = sessionData.session;
  if (!session?.user) {
    return { status: "anonymous", profile: null, isOwner: false };
  }

  const { data, error } = await supabase
    .from("administrator_profiles")
    .select(
      "user_id, display_name, administrator_role, is_verified, verified_at, disabled_at",
    )
    .eq("user_id", session.user.id)
    .maybeSingle();

  if (error || !data) {
    return { status: "unauthorized", profile: null, isOwner: false };
  }

  const profile = data as AdministratorProfile;

  if (!profile.is_verified || !profile.verified_at || profile.disabled_at) {
    return { status: "disabled", profile, isOwner: false };
  }

  return {
    status: "access",
    profile,
    isOwner: profile.administrator_role === "owner",
  };
}

/** Send a password-reset email. Returns a neutral success regardless of result. */
export async function requestPasswordReset(
  email: string,
): Promise<{ error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: RESET_PASSWORD_REDIRECT,
  });
  // Neutral message: never reveal whether the email exists.
  if (error) return { error: null };
  return { error: null };
}

/** Validate a new password against the shared rules. */
export function validatePassword(
  password: string,
  confirm: string,
): string | null {
  if (!password) return "Enter a new password.";
  if (password.length < MIN_PASSWORD_LENGTH)
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  if (password !== confirm) return "Passwords do not match.";
  return null;
}

/** Update the signed-in user's password via Supabase Auth. */
export async function updatePassword(
  password: string,
): Promise<{ error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: error.message };
  return { error: null };
}

export interface InviteResult {
  error: string | null;
  notConfigured: boolean;
}

/**
 * Invite a new administrator via the invite-administrator Edge Function.
 * Sends only { email, displayName } and the caller's bearer token.
 */
export async function inviteAdministrator(
  email: string,
  displayName: string,
): Promise<InviteResult> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { error: "Database is not configured.", notConfigured: true };
  }

  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token;
  if (!token) {
    return {
      error: "You must be signed in to invite an administrator.",
      notConfigured: false,
    };
  }

  const fnUrl = `${supabaseUrl}/functions/v1/invite-administrator`;
  let res: Response;
  try {
    res = await fetch(fnUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        apikey: supabasePublishableKey,
      },
      body: JSON.stringify({ email, displayName }),
    });
  } catch {
    // Network / function-not-deployed.
    return {
      error: "Administrator invitations are not configured yet.",
      notConfigured: true,
    };
  }

  if (res.status === 404) {
    return {
      error: "Administrator invitations are not configured yet.",
      notConfigured: true,
    };
  }

  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg =
      (body && typeof body.error === "string" && body.error) ||
      "Unable to send the invitation.";
    return { error: msg, notConfigured: false };
  }

  return { error: null, notConfigured: false };
}
