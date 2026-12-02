import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const qaUrl = "https://cftqktyaceupqxwjtngi.supabase.co";
const productionUrl = "https://dmaektzfbndubmbrbfjq.supabase.co";
const preference = "jwrlcs-admin-supabase-project";

describe("admin database selection", () => {
  beforeEach(() => {
    vi.resetModules();
    window.history.replaceState({}, "", "/admin/rosters");
    window.localStorage.setItem(preference, "qa");
    vi.stubEnv("VITE_SUPABASE_URL", "");
    vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "");
  });
  afterEach(() => {
    delete window.__JWRLCS_CONFIG__;
    window.localStorage.removeItem(preference);
    window.history.replaceState({}, "", "/");
    vi.unstubAllEnvs();
  });

  it.each(["", productionUrl])("leaves QA disconnected without its own endpoint (%s)", async (url) => {
    window.__JWRLCS_CONFIG__ = { supabaseUrl: url, supabasePublishableKey: "test" };
    const { getSupabaseClient } = await import("@/lib/supabase/client");
    expect(getSupabaseClient()).toBeNull();
  });

  it("accepts the configured staging endpoint when runtime configuration points elsewhere", async () => {
    window.__JWRLCS_CONFIG__ = { supabaseUrl: productionUrl, supabasePublishableKey: "test" };
    vi.stubEnv("VITE_SUPABASE_URL", qaUrl);
    vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "test");
    const config = await import("@/lib/supabase/config");
    expect(config.supabaseUrl).toBe(qaUrl);
    expect(config.supabaseConfigSource).toBe("env");
  });

  it("uses the published production endpoint on public pages even with a saved QA preference", async () => {
    window.history.replaceState({}, "", "/awards");
    window.__JWRLCS_CONFIG__ = { supabaseUrl: qaUrl, supabasePublishableKey: "test" };
    const config = await import("@/lib/supabase/config");
    expect(config.supabaseUrl).toBe(productionUrl);
  });
});
