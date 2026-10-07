/**
 * Runtime Supabase configuration for JWRLCS.
 *
 * Deploy-time alternative to VITE_* environment variables. Copy this file to
 * "runtime-config.js" (in /public) and fill in your project's values. It is
 * loaded by index.html before the app bundle, so the config is available at
 * startup. This lets you deploy the same build to different environments
 * without rebuilding.
 *
 * Only the publishable (anon) key is used. NEVER include a service-role key.
 *
 * Replay-parser URL is public configuration, not a secret. It is read from
 * window.__RUNTIME_CONFIG__.REPLAY_PARSER_URL and overrides the built-in
 * default (https://jwrlcs-replay-parser.onrender.com). Do not add /parse-series
 * here — the client appends the path automatically.
 */
window.__JWRLCS_CONFIG__ = {
  supabaseUrl: "https://dmaektzfbndubmbrbfjq.supabase.co",
  supabasePublishableKey: "sb_publishable_jfZMUCTz5q9uVBSRCjjJSA_IRAsOxKs",
};

window.__RUNTIME_CONFIG__ = {
  REPLAY_PARSER_URL: "https://jwrlcs-replay-parser.onrender.com",
};
