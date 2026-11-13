/**
 * usePlayerRatings — memoized Offensive / Defensive / Playmaker ratings for one
 * player, computed league-wide from the public snapshot via the shared award
 * scoring. Extracted so PlayerProfile stays lean; the calculation lives in
 * ./playerRating (pure, testable). Returns null while the snapshot is loading.
 *
 * Switching seasons updates all three cards: the memo depends on the snapshot
 * + indexes + playerId, so a new selected season produces fresh results
 * without retaining the previous season's scores.
 */
import { useMemo } from "react";
import type {
  PublicSnapshot,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";
import { computePlayerRatings, type PlayerRatingResult } from "./playerRating";

export function usePlayerRatings(
  playerId: string | null,
  snapshot: PublicSnapshot | null,
  indexes: SnapshotIndexes | null,
): PlayerRatingResult[] | null {
  return useMemo(() => {
    if (!snapshot || !indexes || !playerId) return null;
    return computePlayerRatings(playerId, snapshot, indexes);
  }, [snapshot, indexes, playerId]);
}
