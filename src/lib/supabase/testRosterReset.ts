/**
 * Test Roster Reset data layer — owner-only two-phase RPC flow.
 *
 * Uses the authenticated admin browser Supabase client only. No service-role
 * key. The frontend never deletes child tables directly; it calls exactly one
 * RPC per phase:
 *   1. preview_test_roster_reset(payload) — read-only preview
 *   2. execute_test_roster_reset(payload) — transactional cascade reset
 *
 * Payload shapes match the deployed Supabase RPCs. The frontend does not
 * fabricate preview results or reset success.
 */
import { getSupabaseClient } from "./client";

export const PREVIEW_TIMEOUT_MS = 15_000;

export interface ResetTeamRef {
  season_team_id: string;
  team_name: string;
}

export interface ResetAffectedPlayer {
  player_id: string;
  display_name: string;
  team_name: string | null;
}

export interface ResetAffectedBatch {
  transaction_batch_id: string;
  summary: string | null;
  player_count: number;
}

export interface ResetConnectedTeam {
  season_team_id: string;
  team_name: string;
  reason: string;
  affected_player_ids: string[];
  affected_transaction_batches: ResetAffectedBatch[];
}

export interface ResetBlocker {
  code: string;
  message: string;
}

export interface ResetPreservedRecord {
  label: string;
  count: number;
}

export interface ResetDeletedRecord {
  label: string;
  count: number;
}

export interface ResetTransactionBatch {
  transaction_batch_id: string;
  summary: string | null;
  player_count: number;
}

export interface TestRosterResetPreview {
  season_id: string;
  season_name?: string;
  selected_teams: ResetTeamRef[];
  connected_teams: ResetConnectedTeam[];
  active_memberships: number;
  former_memberships: number;
  affected_players: ResetAffectedPlayer[];
  signing_transactions: number;
  release_transactions: number;
  trade_transactions: number;
  transaction_batches: ResetTransactionBatch[];
  competitive_reference_blockers: ResetBlocker[];
  previously_published_warning: string | null;
  preserved_records: ResetPreservedRecord[];
  deleted_records: ResetDeletedRecord[];
  blockers: ResetBlocker[];
  warnings: ResetBlocker[];
  can_execute: boolean;
  required_confirmation: string;
  preview_fingerprint: string;
}

export interface TestRosterResetResult {
  memberships_deleted: number;
  transaction_rows_deleted: number;
  empty_batches_deleted: number;
  teams_reset: number;
}

/** Translate known PostgREST / Postgres errors into readable messages. */
export function friendlyResetError(message: string): string {
  const m = (message ?? "").toLowerCase();
  if (/42501|forbidden|not authorized|authorization|jwt|auth|session/i.test(m))
    return "Your administrator session expired. Sign in again.";
  if (/403/.test(m)) return "Your account is not authorized to reset rosters.";
  if (/401/.test(m))
    return "Your administrator session expired. Sign in again.";
  if (/fingerprint|stale|expired/i.test(m))
    return "The reset preview is stale. Generate a new preview and try again.";
  if (/confirmation/i.test(m))
    return "The confirmation text did not match. Type the exact confirmation string.";
  if (/block/i.test(m))
    return "The database blocked this reset. Resolve the blockers listed in the preview.";
  if (/owner|role/i.test(m)) return "Only an owner can reset test rosters.";
  if (/23503|foreign key/i.test(m))
    return "One or more teams have dependencies that prevent reset.";
  if (/23514|22023|check constraint|invalid/i.test(m))
    return "The selected team information is incomplete. Close this dialog and select the team again.";
  if (/p0002|no data found|not found|no longer exists/i.test(m))
    return "One of the selected teams no longer exists.";
  if (/timeout|lock|could not obtain/i.test(m))
    return "The reset preview took too long. No data was deleted.";
  if (/network|fetch|failed to fetch|networkerror/i.test(m))
    return "The preview could not reach Supabase. Check the connection and retry.";
  if (/function.*does not exist|could not find|schema cache|404/i.test(m))
    return "The secure reset service is unavailable. Refresh and try again.";
  return message;
}

