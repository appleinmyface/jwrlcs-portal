import { createClient } from "@supabase/supabase-js";
const url = "https://dmaektzfbndubmbrbfjq.supabase.co";
const key = "sb_publishable_jfZMUCTz5q9uVBSRCjjJSA_IRAsOxKs";
const sb = createClient(url, key, { auth: { persistSession: false } });

const cols = [
  "id,name,season_number,status,publication_state,starter_mmr_cap,max_starters,max_substitutes,max_coaches",
  "*",
];
for (const c of cols) {
  const { data, error } = await sb.from("seasons").select(c).limit(1);
  if (error) {
    console.log(`SELECT [${c}] => ERROR: ${error.message}`);
  } else {
    console.log(`SELECT [${c}] => OK:`, JSON.stringify(data?.[0] ?? null));
  }
}
