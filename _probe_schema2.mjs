import { createClient } from "@supabase/supabase-js";
const URL = "https://dmaektzfbndubmbrbfjq.supabase.co";
const KEY = "sb_publishable_jfZMUCTz5q9uVBSRCjjJSA_IRAsOxKs";
const c = createClient(URL, KEY, { auth: { persistSession: false } });

const rosterMemberships = await c.from("roster_memberships").select("*").limit(1);
console.log("ROSTER_MEMBERSHIP COLS:", Object.keys(rosterMemberships.data?.[0] ?? {}).join(", "));
const rmCount = await c.from("roster_memberships").select("id",{count:"exact",head:true});
console.log("rm count:", rmCount.count);

const p = await c.from("players").select("*").limit(1);
console.log("PLAYER COLS:", Object.keys(p.data?.[0] ?? {}).join(", "));

const r2 = await c.rpc("get_group_standings", { p_season_id: "282c14ee-9b11-4287-b324-11670122157c" });
console.log("get_group_standings rpc:", r2.error ? `ERR ${r2.error.code} ${r2.error.message}` : `OK ${(r2.data?.length)} rows`);
if (r2.data?.[0]) console.log("STANDINGS COLS:", Object.keys(r2.data[0]).join(", "));
