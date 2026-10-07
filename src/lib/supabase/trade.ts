/**
 * Player trade RPC client.
 *
 * Calls the deployed `execute_player_trade` Supabase RPC exactly once with the
 * authenticated browser client. No service-role key, no multi-request roster
 * mutations from the browser — the RPC is transactional and authoritative.
 *
 * The payload uses season_team UUIDs (not global team ids), stable player
 * UUIDs, and destination roles. The database revalidates everything including
 * roster limits, captain rules, and trade-window timing.
 *
 * Executed trades are ALWAYS published — they immediately change both rosters,
 * so `publication_state` is the literal "published" and is never a form
 * default or user-selectable value.
 */
import { getSupabaseClient } from "./client";
import { isSupabaseConfigured } from "./config";

export type TradeRole = "starter" | "substitute";

export interface TradeAsset {
  /** Stable player UUID. */
  player_id: string;
  /** Stable roster_membership UUID being moved. */
  membership_id: string;
  /** Destination role on the receiving team. */
  destination_role: TradeRole;
}

/**
 * The exact asset shape the `execute_player_trade` RPC requires. Every object
 * inside `team_a_sends` / `team_b_sends` must contain ONLY these three keys:
 * player_id, roster_membership_id, destination_role. No UI metadata is sent.
 */
export interface TradeRpcAsset {
  player_id: string;
  roster_membership_id: string;
  destination_role: TradeRole;
}

export interface TradePayload {
  season_id: string;
  team_a_season_team_id: string;
  team_b_season_team_id: string;
  /** Players moving from Team A → Team B. */
  team_a_sends: TradeRpcAsset[];
  /** Players moving from Team B → Team A. */
  team_b_sends: TradeRpcAsset[];
  /** New captain for Team A if its captain was traded, else null. */
  team_a_new_captain_player_id: string | null;
  /** New captain for Team B if its captain was traded, else null. */
  team_b_new_captain_player_id: string | null;
  /** ISO effective date/time. */
  effective_at: string;
  /** Human-readable summary. */
  summary: string;
  /**
   * Executed trades are always published because they immediately change both
   * rosters. This is a fixed literal — never a form default or user-selectable
   * value.
   */
  publication_state: "published";
  /** Fresh batch id grouping this trade's movements. */
  transaction_batch_id: string;
}

export interface TradeResult {
  transaction_batch_id: string;
  players_moved: number;
  team_a_roster_count: number;
  team_b_roster_count: number;
}

/** Translate a Supabase RPC error into administrator-facing copy. */
export function translateTradeError(err: {
  code?: string;
  message: string;
}): string {
  const code = (err.code ?? "").toUpperCase();
  const msg = err.message ?? "";
  if (code === "42501" || /permission|unauthorized|not authorized/i.test(msg))
    return "Your administrator session is not authorized. Sign in again.";
  if (code === "23505" || /duplicate|already.*exist/i.test(msg))
    return "This trade has already been recorded.";
  if (
    code === "23514" ||
    code === "22023" ||
    /check|constraint|invalid/i.test(msg)
  )
    return (
      msg || "The database rejected one or more values (validation error)."
    );
  if (code === "P0002" || /not found|no longer exist/i.test(msg))
    return "One of the selected teams or players no longer exists.";
  if (/timeout|lock/i.test(msg))
    return "The trade could not obtain the roster lock. Wait briefly and retry.";
  if (/window|closed/i.test(msg))
    return "The transaction window is closed. The database rejected the trade.";
  if (/captain/i.test(msg))
    return "A captain rule was violated. Select a valid captain replacement.";
  if (/full|limit|exceed/i.test(msg))
    return "A roster limit was exceeded. Adjust the destination roles.";
  return msg || "The trade could not be completed.";
}

/**
 * Map a UI asset (membership_id) into the exact RPC asset shape
 * (roster_membership_id). The RPC requires every asset object to contain
 * ONLY player_id, roster_membership_id, and destination_role — no names,
 * logos, source roles, captain flags, or other UI metadata.
 */
