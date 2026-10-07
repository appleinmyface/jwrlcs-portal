/**
 * Trade projection helpers — pure functions computing projected rosters and
 * captain-resolution state from the current trade selections. The database
 * remains authoritative and revalidates everything; these are preview-only.
 */
import { ROSTER_LIMITS } from "@/lib/supabase/rosterShared";
import type { TradeEligiblePlayer } from "@/lib/supabase/tradeData";
import type { TradeAsset } from "@/lib/supabase/trade";

export interface ProjectedRoster {
  currentStarters: number;
  startersAfter: number;
  maxStarters: number;
  currentSubs: number;
  subsAfter: number;
  maxSubs: number;
  outgoing: TradeEligiblePlayer[];
  incoming: TradeEligiblePlayer[];
  captainAfter: string | null;
  /** True when the outgoing captain was traded and no replacement selected. */
  captainNeedsReplacement: boolean;
  /** True when projected starters or subs exceed limits. */
  violatesLimit: boolean;
  violationMessage: string | null;
}

/**
 * Compute the projected roster for one team given its current eligible
 * players, the assets it sends out, and the assets it receives (with their
 * destination roles). Captain resolution is tracked separately.
 */
export function projectRoster(
  currentPlayers: TradeEligiblePlayer[],
  outgoing: TradeAsset[],
  incoming: TradeEligiblePlayer[],
  incomingAssets: TradeAsset[],
  newCaptainPlayerId: string | null,
): ProjectedRoster {
  const maxStarters = ROSTER_LIMITS.starters;
  const maxSubs = ROSTER_LIMITS.substitutes;

  const currentStarters = currentPlayers.filter(
    (p) => p.membership_role === "starter",
  ).length;
  const currentSubs = currentPlayers.filter(
    (p) => p.membership_role === "substitute",
  ).length;

  const outgoingIds = new Set(outgoing.map((a) => a.player_id));
  const outgoingPlayers = currentPlayers.filter((p) =>
    outgoingIds.has(p.player_id),
  );

  // Starters/subs after: remove outgoing, add incoming by destination role.
  let startersAfter = currentStarters;
  let subsAfter = currentSubs;
  for (const a of incomingAssets) {
    if (a.destination_role === "starter") startersAfter++;
    else subsAfter++;
  }
  for (const a of outgoing) {
    const p = currentPlayers.find((pp) => pp.player_id === a.player_id);
    if (p?.membership_role === "starter") startersAfter--;
    else if (p?.membership_role === "substitute") subsAfter--;
  }

  const outgoingCaptain = outgoingPlayers.find((p) => p.is_captain);
  const captainNeedsReplacement = !!outgoingCaptain && !newCaptainPlayerId;
  const captainAfter = newCaptainPlayerId ?? null;

  const violatesLimit = startersAfter > maxStarters || subsAfter > maxSubs;
  let violationMessage: string | null = null;
  if (startersAfter > maxStarters)
    violationMessage = `Projected starters (${startersAfter}) exceed the maximum of ${maxStarters}.`;
  else if (subsAfter > maxSubs)
    violationMessage = `Projected substitutes (${subsAfter}) exceed the maximum of ${maxSubs}.`;

  return {
    currentStarters,
    startersAfter,
    maxStarters,
    currentSubs,
    subsAfter,
    maxSubs,
    outgoing: outgoingPlayers,
    incoming,
    captainAfter,
    captainNeedsReplacement,
    violatesLimit,
    violationMessage,
  };
}

/** Build a default readable summary from the structured assets. */
export function buildTradeSummary(
  teamAName: string,
  teamBName: string,
  aOutgoing: TradeEligiblePlayer[],
  bOutgoing: TradeEligiblePlayer[],
): string {
  const aNames = aOutgoing.map((p) => p.display_name);
  const bNames = bOutgoing.map((p) => p.display_name);
  if (aNames.length === 0 || bNames.length === 0) return "";
  const aList = aNames.join(" and ");
  const bList = bNames.join(" and ");
  return `${teamAName} traded ${aList} to ${teamBName} for ${bList}.`;
}
