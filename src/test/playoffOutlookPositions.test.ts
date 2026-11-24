/**
 * Playoff outlook — reachable group positions.
 *
 * Extends the existing joint enumeration with:
 *  - reachablePositions: exact reachable group positions where established.
 *  - positionLocked: true only when every legal outcome yields one position.
 *  - positionUncertainty: reason when goal-based tiebreakers remain unknown.
 *
 * Uses the same Group B fixture as `playoffOutlook.test.ts` (synthetic IDs,
 * no real league results). Expectations describe the fixed fixture.
 */
import { describe, it, expect } from "vitest";
import { computeGroupOutlook } from "@/lib/league/playoffOutlook";
import type { GroupStanding } from "@/lib/supabase/playoffTypes";
import {
  buildIndexes,
  type PublicSnapshot,
  type PubMatch,
  type PubSeasonTeam,
  type PubTeam,
} from "@/lib/supabase/publicSnapshotTypes";

const ST = {
  swoll: "st-swoll",
  etern: "st-etern",
  elev: "st-elev",
  byprod: "st-byprod",
  eclipse: "st-eclipse",
  nbd: "st-nbd",
} as const;

const SEASON_ID = "season-8";

function mkStanding(
  id: string,
  rank: number,
  sw: number,
  sl: number,
  gw: number,
  gl: number,
  gf: number,
  ga: number,
  group: "A" | "B" = "B",
): GroupStanding {
  const sp = sw + sl;
  const gp = gw + gl;
  return {
    season_team_id: id,
    season_id: SEASON_ID,
    group_code: group,
    group_rank: rank,
    qualified_for_playoffs: rank <= 4,
    series_played: sp,
    series_wins: sw,
    series_losses: sl,
    series_win_percentage: sp > 0 ? sw / sp : 0,
    games_played: gp,
    game_wins: gw,
    game_losses: gl,
    game_differential: gw - gl,
    game_win_percentage: gp > 0 ? gw / gp : 0,
    goals_for: gf,
    goals_against: ga,
    goal_differential: gf - ga,
  };
}

const groupBStandings: GroupStanding[] = [
  mkStanding(ST.swoll, 1, 4, 0, 16, 10, 65, 54),
  mkStanding(ST.etern, 2, 3, 1, 12, 11, 52, 52),
  mkStanding(ST.elev, 3, 3, 2, 18, 14, 69, 63),
  mkStanding(ST.byprod, 4, 2, 3, 16, 14, 76, 69),
  mkStanding(ST.eclipse, 5, 1, 3, 11, 14, 55, 54),
  mkStanding(ST.nbd, 6, 0, 4, 6, 16, 47, 72),
];

const seasonTeams: PubSeasonTeam[] = Object.values(ST).map((id, i) => ({
  id,
  season_id: SEASON_ID,
  team_id: `t${i + 1}`,
  group_code: "B",
  group_seed: i + 1,
  playoff_seed: null,
}));

const teamNames: Record<string, string> = {
  [ST.swoll]: "Swoll Turtles",
  [ST.etern]: "Eternity",
  [ST.elev]: "Elevate",
  [ST.byprod]: "Byproduct",
  [ST.eclipse]: "Eclipse",
  [ST.nbd]: "NBD Esports",
};

const teams: PubTeam[] = seasonTeams.map((st) => ({
  id: st.team_id,
  name: teamNames[st.id] ?? st.id,
  slug: st.id,
  abbreviation: (teamNames[st.id] ?? st.id).slice(0, 3).toUpperCase(),
  logo_url: null,
  primary_color: "#365B9C",
  secondary_color: null,
}));

function mkMatch(
  id: string,
  home: string,
  away: string,
  group: "A" | "B" = "B",
): PubMatch {
  return {
    id,
    season_id: SEASON_ID,
    match_code: id,
    phase: "regular",
    group_code: group,
    round_number: 1,
    round_name: null,
    bracket_side: null,
    bracket_position: null,
    home_season_team_id: home,
    away_season_team_id: away,
    home_source_match_id: null,
    away_source_match_id: null,
    home_source_outcome: null,
    away_source_outcome: null,
    is_bracket_reset: false,
    best_of: 7,
    scheduled_at: null,
    status: "scheduled",
    home_series_wins: null,
    away_series_wins: null,
    winner_season_team_id: null,
    publication_state: "published",
    completed_at: null,
    notes: null,
  };
}

const remainingMatches: PubMatch[] = [
  mkMatch("m-swoll-etern", ST.swoll, ST.etern),
  mkMatch("m-nbd-eclipse", ST.nbd, ST.eclipse),
];

const snapshot: PublicSnapshot = {
  seasons: [
    { id: SEASON_ID, name: "Season 8", season_number: 8, status: "active" },
  ],
  selectedSeasonId: SEASON_ID,
  teams,
  seasonTeams,
  players: [],
  accounts: [],
  memberships: [],
  matches: remainingMatches,
  games: [],
  stats: [],
  transactions: [],
};

