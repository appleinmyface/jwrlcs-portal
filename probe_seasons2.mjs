import { createClient } from "@supabase/supabase-js";
const url = "https://dmaektzfbndubmbrbfjq.supabase.co";
const key = "sb_publishable_jfZMUCTz5q9uVBSRCjjJSA_IRAsOxKs";
const sb = createClient(url, key, { auth: { persistSession: false } });

// Try selecting with a column that may not exist to see what columns DO exist
const { data, error } = await sb.from("seasons").select("*").limit(1);
if (error) {
  console.log("ERROR:", error.message, error.code);
} else if (data && data.length > 0) {
  console.log("COLUMNS:", Object.keys(data[0]).join(", "));
  console.log("ROW:", JSON.stringify(data[0], null, 2));
} else {
  console.log("No seasons rows returned (empty or RLS). Trying columns explicitly...");
  // Try requesting starter_mmr_cap to see if it exists
  const r2 = await sb.from("seasons").select("id,name,starter_mmr_cap").limit(1);
  console.log("starter_mmr_cap probe:", r2.error?.message ?? "OK: " + JSON.stringify(r2.data));
}
