/**
 * Centralized Supabase configuration for JWRLCS.
 *
 * Configuration priority:
 *   1. Valid VITE_* environment variables
 *   2. Valid runtime configuration (window.__JWRLCS_CONFIG__) — ONLY in QA mode
 *   3. Built-in project defaults (publishable values only)
 *
 * PROJECT ISOLATION (critical):
 *   - Public routes ALWAYS resolve to the Production project, regardless of any
 *     stored admin QA preference. A normal visitor must never receive QA data.
 *   - QA/Staging mode is an ADMIN-SCOPED preference stored under a separate
 *     key (`jwrlcs-admin-supabase-project`) and only consulted when the current
 *     browser route is under `/admin/*`.
 *   - Crossing between Admin QA and a public route (or vice-versa) triggers a
 *     full page reload so the module-level Supabase client, auth session, and
 *     all React Query caches re-initialize against the correct project.
 *
 * Only the publishable (anon) key is ever used in the frontend. The
 * service-role key is NEVER referenced here. All write authorization is
 * enforced by Row Level Security policies in the database.
 */

export type ProjectMode = "production" | "qa";

/** Admin-only storage key (public routes never read this). */
const ADMIN_PROJECT_STORAGE_KEY = "jwrlcs-admin-supabase-project";
/** Legacy shared key — migrated/cleared on read. */
const LEGACY_PROJECT_STORAGE_KEY = "jwrlcs-supabase-project";

interface RuntimeConfig {
  supabaseUrl?: string;
  supabasePublishableKey?: string;
}

declare global {
  interface Window {
    __JWRLCS_CONFIG__?: RuntimeConfig;
  }
}

/** Built-in publishable project values (safe for the browser). */
const DEFAULT_URL = "https://dmaektzfbndubmbrbfjq.supabase.co";
const DEFAULT_KEY = "sb_publishable_jfZMUCTz5q9uVBSRCjjJSA_IRAsOxKs";

/** Production project reference for display. */
export const PRODUCTION_PROJECT_REF = "dmaektzfbndubmbrbfjq";
/** QA staging project reference for display. */
export const QA_PROJECT_REF = "cftqktyaceupqxwjtngi";

function isValidUrl(v: string | undefined): v is string {
  if (!v) return false;
  try {
    const u = new URL(v);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

function readEnv(): { url: string | undefined; key: string | undefined } {
  const env = import.meta.env as Record<string, string | undefined>;
  return {
    url: env.VITE_SUPABASE_URL,
    key: env.VITE_SUPABASE_PUBLISHABLE_KEY,
  };
}

function readRuntime(): { url: string | undefined; key: string | undefined } {
  const cfg =
    typeof window !== "undefined" ? window.__JWRLCS_CONFIG__ : undefined;
  return {
    url: cfg?.supabaseUrl,
    key: cfg?.supabasePublishableKey,
  };
}

/**
 * Returns true when the current browser route is an admin route (`/admin/*`).
 * Public routes, login, and reset-password are NOT admin routes.
 */
function isAdminRoute(): boolean {
  if (typeof window === "undefined") return false;
  const p = window.location.pathname;
  return p === "/admin" || p.startsWith("/admin/");
}

/**
 * Read the admin-scoped project preference. Only admin routes consult this.
 * Migrates the legacy shared key on first read, then clears it so a stale QA
 * value can never leak into public routes.
 */
function readAdminProject(): ProjectMode {
  if (typeof window === "undefined") return "production";
  try {
    // Migrate legacy shared key once.
    const legacy = window.localStorage.getItem(LEGACY_PROJECT_STORAGE_KEY);
    if (legacy !== null) {
      if (window.localStorage.getItem(ADMIN_PROJECT_STORAGE_KEY) === null) {
        window.localStorage.setItem(
          ADMIN_PROJECT_STORAGE_KEY,
          legacy === "production" ? "production" : "qa",
        );
      }
      window.localStorage.removeItem(LEGACY_PROJECT_STORAGE_KEY);
    }
    const v = window.localStorage.getItem(ADMIN_PROJECT_STORAGE_KEY);
    return v === "qa" ? "qa" : "production";
  } catch {
    return "production";
  }
}

/**
 * Resolve the active project for the CURRENT route.
 *
 * Public routes → always "production".
 * Admin routes  → the admin-scoped preference (default "production").
 */
export function getActiveProject(): ProjectMode {
  if (!isAdminRoute()) return "production";
  return readAdminProject();
}

/**
 * Persist the admin-scoped project mode. Only meaningful on admin routes.
 * The caller triggers a full page reload so the client + caches reset.
 */
export function setActiveProject(mode: ProjectMode): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(ADMIN_PROJECT_STORAGE_KEY, mode);
    // Ensure no legacy key lingers.
    window.localStorage.removeItem(LEGACY_PROJECT_STORAGE_KEY);
  } catch {
    /* ignore storage errors */
  }
}

/** The project reference for the active project (for display in admin only). */
export function getActiveProjectRef(): string {
  return getActiveProject() === "qa" ? QA_PROJECT_REF : PRODUCTION_PROJECT_REF;
}

export interface SupabaseConfigResult {
  url: string;
  publishableKey: string;
  isConfigured: boolean;
  source: "env" | "runtime" | "default" | "unconfigured";
}

function resolveConfig(): SupabaseConfigResult {
  // PROJECT ISOLATION: resolve the active project FIRST. Public routes always
  // resolve to "production" and MUST use the built-in production defaults —
  // never a VITE_* env var or runtime config that may point at QA staging.
  // This is the root-cause fix for QA data leaking onto public routes when the
  // preview environment ships VITE_SUPABASE_URL pointing at the QA project.
  const project = getActiveProject();

  if (project === "qa") {
    // QA mode (admin routes only): prefer runtime config, then env vars, then
    // fall through to production defaults as a last resort.
    const runtime = readRuntime();
    if (isValidUrl(runtime.url) && runtime.key) {
      return {
        url: runtime.url!,
        publishableKey: runtime.key,
        isConfigured: true,
        source: "runtime",
      };
    }
    const env = readEnv();
    if (isValidUrl(env.url) && env.key) {
      return {
        url: env.url!,
        publishableKey: env.key,
        isConfigured: true,
        source: "env",
      };
    }
  }

  // Production mode (all public routes + admin production): always use the
  // built-in publishable production defaults. Env vars are intentionally NOT
  // consulted here so a QA-pointing preview env can never override public data.
  if (isValidUrl(DEFAULT_URL) && DEFAULT_KEY) {
    return {
      url: DEFAULT_URL,
      publishableKey: DEFAULT_KEY,
      isConfigured: true,
      source: "default",
    };
  }

  return {
    url: "",
    publishableKey: "",
    isConfigured: false,
    source: "unconfigured",
  };
}

const resolved = resolveConfig();

export const supabaseUrl = resolved.url;
export const supabasePublishableKey = resolved.publishableKey;
export const isSupabaseConfigured = resolved.isConfigured;
export const supabaseConfigSource = resolved.source;

/**
 * The active project reference, included in React Query keys so QA and
 * Production caches can never collide. Public routes always resolve to the
 * production ref; admin routes resolve to the admin-scoped preference.
 */
export const activeProjectRef: string = getActiveProjectRef();
