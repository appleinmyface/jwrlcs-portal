import { describe, it, expect } from "vitest";
import { loadSeasonStats } from "@/lib/supabase/loadSeasonStats";
import { pickSelectedSeason } from "@/lib/supabase/publicSnapshot";
import type { SupabaseClient } from "@supabase/supabase-js";
// Simulate a REST server with a page cap lower than the requested range.
function rest(options: { fail?: boolean; legacy?: boolean } = {}) {
  let reads = 0,
    fallback = 0,
    largest = 0;
  const db = {
    from: () => ({
      select: (columns: string) => ({
        in: (_key: string, ids: string[]) => {
          largest = Math.max(largest, ids.length);
          const rows = ids.flatMap((game_id) =>
            Array.from({ length: 6 }, (_, i) => ({
              id: game_id + "/" + i,
              game_id,
            })),
          );
          return {
            order: () => ({
              range: async (start: number) => {
                reads++;
                if (options.legacy && columns.includes("demolitions")) {
                  fallback++;
                  return {
                    error: {
                      code: "42703",
                      message: "missing optional column",
                    },
                  };
                }
                if (options.fail && start > 0)
                  return {
                    error: { code: "OTHER", message: "read interrupted" },
                  };
                return {
                  count: rows.length,
                  data: rows.slice(start, start + 100),
                  error: null,
                };
              },
            }),
          };
        },
      }),
    }),
  };
  return {
    db: db as unknown as SupabaseClient,
    stats: () => ({ reads, fallback, largest }),
  };
}
describe("published stat loading", () => {
  it("recovers a stale visitor selection while preserving explicit season requests", () => {
    const seasons = [6, 8].map((n) => ({
      id: `s${n}`, name: `Season ${n}`, season_number: n, status: "active",
    }));
    expect(pickSelectedSeason(seasons)).toBe("s8");
    expect(pickSelectedSeason(seasons, "s6", true)).toBe("s6");
    expect(pickSelectedSeason(seasons, "withdrawn", true)).toBe("s8");
    expect(pickSelectedSeason(seasons, "withdrawn")).toBeNull();
    expect(pickSelectedSeason([], "withdrawn", true)).toBeNull();
  });
  it("returns every unique player-game past the 1,000 row cap and limits URL size", async () => {
    const api = rest({ legacy: true });
    const ids = Array.from({ length: 170 }, (_, i) => String(i));
    const rows = await loadSeasonStats(api.db, [...ids, ids[0]]);
    expect(rows.length).toBe(1020);
    expect(new Set(rows.map((r) => r.id)).size).toBe(1020);
    expect(api.stats().largest).toBeLessThanOrEqual(75);
    expect(api.stats().fallback).toBe(1);
  });
  it("rejects the complete read if a later page fails", async () => {
    await expect(
      loadSeasonStats(
        rest({ fail: true }).db,
        Array.from({ length: 25 }, (_, i) => String(i)),
      ),
    ).rejects.toThrow("read interrupted");
  });
});
