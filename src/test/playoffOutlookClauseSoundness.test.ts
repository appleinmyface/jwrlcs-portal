/**
 * Playoff outlook — clause soundness / completeness regression.
 *
 * Permanent exhaustive checks (restored from the temporary probe) plus a
 * dependent-match counterexample proving the collapse must preserve AND/OR
 * relationships between remaining matches.
 *
 * For every (team, reachable position):
 *  - Soundness: every legal completion accepted by a generated clause reaches
 *    the stated position.
 *  - Completeness: every legal completion reaching that position is accepted
 *    by at least one clause.
 *  - Each clause matches at least one legal completion.
 *  - Irrelevant matches are omitted only when safe.
 *
 * The dependent-match counterexample: two remaining BO7 matches where the
 * target finish occurs exactly when results are OPPOSITE (A wins AND B loses,
 * OR A loses AND B wins). Each match individually exhibits all eight outcomes
 * among successful scenarios, so independently collecting per-match outcome
 * sets would mark both as irrelevant — but both-win and both-lose combinations
 * must be rejected. The clause-based collapse must preserve the AND relationship.
 */
import { describe, it, expect } from "vitest";
import {
  computeGroupOutlook,
  type RemainingMatch,
} from "@/lib/league/playoffOutlook";
import type { GroupStanding } from "@/lib/supabase/playoffTypes";
import {
  buildIndexes,
  type PublicSnapshot,
  type PubMatch,
  type PubSeasonTeam,
  type PubTeam,
} from "@/lib/supabase/publicSnapshotTypes";
import {
  generatePositionPathExplanations,
  formatPositionPathExplanation,
} from "@/lib/league/playoffOutlookPaths";
import {
  enumerateCompletions,
  outcomeKeyOf,
  positionsForCompletion,
  completionAcceptedByClause,
  assertClausesSoundAndComplete,
} from "@/test/playoffOutlookClauseHelpers";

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

