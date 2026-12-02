/**
 * usePublicSnapshot — single React Query source of truth for the public portal.
 *
 * Loads the normalized published Supabase snapshot (UUID-keyed), builds the
 * O(1) indexes, and exposes loading/error/empty states distinctly. A query
 * failure is surfaced (never silently converted to an empty success list); a
 * successful query returning zero rows is a valid empty result.
 *
 * When Supabase is not configured, usingCsv=true so callers can fall back to
 * the legacy CSV layer. The snapshot is invalidated whenever the admin
 * replay-import RPC succeeds (queryClient.invalidateQueries()), so the public
 * site updates after a refresh following an import.
 */
import { useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  loadPublicSnapshot,
  loadPublicSnapshotForSeasons,
} from "@/lib/supabase/publicSnapshot";
import {
  buildIndexes,
  type PublicSnapshot,
  type PubSeason,
  type SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";
import { useSelectedSeason } from "@/lib/SeasonContext";
import { activeProjectRef } from "@/lib/supabase/config";

export const PUBLIC_SNAPSHOT_KEY = "jwrlcs-public-snapshot";

export interface PublicSnapshotState {
  snapshot: PublicSnapshot | null;
  indexes: SnapshotIndexes | null;
  seasons: PubSeason[];
  selectedSeasonId: string | null;
  isLoading: boolean;
  isError: boolean;
  error: string | null;
  /** True when Supabase is not configured (CSV fallback path). */
  usingCsv: boolean;
  /** Refresh the snapshot (e.g. after an admin import). */
  invalidate: () => void;
}

/**
 * Load the normalized public snapshot. When no explicit seasonId is passed,
 * the hook reads the globally selected season from SeasonContext (set by the
 * header season selector). This ensures every public page reflects the user's
 * season choice — changing the selector invalidates/refetches all
 * season-scoped queries because the season id is part of the query key.
 */
export function usePublicSnapshot(seasonId?: string): PublicSnapshotState {
  const queryClient = useQueryClient();
  const { selectedSeasonId: contextSeasonId } = useSelectedSeason();
  const effectiveSeasonId = seasonId ?? contextSeasonId ?? undefined;

  const query = useQuery({
    queryKey: [
      PUBLIC_SNAPSHOT_KEY,
      activeProjectRef,
      effectiveSeasonId ?? "latest",
      seasonId ? "exact" : "selection",
    ],
    queryFn: () => loadPublicSnapshot(effectiveSeasonId, !seasonId),
    staleTime: 60 * 1000,
  });

  const indexes = useMemo(
    () => (query.data?.snapshot ? buildIndexes(query.data.snapshot) : null),
    [query.data?.snapshot],
  );

  // isError is true only when the *core* snapshot failed (no snapshot at all).
  // A supplemental error (e.g. transactions unavailable) still returns a
  // usable snapshot, so it must NOT blank the page — it is exposed via
  // `error` for targeted notices only.
  const hasSnapshot = !!query.data?.snapshot;
  const isError =
    query.isError ||
    (!!query.data?.error && !query.data?.usingCsv && !hasSnapshot);

  return {
    snapshot: query.data?.snapshot ?? null,
    indexes,
    seasons: query.data?.snapshot?.seasons ?? [],
    selectedSeasonId: query.data?.snapshot?.selectedSeasonId ?? null,
    isLoading: query.isLoading,
    isError,
    error: query.data?.error ?? query.error?.message ?? null,
    usingCsv: query.data?.usingCsv ?? false,
    invalidate: () =>
      queryClient.invalidateQueries({
        queryKey: [PUBLIC_SNAPSHOT_KEY, activeProjectRef],
      }),
  };
}

/** Load only the published seasons list (for season selectors). */
export function usePublishedSeasons() {
  return useQuery({
    queryKey: ["jwrlcs-published-seasons", activeProjectRef],
    queryFn: loadPublicSnapshotForSeasons,
    staleTime: 5 * 60 * 1000,
  });
}
