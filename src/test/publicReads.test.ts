import { expect, it } from "vitest";
import { readPublicChildren, readPublicPages } from "@/lib/supabase/publicReads";

it("continues from the number of rows actually served, even below the requested row cap", async () => {
  const rows = Array.from({ length: 1241 }, (_, i) => i);
  const starts: number[] = [];
  const result = await readPublicPages(async (start, end) => {
    starts.push(start);
    return { data: rows.slice(start, Math.min(end + 1, start + 260)), error: null, count: rows.length };
  });
  expect(starts).toEqual([0, 260, 520, 780, 1040]);
  expect(result).toEqual({ data: rows, error: null });
});

it("discards partial results if a later page disappears or an ID batch fails", async () => {
  const pageError = await readPublicPages(async start => ({
    data: start ? [] : [1], error: null, count: 2,
  }));
  expect(pageError.error).toBeTruthy();
  expect(pageError.data).toEqual([]);
  const ids = Array.from({ length: 153 }, (_, i) => String(i));
  const calls: string[][] = [];
  const result = await readPublicChildren([...ids, ...ids], async batch => {
    calls.push(batch);
    return { data: batch, error: batch.includes("152") ? { message: "Unavailable" } : null };
  });
  expect(calls.flat()).toEqual(ids);
  expect(calls.map(batch => batch.length)).toEqual([75, 75, 3]);
  expect(result).toEqual({ data: [], error: { message: "Unavailable" } });
});
