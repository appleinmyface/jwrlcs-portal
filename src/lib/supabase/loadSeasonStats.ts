import type { SupabaseClient } from "@supabase/supabase-js";
import { readPublicChildren, readPublicPages } from "./publicReads";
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
  let columns = WITH_DEMOS;
  const result = await readPublicChildren(gameIds, batch =>
    readPublicPages(async (start, end) => {
      const read = () => client.from("player_game_statistics")
        .select(columns, { count: "exact" }).in("game_id", batch)
        .order("id").range(start, end);
      const page = await read();
      if (columns === WITH_DEMOS && page.error &&
          /42703|demolitions_(inflicted|taken)/i.test(page.error.code + " " + page.error.message)) {
        columns = BASE;
        return await read();
      }
      return page;
    }),
  );
  if (result.error) throw new Error(result.error.message);
  return result.data as unknown as PubStat[];
}
