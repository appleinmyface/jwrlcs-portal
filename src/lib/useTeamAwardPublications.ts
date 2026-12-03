import { useEffect, useState } from "react";
import { getSupabaseClient } from "./supabase/client";
import { activeProjectRef } from "./supabase/config";
import type { TeamAwardRaceResult } from "./league/teamAwardRace";
import { TEAM_RATING_MODEL_VERSION } from "./league/teamRatingConfig";

export function useTeamAwardPublications(
  seasonId: string | null,
  enabled: boolean,
) {
  const key = activeProjectRef + "/" + seasonId;
  const [state, setState] = useState<{
    key: string;
    rows: TeamAwardRaceResult[];
    error: string | null;
  } | null>(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!seasonId || !enabled) return;
    let current = true;
    async function read() {
      try {
        const db = getSupabaseClient();
        if (!db) throw Error("Database unavailable");
        const r = await db
          .from("team_award_publications")
          .select("award,snapshot")
          .eq("season_id", seasonId);
        if (r.error && r.error.code !== "PGRST205")
          throw Error(r.error.message);
        if (r.error && current) {
          setState({
            key,
            rows: [],
            error: "Team award publication requires the database migration.",
          });
          return;
        }
        if (current)
          setState({
            key,
            rows: (r.data ?? []).map((x) => x.snapshot),
            error: null,
          });
      } catch (e) {
        if (current)
          setState({
            key,
            rows: [],
            error:
              e instanceof Error
                ? e.message
                : "Unable to load published awards",
          });
      }
    }
    void read();
    return () => {
      current = false;
    };
  }, [seasonId, enabled, key, revision]);
  async function publish(race: TeamAwardRaceResult) {
    const db = getSupabaseClient();
    if (!db || !seasonId) throw Error("Database unavailable");
    const res = await db
      .from("team_award_publications")
      .insert({
        season_id: seasonId,
        award: race.award.id,
        version: TEAM_RATING_MODEL_VERSION,
        snapshot: race,
      });
    if (res.error) throw Error(res.error.message);
    setState(null);
    setRevision((v) => v + 1);
  }
  const result = state?.key === key ? state : null;
  return {
    rows: result?.rows ?? [],
    error: result?.error,
    loading: enabled && !result,
    publish,
  };
}
