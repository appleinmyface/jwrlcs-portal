/**
 * correct_game_demolitions — Supabase RPC client for editing DEM/TAKEN on
 * already-saved games.
 *
 * Calls the deployed transactional Postgres function:
 *   public.correct_game_demolitions(payload jsonb)
 *
 * The function is SECURITY INVOKER and performs its own verified-administrator
 * authorization. The frontend makes exactly ONE rpc() call using the existing
 * authenticated browser client (the administrator's Bearer session). No
 * service-role key, no direct column updates. Related edits for one game are
 * submitted together in one RPC call.
 *
 * Each correction carries `expected_value` and `expected_source` from the
 * latest stored row (including explicit nulls) so the backend can detect
 * stale values. When the backend reports stale values, the caller preserves
 * the proposed edits, reloads the current values, and requires renewed review
 * before a fresh submission (handled in the UI layer).
 *
 * `value` is present only for a `set` action. `reset` restores verified parser
 * evidence when available; otherwise it restores unknown.
 */
import { getSupabaseClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import type {
  DemolitionCorrectionEntry,
  DemoField,
  DemoAction,
  DemoSource,
} from "@/lib/replay/demoOverrides";

export interface CorrectGameDemolitionsPayload {
  request_id: string;
  game_id: string;
  corrections: DemolitionCorrectionEntry[];
}

/** The latest stored row for one player's demolition fields (for expected_*). */
export interface StoredDemoValue {
  player_id: string;
  field: DemoField;
  value: number | null;
  source: DemoSource | null;
}

export interface CorrectGameDemolitionsResult {
  /** Number of player_game_statistics rows updated. */
  rows_updated: number;
  /** The publication_state of the parent match after correction. */
  publication_state?: string;
}

export async function correctGameDemolitions(
  payload: CorrectGameDemolitionsPayload,
): Promise<{
  data: CorrectGameDemolitionsResult | null;
  error: string | null;
}> {
  if (!isSupabaseConfigured)
    return { data: null, error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase) return { data: null, error: "Database is not configured." };

  const { data, error } = await supabase.rpc("correct_game_demolitions", {
    payload,
  });
  if (error) {
    return { data: null, error: translateCorrectionError(error) };
  }
  return { data: (data as CorrectGameDemolitionsResult) ?? null, error: null };
}

/** Translate common Postgres/PostgREST failures into administrator-facing text. */
function translateCorrectionError(error: {
  code?: string;
  message?: string;
}): string {
  const code = error.code ?? "";
  const msg = error.message ?? "";
  if (code === "42501")
    return "Your administrator session is not authorized. Sign in again.";
  if (code === "P0002") return "This game no longer exists.";
  // Stale expected value — the backend signals the stored row changed.
  if (code === "40001" || /stale|expected/i.test(msg))
    return "The stored demolition values changed. Reload the current values and review again.";
  if (code === "23514" || code === "22023")
    return msg || "The correction payload failed validation.";
  return msg || "The correction failed.";
}

/** True when an error indicates stale stored values (caller must reload). */
export function isStaleError(error: string | null): boolean {
  if (!error) return false;
  return /stale|expected|changed/i.test(error);
}

export type { DemolitionCorrectionEntry, DemoField, DemoAction, DemoSource };
