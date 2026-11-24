/**
 * Playoff outlook — position path explanations ("How your position can change").
 *
 * Verifies that the engine-derived explanations match the Group B fixture's
 * legal joint completions. Scorelines are from the named team's perspective.
 *
 * The collapse logic keeps only matches that are necessary conditions for a
 * finish (one outcome across every node producing that finish). This makes
 * the generated conditions sound: every legal completion consistent with the
 * kept conditions produces the stated position.
 */
import { describe, it, expect } from "vitest";
import { computeGroupOutlook } from "@/lib/league/playoffOutlook";
import {
  generatePositionPathExplanations,
  formatPositionPathExplanation,
} from "@/lib/league/playoffOutlookPaths";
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
): GroupStanding {
  return {
    season_team_id: id,
    season_id: SEASON_ID,
    group_code: "B",
    group_rank: rank,
    qualified_for_playoffs: rank <= 4,
    series_played: sw + sl,
    series_wins: sw,
    series_losses: sl,
    series_win_percentage: (sw + sl) > 0 ? sw / (sw + sl) : 0,
    games_played: gw + gl,
    game_wins: gw,
    game_losses: gl,
    game_differential: gw - gl,
    game_win_percentage: (gw + gl) > 0 ? gw / (gw + gl) : 0,
    goals_for: gf,
    goals_against: ga,
    goal_differential: gf - ga,
  };
}

const standings: GroupStanding[] = [
  mkStanding(ST.swoll, 1, 4, 0, 16, 10, 65, 54),
  mkStanding(ST.etern, 2, 3, 1, 12, 11, 52, 52),
  mkStanding(ST.elev, 3, 3, 2, 18, 14, 69, 63),
  mkStanding(ST.byprod, 4, 2, 3, 16, 14, 76, 69),
  mkStanding(ST.eclipse, 5, 1, 3, 11, 14, 55, 54),
  mkStanding(ST.nbd, 6, 0, 4, 6, 16, 47, 72),
];

const teamNames: Record<string, string> = {
  [ST.swoll]: "Swoll Turtles",
  [ST.etern]: "Eternity",
  [ST.elev]: "Elevate",
  [ST.byprod]: "Byproduct",
  [ST.eclipse]: "Eclipse",
  [ST.nbd]: "NBD Esports",
};

const seasonTeams: PubSeasonTeam[] = Object.values(ST).map((id, i) => ({
  id,
  season_id: SEASON_ID,
  team_id: `t${i + 1}`,
  group_code: "B",
  group_seed: i + 1,
  playoff_seed: null,
}));

const teams: PubTeam[] = seasonTeams.map((st) => ({
  id: st.team_id,
  name: teamNames[st.id] ?? st.id,
  slug: st.id,
  abbreviation: (teamNames[st.id] ?? st.id).slice(0, 3).toUpperCase(),
  logo_url: null,
  primary_color: "#365B9C",
  secondary_color: null,
}));

