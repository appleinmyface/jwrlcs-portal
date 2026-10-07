/**
 * Preseason blocker display helpers — render structured validation blockers
 * for the admin UI.
 *
 * The deployed contract returns blocker OBJECTS (with message/code/team
 * fields), not plain strings. These helpers produce a readable message plus a
 * corrective-action hint mapped from the recognized code. An object is never
 * stringified into the UI as "[object Object]".
 *
 * Used for both edition-level and entry-level blockers.
 */
import type { PreseasonBlocker } from "@/lib/supabase/preseasonRankings";

export interface BlockerDescription {
  /** Readable human-facing message. */
  message: string;
  /** Corrective-action hint for recognized codes, or null when unrecognized. */
  action: string | null;
}

/**
 * Describe a structured blocker for the admin UI: a readable message plus a
 * corrective-action hint mapped from the recognized code.
 *
 * Order matters: the more specific "missing season cap" case is checked before
 * the generic over-cap case (both contain "cap").
 */
export function describeBlocker(b: PreseasonBlocker): BlockerDescription {
  const code = (b.code ?? "").toLowerCase();
  const msg = b.message || "Unrecognized validation blocker.";
  let action: string | null = null;
  if (
    /season.*cap|mmr.*cap.*missing|no.*cap|no_season_cap/i.test(code) ||
    /no.*season.*cap|cap.*not.*set|missing.*season.*cap/i.test(msg)
  ) {
    action = "Configure the Starter MMR Cap in Season Settings.";
  } else if (
    /over.?cap|exceeds.*cap|cap.*exceed/i.test(code) ||
    /over.?cap|exceeds?.cap|exceeds the cap/i.test(msg)
  ) {
    action =
      "Reduce the starter MMR total below the configured cap in Rosters.";
  } else if (
    /missing.*rating|rating.*missing|no.*mmr/i.test(code) ||
    /missing.*rating|rating.*missing/i.test(msg)
  ) {
    action = b.player_name
      ? `Set an official rating for ${b.player_name}.`
      : "Set official ratings for all starters in Rosters.";
  } else if (
    /incomplete.*roster|roster.*incomplete|starter.*count/i.test(code) ||
    /incomplete|not enough starters/i.test(msg)
  ) {
    action = `Assign the required number of active starters${
      b.team_name ? ` for ${b.team_name}` : ""
    } in Rosters.`;
  } else if (
    /publish|unpublished/i.test(code) ||
    /not.*published|unpublished/i.test(msg)
  ) {
    action =
      "Publish the required season, team, or starter roster before generating.";
  }
  return { message: msg, action };
}
