/**
 * Review-entry categorization for the replay review workspace.
 *
 * Pure helpers that classify each parsed entry within a game as a
 * participant, spectator, other-excluded, or unassigned entry, plus
 * per-series category counts. Spectators (streamers/casters and other
 * non-participants the admin marks) are excluded from official statistics
 * with the fixed audit reason and never require a player/team mapping.
 * An unassigned entry is one the parser did not observe as a participating
 * car that the admin has not yet resolved — it remains a visible blocker
 * until the admin explicitly excludes it or marks it as a spectator.
 *
 * These never mutate Supabase and never fabricate identities or evidence.
 */
import { isCarObserved } from "@/lib/replay/types";
import type { ReplayGame } from "@/lib/replay/types";
import { isParticipant, type PlayerMappingState } from "./ReplayPlayerMapping";
import type { GameReviewState } from "./reviewHelpers";

/**
 * The fixed audit reason recorded when an entry is marked as a spectator.
 * Streamers/casters and other non-participants are excluded from official
 * statistics with this reason. It is never invented from missing data.
 */
export const SPECTATOR_REASON = "Marked as spectator by administrator.";

/** A coarse category for one parsed entry within a game's review state. */
export type ReviewEntryCategory =
  | "participant"
  | "spectator"
  | "excluded"
  | "unassigned";

/**
 * Classify a single parsed entry within a game. Classification order:
 *   1. spectator  — admin marked it (ps.spectator). Excluded with the fixed
 *      spectator reason; never a participant, never requires a mapping.
 *   2. excluded  — admin excluded it for another reason (ps.excludedFromGame
 *      && !ps.spectator). Requires a 1–2000 char reason.
 *   3. participant — a real participant: observed blue/orange team color AND
 *      participation.status === "car_observed", not excluded/spectator. Must
 *      be mapped; counted toward the expected six rows (3 per team).
 *   4. unassigned — none of the above. The parser saw no participating car
 *      and the admin has not resolved it. A visible blocker until resolved.
 */
export function categorizeEntry(
  p: {
    team_color: string | null | undefined;
    participation?: { status?: string | null; [key: string]: unknown };
  },
  ps: { excludedFromGame: boolean; spectator?: boolean } | undefined,
): ReviewEntryCategory {
  if (ps?.spectator) return "spectator";
  if (ps?.excludedFromGame) return "excluded";
  if (isParticipant(p) && isCarObserved(p)) return "participant";
  return "unassigned";
}

export interface ReviewCategoryCounts {
  /** Real participants (observed blue/orange car, not excluded/spectator). */
  participants: number;
  /** Participants mapped to a stable JWRLCS player UUID. */
  participantsMapped: number;
  /** Spectators marked by the admin (excluded with the spectator reason). */
  spectators: number;
  /** Entries excluded by the admin for other reasons (need a reason). */
  otherExcluded: number;
  /** Unresolved/unassigned entries the parser did not observe as participants. */
  unassigned: number;
}

/**
 * Count the per-series coarse categories. "Participants mapped" counts only
 * real participants with a stable JWRLCS player UUID; spectators and other
 * excluded entries are not counted toward the mapped-total denominator.
 */
export function countReviewCategories(
  games: ReplayGame[],
  gameStates: Record<number, GameReviewState>,
): ReviewCategoryCounts {
  const out: ReviewCategoryCounts = {
    participants: 0,
    participantsMapped: 0,
    spectators: 0,
    otherExcluded: 0,
    unassigned: 0,
  };
  for (const g of games) {
    const st = gameStates[g.game_number];
    for (const p of g.players) {
      const ps = st?.players[p.replay_name];
      const cat = categorizeEntry(p, ps);
      if (cat === "participant") {
        out.participants++;
        if (ps?.mappedPlayerId) out.participantsMapped++;
      } else if (cat === "spectator") {
        out.spectators++;
      } else if (cat === "excluded") {
        out.otherExcluded++;
      } else {
        out.unassigned++;
      }
    }
  }
  return out;
}

/** Trimmed exclusion reason for a player's review state, or "". */
export function trimmedReason(ps: PlayerMappingState | undefined): string {
  return (ps?.excludeReason ?? "").trim();
}

/**
 * True when an entry has an observed participating car (blue/orange team
 * color AND participation.status === "car_observed"). Used to decide whether
 * the admin must confirm before marking it as a spectator.
 */
export function hasObservedCar(p: {
  team_color: string | null | undefined;
  participation?: { status?: string | null; [key: string]: unknown };
}): boolean {
  return isParticipant(p) && isCarObserved(p);
}
