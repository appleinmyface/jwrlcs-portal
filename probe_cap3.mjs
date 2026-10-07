console.log("START");
try {
  const url = "https://dmaektzfbndubmbrbfjq.supabase.co";
  const key = "sb_publishable_jfZMUCTz5q9uVBSRCjjJSA_IRAsOxKs";
  const specResp = await fetch(url + "/rest/v1/", { headers: { apikey: key, Accept: "application/openapi+json" } });
  console.log("status", specResp.status);
  const spec = await specResp.json();
  const seasonDef = spec.definitions?.seasons;
  console.log("seasons cols:", seasonDef ? Object.keys(seasonDef.properties || {}).join(", ") : "NONE");
  console.log("starter_mmr_cap:", JSON.stringify(seasonDef?.properties?.starter_mmr_cap));
} catch (e) {
  console.log("ERR", e.message);
}
