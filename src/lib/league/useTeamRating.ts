/**
 * useTeamRating — memoized offensive/defensive team rating for one
 * season_team, computed league-wide (both groups) from the public snapshot.
 * Extracted so TeamProfile stays lean; the calculation lives in
 * ./teamRating (pure, testable). Returns null while the snapshot is loading.
 */
import { useMemo } from "react";
import type {
  PublicSnapshot,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";
import {
  computeTeamRatings,
  type TeamRatingOutput,
} from "./teamRating";

export function useTeamRating(
  seasonTeamId: string | null,
  snapshot: PublicSnapshot | null,
  indexes: SnapshotIndexes | null,
): TeamRatingOutput | null {
  return useMemo(() => {
    if (!snapshot || !indexes || !seasonTeamId) return null;
    const all = computeTeamRatings(snapshot, indexes);
    return all.get(seasonTeamId) ?? null;
  }, [snapshot, indexes, seasonTeamId]);
}
