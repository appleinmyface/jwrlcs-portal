import { expect, it } from "vitest";
import { postseasonFixture } from "./postseasonFixture";
import { evaluateSeasonAwards } from "@/lib/league/seasonAwards";
import { evaluateAdditional } from "@/lib/league/additionalAwards";
import { leaders } from "@/lib/league/additionalScoring";
it("uses league MVP scores below 1600, retains statistical exclusions and excludes the league MVP from winning", () => {
  const { snap, ix, standings } = postseasonFixture();
  const a = evaluateSeasonAwards(snap, ix, standings);
  const ratings = a.mvp.ranking.map((p, i) => ({
    player_id: p.playerId,
    mmr: i === 2 ? 1600 : i === 3 ? 1601 : 1599,
    drafted: i !== 4,
  }));
  const captain = { id: "captain", season_id: "s1", season_team_id: "A0", player_id: ratings[0].player_id,
    membership_status: "active", membership_role: "starter", joined_at: null, ended_at: null, is_captain: true };
  snap.memberships.push(captain, { ...captain, season_id: "old-season", player_id: ratings[1].player_id });
  const race = evaluateAdditional(snap, ix, a, standings, null, [], {
    ratings,
    leadership: [],
  }).races.draftSteal;
  expect(race.pending).toBeNull();
  expect(race.rows.length).toBe(a.mvp.ranking.length - 4);
  expect(race.rows.some((r) => r.id === captain.player_id)).toBe(false);
  expect(race.rows.some((r) => r.id === ratings[1].player_id)).toBe(true);
  const provisional = evaluateAdditional(snap, ix, a, standings, null, []);
  expect(provisional.missingRatings).not.toContain(captain.player_id);
  for (const r of race.rows) {
    expect(r.score).toBeCloseTo(
      a.mvp.ranking.find((p) => p.playerId === r.id)!.mvpScore!,
    );
    expect(r.values["Preseason MMR"]).toBe(1599);
  }
  expect(race.rows.some((r) => r.restriction?.includes("eliminated"))).toBe(
    true,
  );
  expect(
    leaders(race.rows).every(
      (r) => !r.restriction && r.id !== a.projection.excludedPlayerId,
    ),
  ).toBe(true);
});
