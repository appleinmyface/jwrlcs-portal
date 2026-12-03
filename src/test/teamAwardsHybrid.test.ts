import { describe, it, expect } from "vitest";
import { buildLeague } from "./teamRatingFixtures";
import { buildIndexes } from "@/lib/supabase/publicSnapshotTypes";
import { computeTeamRatings } from "@/lib/league/teamRating";
import { computeTeamAwardRaces } from "@/lib/league/teamAwardRace";
function fixture() {
  const s = buildLeague({
    teamCount: 5,
    gamesPerMatchup: 3,
    teamGoals: [2, 2, 2, 2, 2],
    teamShots: [6, 6, 6, 6, 6],
  });
  s.seasons[0].season_number = 8;
  for (const m of s.matches) {
    m.home_series_wins = 2;
    m.away_series_wins = 1;
  }
  for (const r of s.stats) {
    r.demolitions_inflicted = 0;
    r.demolitions_inflicted_source = "administrator_entered";
  }
  return s;
}
const calculate = (s: ReturnType<typeof fixture>) =>
  computeTeamRatings(s, buildIndexes(s));
describe("league-wide team awards", () => {
  it("rates tied teams at 50, including teams without a playoff berth", () => {
    const s = fixture(),
      out = calculate(s);
    expect(out.size).toBe(5);
    for (const t of out.values())
      for (const r of [t.offensive, t.defensive]) {
        expect(r.rating).toBeCloseTo(50);
        expect(r.rank).toBe(1);
        expect(r.gamesPlayed).toBe(12);
        expect(r.seriesPlayed).toBe(4);
        expect(r.demolition?.raw).toBe(0);
        expect(r.lines!.reduce((n, l) => n + l.weight, 0)).toBe(100);
      }
  });
  it("uses the league demo prior for an unverified team but blocks a missing league baseline", () => {
    const s = fixture();
    for (const r of s.stats) {
      r.demolitions_inflicted = 2;
      if (r.season_team_id === "st-T1") r.demolitions_inflicted_source = null;
    }
    const t = calculate(s).get("st-T1")!.offensive;
    expect(t.demolition).toEqual({
      games: 0,
      total: null,
      raw: null,
      baseline: 6,
    });
    expect(t.values.adjustedDemos).toBe(6);
    expect(t.status).toBe("rated");
    for (const r of s.stats) r.demolitions_inflicted_source = null;
    expect(calculate(s).get("st-T1")!.defensive.reason).toMatch(
      /demolition baseline/,
    );
  });
  it("includes unrecorded official games in the coverage denominator with no invented appearances", () => {
    const s = fixture(),
      m = s.matches[0];
    m.home_series_wins = 5;
    m.away_series_wins = 2;
    const t = calculate(s).get(m.home_season_team_id!)!.offensive;
    expect(t.gamesPlayed).toBe(12);
    expect(t.expectedGames).toBe(16);
    expect(t.coveragePct.shotsPerGame).toBe(75);
    expect(t.rating).toBeNull();
  });
  it("evaluates core stats independently, deduplicates exact rows and excludes incompatible duplicates", () => {
    const s = fixture(),
      r = s.stats[0],
      id = r.season_team_id!;
    s.stats.push({ ...r, id: "copy" });
    expect(calculate(s).get(id)!.offensive.gamesPlayed).toBe(12);
    s.stats = s.stats.filter((x) => x.id !== "copy");
    r.assists = NaN;
    const t = calculate(s).get(id)!;
    expect(t.offensive.gamesPlayed).toBe(11);
    expect(t.defensive.gamesPlayed).toBe(12);
  });
  it("uses the shooting prior on verified zero shots and requires nonzero opponent shots for shot-adjusted saves", () => {
    const s = fixture();
    for (const g of s.games) {
      if (g.blue_season_team_id === "st-T1") g.blue_score = 0;
      if (g.orange_season_team_id === "st-T1") g.orange_score = 0;
    }
    for (const r of s.stats) if (r.season_team_id === "st-T1") r.shots = 0;
    expect(calculate(s).get("st-T1")!.offensive.values.shootingPct).toBeCloseTo(
      100 / 3,
    );
    for (const r of s.stats) r.shots = 0;
    expect(calculate(s).get("st-T1")!.defensive.rating).toBeNull();
  });
  it("requires three qualified teams and four distinct series; excludes exhibitions", () => {
    const s = fixture();
    s.matches[0].phase = "all_star";
    expect(
      calculate(s).get(s.matches[0].home_season_team_id!)!.offensive
        .seriesPlayed,
    ).toBe(3);
    for (const r of s.stats)
      if (["st-T1", "st-T2", "st-T3"].includes(r.season_team_id!))
        r.assists = NaN;
    expect(
      computeTeamAwardRaces(s, buildIndexes(s)).get("offensiveTeamOfSeason")!
        .ranking,
    ).toHaveLength(0);
  });
});
