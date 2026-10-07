// Probe the QA staging Supabase project with the ANON (publishable) key only.
// No service-role key is available in the frontend environment — by design.
// Goal: determine whether the QA project has the administrator_profiles table
// and what an anonymous client can see.
import { createClient } from "@supabase/supabase-js";

const url = "https://cftqktyaceupqxwjtngi.supabase.co";
const key = "sb_publishable__R9TdphEb1fEix2dK-sMcw_Vgm91-yg";
const sb = createClient(url, key, { auth: { persistSession: false } });

async function probe() {
  console.log("=== QA project: cftqktyaceupqxwjtngi ===\n");

  // 1. Does administrator_profiles table exist + is it reachable?
  const prof = await sb
    .from("administrator_profiles")
    .select("user_id, display_name, administrator_role, is_verified, verified_at, disabled_at")
    .limit(10);
  console.log("administrator_profiles select:", prof.error ? `ERROR ${prof.error.code}: ${prof.error.message}` : `OK (${prof.data?.length ?? 0} rows)`);
  if (prof.data && prof.data.length) console.log("  rows:", JSON.stringify(prof.data, null, 2));

  // 2. Does seasons table exist (general schema sanity)?
  const seasons = await sb.from("seasons").select("id,name,publication_state").limit(5);
  console.log("\nseasons select:", seasons.error ? `ERROR ${seasons.error.code}: ${seasons.error.message}` : `OK (${seasons.data?.length ?? 0} rows)`);
  if (seasons.data && seasons.data.length) console.log("  rows:", JSON.stringify(seasons.data, null, 2));

  // 3. Does teams table exist?
  const teams = await sb.from("teams").select("id,name").limit(1);
  console.log("\nteams select:", teams.error ? `ERROR ${teams.error.code}: ${teams.error.message}` : `OK (${teams.data?.length ?? 0} rows)`);

  // 4. Try the auth health endpoint
  try {
    const health = await fetch(`${url}/auth/v1/health`, { headers: { apikey: key } });
    console.log(`\nauth health: ${health.status} ${health.ok ? "OK" : "FAIL"}`);
  } catch (e) {
    console.log("\nauth health: fetch error", String(e).slice(0, 120));
  }

  // 5. Check if the invite-administrator edge function is deployed on QA
  try {
    const fn = await fetch(`${url}/functions/v1/invite-administrator`, {
      method: "POST",
      headers: { "content-type": "application/json", apikey: key },
      body: JSON.stringify({}),
    });
    const txt = await fn.text();
    console.log(`\ninvite-administrator edge fn: ${fn.status} -> ${txt.slice(0, 160)}`);
  } catch (e) {
    console.log("\ninvite-administrator edge fn: fetch error", String(e).slice(0, 120));
  }
}

probe().catch((e) => console.error("probe failed:", e));