const indexes = buildIndexes(snapshot);

function byId(result: ReturnType<typeof computeGroupOutlook>) {
  return new Map(result.teams.map((t) => [t.seasonTeamId, t]));
}

describe("playoffOutlook — reachable group positions (Group B fixture, 64 joint outcomes)", () => {
  const result = computeGroupOutlook(
    "B",
    groupBStandings,
    remainingMatches,
    indexes,
  );
  const map = byId(result);

  it("Swoll Turtles can finish 1st or 2nd — clinched but not locked", () => {
    const t = map.get(ST.swoll);
    expect(t?.reachablePositions).toEqual([1, 2]);
    expect(t?.positionLocked).toBe(false);
    expect(t?.outlook).toBe("clinched");
  });

  it("Eternity can finish 1st, 2nd, or 3rd", () => {
    const t = map.get(ST.etern);
    expect(t?.reachablePositions).toEqual([1, 2, 3]);
    expect(t?.positionLocked).toBe(false);
  });

  it("Elevate can move despite having no remaining series", () => {
    const t = map.get(ST.elev);
    expect(t?.remainingOpponents).toEqual([]);
    expect(t?.reachablePositions).toEqual([2, 3]);
    expect(t?.positionLocked).toBe(false);
  });

  it("Byproduct is clinched and locked into 4th", () => {
    const t = map.get(ST.byprod);
    expect(t?.reachablePositions).toEqual([4]);
    expect(t?.positionLocked).toBe(true);
    expect(t?.outlook).toBe("clinched");
  });

  it("Eclipse is eliminated but can still finish 5th or 6th", () => {
    const t = map.get(ST.eclipse);
    expect(t?.reachablePositions).toEqual([5, 6]);
    expect(t?.positionLocked).toBe(false);
    expect(t?.outlook).toBe("eliminated");
  });

  it("NBD Esports can finish 5th or 6th", () => {
    const t = map.get(ST.nbd);
    expect(t?.reachablePositions).toEqual([5, 6]);
    expect(t?.positionLocked).toBe(false);
  });

  it("no fixture outcome depends on goal-based tiebreakers — no uncertainty", () => {
    for (const t of result.teams) {
      expect(t.positionUncertainty).toBeNull();
    }
  });
});