export function toRpcAsset(a: TradeAsset): TradeRpcAsset {
  return {
    player_id: a.player_id,
    roster_membership_id: a.membership_id,
    destination_role: a.destination_role,
  };
}

/** The only keys an outgoing RPC asset may contain. */
const ALLOWED_ASSET_KEYS = [
  "destination_role",
  "player_id",
  "roster_membership_id",
].sort();

/**
 * Development-only assertion: every outgoing asset must contain exactly the
 * three allowed keys. Throws before the RPC call if UI metadata leaked in.
 * Does not log private player identifiers.
 */
export function assertCleanTradeAssets(payload: TradePayload): void {
  for (const asset of [...payload.team_a_sends, ...payload.team_b_sends]) {
    const keys = Object.keys(asset).sort();
    if (JSON.stringify(keys) !== JSON.stringify(ALLOWED_ASSET_KEYS)) {
      throw new Error("Trade asset payload contains unsupported fields.");
    }
  }
}

/**
 * Build the trade payload with the fixed `publication_state: "published"`,
 * a fresh transaction_batch_id, and clean RPC asset objects. Exported so a
 * regression test can assert the literal without invoking the RPC.
 */
export function buildTradePayload(input: {
  season_id: string;
  team_a_season_team_id: string;
  team_b_season_team_id: string;
  team_a_sends: TradeAsset[];
  team_b_sends: TradeAsset[];
  team_a_new_captain_player_id: string | null;
  team_b_new_captain_player_id: string | null;
  effective_at: string;
  summary: string;
}): TradePayload {
  const payload: TradePayload = {
    season_id: input.season_id,
    team_a_season_team_id: input.team_a_season_team_id,
    team_b_season_team_id: input.team_b_season_team_id,
    team_a_sends: input.team_a_sends.map(toRpcAsset),
    team_b_sends: input.team_b_sends.map(toRpcAsset),
    team_a_new_captain_player_id: input.team_a_new_captain_player_id,
    team_b_new_captain_player_id: input.team_b_new_captain_player_id,
    effective_at: input.effective_at,
    summary: input.summary,
    // Executed trades are always published — fixed literal, never a form value.
    publication_state: "published" as const,
    transaction_batch_id: crypto.randomUUID(),
  };
  assertCleanTradeAssets(payload);
  return payload;
}

/**
 * Execute a player-only trade via the deployed RPC. Makes exactly one write
 * call. Throws on any error (caller preserves form state). Never claims
 * partial success.
 */
export async function executePlayerTrade(
  payload: TradePayload,
): Promise<TradeResult> {
  if (!isSupabaseConfigured) throw new Error("Database is not configured.");
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error("Database is not configured.");

  // Defensive: guarantee the literal published state and clean asset shape
  // regardless of caller. The RPC requires exactly player_id,
  // roster_membership_id, destination_role per asset.
  const rpcPayload: TradePayload = {
    ...payload,
    publication_state: "published" as const,
    transaction_batch_id: payload.transaction_batch_id || crypto.randomUUID(),
  };
  assertCleanTradeAssets(rpcPayload);

  const { data, error } = await supabase.rpc("execute_player_trade", {
    payload: rpcPayload,
  });
  if (error) throw error;
  if (!data) throw new Error("The trade returned no result.");

  // The RPC may return a single object or a row shape; normalize defensively.
  const r = (Array.isArray(data) ? data[0] : data) as Record<string, unknown>;
  return {
    transaction_batch_id: String(r.transaction_batch_id ?? r.batch_id ?? ""),
    players_moved: Number(r.players_moved ?? r.moved ?? 0),
    team_a_roster_count: Number(r.team_a_roster_count ?? 0),
    team_b_roster_count: Number(r.team_b_roster_count ?? 0),
  };
}
