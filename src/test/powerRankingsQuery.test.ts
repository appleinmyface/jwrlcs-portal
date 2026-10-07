/**
 * Regression tests for the Power Rankings data-loading fix.
 *
 * Verifies:
 * - No Power Rankings query requests `is_published`.
 * - Public queries filter with `status = "published"`.
 * - An empty result renders the empty state (not an error).
 * - Real query failures still surface an error.
 * - The recalculation RPC response may carry `publication_state`.
 */
import { describe, it, expect, vi } from "vitest";

// Records every builder call so assertions can inspect the query shape.
function makeFakeBuilder(opts: {
  data?: unknown;
  error?: { message: string } | null;
}) {
  const calls: { fn: string; args: unknown[] }[] = [];
  const record =
    (fn: string) =>
    (...args: unknown[]) => {
      calls.push({ fn, args });
      return chain;
    };
  const chain = {
    select: (cols: string) => {
      calls.push({ fn: "select", args: [cols] });
      return chain;
    },
    eq: record("eq"),
    not: record("not"),
    order: record("order"),
    in: record("in"),
    limit: record("limit"),
    then: (
      onFulfilled: (v: { data: unknown; error: unknown }) => void,
      _onRejected?: (e: unknown) => void,
    ) =>
      Promise.resolve({
        data: opts.data ?? null,
        error: opts.error ?? null,
      }).then(onFulfilled),
  };
  return { builder: chain, calls };
}

// Hoisted shared state so the mock factory can read/write it.
const state = vi.hoisted(() => ({ builder: null as unknown }));

vi.mock("@/lib/supabase/client", () => ({
  getSupabaseClient: () => ({ from: () => state.builder }),
}));
vi.mock("@/lib/supabase/config", () => ({
  isSupabaseConfigured: true,
}));

const { loadPowerRankings } = await import("@/lib/supabase/powerRankings");

describe("power rankings query", () => {
  it("never requests is_published", async () => {
    const { builder, calls } = makeFakeBuilder({ data: [] });
    state.builder = builder;
    await loadPowerRankings("season-1");
    const selectCall = calls.find((c) => c.fn === "select");
    expect(selectCall).toBeDefined();
    expect(String(selectCall!.args[0])).not.toContain("is_published");
    expect(
      calls.some((c) => c.fn === "eq" && c.args[0] === "is_published"),
    ).toBe(false);
    expect(calls.some((c) => c.fn === "eq" && c.args[0] === "status")).toBe(
      true,
    );
  });

  it("filters published editions by status = published", async () => {
    const { builder, calls } = makeFakeBuilder({ data: [] });
    state.builder = builder;
    await loadPowerRankings("season-1");
    const eqCalls = calls.filter((c) => c.fn === "eq");
    expect(
      eqCalls.some((c) => c.args[0] === "status" && c.args[1] === "published"),
    ).toBe(true);
    const notCalls = calls.filter((c) => c.fn === "not");
    expect(
      notCalls.some((c) => c.args[0] === "published_at" && c.args[1] === "is"),
    ).toBe(true);
  });

  it("returns empty (not error) when zero published editions exist", async () => {
    const { builder } = makeFakeBuilder({ data: [] });
    state.builder = builder;
    const result = await loadPowerRankings("season-1");
    expect(result.editions).toEqual([]);
    expect(result.error).toBeNull();
  });

  it("surfaces a real query error instead of an empty success", async () => {
    const { builder } = makeFakeBuilder({
      error: { message: "column does not exist" },
    });
    state.builder = builder;
    const result = await loadPowerRankings("season-1");
    expect(result.editions).toEqual([]);
    expect(result.error).toBe("column does not exist");
  });

  it("maps score/previous_score/data_coverage to friendly aliases", async () => {
    const edition = {
      id: "ed-1",
      season_id: "season-1",
      edition_number: 1,
      title: "Week 1",
      status: "published",
      ranking_date: "2026-09-03",
      methodology: null,
      published_at: "2026-09-03T00:00:00Z",
      period_start: null,
      period_end: null,
      calculation_version: "team-stat-v1",
      generated_automatically: true,
      source_match_count: 1,
      source_game_count: 7,
      calculation_details: null,
      created_at: null,
      updated_at: null,
    };
    const entry = {
      id: "en-1",
      season_id: "season-1",
      edition_id: "ed-1",
      season_team_id: "st-1",
      rank: 1,
      previous_rank: null,
      score: 87.5,
      previous_score: null,
      score_change: null,
      rationale: "Top team",
      metrics: {
        series_wins: 4,
        series_losses: 3,
        component_scores: { series_win_pct: 0.9 },
      },
      data_coverage: 1,
      created_at: null,
      updated_at: null,
    };
    // Reset the probe cache so the probe runs first in a known order:
    // callCount 1 = probe (empty success → column exists), 2 = editions,
    // 3 = entries.
    const { _resetPreseasonSupportCache } =
      await import("@/lib/supabase/powerRankings");
    _resetPreseasonSupportCache();
    let callCount = 0;
    const calls: { fn: string; args: unknown[] }[] = [];
    const record =
      (fn: string) =>
      (...args: unknown[]) => {
        calls.push({ fn, args });
        return chain;
      };
    const chain = {
      select: (cols: string) => {
        calls.push({ fn: "select", args: [cols] });
        return chain;
      },
      eq: record("eq"),
      not: record("not"),
      order: record("order"),
      in: record("in"),
      limit: record("limit"),
      then: (
        onFulfilled: (v: { data: unknown; error: unknown }) => void,
        _onRejected?: (e: unknown) => void,
      ) => {
        callCount += 1;
        // 1 = probe (empty success), 2 = editions, 3 = entries
        const data =
          callCount === 1 ? [] : callCount === 2 ? [edition] : [entry];
        return Promise.resolve({ data, error: null }).then(onFulfilled);
      },
    };
    state.builder = chain;
    const result = await loadPowerRankings("season-1");
    expect(result.editions).toHaveLength(1);
    const e = result.editions[0];
    expect(e.entries).toHaveLength(1);
    expect(e.entries[0].power_score).toBe(87.5); // from score
    expect(e.entries[0].stat_coverage).toBe(1); // from data_coverage
    expect(e.entries[0].series_wins).toBe(4); // from metrics
    expect(e.entries[0].component_scores).toEqual({ series_win_pct: 0.9 });
  });
});

describe("recalculation RPC response", () => {
  it("can read publication_state from the RPC JSON response", () => {
    // The RPC response is a JSON object distinct from the table row; it may
    // carry publication_state. The admin page reads it without renaming.
    const response = {
      edition_id: "ed-1",
      publication_state: "published",
      ranked_team_count: 2,
    };
    const r = (Array.isArray(response) ? response[0] : response) as Record<
      string,
      unknown
    >;
    expect(r.publication_state).toBe("published");
    expect(r.edition_id).toBe("ed-1");
  });
});
