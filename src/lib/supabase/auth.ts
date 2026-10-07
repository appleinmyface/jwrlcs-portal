/**
 * Authentication + authorization context for JWRLCS administrators.
 *
 * Authorization model:
 *   A user may access admin routes only when ALL of the following are true:
 *     1. The user is authenticated (valid Supabase Auth session).
 *     2. A corresponding `administrator_profiles` row exists for their user_id.
 *     3. administrator_role is 'owner' or 'administrator'.
 *     4. is_verified = true.
 *     5. verified_at is not null.
 *     6. disabled_at is null.
 *
 * The role is never trusted from the frontend alone — it is read from the
 * `administrator_profiles` table, which is protected by Row Level Security so
 * a user can only read their own profile (and owners can read all).
 */
import {
  createContext,
  createElement,
  useContext,
  useEffect,
  useState,
  useCallback,
  type ReactNode,
} from "react";
import type { Session, User } from "@supabase/supabase-js";
import { getSupabaseClient } from "./client";
import { isSupabaseConfigured } from "./config";

export type AdministratorRole = "owner" | "administrator";

export interface AdminProfile {
  user_id: string;
  display_name: string;
  administrator_role: AdministratorRole;
  is_verified: boolean;
  verified_at: string | null;
  disabled_at: string | null;
}

export type AuthStatus =
  | "loading"
  | "unconfigured"
  | "anonymous"
  | "authenticated-non-admin"
  | "admin";

interface AuthContextValue {
  status: AuthStatus;
  session: Session | null;
  user: User | null;
  profile: AdminProfile | null;
  isOwner: boolean;
  signIn: (
    email: string,
    password: string,
  ) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<AdminProfile | null>(null);

  const loadProfile = useCallback(
    async (uid: string): Promise<AdminProfile | null> => {
      const supabase = getSupabaseClient();
      if (!supabase) return null;
      const { data, error } = await supabase
        .from("administrator_profiles")
        .select(
          "user_id, display_name, administrator_role, is_verified, verified_at, disabled_at",
        )
        .eq("user_id", uid)
        .maybeSingle();
      if (error) return null;
      if (!data) return null;

      const prof = data as AdminProfile;

      // Must be a valid role and a verified, active account.
      if (
        prof.administrator_role !== "owner" &&
        prof.administrator_role !== "administrator"
      ) {
        return null;
      }
      if (!prof.is_verified || !prof.verified_at || prof.disabled_at) {
        return null;
      }
      return prof;
    },
    [],
  );

  const refresh = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setStatus("unconfigured");
      return;
    }
    const supabase = getSupabaseClient();
    if (!supabase) {
      setStatus("unconfigured");
      return;
    }
    const { data } = await supabase.auth.getSession();
    const current = data.session;
    setSession(current);
    if (!current?.user) {
      setProfile(null);
      setStatus("anonymous");
      return;
    }
    const prof = await loadProfile(current.user.id);
    setProfile(prof);
    setStatus(prof ? "admin" : "authenticated-non-admin");
  }, [loadProfile]);

  useEffect(() => {
    refresh();
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const { data: sub } = supabase.auth.onAuthStateChange(() => {
      refresh();
    });
    return () => sub.subscription.unsubscribe();
  }, [refresh]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const supabase = getSupabaseClient();
      if (!supabase) return { error: "Database is not configured." };
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (error) return { error: error.message };
      await refresh();
      return { error: null };
    },
    [refresh],
  );

  const signOut = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (supabase) await supabase.auth.signOut();
    setSession(null);
    setProfile(null);
    setStatus("anonymous");
  }, []);

  return createElement(
    AuthContext.Provider,
    {
      value: {
        status,
        session,
        user: session?.user ?? null,
        profile,
        isOwner: profile?.administrator_role === "owner",
        signIn,
        signOut,
        refresh,
      },
    },
    children,
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
