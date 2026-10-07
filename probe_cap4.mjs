console.log("START");
try {
  const url = "https://dmaektzfbndubmbrbfjq.supabase.co";
  const key = "sb_publishable_jfZMUCTz5q9uVBSRCjjJSA_IRAsOxKs";
  const sb = (await import("@supabase/supabase-js")).createClient(url, key, { auth: { persistSession: false } });
  const { data, error } = await sb.from("seasons").select("*").limit(3);
  console.log("seasons error:", error?.message, error?.code);
  console.log("seasons data:", JSON.stringify(data, null, 2));
} catch (e) {
  console.log("ERR", e.message);
}
