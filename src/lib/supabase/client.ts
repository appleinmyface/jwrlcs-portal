/**
 * Supabase client singleton.
 *
 * Only a publishable (anon) key is ever used in the frontend. The service-role
 * key is NEVER imported here. All write authorization is enforced by Row Level
 * Security policies in the database.
 *
 * When Supabase is not configured, `getSupabaseClient()` returns null and the
 * app falls back to the existing CSV data layer. We deliberately do not
 * initialize a broken client with placeholder credentials.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  isSupabaseConfigured,
  supabaseUrl,
  supabasePublishableKey,
} from "./config";

let client: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured) return null;
  if (!supabaseUrl || !supabasePublishableKey) return null;

  if (!client) {
    client = createClient(supabaseUrl, supabasePublishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }
  return client;
}

export { isSupabaseConfigured };