describe("playoffOutlook — position uncertainty and computation limits", () => {
  function mkIndexesFor(sts: PubSeasonTeam[]) {
    return buildIndexes({
      seasons: [
        { id: SEASON_ID, name: "Season 8", season_number: 8, status: "active" },
      ],
      selectedSeasonId: SEASON_ID,
      teams: sts.map((st, i) => ({
        id: st.team_id,
        name: `Team ${i + 1}`,
        slug: st.team_id,
        abbreviation: `T${i + 1}`,
        logo_url: null,
        primary_color: "#365B9C",
        secondary_color: null,
      })),
      seasonTeams: sts,
      players: [],
      accounts: [],
      memberships: [],
      matches: [],
      games: [],
      stats: [],
      transactions: [],
    });
  }

  it("goal-decided ordering suppresses exact reachable positions but keeps bounds", () => {
    // Four teams. g1 and g2 are tied through criteria 1-4 (series win %,
    // series wins, game differential, game win %). Their relative order is
    // decided only by goal differential (g1 +10, g2 +8). BOTH g1 and g2 have
    // remaining matches (g1 vs g3, g2 vs g4), so when both win with the same
    // scoreline they remain tied through criteria 1-4 and the order falls to
    // goal differential — but future goal totals are unknown, so exact
    // positions are suppressed.
    //
    // A 3-team fixture (g1 vs g3 only, g2 idle) is insufficient: the series
    // result changes g1's series-wins count, breaking the g1/g2 tie at
    // criterion 2 (series wins) before goal differential (criterion 5) is
    // ever consulted. The order is then never goal-decided, so no
    // uncertainty is produced — that is correct engine behavior, not a
    // defect.
    const ids = ["g1", "g2", "g3", "g4"];
    const gStandings: GroupStanding[] = [
      mkStanding(ids[0], 1, 2, 2, 8, 8, 30, 20, "A"),
      mkStanding(ids[1], 2, 2, 2, 8, 8, 28, 20, "A"),
      mkStanding(ids[2], 3, 2, 2, 8, 8, 25, 25, "A"),
      mkStanding(ids[3], 4, 2, 2, 8, 8, 25, 25, "A"),
    ];
    const gSeasonTeams: PubSeasonTeam[] = ids.map((id, i) => ({
      id,
      season_id: SEASON_ID,
      team_id: `gt${i}`,
      group_code: "A",
      group_seed: i + 1,
      playoff_seed: null,
    }));
    const gMatches: PubMatch[] = [
      mkMatch("gm1", ids[0], ids[2], "A"),
      mkMatch("gm2", ids[1], ids[3], "A"),
    ];
    const res = computeGroupOutlook(
      "A",
      gStandings,
      gMatches,
      mkIndexesFor(gSeasonTeams),
    );
    const g1 = res.teams.find((t) => t.seasonTeamId === ids[0])!;
    const g2 = res.teams.find((t) => t.seasonTeamId === ids[1])!;
    // g1 and g2 are ordered by goal differential in scenarios where both win
    // with the same scoreline; both have remaining matches so future goal
    // totals are unknown → exact positions suppressed.
    expect(g1.reachablePositions).toBeNull();
    expect(g1.positionUncertainty).toMatch(/goal-based tiebreakers/i);
    expect(g1.positionLocked).toBe(false);
    expect(g2.reachablePositions).toBeNull();
    expect(g2.positionUncertainty).toMatch(/goal-based tiebreakers/i);
    expect(g2.positionLocked).toBe(false);
    // Conservative bounds remain available.
    expect(g1.bestFinish).toBeGreaterThan(0);
    expect(g1.worstFinish).toBeGreaterThan(0);
  });

  it("earlier ranking criteria settle the order without goal uncertainty", () => {
    // Same 3-team shape that was previously misused: g1 vs g3 remaining, g2
    // idle. g1 and g2 start tied at 2-2 series. The series result changes
    // g1's series-wins count (criterion 2), which resolves the tie BEFORE
    // goal differential (criterion 5) is consulted. The order is never
    // goal-decided, so exact positions are published without uncertainty.
    const ids = ["g1", "g2", "g3"];
    const gStandings: GroupStanding[] = [
      mkStanding(ids[0], 1, 2, 2, 8, 8, 30, 20, "A"),
      mkStanding(ids[1], 2, 2, 2, 8, 8, 28, 20, "A"),
      mkStanding(ids[2], 3, 2, 2, 8, 8, 25, 25, "A"),
    ];
    const gSeasonTeams: PubSeasonTeam[] = ids.map((id, i) => ({
      id,
      season_id: SEASON_ID,
      team_id: `gt${i}`,
      group_code: "A",
      group_seed: i + 1,
      playoff_seed: null,
    }));
    const gMatches: PubMatch[] = [mkMatch("gm1", ids[0], ids[2], "A")];
    const res = computeGroupOutlook(
      "A",
      gStandings,
      gMatches,
      mkIndexesFor(gSeasonTeams),
    );
    const g1 = res.teams.find((t) => t.seasonTeamId === ids[0])!;
    // g1 wins → 3 series wins (ahead of g2's 2); g1 loses → 2 series wins
    // (behind g2's 2, since g2 has fewer losses). Series wins decides.
    expect(g1.reachablePositions).toEqual([1, 3]);
    expect(g1.positionUncertainty).toBeNull();
    expect(g1.positionLocked).toBe(false);
  });

  it("computation limit yields unavailable outlook without exact positions", () => {
    const ids = Array.from({ length: 8 }, (_, i) => `c${i}`);
    const cStandings: GroupStanding[] = ids.map((id, i) =>
      mkStanding(id, i + 1, 0, 0, 0, 0, 0, 0, "A"),
    );
    const cSeasonTeams: PubSeasonTeam[] = ids.map((id, i) => ({
      id,
      season_id: SEASON_ID,
      team_id: `ct${i}`,
      group_code: "A",
      group_seed: i + 1,
      playoff_seed: null,
    }));
    const cMatches: PubMatch[] = [];
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        cMatches.push(mkMatch(`cm${i}-${j}`, ids[i], ids[j], "A"));
      }
    }
    const res = computeGroupOutlook(
      "A",
      cStandings,
      cMatches,
      mkIndexesFor(cSeasonTeams),
    );
    for (const t of res.teams) {
      expect(t.outlook).toBe("unavailable");
      expect(t.reachablePositions).toBeNull();
      expect(t.positionLocked).toBe(false);
      expect(t.positionUncertainty).toMatch(/too many remaining scenarios/i);
    }
  });

  it("completed group schedule resolves exact, locked positions", () => {
    const ids = ["d1", "d2"];
    const dStandings: GroupStanding[] = [
      mkStanding(ids[0], 1, 3, 0, 9, 3, 30, 20, "A"),
      mkStanding(ids[1], 2, 2, 1, 8, 4, 25, 20, "A"),
    ];
    const dSeasonTeams: PubSeasonTeam[] = ids.map((id, i) => ({
      id,
      season_id: SEASON_ID,
      team_id: `dt${i}`,
      group_code: "A",
      group_seed: i + 1,
      playoff_seed: null,
    }));
    const res = computeGroupOutlook(
      "A",
      dStandings,
      [],
      mkIndexesFor(dSeasonTeams),
    );
    const first = res.teams.find((t) => t.seasonTeamId === ids[0]);
    const second = res.teams.find((t) => t.seasonTeamId === ids[1]);
    expect(first?.reachablePositions).toEqual([1]);
    expect(first?.positionLocked).toBe(true);
    expect(second?.reachablePositions).toEqual([2]);
    expect(second?.positionLocked).toBe(true);
  });
});
