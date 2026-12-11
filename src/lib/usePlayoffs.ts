/**
 * usePlayoffs — React Query source for live Supabase playoff data.
 *
 * Loads group standings (get_group_standings RPC) and published playoff
 * matches. Both are supplemental: a failure surfaces as an error but must
 * never blank the rest of the public portal. Empty groups / no matches are
 * valid states (not errors). The browser never writes playoff matches; the
 * only generation path is the admin `generatePlayoffBracket` mutation.
 */
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import {
  loadGroupStandings,
  loadPlayoffMatches,
  generatePlayoffBracket,
  friendlyBracketError,
} from "@/lib/supabase/playoffs";
import type {
  GroupStandingsResponse,
  PlayoffMatchRow,
  GeneratePlayoffBracketResult,
} from "@/lib/supabase/playoffTypes";
import { PUBLIC_SNAPSHOT_KEY } from "@/lib/usePublicSnapshot";
import { POWER_RANKINGS_KEY } from "@/lib/usePowerRankings";

export const PLAYOFFS_KEY = "jwrlcs-playoffs";
export const GROUP_STANDINGS_KEY = "jwrlcs-group-standings";

export interface PlayoffsData {
  standings: GroupStandingsResponse | null;
  matches: PlayoffMatchRow[];
  standingsError: string | null;
  matchesError: string | null;
  isLoading: boolean;
  /** True only when the core standings query failed. */
  isStandingsError: boolean;
  invalidate: () => void;
}

export function usePlayoffs(seasonId: string | null, { watchBracket = false } = {}): PlayoffsData {
  const queryClient = useQueryClient();

  const standingsQuery = useQuery({
    queryKey: [GROUP_STANDINGS_KEY, seasonId ?? "none"],
    queryFn: () => loadGroupStandings(seasonId!),
    enabled: !!seasonId,
    staleTime: 60 * 1000,
  });

  const matchesQuery = useQuery({
    queryKey: [PLAYOFFS_KEY, seasonId ?? "none"],
    queryFn: () => loadPlayoffMatches(seasonId!),
    refetchInterval: watchBracket ? 30_000 : false,
    enabled: !!seasonId,
    staleTime: 60 * 1000,
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: [GROUP_STANDINGS_KEY] });
    queryClient.invalidateQueries({ queryKey: [PLAYOFFS_KEY] });
  };

  return {
    standings: standingsQuery.data?.standings ?? null,
    matches: matchesQuery.data?.matches ?? [],
    standingsError:
      standingsQuery.error?.message ?? standingsQuery.data?.error ?? null,
    matchesError:
      matchesQuery.error?.message ?? matchesQuery.data?.error ?? null,
    isLoading: standingsQuery.isLoading || matchesQuery.isLoading,
    isStandingsError:
      standingsQuery.isError ||
      (!!standingsQuery.data?.error && !standingsQuery.data?.standings),
    invalidate,
  };
}

/** Invalidate every query that playoff generation / result finalization affects. */
export function useInvalidatePlayoffAdjacent() {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: [GROUP_STANDINGS_KEY] });
    queryClient.invalidateQueries({ queryKey: [PLAYOFFS_KEY] });
    queryClient.invalidateQueries({ queryKey: [PUBLIC_SNAPSHOT_KEY] });
    queryClient.invalidateQueries({ queryKey: [POWER_RANKINGS_KEY] });
    // Admin matches / schedule / dashboard are not React Query keyed here, so
    // invalidate broadly for any admin readers that use the default key space.
    queryClient.invalidateQueries();
  };
}

export interface GenerateBracketState {
  generate: (seasonId: string) => Promise<{
    result: GeneratePlayoffBracketResult | null;
    error: string | null;
    friendlyError: string | null;
  }>;
  isPending: boolean;
}

/**
 * Mutation wrapper around generatePlayoffBracket with double-submit guard
 * (React Query's isPending) and friendly error translation. On success it
 * invalidates standings, playoff matches, public snapshot, schedule, admin
 * matches, and dashboard queries.
 */
export function useGenerateBracket(): GenerateBracketState {
  const invalidateAdjacent = useInvalidatePlayoffAdjacent();
  const mutation = useMutation({
    mutationFn: (seasonId: string) => generatePlayoffBracket(seasonId),
    onSuccess: (res) => {
      if (res.result && !res.error) invalidateAdjacent();
    },
  });

  const generate = async (seasonId: string) => {
    const res = await mutation.mutateAsync(seasonId);
    return {
      result: res.result,
      error: res.error,
      friendlyError: res.error ? friendlyBracketError(res.error) : null,
    };
  };

  return { generate, isPending: mutation.isPending };
}
