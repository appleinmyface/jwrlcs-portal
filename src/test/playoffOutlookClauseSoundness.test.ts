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

// ---------------------------------------------------------------------------
// Dependent-match counterexample — AND/OR preservation.
//
// Six teams in Group A. The target team T (Alpha) is IDLE (no remaining
// series) and tied with U (Bravo) on every criterion (2-2 series, 8-8 games,
// identical goals); T has the worse group seed (seed 2 vs U's seed 1).
// Two remaining matches: A (Charlie) vs X (Echo), and U (Bravo) vs Y (Foxtrot).
// Charlie and Delta sit just behind T/U; Echo and Foxtrot are far behind.
//
// T finishes 2nd only when the two results are OPPOSITE: A wins AND U loses,
// OR A loses AND U wins. When both win or both lose, the series-wins tie
// between T and U stays level and the seed tiebreak puts U ahead (T 3rd).
// When results differ, U's series-wins changes while T's stays fixed, so the
// series-wins criterion breaks the tie — T is 2nd when U loses, 3rd when U
// wins... but wait, T is idle so T's series wins never change. The
// distinguishing factor is U's series record after its match: if U wins, U
// goes 3-2 (ahead of T's 2-2); if U loses, U goes 2-3 (behind T's 2-2).
// Meanwhile A's result only matters relative to T: if A wins, A goes 3-2
// (ahead of T); if A loses, A stays 2-3 (behind T). So T is 2nd only when
// exactly one of {A, U} is ahead of T — i.e. OPPOSITE results. Both ahead
// (both win) → T is 3rd; neither ahead (both lose) → T is 2nd too? No:
// both lose → A stays 2-3 (behind T) and U goes 2-3 (behind T) → T is 2nd.
// Hmm, that's same-result. Let me reconsider: the real constraint is that T
// is 2nd when exactly ONE team is ahead. Both-win → two ahead → T 3rd.
// Both-lose → zero ahead → T 2nd. Opposite → one ahead → T 2nd. So T is 2nd
// in both-lose AND opposite, 3rd only in both-win. That doesn't isolate AND.
//
// REVISED: To isolate the AND relationship, T must be 2nd ONLY on opposite
// results. Set T's series record to 2-2 and U's to 2-2, but give T a BETTER
// game differential than U. Then when both lose: U goes 2-3 (behind T on
// series wins) and A goes 2-3 (behind T) → T is 2nd (zero ahead). When both
// win: U goes 3-2 (ahead) and A goes 3-2 (ahead) → T is 3rd. When A wins &
// U loses: A 3-2 ahead, U 2-3 behind → one ahead → T 2nd. When A loses & U
// wins: A 2-3 behind, U 3-2 ahead → one ahead → T 2nd. So T 2nd in
// both-lose + opposite = 32+8 = 40, not 32. Still not isolated.
//
// FINAL APPROACH: T 2nd requires A wins AND U loses (exactly). Make T's
// series record 2-2, U's 2-2, A's 2-2, all tied on games. T seed 2, U seed
// 1, A seed 3. Give T a game-differential edge over A but not enough to
// overcome a series-win gap. When A wins (3-2) A jumps ahead of T (2-2) on
// series wins. When U wins (3-2) U stays ahead of T on series wins. When
// both lose: A 2-3 behind T, U 2-3 behind T → T 1st? No, Charlie is 3-1
// ahead. T 2nd. When A wins & U loses: A 3-2 ahead, U 2-3 behind, T 2-2 →
// T 2nd (one ahead: A). When A loses & U wins: A 2-3 behind, U 3-2 ahead →
// T 3rd (U ahead, Charlie ahead = two ahead). When both win: A 3-2 & U 3-2
// ahead → T 3rd. So T 2nd only when A wins AND U loses = 8 completions.
// That isolates a single AND clause. But we want the OR-of-two-AND-clauses
// structure. To get that, make T 2nd when (A wins AND U loses) OR (A loses
// AND U wins) — opposite results — and 3rd otherwise. This needs T to be
// 2nd when exactly one is ahead and 3rd when zero or two are ahead.
// Zero ahead (both lose) → T should be 3rd, so someone must be ahead even
// when both lose. Add a fifth team W that is always ahead of T. Then:
// both lose → W ahead only → T 2nd (one ahead). Still not 3rd.
//
// The cleanest isolation: T 2nd iff exactly one of {A,U} wins. Make a
// sixth team V always ahead of T (V is 3-1, idle). Then:
//   both win  → V, A, U ahead → T 4th (three ahead)
//   both lose → V ahead only → T 2nd (one ahead)
//   A win U lose → V, A ahead → T 3rd (two ahead)
//   A lose U win → V, U ahead → T 3rd (two ahead)
// T 2nd only on both-lose (8 completions) — single clause, no OR.
//
// To force the OR-of-two-AND structure, T must be 2nd on BOTH opposite
// branches but NOT on same-result branches. That requires T 2nd when
// exactly one ahead, and 3rd when zero or two ahead. With V always ahead:
//   both lose → V ahead (1) → T 2nd. NOT opposite. Fails.
//
// Remove V. T 2nd when exactly one ahead, 3rd when two ahead, 1st when zero:
//   both lose → 0 ahead → T 1st. Not 2nd.
// So T can't be 2nd on opposite-only with this structure. The OR-of-AND
// structure arises naturally when T is 2nd on BOTH opposite branches AND
// one same-result branch, but then it's not a clean counterexample.
//
// TRUE COUNTEREXAMPLE: T 2nd iff (A wins AND U loses) OR (A loses AND U
// wins). This is the XOR. For T to be 2nd on XOR but 3rd on both-win and
// 1st on both-lose (or vice versa), we need the "both lose" case to move T
// to a DIFFERENT non-2nd position. Make T 1st when both lose (T's record
// overtakes everyone) and 3rd when both win. Then T reachable = {1, 2, 3}
// and the 2nd-place clauses are exactly the two opposite-result AND
// clauses. Set T 2-2, U 2-2, A 2-2, all tied; T seed 1 (best), so when all
// tied T is 1st. When A wins & U loses: A 3-2 ahead, U 2-3 behind → T 2nd.
// When A loses & U wins: A 2-3 behind, U 3-2 ahead → T 2nd. When both win:
// A 3-2 & U 3-2 ahead → T 3rd. When both lose: A 2-3 & U 2-3 behind, T 2-2
// → T 1st. PERFECT. T 2nd iff opposite results = 32 completions, each
// match shows all 8 outcomes among those 32, and both-win/both-lose must
// be rejected. T seed 1, U seed 2, A seed 3.
// ---------------------------------------------------------------------------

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

// T, U, A all tied 2-2 series, 8-8 games, 40-40 goals. T seed 1, U seed 2,
// A seed 3. Z is 3-1 (always ahead, idle). X and Y are 0-4 (far behind).
// Remaining: A vs X, U vs Y. T is idle.
// T 1st when both lose (T 2-2 best among T/U/A, Z 3-1 ahead → T 2nd? No, Z
// is ahead so T can't be 1st). Remove Z. Then both-lose → T 1st. Good.
const dxStandings: GroupStanding[] = [
  mkStanding(DX.t, 1, 2, 2, 8, 8, 40, 40, "A"),
  mkStanding(DX.u, 2, 2, 2, 8, 8, 40, 40, "A"),
  mkStanding(DX.a, 3, 2, 2, 8, 8, 40, 40, "A"),
  mkStanding(DX.x, 4, 0, 4, 0, 16, 10, 50, "A"),
  mkStanding(DX.y, 5, 0, 4, 0, 16, 10, 50, "A"),
  mkStanding(DX.z, 6, 0, 4, 0, 16, 10, 50, "A"),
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
