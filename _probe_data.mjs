import { createClient } from "@supabase/supabase-js";
const URL = "https://dmaektzfbndubmbrbfjq.supabase.co";
const KEY = "sb_publishable_jfZMUCTz5q9uVBSRCjjJSA_IRAsOxKs";
const c = createClient(URL, KEY, { auth: { persistSession: false } });

async function safe(table, select="*", limit=1) {
  try {
    const r = await c.from(table).select(select).limit(limit);
    if (r.error) return { ok: false, err: r.error.message, code: r.error.code };
    return { ok: true, count: r.data?.length ?? 0 };
  } catch (e) {
    return { ok: false, err: String(e?.message ?? e), code: e?.code };
  }
}

const tables = ["seasons","teams","season_teams","players","accounts","memberships","matches","games","game_player_stats","transactions"];
for (const t of tables) console.log(t, JSON.stringify(await safe(t)));
