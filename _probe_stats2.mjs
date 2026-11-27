import { createClient } from "@supabase/supabase-js";
const URL = "https://dmaektzfbndubmbrbfjq.supabase.co";
const KEY = "sb_publishable_jfZMUCTz5q9uVBSRCjjJSA_IRAsOxKs";
const c = createClient(URL, KEY, { auth: { persistSession: false } });

const stats = await c.from("player_game_statistics").select("*").limit(1);
console.log("player_game_statistics err:", stats.error ? `ERR ${stats.error.code} ${stats.error.message}` : "OK");
if (stats.data?.[0]) console.log("COLS:", Object.keys(stats.data[0]).join(", "));
const statsCount = await c.from("player_game_statistics").select("id",{count:"exact",head:true});
console.log("stats count:", statsCount.count, statsCount.error?.message);

const standings = await c.from("standings_view").select("*").limit(2);
console.log("standings_view err:", standings.error ? `ERR ${standings.error.code} ${standings.error.message}` : "OK");
if (standings.data?.[0]) console.log("STANDINGS COLS:", Object.keys(standings.data[0]).join(", "));

const acc = await c.from("player_game_accounts").select("*").limit(1);
console.log("player_game_accounts err:", acc.error ? `ERR ${acc.error.code} ${acc.error.message}` : "OK");