function mkMatch(
  id: string,
  home: string,
  away: string,
  group: "A" | "B" = "B",
  bestOf = 7,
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
    best_of: bestOf,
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

function buildFixture(
  sts: PubSeasonTeam[],
  teams: PubTeam[],
  matches: PubMatch[],
): ReturnType<typeof buildIndexes> {
  const snapshot: PublicSnapshot = {
    seasons: [
      { id: SEASON_ID, name: "Season 8", season_number: 8, status: "active" },
    ],
    selectedSeasonId: SEASON_ID,
    teams,
    seasonTeams: sts,
    players: [],
    accounts: [],
    memberships: [],
    matches,
    games: [],
    stats: [],
    transactions: [],
  };
  return buildIndexes(snapshot);
}

function remainingOf(matches: PubMatch[]): RemainingMatch[] {
  return matches.map((m) => ({
    matchId: m.id,
    homeId: m.home_season_team_id!,
    awayId: m.away_season_team_id!,
    bestOf: m.best_of || 7,
  }));
}

// ---------------------------------------------------------------------------
// Group B fixture — exhaustive soundness/completeness for all six teams.
// ---------------------------------------------------------------------------

const ST = {
  swoll: "st-swoll",
  etern: "st-etern",
  elev: "st-elev",
  byprod: "st-byprod",
  eclipse: "st-eclipse",
  nbd: "st-nbd",
} as const;

const groupBStandings: GroupStanding[] = [
  mkStanding(ST.swoll, 1, 4, 0, 16, 10, 65, 54),
  mkStanding(ST.etern, 2, 3, 1, 12, 11, 52, 52),
  mkStanding(ST.elev, 3, 3, 2, 18, 14, 69, 63),
  mkStanding(ST.byprod, 4, 2, 3, 16, 14, 76, 69),
  mkStanding(ST.eclipse, 5, 1, 3, 11, 14, 55, 54),
  mkStanding(ST.nbd, 6, 0, 4, 6, 16, 47, 72),
];

const groupBNames: Record<string, string> = {
  [ST.swoll]: "Swoll Turtles",
  [ST.etern]: "Eternity",
  [ST.elev]: "Elevate",
  [ST.byprod]: "Byproduct",
  [ST.eclipse]: "Eclipse",
  [ST.nbd]: "NBD Esports",
};

const groupBSeasonTeams: PubSeasonTeam[] = Object.values(ST).map((id, i) => ({
  id,
  season_id: SEASON_ID,
  team_id: `t${i + 1}`,
  group_code: "B",
  group_seed: i + 1,
  playoff_seed: null,
}));

const groupBTeams: PubTeam[] = groupBSeasonTeams.map((st) => ({
  id: st.team_id,
  name: groupBNames[st.id] ?? st.id,
  slug: st.id,
  abbreviation: (groupBNames[st.id] ?? st.id).slice(0, 3).toUpperCase(),
  logo_url: null,
  primary_color: "#365B9C",
  secondary_color: null,
}));

const groupBMatches: PubMatch[] = [
  mkMatch("m-swoll-etern", ST.swoll, ST.etern),
  mkMatch("m-nbd-eclipse", ST.nbd, ST.eclipse),
];

describe("playoffOutlook — clause soundness/completeness (Group B fixture)", () => {
  const indexes = buildFixture(groupBSeasonTeams, groupBTeams, groupBMatches);
  const result = computeGroupOutlook(
    "B",
    groupBStandings,
    groupBMatches,
    indexes,
  );
  const map = new Map(result.teams.map((t) => [t.seasonTeamId, t]));
  const remaining = remainingOf(groupBMatches);
  const completions = enumerateCompletions(remaining);
  expect(completions.length).toBe(64);

  function nameFor(id: string): string {
    return groupBNames[id] ?? id;
  }

  for (const id of Object.values(ST)) {
    it(`${groupBNames[id]} — clauses are sound, complete, and non-empty`, () => {
      const t = map.get(id)!;
      assertClausesSoundAndComplete(
        id,
        t.reachablePositions,
        t.collapsedPaths,
        remaining,
        groupBStandings,
        groupBSeasonTeams,
        completions,
      );
    });
  }

  it("Byproduct: locked 4th — 'regardless of remaining results'", () => {
    const t = map.get(ST.byprod)!;
    expect(t.positionLocked).toBe(true);
    expect(t.reachablePositions).toEqual([4]);
    const exps = generatePositionPathExplanations(
      ST.byprod,
      t.collapsedPaths,
      nameFor,
    );
    const texts = exps!.map(formatPositionPathExplanation);
    expect(texts).toEqual(["Finishes 4th regardless of remaining results."]);
  });

  it("Elevate: depends on another matchup (no own result)", () => {
    const t = map.get(ST.elev)!;
    expect(t.remainingOpponents).toEqual([]);
    const exps = generatePositionPathExplanations(
      ST.elev,
      t.collapsedPaths,
      nameFor,
    );
    const texts = exps!.map(formatPositionPathExplanation);
    expect(texts.some((t) => t.startsWith("Finishes 2nd"))).toBe(true);
    expect(texts.some((t) => t.startsWith("Finishes 3rd"))).toBe(true);
    expect(texts.every((t) => !/beat |lost to /.test(t))).toBe(true);
  });
});

// Idle Target takes second iff exactly one of Alpha and Bravo wins. The
// hostile independent projections for the two remaining series admit all eight
// scorelines separately but exclude half of the 64 joint outcomes.
const DX = {
  t: "dx-t",
  u: "dx-u",
  a: "dx-a",
  x: "dx-x",
  y: "dx-y",
  z: "dx-z",
} as const;
const dxNames: Record<string, string> = {
  [DX.t]: "Target",
  [DX.u]: "Bravo",
  [DX.a]: "Alpha",
  [DX.x]: "Echo",
  [DX.y]: "Foxtrot",
  [DX.z]: "Zulu",
};

// Separate the two rivals and bottom teams on game differential so future
// goal totals cannot break their ties. This fixture isolates path logic.
const dxStandings: GroupStanding[] = [
  mkStanding(DX.t, 1, 2, 2, 8, 8, 40, 40, "A"),
  mkStanding(DX.u, 2, 2, 2, 13, 8, 40, 40, "A"),
  mkStanding(DX.a, 3, 2, 2, 8, 8, 40, 40, "A"),
  mkStanding(DX.x, 4, 0, 4, 0, 16, 10, 50, "A"),
  mkStanding(DX.y, 5, 0, 4, 0, 25, 10, 50, "A"),
  mkStanding(DX.z, 6, 0, 4, 0, 35, 10, 50, "A"),
];

const dxSeasonTeams: PubSeasonTeam[] = Object.values(DX).map((id, i) => ({
  id,
  season_id: SEASON_ID,
  team_id: `dxt${i + 1}`,
  group_code: "A",
  group_seed: i + 1,
  playoff_seed: null,
}));

const dxTeams: PubTeam[] = dxSeasonTeams.map((st) => ({
  id: st.team_id,
  name: dxNames[st.id] ?? st.id,
  slug: st.id,
  abbreviation: (dxNames[st.id] ?? st.id).slice(0, 3).toUpperCase(),
  logo_url: null,
  primary_color: "#365B9C",
  secondary_color: null,
}));

const dxMatches: PubMatch[] = [
  mkMatch("m-ax", DX.a, DX.x, "A"),
  mkMatch("m-uy", DX.u, DX.y, "A"),
];

describe("playoffOutlook — dependent-match counterexample (AND/OR preservation)", () => {
  const indexes = buildFixture(dxSeasonTeams, dxTeams, dxMatches);
  const result = computeGroupOutlook("A", dxStandings, dxMatches, indexes);
  const map = new Map(result.teams.map((t) => [t.seasonTeamId, t]));
  const remaining = remainingOf(dxMatches);
  const completions = enumerateCompletions(remaining);
  expect(completions.length).toBe(64);

  function nameFor(id: string): string {
    return dxNames[id] ?? id;
  }

  it("Target finishes 2nd in exactly 32 (opposite-result) completions", () => {
    let secondCount = 0;
    for (const comp of completions) {
      const pos = positionsForCompletion(
        comp,
        remaining,
        dxStandings,
        dxSeasonTeams,
      );
      if (pos.get(DX.t) === 2) secondCount++;
    }
    expect(secondCount).toBe(32);
  });

  it("each match shows all 8 outcomes among Target's 2nd-place scenarios", () => {
    const m1Outcomes = new Set<string>();
    const m2Outcomes = new Set<string>();
    for (const comp of completions) {
      const pos = positionsForCompletion(
        comp,
        remaining,
        dxStandings,
        dxSeasonTeams,
      );
      if (pos.get(DX.t) !== 2) continue;
      m1Outcomes.add(outcomeKeyOf(comp.get("m-ax")!));
      m2Outcomes.add(outcomeKeyOf(comp.get("m-uy")!));
    }
    expect(m1Outcomes.size).toBe(8);
    expect(m2Outcomes.size).toBe(8);
  });

  it("Target's 2nd-place clauses preserve the AND relationship (both-win/both-lose rejected)", () => {
    const t = map.get(DX.t)!;
    expect(t.reachablePositions).toEqual([1, 2, 3]);
    const secondClauses = (t.collapsedPaths ?? []).filter(
      (c) => c.position === 2,
    );
    expect(secondClauses.length).toBeGreaterThan(0);
    // Each clause must keep BOTH matches (neither is irrelevant).
    for (const cp of secondClauses) {
      expect(cp.conditions.has("m-ax")).toBe(true);
      expect(cp.conditions.has("m-uy")).toBe(true);
    }
    // Both-win and both-lose completions must NOT be accepted by any clause.
    for (const comp of completions) {
      const o1 = comp.get("m-ax")!;
      const o2 = comp.get("m-uy")!;
      const aWon = o1.teamId === DX.a;
      const uWon = o2.teamId === DX.u;
      const sameResult = (aWon && uWon) || (!aWon && !uWon);
      if (!sameResult) continue;
      const accepted = secondClauses.some((cp) =>
        completionAcceptedByClause(comp, cp.conditions),
      );
      expect(accepted).toBe(false);
    }
  });

  it("Target clauses are sound and complete (exhaustive)", () => {
    const t = map.get(DX.t)!;
    assertClausesSoundAndComplete(
      DX.t,
      t.reachablePositions,
      t.collapsedPaths,
      remaining,
      dxStandings,
      dxSeasonTeams,
      completions,
    );
  });

  it("generated text for Target 2nd expresses the AND/OR relationship", () => {
    const t = map.get(DX.t)!;
    const exps = generatePositionPathExplanations(
      DX.t,
      t.collapsedPaths,
      nameFor,
    );
    expect(exps).not.toBeNull();
    const texts = exps!.map(formatPositionPathExplanation);
    const secondTexts = texts.filter((t) => t.startsWith("Finishes 2nd"));
    expect(secondTexts.length).toBeGreaterThan(0);
    for (const t of secondTexts) {
      expect(t).toMatch(/Echo/);
      expect(t).toMatch(/Foxtrot/);
    }
  });

  it("all six teams' clauses are sound and complete (exhaustive)", () => {
    for (const id of Object.values(DX)) {
      const t = map.get(id)!;
      assertClausesSoundAndComplete(
        id,
        t.reachablePositions,
        t.collapsedPaths,
        remaining,
        dxStandings,
        dxSeasonTeams,
        completions,
      );
    }
  });
});
