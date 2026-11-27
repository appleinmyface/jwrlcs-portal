import { createClient } from "@supabase/supabase-js";
const URL = "https://dmaektzfbndubmbrbfjq.supabase.co";
const KEY = "sb_publishable_jfZMUCTz5q9uVBSRCjjJSA_IRAsOxKs";
const c = createClient(URL, KEY, { auth: { persistSession: false } });

// Check seasons content and look for season 8
const s = await c.from("seasons").select("*").limit(50);
console.log("seasons:", JSON.stringify(s.data, null, 2).slice(0, 2000));
console.log("seasons err:", s.error?.message);

// Check matches count
const m = await c.from("matches").select("id", { count: "exact", head: true });
console.log("matches count:", m.count, m.error?.message);

const g = await c.from("games").select("id", { count: "exact", head: true });
console.log("games count:", g.count, g.error?.message);

const t = await c.from("teams").select("id", { count: "exact", head: true });
console.log("teams count:", t.count, t.error?.message);

const p = await c.from("players").select("id", { count: "exact", head: true });
console.log("players count:", p.count, p.error?.message);

const st = await c.from("season_teams").select("id", { count: "exact", head: true });
console.log("season_teams count:", st.count, st.error?.message);

const tr = await c.from("transactions").select("id", { count: "exact", head: true });
console.log("transactions count:", tr.count, tr.error?.message);
