/**
 * QA STAGING runtime configuration for JWRLCS.
 *
 * This file is loaded by index.html before the app bundle, so the staging
 * Supabase project is available at startup WITHOUT rebuilding or hardcoding
 * values into TypeScript. Only admin routes in QA mode read this staging
 * configuration. The build-time staging variables are the fallback.
 *
 * Only the publishable (anon) key is used. NEVER include a service-role key.
 *
 * Project reference: cftqktyaceupqxwjtngi
 */
window.__JWRLCS_CONFIG__ = {
  supabaseUrl: "https://cftqktyaceupqxwjtngi.supabase.co",
  supabasePublishableKey: "sb_publishable__R9TdphEb1fEix2dK-sMcw_Vgm91-yg",
};

window.__RUNTIME_CONFIG__ = {
  REPLAY_PARSER_URL: "https://jwrlcs-replay-parser.onrender.com",
};
