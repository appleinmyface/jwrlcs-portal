import { expect, it } from "vitest";
import { postseasonFixture } from "./postseasonFixture";
import {
  buildIndexes,
  type PublicSnapshot,
} from "@/lib/supabase/publicSnapshotTypes";
import { evaluateSeasonAwards } from "@/lib/league/seasonAwards";
import { evaluateAdditional } from "@/lib/league/additionalAwards";

function seasonFixture() {
  const f = postseasonFixture();
  for (const m of f.snap.matches) {
    const [, i, j] = m.id.split("-").map(Number);
    // Circle schedule for six teams, each has one opponent per round.
    m.round_number = 1 + (j === 5 ? i : ((i + j) * 3) % 5);
    f.snap.games
      .filter((g) => g.match_id === m.id)
      .forEach((g, k) => {
        g.game_number = k + 1;
      });
  }
  return f;
}
it("omits round three and requires five appearances in each comparison period", () => {
  const { snap, standings } = seasonFixture();
  function compute() {
    const ix = buildIndexes(snap);
    return evaluateAdditional(
      snap,
      ix,
      evaluateSeasonAwards(snap, ix, standings),
      standings,
      null,
      [],
    ).races.mostImproved.rows;
  }
  const initial = compute();
  expect(initial.length).toBeGreaterThan(2);
  const mid = new Set(
    snap.matches.filter((m) => m.round_number === 3).map((m) => m.id),
  );
  const games = new Set(
    snap.games.filter((g) => mid.has(g.match_id)).map((g) => g.id),
  );
  for (const r of snap.stats) if (games.has(r.game_id)) r.score += 500;
  expect(compute().map((r) => r.score)).toEqual(initial.map((r) => r.score));
  for (const m of snap.matches) if (m.round_number === 2) m.round_number = 3;
  expect(compute()).toEqual([]);
});
it("requires a complete adjacent season for the optional historical baseline", () => {
  const { snap, standings } = seasonFixture();
  const prior = structuredClone(snap);
  snap.seasons[0].season_number = 9;
  snap.seasons[0].award_settings = { improvement_period: "previous_season" };
  const ix = buildIndexes(snap);
  const primary = evaluateSeasonAwards(snap, ix, standings);
  const race = (baseline?: PublicSnapshot) =>
    evaluateAdditional(
      snap,
      ix,
      primary,
      standings,
      null,
      [],
      undefined,
      baseline,
    ).races.mostImproved;
  expect(race().pending).toMatch(/previous season/);
  expect(race(prior).rows.length).toBeGreaterThan(2);
  prior.games.pop();
  expect(race(prior).rows).toEqual([]);
});
