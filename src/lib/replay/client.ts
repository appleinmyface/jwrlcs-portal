/**
 * Replay-parser API client.
 *
 * Prepares the frontend to call the deployed parser service:
 *   POST {REPLAY_PARSER_URL}/parse-series
 *
 * Sends the current Supabase access token as a Bearer header so the parser can
 * authorize the administrator. No service-role key or secret is ever sent or
 * stored. Replays are sent as multipart/form-data and kept in memory only.
 */
import { parseSeriesEndpoint, isReplayParserConfigured } from "./config";
import { SUPPORTED_CONTRACT_VERSIONS, type ParseSeriesResponse } from "./types";
import { getSupabaseClient } from "@/lib/supabase/client";

export interface ParseSeriesError {
  status: number | null;
  message: string;
  /** True when the user should be redirected to sign in. */
  requiresReauth: boolean;
}

/** Cancellation signal passed to fetch via an AbortController. */
export type ParseSeriesSignal = AbortSignal;

export interface ParseSeriesRequest {
  matchId: string;
  files: File[];
  signal?: ParseSeriesSignal;
}

/** Resolve a human message for a known HTTP status code from the parser. */
function messageForStatus(status: number): string {
  switch (status) {
    case 401:
      return "Your session is no longer authenticated. Sign in again to continue.";
    case 403:
      return "You are not authorized to import replays for this match.";
    case 409:
      return "One or more replays were already imported for this match. Remove the duplicate files and try again.";
    case 413:
      return "The uploaded files exceed the size limit. Remove large or duplicate files and try again.";
    case 422:
      return "One or more replays could not be parsed. Check the warnings and confirm the files are valid Rocket League replays.";
    case 429:
      return "Too many parse requests. Wait a moment and try again.";
    default:
      return `The parser service returned an error (${status}).`;
  }
}

/**
 * Validate a normalized parser response shape. Rejects unsupported contract
 * versions and malformed payloads so the frontend never reports a fake
 * success. Returns an error string, or null when the response is valid.
 *
 * Contract versions 0.2.0 and 0.3.0 are both accepted; any other version is
 * rejected. The new 0.3.0 advanced-statistics and availability fields are
 * optional within the type, so 0.2.0 responses (which omit them) still pass.
 */
export function validateParseResponse(res: ParseSeriesResponse): string | null {
  if (!res || typeof res !== "object") return "Malformed parser response.";
  if (!SUPPORTED_CONTRACT_VERSIONS.includes(res.contract_version as never)) {
    return `Unsupported parser contract version "${res.contract_version}". This importer supports versions ${SUPPORTED_CONTRACT_VERSIONS.join(
      ", ",
    )}.`;
  }
  if (!Array.isArray(res.games)) return "Parser response is missing games.";
  if (!Number.isInteger(res.game_count))
    return "Parser response is missing a valid game count.";
  return null;
}

// Wake the service while the administrator selects a match and files.
export async function warmReplayParser(signal: AbortSignal): Promise<void> {
  if (!isReplayParserConfigured) return;
  const health = new URL("./health", parseSeriesEndpoint());
  try {
    await fetch(health, { signal, cache: "no-store" });
  } catch {
    // Readiness is advisory. The upload reports any persistent failure.
  }
}

// Parsing is read-only. Retry once on transport or gateway failure, never
// on a rejected replay, authentication error, cancellation or import write.
async function uploadReplays(endpoint: string, options: RequestInit): Promise<Response> {
  try {
    const response = await fetch(endpoint, options);
    if (![502, 503, 504].includes(response.status)) return response;
  } catch (error) {
    if (options.signal?.aborted || !(error instanceof TypeError)) throw error;
  }

  const signal = options.signal;
  await new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", abort);
      resolve();
    }, 3000);
    function abort() {
      clearTimeout(timer);
      reject(signal?.reason);
    }
    signal?.addEventListener("abort", abort, { once: true });
  });
  return fetch(endpoint, options);
}

/**
 * Send selected replay files to the parser service for parsing.
 *
 * Returns a normalized ParseSeriesResponse on success, or a structured error.
 * Never returns a fake response. Never writes league data. When the parser is
 * not configured, returns a clear setup-required error instead.
 */
export async function parseSeries(req: ParseSeriesRequest): Promise<{
  data: ParseSeriesResponse | null;
  error: ParseSeriesError | null;
}> {
  if (!isReplayParserConfigured) {
    return {
      data: null,
      error: {
        status: null,
        message:
          "The replay parser is not configured. Replays cannot be parsed until the parser service is connected.",
        requiresReauth: false,
      },
    };
  }

  if (!req.matchId) {
    return {
      data: null,
      error: {
        status: null,
        message: "No match selected.",
        requiresReauth: false,
      },
    };
  }
  if (!req.files || req.files.length === 0) {
    return {
      data: null,
      error: {
        status: null,
        message: "Select at least one replay file.",
        requiresReauth: false,
      },
    };
  }

  // Read the current Supabase access token so the parser can authorize the
  // administrator. This is the user's own session token — never a
  // service-role key or secret.
  const supabase = getSupabaseClient();
  let accessToken: string | null = null;
  if (supabase) {
    const { data } = await supabase.auth.getSession();
    accessToken = data.session?.access_token ?? null;
  }
  if (!accessToken) {
    return {
      data: null,
      error: {
        status: 401,
        message:
          "You are not signed in. Sign in again to authorize the replay parser.",
        requiresReauth: true,
      },
    };
  }

  const endpoint = parseSeriesEndpoint();
  const formData = new FormData();
  formData.append("match_id", req.matchId);
  for (const file of req.files) {
    formData.append("replays[]", file, file.name);
  }

  let res: Response;
  try {
    res = await uploadReplays(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body: formData,
      signal: req.signal,
    });
  } catch (err) {
    if (req.signal?.aborted || (err instanceof DOMException && err.name === "AbortError")) {
      return {
        data: null,
        error: {
          status: null,
          message: "Parse request was cancelled.",
          requiresReauth: false,
        },
      };
    }
    return {
      data: null,
      error: {
        status: null,
        message:
          "The replay parser is still unreachable after retrying. Keep your files selected and try again in a minute.",
        requiresReauth: false,
      },
    };
  }

  if (!res.ok) {
    return {
      data: null,
      error: {
        status: res.status,
        message: messageForStatus(res.status),
        requiresReauth: res.status === 401,
      },
    };
  }

  let body: ParseSeriesResponse;
  try {
    body = (await res.json()) as ParseSeriesResponse;
  } catch {
    return {
      data: null,
      error: {
        status: res.status,
        message: "The parser returned a malformed response.",
        requiresReauth: false,
      },
    };
  }

  const vErr = validateParseResponse(body);
  if (vErr) {
    return {
      data: null,
      error: { status: res.status, message: vErr, requiresReauth: false },
    };
  }

  return { data: body, error: null };
}