function mkMatch(id: string, home: string, away: string): PubMatch {
  return {
    id,
    season_id: SEASON_ID,
    match_code: id,
    phase: "regular",
    group_code: "B",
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

function nameFor(id: string): string {
  return teamNames[id] ?? id;
}

describe("playoffOutlook — position path explanations (Group B fixture)", () => {
  const result = computeGroupOutlook("B", standings, remainingMatches, indexes);
  const map = new Map(result.teams.map((t) => [t.seasonTeamId, t]));

  function explanationsFor(id: string) {
    const t = map.get(id)!;
    return generatePositionPathExplanations(id, t.collapsedPaths, nameFor);
  }

  it("Swoll: 1st with any win or 2–4/3–4 loss; 2nd with 0–4/1–4 loss", () => {
    const exps = explanationsFor(ST.swoll);
    expect(exps).not.toBeNull();
    const texts = exps!.map(formatPositionPathExplanation);
    // 1st: beat Eternity (any scoreline) OR lost to Eternity 2–4/3–4.
    // The NBD–Eclipse match is irrelevant to Swoll's finish, so it is omitted.
    const firstTexts = texts.filter((t) => t.startsWith("Finishes 1st"));
    expect(firstTexts.length).toBeGreaterThan(0);
    // Every 1st-place condition mentions beating Eternity OR a 2–4/3–4 loss.
    expect(firstTexts.some((t) => /beat Eternity/.test(t))).toBe(true);
    expect(firstTexts.some((t) => /lost to Eternity .*2–4/.test(t))).toBe(true);
    expect(firstTexts.some((t) => /lost to Eternity .*3–4/.test(t))).toBe(true);
    // No 1st-place condition mentions the NBD–Eclipse match (irrelevant).
    expect(firstTexts.every((t) => !/NBD/.test(t))).toBe(true);

    // 2nd: lost 0–4 or 1–4 to Eternity.
    const secondTexts = texts.filter((t) => t.startsWith("Finishes 2nd"));
    expect(secondTexts.length).toBeGreaterThan(0);
    expect(secondTexts.every((t) => /lost to Eternity/.test(t))).toBe(true);
    expect(secondTexts.some((t) => /0–4/.test(t))).toBe(true);
    expect(secondTexts.some((t) => /1–4/.test(t))).toBe(true);
    // No 2nd-place condition mentions NBD–Eclipse.
    expect(secondTexts.every((t) => !/NBD/.test(t))).toBe(true);
  });

  it("Eternity: 1st with 4–0/4–1; 2nd with 4–2/4–3; 3rd with any loss", () => {
    const exps = explanationsFor(ST.etern);
    expect(exps).not.toBeNull();
    const texts = exps!.map(formatPositionPathExplanation);
    expect(texts.some((t) => t.startsWith("Finishes 1st"))).toBe(true);
    expect(texts.some((t) => t.startsWith("Finishes 2nd"))).toBe(true);
    expect(texts.some((t) => t.startsWith("Finishes 3rd"))).toBe(true);
    // 1st-place conditions should mention beating Swoll 4–0 or 4–1.
    const firstTexts = texts.filter((t) => t.startsWith("Finishes 1st"));
    expect(firstTexts.some((t) => /beat Swoll Turtles 4–0/.test(t))).toBe(true);
    expect(firstTexts.some((t) => /beat Swoll Turtles 4–1/.test(t))).toBe(true);
    // 3rd-place conditions should mention losing to Swoll.
    const thirdTexts = texts.filter((t) => t.startsWith("Finishes 3rd"));
    expect(thirdTexts.every((t) => /lost to Swoll Turtles/.test(t))).toBe(true);
  });

  it("Elevate: 2nd if Swoll wins; 3rd if Eternity wins (no remaining series)", () => {
    const t = map.get(ST.elev);
    expect(t?.remainingOpponents).toEqual([]);
    const exps = explanationsFor(ST.elev);
    expect(exps).not.toBeNull();
    const texts = exps!.map(formatPositionPathExplanation);
    // Elevate's position depends entirely on other teams' results.
    expect(texts.some((t) => t.startsWith("Finishes 2nd"))).toBe(true);
    expect(texts.some((t) => t.startsWith("Finishes 3rd"))).toBe(true);
    // No own-result condition (Elevate has no remaining series).
    expect(texts.every((t) => !/beat |lost to /.test(t))).toBe(true);
    // Every condition references the Swoll–Eternity match.
    expect(texts.every((t) => /Swoll Turtles|Eternity/.test(t))).toBe(true);
  });

  it("Byproduct: locked 4th regardless of remaining results", () => {
    const t = map.get(ST.byprod);
    expect(t?.positionLocked).toBe(true);
    expect(t?.reachablePositions).toEqual([4]);
    // Locked teams have collapsedPaths but a single position with no
    // necessary conditions (no remaining matches involve Byproduct).
    const exps = explanationsFor(ST.byprod);
    expect(exps).not.toBeNull();
    const texts = exps!.map(formatPositionPathExplanation);
    expect(texts).toEqual(["Finishes 4th regardless of remaining results."]);
  });

  it("Eclipse: 6th only with 0–4 loss; otherwise 5th", () => {
    const exps = explanationsFor(ST.eclipse);
    expect(exps).not.toBeNull();
    const texts = exps!.map(formatPositionPathExplanation);
    expect(texts.some((t) => t.startsWith("Finishes 5th"))).toBe(true);
    expect(texts.some((t) => t.startsWith("Finishes 6th"))).toBe(true);
    // 6th only with 0–4 (lost to NBD 0–4).
    const sixthTexts = texts.filter((t) => t.startsWith("Finishes 6th"));
    expect(sixthTexts.every((t) => /0–4/.test(t))).toBe(true);
    // 5th-place conditions: beat NBD (any scoreline) or lost 1–4/2–4/3–4.
    const fifthTexts = texts.filter((t) => t.startsWith("Finishes 5th"));
    expect(fifthTexts.length).toBeGreaterThan(0);
    // No 5th-place condition contains 0–4.
    expect(fifthTexts.every((t) => !/0–4/.test(t))).toBe(true);
  });

  it("NBD: 5th only with 4–0 win; otherwise 6th", () => {
    const exps = explanationsFor(ST.nbd);
    expect(exps).not.toBeNull();
    const texts = exps!.map(formatPositionPathExplanation);
    const fifthTexts = texts.filter((t) => t.startsWith("Finishes 5th"));
    expect(fifthTexts.length).toBeGreaterThan(0);
    expect(fifthTexts.every((t) => /beat Eclipse 4–0/.test(t))).toBe(true);
    expect(texts.some((t) => t.startsWith("Finishes 6th"))).toBe(true);
  });

  it("no fixture outcome depends on goal-based tiebreakers — paths available", () => {
    for (const t of result.teams) {
      expect(t.collapsedPaths).not.toBeNull();
      expect(t.positionUncertainty).toBeNull();
    }
  });
});
