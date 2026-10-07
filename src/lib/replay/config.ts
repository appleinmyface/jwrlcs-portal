/**
 * Replay-parser service configuration for JWRLCS.
 *
 * Configuration priority:
 *   1. Valid VITE_REPLAY_PARSER_URL environment variable (build time)
 *   2. Valid window.__RUNTIME_CONFIG__.REPLAY_PARSER_URL (runtime override)
 *   3. Built-in public default (the deployed parser service URL)
 *
 * The parser URL is public configuration, not a secret. Only a parser *URL* is
 * ever read here. No service-role key, parser secret, or credential is ever
 * stored in frontend code. The parser authenticates the administrator via the
 * current Supabase access token (Bearer) sent with each request; the backend
 * enforces authorization.
 */

/** Built-in public default for the deployed replay-parser service. */
const DEFAULT_REPLAY_PARSER_URL = "https://jwrlcs-replay-parser.onrender.com";

interface ReplayRuntimeConfig {
  REPLAY_PARSER_URL?: string;
}

declare global {
  interface Window {
    __RUNTIME_CONFIG__?: ReplayRuntimeConfig;
  }
}

function isValidUrl(v: string | undefined): v is string {
  if (!v) return false;
  try {
    const u = new URL(v);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

function readEnv(): string | undefined {
  // VITE_* env vars are injected at build time. Read defensively.
  const env = import.meta.env as Record<string, string | undefined>;
  return env.VITE_REPLAY_PARSER_URL;
}

function readRuntime(): string | undefined {
  return typeof window !== "undefined"
    ? window.__RUNTIME_CONFIG__?.REPLAY_PARSER_URL
    : undefined;
}

function resolveUrl(): string {
  const env = readEnv();
  if (isValidUrl(env)) return env as string;
  const runtime = readRuntime();
  if (isValidUrl(runtime)) return runtime as string;
  if (isValidUrl(DEFAULT_REPLAY_PARSER_URL)) return DEFAULT_REPLAY_PARSER_URL;
  return "";
}

/** Base URL of the deployed replay-parser service, or "" when unconfigured. */
export const replayParserUrl = resolveUrl();

/** True only when a valid parser URL has been configured. */
export const isReplayParserConfigured = replayParserUrl !== "";

/** Build the canonical parse-series endpoint URL for the configured parser. */
export function parseSeriesEndpoint(): string {
  if (!isReplayParserConfigured) return "";
  // Strip a trailing slash so the joined path is always valid.
  return `${replayParserUrl.replace(/\/+$/, "")}/parse-series`;
}
