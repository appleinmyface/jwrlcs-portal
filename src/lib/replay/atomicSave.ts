/**
 * Atomic save + reliable retries for the mixed replay/manual series.
 *
 * The complete mixed series is saved through ONE `import_replay_series` call.
 * Every new submission gets a fresh `request_id` (UUID). Before sending, the
 * complete request body AND its UUID are frozen and retained. After a timeout,
 * the identical request is retried with the same UUID. A deliberate input
 * change gets a new UUID (the caller calls freshRequestId() and rebuilds).
 *
 * Games are never submitted individually and an already-imported match is never
 * automatically overwritten. The backend accepts complete series only; the
 * frontend never sends finalize:false — incomplete review drafts stay in the
 * existing frontend workflow.
 *
 * Nothing here mutates Supabase directly; it wraps the existing
 * importReplaySeries rpc() client.
 */
import {
  importReplaySeries,
  type ReplayImportPayload,
  type ReplayImportResultData,
} from "@/lib/supabase/replayImport";

/** A frozen submission: the exact payload + the UUID that identifies it. */
export interface FrozenSubmission {
  requestId: string;
  payload: ReplayImportPayload;
  /** ISO timestamp the submission was first sent. */
  createdAt: string;
}

/** Generate a fresh request UUID for a new submission. */
export function freshRequestId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

/**
 * Freeze a submission: attach a fresh request_id to the payload and return an
 * immutable record. The payload is shallow-frozen so the body cannot drift
 * between retries. A deliberate input change must call this again (new UUID).
 */
export function freezeSubmission(
  payload: ReplayImportPayload,
): FrozenSubmission {
  const requestId = freshRequestId();
  const withId: ReplayImportPayload = {
    ...payload,
    request_id: requestId,
  };
  // Shallow-freeze the top-level object so the body/UUID cannot be mutated
  // between retries. Nested arrays are not frozen (the backend receives them
  // as-is); the caller rebuilds a fresh submission on any deliberate change.
  Object.freeze(withId);
  return { requestId, payload: withId, createdAt: new Date().toISOString() };
}

export interface RetryOptions {
  /** Timeout in ms after which the identical request is retried. */
  timeoutMs?: number;
  /** Max retries of the identical request after the initial attempt. */
  maxRetries?: number;
  /** AbortSignal to cancel a pending submission. */
  signal?: AbortSignal;
}

const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_MAX_RETRIES = 2;

/**
 * Submit a frozen submission, retrying the IDENTICAL request (same UUID and
 * body) after a timeout. Returns the result of the first successful call, or
 * the last error if all attempts time out/fail. The frozen body and UUID are
 * reused verbatim on every retry — never rebuilt.
 */
export async function submitWithRetry(
  frozen: FrozenSubmission,
  options: RetryOptions = {},
): Promise<{ data: ReplayImportResultData | null; error: string | null }> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
  const signal = options.signal;

  let lastError: string | null = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (signal?.aborted) return { data: null, error: "Submission cancelled." };
    // Race the single rpc() call against the timeout. On timeout, retry the
    // identical frozen request (same UUID + body).
    const result = await raceCall(
      importReplaySeries(frozen.payload),
      timeoutMs,
      signal,
    );
    if (result.error === "timeout") {
      lastError = `The import timed out. Retrying with the same request id (${attempt + 1}/${maxRetries + 1})…`;
      continue;
    }
    if (result.error) {
      // A real backend error is surfaced; do not retry blindly except a lock
      // timeout, which is retried with the same UUID.
      if (/lock/i.test(result.error)) {
        lastError = result.error;
        continue;
      }
      return { data: null, error: result.error };
    }
    return { data: result.data, error: null };
  }
  return {
    data: null,
    error: lastError ?? "The import timed out after retries.",
  };
}

/** Race a promise against a timeout. Resolves to { data, error } or timeout. */
async function raceCall(
  call: Promise<{ data: ReplayImportResultData | null; error: string | null }>,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<{
  data: ReplayImportResultData | null;
  error: string | null | "timeout";
}> {
  return new Promise((resolve) => {
    type Result = Awaited<typeof call>;
    const finish = (result: Result) => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
      resolve(result);
    };
    const cancel = () => finish({ data: null, error: "Submission cancelled." });
    const timer = setTimeout(() => finish({ data: null, error: "timeout" }), timeoutMs);
    signal?.addEventListener("abort", cancel, { once: true });
    if (signal?.aborted) cancel();
    call.then(finish, (error: unknown) => finish({
      data: null,
      error: error instanceof Error ? error.message : "The import connection was interrupted.",
    }));
  });
}

export { importReplaySeries };
export type { ReplayImportPayload, ReplayImportResultData };
