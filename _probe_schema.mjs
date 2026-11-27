import { createClient } from "@supabase/supabase-js";
const URL = "https://dmaektzfbndubmbrbfjq.supabase.co";
const KEY = "sb_publishable_jfZMUCTz5q9uVBSRCjjJSA_IRAsOxKs";
const c = createClient(URL, KEY, { auth: { persistSession: false } });

// Try alternate table names
const alts = ["player_accounts","player_game_stats","player_stats","roster_memberships","rosters","player_memberships","team_memberships","player_game_stats"];
for (const t of alts) {
  const r = await c.from(t).select("*").limit(1);
  console.log(t, r.error ? `ERR ${r.error.code} ${r.error.message}` : `OK ${r.data?.length}`);
}

// Inspect a match row
const m = await c.from("matches").select("*").limit(1);
console.log("MATCH COLS:", Object.keys(m.data?.[0] ?? {}).join(", "));

// Inspect a game row
const g = await c.from("games").select("*").limit(1);
console.log("GAME COLS:", Object.keys(g.data?.[0] ?? {}).join(", "));

// Inspect season_teams
const st = await c.from("season_teams").select("*").limit(1);
console.log("SEASON_TEAM COLS:", Object.keys(st.data?.[0] ?? {}).join(", "));

// Inspect teams
const tm = await c.from("teams").select("*").limit(1);
console.log("TEAM COLS:", Object.keys(tm.data?.[0] ?? {}).join(", "));

// Inspect transactions
const tr = await c.from("transactions").select("*").limit(1);
console.log("TX COLS:", Object.keys(tr.data?.[0] ?? {}).join(", "));
