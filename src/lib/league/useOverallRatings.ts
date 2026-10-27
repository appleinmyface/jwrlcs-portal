/**
 * useOverallRatings — builds the season-wide Overall rating league context
 * ONCE per snapshot and exposes memoized per-player rating lookups.
 *
 * Ratings are season-wide; a listing search/team filter or the Statistics
 * week filter must NOT change the comparison population or the rating. The
 * context is built from the full eligible player set in the selected season.
 */
import { useMemo } from "react";
import type {
  PublicSnapshot,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";
import {
  buildOverallLeagueContext,
  computeOverallRating,
  type OverallLeagueContext,
  type OverallRating,
} from "@/lib/league/overallRating";

export interface OverallRatingsApi {
  context: OverallLeagueContext | null;
  getOverall: (playerId: string) => OverallRating | null;
  /** All eligible players' ratings sorted by composite (desc), for leaderboards. */
  ranked: OverallRating[];
}

const EMPTY: OverallRatingsApi = {
  context: null,
  getOverall: () => null,
  ranked: [],
};

export function useOverallRatings(
  snapshot: PublicSnapshot | null,
  indexes: SnapshotIndexes | null,
): OverallRatingsApi {
  return useMemo(() => {
    if (!snapshot || !indexes) return EMPTY;
    const ctx = buildOverallLeagueContext(snapshot, indexes);
    const cache = new Map<string, OverallRating | null>();
    const getOverall = (playerId: string): OverallRating | null => {
      if (cache.has(playerId)) return cache.get(playerId) ?? null;
      const r = computeOverallRating(playerId, ctx, snapshot, indexes);
      cache.set(playerId, r);
      return r;
    };
    const ranked = snapshot.players
      .map((p) => getOverall(p.id))
      .filter((r): r is OverallRating => r != null && r.status !== "unrated")
      .sort((a, b) => b.composite - a.composite);
    return { context: ctx, getOverall, ranked };
  }, [snapshot, indexes]);
}
