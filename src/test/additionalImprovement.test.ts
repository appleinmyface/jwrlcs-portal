import { expect, it } from "vitest";
import { postseasonFixture } from "./postseasonFixture";
import { buildIndexes } from "@/lib/supabase/publicSnapshotTypes";
import { evaluateSeasonAwards } from "@/lib/league/seasonAwards";
import { evaluateAdditional } from "@/lib/league/additionalAwards";

it("lists playoff roster players alphabetically regardless of opponent order or scoring changes", () => {
  const { snap, standings } = postseasonFixture();
  for (const id of ["A0-1", "B0-1", "A5-0", "A1-2"]) {
    snap.memberships.push({
      id, player_id: id, season_team_id: id.slice(0, 2), season_id: "s1",
      membership_status: id === "A1-2" ? "released" : "active",
      membership_role: "starter", is_captain: false, joined_at: null, ended_at: null,
    });
  }
  function candidates() {
    const ix = buildIndexes(snap);
    const report = evaluateAdditional(snap, ix, evaluateSeasonAwards(snap, ix, standings), standings, null, []);
    expect(report.races).not.toHaveProperty("mostImproved");
    return report.improvedPlayers.map((p) => p.id);
  }
  expect(candidates()).toEqual(["A0-1", "B0-1"]);
  for (const match of snap.matches) match.round_number = 5;
  for (const stat of snap.stats) if (stat.player_id === "B0-1") stat.goals += 10;
  expect(candidates()).toEqual(["A0-1", "B0-1"]);
});
