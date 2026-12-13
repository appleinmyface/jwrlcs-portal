import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { parseSeries } from "@/lib/replay/client";

vi.mock("@/lib/supabase/client", () => ({
  getSupabaseClient: () => ({
    auth: { getSession: async () => ({ data: { session: { access_token: "test" } } }) },
  }),
}));

const upload = vi.fn();
const request = { matchId: "quarterfinal", files: [new File(["test"], "game.replay")] };

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", upload.mockReset());
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it.each(["offline", "gateway"])("recovers from a temporary %s failure", async (failure) => {
  if (failure === "offline") upload.mockRejectedValueOnce(new TypeError("Failed to fetch"));
  else upload.mockResolvedValueOnce(new Response(null, { status: 503 }));
  const series = { contract_version: "0.3.0", game_count: 1, games: [{}] };
  upload.mockResolvedValueOnce(Response.json(series));
  const result = parseSeries(request);
  await vi.runAllTimersAsync();
  expect((await result).data).toEqual(series);
  expect(upload).toHaveBeenCalledTimes(2);
  expect(upload.mock.calls[1][1].body).toBe(upload.mock.calls[0][1].body);
});

it("cancels during the retry delay", async () => {
  const controller = new AbortController();
  upload.mockRejectedValueOnce(new TypeError("Failed to fetch"));
  const result = parseSeries({ ...request, signal: controller.signal });
  await vi.advanceTimersByTimeAsync(100);
  controller.abort();
  expect((await result).error?.message).toContain("cancelled");
  expect(upload).toHaveBeenCalledTimes(1);
});

it.each([401, 403, 409, 422, 429])("returns %i without replaying the request", async (status) => {
  upload.mockResolvedValueOnce(new Response(null, { status }));
  expect((await parseSeries(request)).error?.status).toBe(status);
  expect(upload).toHaveBeenCalledTimes(1);
});
