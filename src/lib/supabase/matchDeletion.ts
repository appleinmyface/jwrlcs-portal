/**
 * Match-deletion data layer — safe two-phase RPC flow.
 *
 * Uses the authenticated admin browser Supabase client only. No service-role
 * key. The frontend never deletes child tables directly; it calls exactly one
 * RPC per phase:
 *   1. preview_match_deletion(payload) — read-only preview
 *   2. delete_matches_cascade(payload) — transactional cascade delete
 *
 * Payload shapes match the deployed Supabase RPCs. The frontend does not
 * fabricate preview results or deletion success.
 */
import { getSupabaseClient } from "./client";

export interface DeletionDependency {
  label: string;
  count: number;
}

export interface DeletionBlocker {
  code: string;
  message: string;
}

export interface MatchDeletionPreview {
  season_id: string;
  season_name?: string;
  match_count: number;
  match_ids: string[];
  matches?: Array<{
    match_id: string;
    match_code: string;
    home_team_name: string | null;
    away_team_name: string | null;
    status: string | null;
    publication_state: string | null;
    games_to_delete: number;
    player_statistics_to_delete: number;
  }>;
  games_to_delete: number;
  player_statistics_to_delete: number;
  replay_imports_to_delete: number;
  replay_hashes_to_delete: number;
  corrections_mappings_warnings_to_delete?: number;
  playoff_dependencies: number;
  power_ranking_impact: boolean;
  dependencies: DeletionDependency[];
  preserved_records: DeletionDependency[];
  blockers: DeletionBlocker[];
  warnings: DeletionBlocker[];
  has_blockers: boolean;
  required_confirmation: string;
  deletion_fingerprint: string;
}

export interface MatchDeletionResult {
  matches_deleted: number;
  games_deleted: number;
  player_statistics_deleted: number;
  replay_imports_deleted: number;
  replay_hashes_deleted: number;
  other_dependencies_deleted: number;
  audit_record_reference: string | null;
  power_rankings_recalculation_required: boolean;
}

/** Preview timeout (ms). The server request is not cancelled unless an
 * AbortController is supported; we simply stop waiting and surface an error. */
export const PREVIEW_TIMEOUT_MS = 15_000;

/** Translate known PostgREST / Postgres errors into readable messages. */
export function friendlyDeletionError(message: string): string {
  const m = (message ?? "").toLowerCase();
  if (/42501|forbidden|not authorized|authorization|jwt|auth|session/i.test(m))
    return "Your administrator session expired. Sign in again.";
  if (/403/.test(m)) return "Your account is not authorized to delete matches.";
  if (/401/.test(m))
    return "Your administrator session expired. Sign in again.";
  if (/409|duplicate/i.test(m))
    return "This match or one of these replay files has already been processed.";
  if (/fingerprint|stale|expired/i.test(m))
    return "The deletion preview is stale. Generate a new preview and try again.";
  if (/confirmation/i.test(m))
    return "The confirmation text did not match. Type the exact confirmation string.";
  if (/block/i.test(m))
    return "The database blocked this deletion. Resolve the blockers listed in the preview.";
  if (/23503|foreign key/i.test(m))
    return "One or more matches have dependencies that prevent deletion.";
  if (/23514|22023|check constraint|invalid/i.test(m))
    return "The selected match information is incomplete. Close this dialog and select the match again.";
  if (/p0002|no data found|not found|no longer exists/i.test(m))
    return "The selected match no longer exists.";
  if (/timeout|lock|could not obtain/i.test(m))
    return "The deletion preview took too long. No data was deleted.";
  if (/network|fetch|failed to fetch|networkerror/i.test(m))
    return "The preview could not reach Supabase. Check the connection and retry.";
  if (/function.*does not exist|could not find|schema cache|404/i.test(m))
    return "The secure deletion service is unavailable. Refresh and try again.";
  return message;
}

/** Normalize a raw preview response into a safe MatchDeletionPreview, or
 * return null if the response is invalid (missing fingerprint/confirmation). */
function normalizePreview(
  raw: Record<string, unknown>,
  seasonId: string,
  matchIds: string[],
): MatchDeletionPreview | null {
  const deletion_fingerprint = String(raw.deletion_fingerprint ?? "").trim();
  const required_confirmation = String(raw.required_confirmation ?? "").trim();

  // Missing fingerprint or confirmation is an invalid response — do not
  // normalize those away.
  if (!deletion_fingerprint || !required_confirmation) return null;

  const num = (v: unknown, fallback = 0) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  };
  const arr = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

  return {
    season_id: String(raw.season_id ?? seasonId),
    season_name: raw.season_name ? String(raw.season_name) : undefined,
    match_count: num(raw.match_count, matchIds.length),
    match_ids: arr<string>(raw.match_ids).length
      ? arr<string>(raw.match_ids)
      : matchIds,
    matches: arr(raw.matches),
    games_to_delete: num(raw.games_to_delete),
    player_statistics_to_delete: num(raw.player_statistics_to_delete),
    replay_imports_to_delete: num(raw.replay_imports_to_delete),
    replay_hashes_to_delete: num(raw.replay_hashes_to_delete),
    corrections_mappings_warnings_to_delete: num(
      raw.corrections_mappings_warnings_to_delete,
    ),
    playoff_dependencies: num(raw.playoff_dependencies),
    power_ranking_impact: Boolean(raw.power_ranking_impact),
    dependencies: arr<DeletionDependency>(raw.dependencies),
    preserved_records: arr<DeletionDependency>(raw.preserved_records),
    blockers: arr<DeletionBlocker>(raw.blockers),
    warnings: arr<DeletionBlocker>(raw.warnings),
    has_blockers: Boolean(raw.has_blockers),
    required_confirmation,
    deletion_fingerprint,
  };
}

