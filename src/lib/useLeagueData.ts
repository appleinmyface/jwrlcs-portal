import { useQuery } from "@tanstack/react-query";
import { loadLeagueData } from "./supabase/dataAccess";
import type { LeagueData } from "./types";

export interface LeagueQueryResult {
  data: LeagueData | undefined;
  errors: Record<string, string | null> | undefined;
  isLoading: boolean;
  isError: boolean;
  error: Error | null;
  /** Where the data came from ("supabase" | "csv"). */
  source: "supabase" | "csv" | undefined;
  /** True when Supabase was configured but a read failed (fell back to CSV). */
  degraded: boolean | undefined;
}

/**
 * Single source of truth for all league data across pages.
 * Reads from Supabase when configured, otherwise falls back to CSV.
 */
export function useLeagueData(): LeagueQueryResult {
  const query = useQuery({
    queryKey: ["jwrlcs-league-data"],
    queryFn: loadLeagueData,
    staleTime: 5 * 60 * 1000,
  });

  return {
    data: query.data?.data,
    errors: query.data?.errors,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    source: query.data?.source,
    degraded: query.data?.degraded,
  };
}
