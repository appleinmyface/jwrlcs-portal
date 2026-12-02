/**
 * usePowerRankings — React Query source for live Supabase power rankings.
 *
 * Loads published editions for the selected season. A query failure is
 * surfaced as an error but remains supplemental — callers must not blank the
 * rest of the portal. The browser never calculates or writes authoritative
 * Power Scores; it only reads the automated snapshot.
 *
 * Public display preference: the latest published REGULAR-SEASON edition
 * takes precedence once available. Preseason editions remain accessible as
 * history (selectable in the edition dropdown) but are not the default once a
 * regular-season ranking exists.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { loadPowerRankings } from "@/lib/supabase/powerRankings";
import { rankingTypeOf } from "@/lib/supabase/powerRankings";
import { activeProjectRef } from "@/lib/supabase/config";
import type { PowerRankingEditionWithEntries } from "@/lib/supabase/powerRankingTypes";

export const POWER_RANKINGS_KEY = "jwrlcs-power-rankings";

export interface PowerRankingsState {
  editions: PowerRankingEditionWithEntries[];
  isLoading: boolean;
  isError: boolean;
  error: string | null;
  isEmpty: boolean;
  invalidate: () => void;
}

/** Omit the season for the admin all-editions view. A null season waits for the public snapshot. */
export function usePowerRankings(seasonId?: string | null): PowerRankingsState {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: [POWER_RANKINGS_KEY, activeProjectRef, seasonId === null ? "pending" : seasonId ?? "all"],
    queryFn: () => loadPowerRankings(seasonId ?? undefined),
    enabled: seasonId !== null,
    staleTime: 60 * 1000,
  });

  const editions = query.data?.editions ?? [];
  const error = query.data?.error ?? null;

  return {
    editions,
    isLoading: query.isLoading,
    isError: !!error && editions.length === 0,
    error,
    isEmpty: !query.isLoading && !error && editions.length === 0,
    invalidate: () =>
      queryClient.invalidateQueries({ queryKey: [POWER_RANKINGS_KEY] }),
  };
}

/**
 * Pick the edition to show publicly. Prefers the latest published
 * regular-season edition; falls back to the latest published preseason
 * edition when no regular-season ranking exists yet. Returns null when no
 * published editions exist.
 */
export function pickPublicDisplayEdition(
  editions: PowerRankingEditionWithEntries[],
): PowerRankingEditionWithEntries | null {
  if (editions.length === 0) return null;
  const regular = editions.filter((e) => rankingTypeOf(e) === "regular_season");
  if (regular.length > 0) {
    return [...regular].sort((a, b) => {
      const rd = (b.ranking_date ?? "").localeCompare(a.ranking_date ?? "");
      if (rd !== 0) return rd;
      return (b.edition_number ?? 0) - (a.edition_number ?? 0);
    })[0];
  }
  // No regular-season edition yet — show the latest preseason edition.
  return [...editions].sort((a, b) => {
    const rd = (b.ranking_date ?? "").localeCompare(a.ranking_date ?? "");
    if (rd !== 0) return rd;
    return (b.edition_number ?? 0) - (a.edition_number ?? 0);
  })[0];
}