/**
 * Phase 1 — preview. Read-only; performs no mutation. Returns the required
 * confirmation string, fingerprint, blockers, warnings, and dependency counts.
 *
 * Implements a complete async lifecycle: loading → success/error, always
 * clearing loading. Includes a 15-second frontend timeout. Stale results from
 * a closed dialog are ignored by the caller via previewReqId.
 */
export async function previewMatchDeletion(
  seasonId: string,
  matchIds: string[],
): Promise<{ preview: MatchDeletionPreview | null; error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { preview: null, error: "Database is not configured." };
  if (!seasonId)
    return {
      preview: null,
      error:
        "The selected match information is incomplete. Close this dialog and select the match again.",
    };
  if (!matchIds.length)
    return {
      preview: null,
      error:
        "The selected match information is incomplete. Close this dialog and select the match again.",
    };

  try {
    // Race the RPC against a timeout. We do not cancel the underlying request
    // (Supabase-js does not expose AbortController here); we simply stop
    // waiting and surface a timeout error.
    const timeout = new Promise<{ data: null; error: { message: string } }>(
      (resolve) =>
        setTimeout(
          () =>
            resolve({
              data: null,
              error: { message: "timeout" },
            }),
          PREVIEW_TIMEOUT_MS,
        ),
    );

    const rpc = supabase.rpc("preview_match_deletion", {
      payload: {
        season_id: seasonId,
        match_ids: matchIds,
      },
    });

    const { data, error } = (await Promise.race([rpc, timeout])) as {
      data: unknown;
      error: { message: string } | null;
    };

    if (error) {
      if (error.message === "timeout")
        return {
          preview: null,
          error: "The deletion preview took too long. No data was deleted.",
        };
      return { preview: null, error: friendlyDeletionError(error.message) };
    }
    if (!data)
      return {
        preview: null,
        error:
          "Supabase returned an invalid deletion preview. No data was deleted.",
      };

    const preview = normalizePreview(
      data as Record<string, unknown>,
      seasonId,
      matchIds,
    );
    if (!preview)
      return {
        preview: null,
        error:
          "Supabase returned an invalid deletion preview. No data was deleted.",
      };

    return { preview, error: null };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      preview: null,
      error: /network|fetch/i.test(msg)
        ? "The preview could not reach Supabase. Check the connection and retry."
        : friendlyDeletionError(msg),
    };
  }
}

/**
 * Phase 2 — execute. One transactional RPC. The frontend sends the fingerprint
 * + typed confirmation + reason returned by the preview. Double-submit is
 * guarded by the caller.
 */
export async function deleteMatchesCascade(
  seasonId: string,
  matchIds: string[],
  deletionFingerprint: string,
  confirmation: string,
  reason: string,
): Promise<{ result: MatchDeletionResult | null; error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { result: null, error: "Database is not configured." };

  try {
    const { data, error } = (await supabase.rpc("delete_matches_cascade", {
      payload: {
        season_id: seasonId,
        match_ids: matchIds,
        deletion_fingerprint: deletionFingerprint,
        confirmation,
        reason,
      },
    })) as { data: unknown; error: { message: string } | null };

    if (error)
      return { result: null, error: friendlyDeletionError(error.message) };
    if (!data) return { result: null, error: "Deletion returned no data." };

    const raw = data as Record<string, unknown>;
    const num = (v: unknown, fallback = 0) => {
      const n = Number(v);
      return Number.isFinite(n) ? n : fallback;
    };
    const result: MatchDeletionResult = {
      matches_deleted: num(raw.matches_deleted),
      games_deleted: num(raw.games_deleted),
      player_statistics_deleted: num(raw.player_statistics_deleted),
      replay_imports_deleted: num(raw.replay_imports_deleted),
      replay_hashes_deleted: num(raw.replay_hashes_deleted),
      other_dependencies_deleted: num(raw.other_dependencies_deleted),
      audit_record_reference:
        raw.audit_record_reference != null
          ? String(raw.audit_record_reference)
          : null,
      power_rankings_recalculation_required: Boolean(
        raw.power_rankings_recalculation_required,
      ),
    };

    return { result, error: null };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      result: null,
      error: /network|fetch/i.test(msg)
        ? "The deletion could not reach Supabase. Check the connection and retry."
        : friendlyDeletionError(msg),
    };
  }
}
