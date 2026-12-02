import type { SupabaseClient } from "@supabase/supabase-js";
import type { PubStat } from "./publicSnapshotTypes";

const BASE =
  "id, game_id, player_id, season_team_id, score, goals, assists, saves, shots, is_mvp";
const WITH_DEMOS =
  BASE +
  ", demolitions_inflicted, demolitions_taken, demolitions_inflicted_source, demolitions_taken_source";

/** Bound both URL length and response size. Never return a partial season on a failed page. */
export async function loadSeasonStats(
  client: SupabaseClient,
  gameIds: string[],
): Promise<PubStat[]> {
  const ids = [...new Set(gameIds)];
  const stats: PubStat[] = [];
  let columns = WITH_DEMOS;
  for (let pos = 0; pos < ids.length; pos += 75) {
    const batch = ids.slice(pos, pos + 75);
    for (let offset = 0; ; ) {
      const read = () =>
        client
          .from("player_game_statistics")
          .select(columns, { count: "exact" })
          .in("game_id", batch)
          .order("id")
          .range(offset, offset + 499);
      let page = await read();
      if (
        page.error &&
        columns === WITH_DEMOS &&
        /42703|demolitions_(inflicted|taken)/i.test(
          page.error.code + " " + page.error.message,
        )
      ) {
        columns = BASE;
        page = await read();
      }
      if (page.error) throw new Error(page.error.message);
      const rows = (page.data ?? []) as unknown as PubStat[];
      stats.push(...rows);
      offset += rows.length;
      if (page.count !== null && offset >= page.count) break;
      if (rows.length === 0) {
        if (page.count !== null)
          throw new Error("Incomplete player statistics page.");
        break;
      }
    }
  }
  return stats;
}
