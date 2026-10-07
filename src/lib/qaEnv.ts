/**
 * QA / staging environment detection.
 *
 * Reads runtime-injected flags (window.__JWRLCS_ENV__, set by index.html via
 * runtime-config.js) and falls back to VITE_* env vars when available. This
 * avoids hardcoding staging values into TypeScript and keeps production
 * behavior unchanged when the runtime flags are absent.
 *
 * Flags:
 *   appEnv            — "qa" | "production" | undefined
 *   enableQaTools     — boolean
 *   stagingProjectRef — Supabase project reference shown in the banner
 */
interface QaEnv {
  appEnv?: string;
  enableQaTools?: boolean;
  stagingProjectRef?: string;
}

declare global {
  interface Window {
    __JWRLCS_ENV__?: QaEnv;
  }
}

function readEnv(): QaEnv {
  const runtime =
    typeof window !== "undefined" ? window.__JWRLCS_ENV__ : undefined;
  if (runtime) return runtime;

  // Fallback to VITE_* env vars (build-time) when runtime flags are absent.
  const env = import.meta.env as Record<string, string | undefined>;
  return {
    appEnv: env.VITE_APP_ENV,
    enableQaTools: env.VITE_ENABLE_QA_TOOLS === "true",
    stagingProjectRef: undefined,
  };
}

const resolved = readEnv();

export const appEnv: string | undefined = resolved.appEnv;
export const enableQaTools: boolean = Boolean(resolved.enableQaTools);
export const stagingProjectRef: string | undefined = resolved.stagingProjectRef;
export const isQaStaging: boolean = resolved.appEnv === "qa";
