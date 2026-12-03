import { useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { loadPublicSnapshot } from "./supabase/publicSnapshot";
import { usePlayoffs } from "./usePlayoffs";
import { usePowerRankings } from "./usePowerRankings";
import { getSupabaseClient } from "./supabase/client";
import { activeProjectRef } from "./supabase/config";
import type {
  PublicSnapshot,
  SnapshotIndexes,
} from "./supabase/publicSnapshotTypes";
import { evaluateSeasonAwards } from "./league/seasonAwards";
import { resolveBracket } from "./league/playoffSelectors";
import {
  evaluateAdditional,
  emptyInputs,
  type AwardInputs,
  type AdditionalKey,
} from "./league/additionalAwards";

export interface AwardDecision {
  season_id: string;
  award: AdditionalKey;
  recipients: string[];
  names: string[];
  explanation: string;
  state: "draft" | "approved" | "published";
  revision: number;
  snapshot: Record<string, unknown>;
}
export function useAdditionalAwards(
  s: PublicSnapshot,
  ix: SnapshotIndexes,
  admin = false,
) {
  const id = s.selectedSeasonId!;
  const client = useQueryClient();
  const { standings, matches, standingsError, matchesError } = usePlayoffs(id);
  const power = usePowerRankings(id);
  const season = s.seasons.find((x) => x.id === id);
  const priorId =
    (season?.season_number ?? 0) > 8 &&
    season?.award_settings?.improvement_period === "previous_season"
      ? s.seasons.find((x) => x.season_number === season.season_number! - 1)?.id
      : undefined;
  const prior = useQuery({
    queryKey: ["award-comparison-season", activeProjectRef, priorId],
    enabled: !!priorId,
    queryFn: async () => {
      const loaded = await loadPublicSnapshot(priorId!);
      if (!loaded.snapshot || loaded.error)
        throw Error(loaded.error ?? "Previous season unavailable");
      return loaded.snapshot;
    },
  });
  const key = ["additional-award-records", activeProjectRef, id];
  const records = useQuery({
    queryKey: [...key, admin ? "admin" : "public"],
    queryFn: async () => {
      const db = getSupabaseClient();
      if (!db) throw Error("Database unavailable");
      let query = db
        .from("season_award_decisions")
        .select(
          "season_id,award,recipients,names,explanation,state,revision,snapshot",
        )
        .eq("season_id", id);
      if (!admin) query = query.eq("state", "published");
      const [rows, inputs] = await Promise.all([
        query,
        db.rpc("additional_award_inputs", { sid: id }),
      ]);
      // A deployment with neither award relation installed cannot have a published decision.
      // Preserve real connectivity and authorization errors.
      if (!admin && rows.error?.code === "PGRST205" && inputs.error?.code === "PGRST202")
        return { decisions: [] as AwardDecision[], inputs: emptyInputs };
      if (rows.error || inputs.error)
        throw Error(rows.error?.message ?? inputs.error!.message);
      return {
        decisions: rows.data as AwardDecision[],
        inputs: (inputs.data ?? emptyInputs) as AwardInputs,
      };
    },
    retry: false,
  });
  const report = useMemo(() => {
    const official = standingsError ? null : standings;
    const a = evaluateSeasonAwards(s, ix, official);
    return evaluateAdditional(
      s,
      ix,
      a,
      official,
      matchesError ? null : resolveBracket(matches ?? [], official),
      power.editions,
      records.data?.inputs,
      prior.data,
    );
  }, [
    s,
    ix,
    standings,
    standingsError,
    matches,
    matchesError,
    power.editions,
    records.data,
    prior.data,
  ]);
  return {
    report,
    inputs: records.data?.inputs,
    decisions: records.data?.decisions ?? [],
    error: records.error?.message,
    loading: records.isLoading,
    refresh: () => client.invalidateQueries({ queryKey: key }),
  };
}