/** Safely coerce an unknown value to a number. */
function num(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

/** Safely coerce an unknown value to an array of unknown, or []. */
function arr(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

/** Safely coerce an unknown value to string|null. */
function strOrNull(v: unknown): string | null {
  return v == null ? null : String(v);
}

/** Coerce a raw object into a ResetTeamRef, handling multiple field shapes. */
function toTeamRef(raw: Record<string, unknown>): ResetTeamRef {
  return {
    season_team_id: String(raw.season_team_id ?? raw.team_id ?? raw.id ?? ""),
    team_name: String(raw.team_name ?? raw.name ?? "Unknown team"),
  };
}

/** Coerce a raw object into a ResetAffectedPlayer. */
function toAffectedPlayer(raw: Record<string, unknown>): ResetAffectedPlayer {
  return {
    player_id: String(raw.player_id ?? raw.id ?? ""),
    display_name: String(raw.display_name ?? raw.name ?? "Unknown player"),
    team_name: strOrNull(raw.team_name ?? raw.team),
  };
}

/** Coerce a raw object into a ResetAffectedBatch / ResetTransactionBatch. */
function toBatch(raw: Record<string, unknown>): ResetAffectedBatch {
  return {
    transaction_batch_id: String(
      raw.transaction_batch_id ?? raw.batch_id ?? raw.id ?? "",
    ),
    summary: strOrNull(raw.summary ?? raw.description),
    player_count: num(raw.player_count ?? raw.count),
  };
}

/** Coerce a raw object into a ResetConnectedTeam. */
function toConnectedTeam(raw: Record<string, unknown>): ResetConnectedTeam {
  return {
    season_team_id: String(raw.season_team_id ?? raw.team_id ?? raw.id ?? ""),
    team_name: String(raw.team_name ?? raw.name ?? "Unknown team"),
    reason: String(
      raw.reason ??
        raw.connection_reason ??
        "Connected through shared transaction history",
    ),
    affected_player_ids: arr(
      raw.affected_player_ids ?? raw.affected_players,
    ) as string[],
    affected_transaction_batches: arr(
      raw.affected_transaction_batches ?? raw.affected_batches,
    ).map((b) => toBatch(b as Record<string, unknown>)),
  };
}

/** Coerce a raw object into a ResetBlocker. */
function toBlocker(raw: Record<string, unknown>): ResetBlocker {
  return {
    code: String(raw.code ?? raw.blocker_code ?? "unknown"),
    message: String(raw.message ?? raw.detail ?? raw.reason ?? ""),
  };
}

/**
 * Normalize a raw preview response, or return null if invalid (missing
 * fingerprint/confirmation).
 *
 * Robustly handles multiple possible RPC field-name variations and derives
 * counts from returned arrays when explicit count fields are absent or zero.
 * Never reports zero memberships/transactions when the corresponding arrays
 * contain rows.
 */
function normalizePreview(
  raw: Record<string, unknown>,
  seasonId: string,
  seasonTeamIds: string[],
): TestRosterResetPreview | null {
  const preview_fingerprint = String(raw.preview_fingerprint ?? "").trim();
  const required_confirmation = String(
    raw.required_confirmation ?? raw.confirmation_text ?? "",
  ).trim();
  if (!preview_fingerprint || !required_confirmation) return null;

  // Arrays — try multiple possible field names.
  const selected_teams = arr(
    raw.selected_teams ?? raw.selected_season_teams,
  ).map((t) => toTeamRef(t as Record<string, unknown>));

  const connected_teams = arr(
    raw.connected_teams ??
      raw.required_teams ??
      raw.additional_required_teams ??
      raw.linked_teams,
  ).map((t) => toConnectedTeam(t as Record<string, unknown>));

  const affected_players = arr(raw.affected_players ?? raw.players).map((p) =>
    toAffectedPlayer(p as Record<string, unknown>),
  );

  const transaction_batches = arr(
    raw.transaction_batches ?? raw.contained_transaction_batches ?? raw.batches,
  ).map((b) => {
    const batch = toBatch(b as Record<string, unknown>);
    return {
      transaction_batch_id: batch.transaction_batch_id,
      summary: batch.summary,
      player_count: batch.player_count,
    };
  });

  // Counts — use explicit count fields, but derive from arrays when absent/zero.
  const active_memberships = deriveCount(
    raw.active_memberships ?? raw.active_membership_count,
    raw.active_memberships_array ??
      raw.active_membership_rows ??
      raw.active_memberships_list,
    (item) => {
      const obj = item as Record<string, unknown>;
      const status = String(obj.membership_status ?? obj.status ?? "");
      return status === "active" || status === "proposed";
    },
  );

  const former_memberships = deriveCount(
    raw.former_memberships ?? raw.former_membership_count,
    raw.former_memberships_array ??
      raw.former_membership_rows ??
      raw.former_memberships_list ??
      raw.inactive_memberships,
    () => true, // any item in a "former" array counts
  );

  // Transaction counts — derive from batches when explicit counts are zero.
  const signing_transactions = deriveTransactionCount(
    raw.signing_transactions ?? raw.signing_count,
    transaction_batches,
    "signing",
  );
  const release_transactions = deriveTransactionCount(
    raw.release_transactions ?? raw.release_count,
    transaction_batches,
    "release",
  );
  const trade_transactions = deriveTransactionCount(
    raw.trade_transactions ?? raw.trade_count,
    transaction_batches,
    "trade",
  );

  const competitive_reference_blockers = arr(
    raw.competitive_reference_blockers ?? raw.competitive_blockers,
  ).map((b) => toBlocker(b as Record<string, unknown>));

  const previously_published_warning = strOrNull(
    raw.previously_published_warning ?? raw.published_warning,
  );

  const preserved_records = arr(raw.preserved_records ?? raw.preserved).map(
    (r) => ({
      label: String((r as Record<string, unknown>).label ?? ""),
      count: num((r as Record<string, unknown>).count),
    }),
  );

  const deleted_records = arr(raw.deleted_records ?? raw.deletions).map(
    (r) => ({
      label: String((r as Record<string, unknown>).label ?? ""),
      count: num((r as Record<string, unknown>).count),
    }),
  );

  const blockers = arr(raw.blockers).map((b) =>
    toBlocker(b as Record<string, unknown>),
  );
  const warnings = arr(raw.warnings).map((b) =>
    toBlocker(b as Record<string, unknown>),
  );

  return {
    season_id: String(raw.season_id ?? seasonId),
    season_name: raw.season_name ? String(raw.season_name) : undefined,
    selected_teams,
    connected_teams,
    active_memberships,
    former_memberships,
    affected_players,
    signing_transactions,
    release_transactions,
    trade_transactions,
    transaction_batches,
    competitive_reference_blockers,
    previously_published_warning,
    preserved_records,
    deleted_records,
    blockers,
    warnings,
    can_execute: Boolean(raw.can_execute ?? raw.executable),
    required_confirmation,
    preview_fingerprint,
  };
}

/**
 * Derive a count from an explicit count field, falling back to an array's
 * length (optionally filtered) when the count is absent or zero.
 */
function deriveCount(
  countField: unknown,
  arrayField: unknown,
  filterFn?: (item: unknown) => boolean,
): number {
  const explicit = num(countField, -1);
  if (explicit > 0) return explicit;
  if (Array.isArray(arrayField)) {
    return filterFn ? arrayField.filter(filterFn).length : arrayField.length;
  }
  return explicit < 0 ? 0 : explicit;
}

/**
 * Derive a transaction-type count from an explicit count field, falling back
 * to counting matching transaction batches when the count is absent or zero.
 */
function deriveTransactionCount(
  countField: unknown,
  batches: ResetTransactionBatch[],
  type: string,
): number {
  const explicit = num(countField, -1);
  if (explicit > 0) return explicit;
  // If we have batches with a type field, count matching ones.
  const matching = batches.filter((b) => {
    const raw = b as unknown as Record<string, unknown>;
    return String(raw.transaction_type ?? raw.type ?? "") === type;
  });
  if (matching.length > 0) return matching.length;
  return explicit < 0 ? 0 : explicit;
}

/**
 * Phase 1 — preview. Read-only; performs no mutation. Complete async lifecycle
 * with a 15-second frontend timeout. Stale results are guarded by the caller.
 */
export async function previewTestRosterReset(
  seasonId: string,
  seasonTeamIds: string[],
): Promise<{ preview: TestRosterResetPreview | null; error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { preview: null, error: "Database is not configured." };
  if (!seasonId)
    return {
      preview: null,
      error:
        "The selected team information is incomplete. Close this dialog and select the team again.",
    };
  if (!seasonTeamIds.length)
    return {
      preview: null,
      error:
        "The selected team information is incomplete. Close this dialog and select the team again.",
    };

  try {
    const timeout = new Promise<{ data: null; error: { message: string } }>(
      (resolve) =>
        setTimeout(
          () => resolve({ data: null, error: { message: "timeout" } }),
          PREVIEW_TIMEOUT_MS,
        ),
    );

    const rpc = supabase.rpc("preview_test_roster_reset", {
      payload: {
        season_id: seasonId,
        season_team_ids: seasonTeamIds,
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
          error: "The reset preview took too long. No data was deleted.",
        };
      return { preview: null, error: friendlyResetError(error.message) };
    }
    if (!data)
      return {
        preview: null,
        error: "Supabase returned an invalid reset preview.",
      };

    const preview = normalizePreview(
      data as Record<string, unknown>,
      seasonId,
      seasonTeamIds,
    );
    if (!preview)
      return {
        preview: null,
        error: "Supabase returned an invalid reset preview.",
      };
    return { preview, error: null };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      preview: null,
      error: /network|fetch/i.test(msg)
        ? "The preview could not reach Supabase. Check the connection and retry."
        : friendlyResetError(msg),
    };
  }
}

/**
 * Phase 2 — execute. One transactional RPC. Double-submit guarded by the
 * caller.
 */
export async function executeTestRosterReset(
  seasonId: string,
  seasonTeamIds: string[],
  previewFingerprint: string,
  confirmation: string,
  reason: string,
): Promise<{ result: TestRosterResetResult | null; error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { result: null, error: "Database is not configured." };

  try {
    const { data, error } = (await supabase.rpc("execute_test_roster_reset", {
      payload: {
        season_id: seasonId,
        season_team_ids: seasonTeamIds,
        preview_fingerprint: previewFingerprint,
        confirmation,
        reason,
      },
    })) as { data: unknown; error: { message: string } | null };

    if (error)
      return { result: null, error: friendlyResetError(error.message) };
    if (!data) return { result: null, error: "Reset returned no data." };

    const raw = data as Record<string, unknown>;
    const result: TestRosterResetResult = {
      memberships_deleted: num(raw.memberships_deleted),
      transaction_rows_deleted: num(raw.transaction_rows_deleted),
      empty_batches_deleted: num(raw.empty_batches_deleted),
      teams_reset: num(raw.teams_reset),
    };
    return { result, error: null };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      result: null,
      error: /network|fetch/i.test(msg)
        ? "The reset could not reach Supabase. Check the connection and retry."
        : friendlyResetError(msg),
    };
  }
}

/** Extract the season_team_ids (including connected teams) that the preview
 * says must be reset together. Pure helper for UI/tests. */
export function requiredTeamIdsForReset(
  preview: TestRosterResetPreview | null,
  selectedIds: string[],
): string[] {
  if (!preview) return selectedIds;
  const connected = preview.connected_teams.map((t) => t.season_team_id);
  return Array.from(new Set([...selectedIds, ...connected]));
}

/** Returns true if the given season_team_id is a server-required connected
 * team (i.e. it appears in preview.connected_teams). Pure helper. */
export function isRequiredConnectedTeam(
  preview: TestRosterResetPreview | null,
  seasonTeamId: string,
): boolean {
  if (!preview) return false;
  return preview.connected_teams.some((t) => t.season_team_id === seasonTeamId);
}

/** Returns true when every connected team is already in the selection. */
export function allRequiredTeamsSelected(
  preview: TestRosterResetPreview | null,
  selectedIds: string[],
): boolean {
  if (!preview) return true;
  return preview.connected_teams.every((t) =>
    selectedIds.includes(t.season_team_id),
  );
}
