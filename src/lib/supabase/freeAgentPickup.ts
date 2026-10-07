/**
 * Free-agent pickup RPC client.
 *
 * Calls the deployed `execute_free_agent_pickup` Supabase RPC exactly once
 * with the authenticated browser client. No service-role key, no direct
 * inserts into roster_memberships or transactions from the browser — the RPC
 * is transactional and authoritative.
 *
 * Free-agent status is determined from roster_memberships (a published, active
 * player with no current unended `proposed` or `active` membership in the
 * selected season), never from team names or transaction history.
 *
 * Executed pickups are ALWAYS published because they immediately create a
 * roster membership and transaction row.
 */
import { getSupabaseClient } from "./client";
import { isSupabaseConfigured } from "./config";

export type PickupRole = "starter" | "substitute";

export interface FreeAgentPickupPayload {
  season_id: string;
  to_season_team_id: string;
  player_id: string;
  destination_role: PickupRole;
  is_captain: boolean;
  effective_at: string;
  summary: string;
  details: Record<string, unknown>;
  /** Fixed literal — executed pickups are always published. */
  publication_state: "published";
  transaction_batch_id: string;
  contract_mmr: number | null;
  contract_length_seasons: number | null;
  contract_expires_after_season_id: string | null;
  breakout_threshold_mmr: number | null;
  notes: string | null;
}

export interface FreeAgentPickupResult {
  transaction_batch_id: string;
  roster_membership_id: string;
  team_roster_count: number;
}

/** Translate a Supabase RPC error into administrator-facing copy. */
export function translatePickupError(err: {
  code?: string;
  message: string;
}): string {
  const code = (err.code ?? "").toUpperCase();
  const msg = err.message ?? "";
  if (code === "42501" || /permission|unauthorized|not authorized/i.test(msg))
    return "Your administrator session is not authorized. Sign in again.";
  if (code === "23505" || /duplicate|already.*belong|already.*exist/i.test(msg))
    return "This player already belongs to a team.";
  if (/starter.*full|starters.*full/i.test(msg))
    return "The starter roster is full.";
  if (/sub.*full|substitute.*full/i.test(msg))
    return "The substitute roster is full.";
  if (/lock/i.test(msg)) return "The roster lock has passed.";
  if (/window|closed/i.test(msg))
    return "The pickup is outside the transaction window.";
  if (/not.*belong.*season|destination.*season/i.test(msg))
    return "The destination team does not belong to the season.";
  if (/captain/i.test(msg)) return "The team already has a captain.";
  if (/concurrent|refresh.*retry/i.test(msg))
    return "A concurrent roster change occurred. Refresh and retry.";
  if (code === "P0002" || /not found|no longer exist/i.test(msg))
    return "The selected team or player no longer exists.";
  if (
    code === "23514" ||
    code === "22023" ||
    /check|constraint|invalid/i.test(msg)
  )
    return (
      msg || "The database rejected one or more values (validation error)."
    );
  return msg || "The pickup could not be completed.";
}

/**
 * Build the pickup payload with the fixed `publication_state: "published"` and
 * a fresh transaction_batch_id. Exported so a regression test can assert the
 * literal without invoking the RPC.
 */
export function buildPickupPayload(input: {
  season_id: string;
  to_season_team_id: string;
  player_id: string;
  destination_role: PickupRole;
  is_captain: boolean;
  effective_at: string;
  summary: string;
  contract_mmr: number | null;
  contract_length_seasons: number | null;
  contract_expires_after_season_id: string | null;
  breakout_threshold_mmr: number | null;
  notes: string | null;
}): FreeAgentPickupPayload {
  return {
    season_id: input.season_id,
    to_season_team_id: input.to_season_team_id,
    player_id: input.player_id,
    destination_role: input.destination_role,
    is_captain: input.is_captain,
    effective_at: input.effective_at,
    summary: input.summary,
    details: {},
    // Fixed literal — executed pickups are always published.
    publication_state: "published" as const,
    transaction_batch_id: crypto.randomUUID(),
    contract_mmr: input.contract_mmr,
    contract_length_seasons: input.contract_length_seasons,
    contract_expires_after_season_id: input.contract_expires_after_season_id,
    breakout_threshold_mmr: input.breakout_threshold_mmr,
    notes: input.notes,
  };
}

/**
 * Execute a free-agent pickup via the deployed RPC. Makes exactly one write
 * call. Throws on any error (caller preserves form state). Never claims
 * partial success.
 */
export async function executeFreeAgentPickup(
  payload: FreeAgentPickupPayload,
): Promise<FreeAgentPickupResult> {
  if (!isSupabaseConfigured) throw new Error("Database is not configured.");
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error("Database is not configured.");

  // Defensive: guarantee the literal published state regardless of caller.
  const rpcPayload: FreeAgentPickupPayload = {
    ...payload,
    publication_state: "published" as const,
  };

  const { data, error } = await supabase.rpc("execute_free_agent_pickup", {
    payload: rpcPayload,
  });
  if (error) throw error;
  if (!data) throw new Error("The pickup returned no result.");

  const r = (Array.isArray(data) ? data[0] : data) as Record<string, unknown>;
  return {
    transaction_batch_id: String(r.transaction_batch_id ?? r.batch_id ?? ""),
    roster_membership_id: String(
      r.roster_membership_id ?? r.membership_id ?? "",
    ),
    team_roster_count: Number(r.team_roster_count ?? r.roster_count ?? 0),
  };
}
