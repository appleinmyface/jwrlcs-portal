/**
 * Regression tests for the double-elimination playoff selectors and topology.
 *
 * Verifies:
 *  - Node identity includes bracket_side (upper:1:1 ≠ lower:1:1).
 *  - Group A and Group B remain separate.
 *  - Percentages format correctly.
 *  - Projected UB-QF1=A1 vs B4, UB-QF2=B2 vs A3, UB-QF3=B1 vs A4, UB-QF4=A2 vs B3.
 *  - Missing seeds render TBD.
 *  - An undecided UB-QF participant is never promoted into a later round.
 *  - UB-SF1/UB-SF2/UB-F always show source placeholders when projected.
 *  - Lower bracket wiring: LB-R1M1/LB-R1M2 use losers of UB-QFs; LB-R2M1 uses
 *    Loser UB-SF2; LB-R2M2 uses Loser UB-SF1; LB-SF; LB-F receives Loser UB-F.
 *  - GF1 receives Winner UB-F and Winner LB-F; GF2 is conditional.
 *  - Official rows replace only their exact topology node (no winner inference).
 *  - A completed UB-QF fills both destinations independently.
 *  - Champion resolution: GF2 winner → champion; GF1 upper-entrant win → champion;
 *    GF1 lower-entrant win → reset required (not champion).
 *  - Projected matches are not clickable (no match); official matches are.
 *  - Empty groups are valid.
 */
import { describe, it, expect } from "vitest";
import {
  resolveBracket,
  resolveChampion,
  sortedGroup,
  fmtPctValue,
  computeBracketReadiness,
  participantTeamId,
} from "@/lib/league/playoffSelectors";
import { playoffNodeKey } from "@/lib/supabase/playoffTypes";
import type {
  GroupStandingsResponse,
  GroupStanding,
  PlayoffMatchRow,
  BracketParticipant,
  BracketSide,
} from "@/lib/supabase/playoffTypes";

function standing(
  seasonTeamId: string,
  group: "A" | "B",
  rank: number,
): GroupStanding {
  return {
    season_team_id: seasonTeamId,
    season_id: "s8",
    group_code: group,
    group_rank: rank,
    qualified_for_playoffs: rank <= 4,
    series_played: 1,
    series_wins: rank === 1 ? 1 : 0,
    series_losses: rank === 1 ? 0 : 1,
    series_win_percentage: rank === 1 ? 1 : 0,
    games_played: 7,
    game_wins: 4,
    game_losses: 3,
    game_differential: 1,
    game_win_percentage: 0.571,
    goals_for: 20,
    goals_against: 15,
    goal_differential: 5,
  };
}

function fullStandings(): GroupStandingsResponse {
  return {
    season_id: "s8",
    source_match_count: 8,
    ranking_order: [],
    group_a: [1, 2, 3, 4].map((r) => standing(`a${r}`, "A", r)),
    group_b: [1, 2, 3, 4].map((r) => standing(`b${r}`, "B", r)),
  };
}

/** Build an official playoff match row for a given node. */
function nodeMatch(
  id: string,
  side: BracketSide,
  round: number,
  pos: number,
  home: string | null,
  away: string | null,
  status = "scheduled",
): PlayoffMatchRow {
  return {
    id,
    season_id: "s8",
    match_code: `PO-${side}-${round}-${pos}`,
    phase: "playoff",
    round_number: round,
    round_name: null,
    bracket_side: side,
    bracket_position: pos,
    home_season_team_id: home,
    away_season_team_id: away,
    home_source_match_id: null,
    away_source_match_id: null,
    home_source_outcome: null,
    away_source_outcome: null,
    is_bracket_reset: false,
    best_of: 7,
    scheduled_at: null,
    completed_at: null,
    status,
    home_series_wins: null,
    away_series_wins: null,
    winner_season_team_id: null,
    publication_state: "published",
    published_at: "2026-09-01T00:00:00Z",
  };
}

/** Mark a node match completed with a winner. */
function complete(
  m: PlayoffMatchRow,
  winner: string,
  hw = 4,
  aw = 0,
): PlayoffMatchRow {
  m.status = "completed";
  m.winner_season_team_id = winner;
  m.home_series_wins = winner === m.home_season_team_id ? hw : aw;
  m.away_series_wins = winner === m.away_season_team_id ? hw : aw;
  m.completed_at = "2026-09-02T00:00:00Z";
  return m;
}

function isSource(p: BracketParticipant, label: string): boolean {
  return p.kind === "source" && p.label === label;
}
function isTbd(p: BracketParticipant): boolean {
  return p.kind === "tbd";
}

describe("playoff node identity", () => {
  it("includes bracket_side (upper:1:1 ≠ lower:1:1)", () => {
    expect(playoffNodeKey("upper", 1, 1)).toBe("upper:1:1");
    expect(playoffNodeKey("lower", 1, 1)).toBe("lower:1:1");
    expect(playoffNodeKey("upper", 1, 1)).not.toBe(
      playoffNodeKey("lower", 1, 1),
    );
  });
});

describe("playoffSelectors", () => {
  it("keeps Group A and Group B separate", () => {
    const s = fullStandings();
    const a = sortedGroup(s, "A");
    const b = sortedGroup(s, "B");
    expect(a.map((x) => x.season_team_id)).toEqual(["a1", "a2", "a3", "a4"]);
    expect(b.map((x) => x.season_team_id)).toEqual(["b1", "b2", "b3", "b4"]);
  });

  it("formats percentages correctly", () => {
    expect(fmtPctValue(0)).toBe("0.0%");
    expect(fmtPctValue(0.571)).toBe("57.1%");
    expect(fmtPctValue(1)).toBe("100.0%");
    expect(fmtPctValue(100)).toBe("100.0%");
  });

  it("projects UB-QF1=A1 vs B4, UB-QF2=B2 vs A3, UB-QF3=B1 vs A4, UB-QF4=A2 vs B3", () => {
    const bracket = resolveBracket([], fullStandings());
    expect(bracket.isOfficial).toBe(false);
    expect(participantTeamId(bracket.upper.qf1.home)).toBe("a1");
    expect(participantTeamId(bracket.upper.qf1.away)).toBe("b4");
    expect(participantTeamId(bracket.upper.qf2.home)).toBe("b2");
    expect(participantTeamId(bracket.upper.qf2.away)).toBe("a3");
    expect(participantTeamId(bracket.upper.qf3.home)).toBe("b1");
    expect(participantTeamId(bracket.upper.qf3.away)).toBe("a4");
    expect(participantTeamId(bracket.upper.qf4.home)).toBe("a2");
    expect(participantTeamId(bracket.upper.qf4.away)).toBe("b3");
  });

  it("renders missing seeds as TBD", () => {
    const partial: GroupStandingsResponse = {
      season_id: "s8",
      source_match_count: 0,
      ranking_order: [],
      group_a: [standing("a1", "A", 1)],
      group_b: [],
    };
    const bracket = resolveBracket([], partial);
    expect(participantTeamId(bracket.upper.qf1.home)).toBe("a1");
    expect(isTbd(bracket.upper.qf1.away)).toBe(true);
    expect(isTbd(bracket.upper.qf3.home)).toBe(true);
  });

  it("does not promote a known UB-QF participant into UB-SF1 (Eternity case)", () => {
    const partial: GroupStandingsResponse = {
      season_id: "s8",
      source_match_count: 0,
      ranking_order: [],
      group_a: [standing("eternity", "A", 1)],
      group_b: [],
    };
    const bracket = resolveBracket([], partial);
    expect(participantTeamId(bracket.upper.qf1.home)).toBe("eternity");
    expect(isTbd(bracket.upper.qf1.away)).toBe(true);
    expect(participantTeamId(bracket.upper.sf1.home)).toBeNull();
    expect(participantTeamId(bracket.upper.sf1.away)).toBeNull();
    expect(isSource(bracket.upper.sf1.home, "Winner of UB-QF1")).toBe(true);
    expect(isSource(bracket.upper.sf1.away, "Winner of UB-QF2")).toBe(true);
  });

  it("does not promote a known UB-QF participant into UB-SF2 (Banana Mancakes case)", () => {
    const partial: GroupStandingsResponse = {
      season_id: "s8",
      source_match_count: 0,
      ranking_order: [],
      group_a: [standing("banana", "A", 2)],
      group_b: [],
    };
    const bracket = resolveBracket([], partial);
    expect(participantTeamId(bracket.upper.qf4.home)).toBe("banana");
    expect(isTbd(bracket.upper.qf4.away)).toBe(true);
    expect(participantTeamId(bracket.upper.sf2.home)).toBeNull();
    expect(participantTeamId(bracket.upper.sf2.away)).toBeNull();
    expect(isSource(bracket.upper.sf2.home, "Winner of UB-QF3")).toBe(true);
    expect(isSource(bracket.upper.sf2.away, "Winner of UB-QF4")).toBe(true);
  });

  it("never puts a projected UB-QF team in the Upper Final or Grand Finals", () => {
    const bracket = resolveBracket([], fullStandings());
    expect(participantTeamId(bracket.upper.final.home)).toBeNull();
    expect(participantTeamId(bracket.upper.final.away)).toBeNull();
    expect(isSource(bracket.upper.final.home, "Winner of UB-SF1")).toBe(true);
    expect(isSource(bracket.upper.final.away, "Winner of UB-SF2")).toBe(true);
    expect(participantTeamId(bracket.grandFinal.gf1.home)).toBeNull();
    expect(participantTeamId(bracket.grandFinal.gf1.away)).toBeNull();
  });

  it("UB-SF1/UB-SF2/UB-F show source placeholders when projected", () => {
    const bracket = resolveBracket([], fullStandings());
    expect(isSource(bracket.upper.sf1.home, "Winner of UB-QF1")).toBe(true);
    expect(isSource(bracket.upper.sf1.away, "Winner of UB-QF2")).toBe(true);
    expect(isSource(bracket.upper.sf2.home, "Winner of UB-QF3")).toBe(true);
    expect(isSource(bracket.upper.sf2.away, "Winner of UB-QF4")).toBe(true);
    expect(isSource(bracket.upper.final.home, "Winner of UB-SF1")).toBe(true);
    expect(isSource(bracket.upper.final.away, "Winner of UB-SF2")).toBe(true);
  });

  it("LB-R1M1 = Loser UB-QF1 vs Loser UB-QF2", () => {
    const bracket = resolveBracket([], fullStandings());
    expect(isSource(bracket.lower.r1m1.home, "Loser of UB-QF1")).toBe(true);
    expect(isSource(bracket.lower.r1m1.away, "Loser of UB-QF2")).toBe(true);
  });

  it("LB-R1M2 = Loser UB-QF3 vs Loser UB-QF4", () => {
    const bracket = resolveBracket([], fullStandings());
    expect(isSource(bracket.lower.r1m2.home, "Loser of UB-QF3")).toBe(true);
    expect(isSource(bracket.lower.r1m2.away, "Loser of UB-QF4")).toBe(true);
  });

  it("LB-R2M1 uses Winner LB-R1M1 and Loser UB-SF2", () => {
    const bracket = resolveBracket([], fullStandings());
    expect(isSource(bracket.lower.r2m1.home, "Winner of LB-R1M1")).toBe(true);
    expect(isSource(bracket.lower.r2m1.away, "Loser of UB-SF2")).toBe(true);
  });

  it("LB-R2M2 uses Winner LB-R1M2 and Loser UB-SF1", () => {
    const bracket = resolveBracket([], fullStandings());
    expect(isSource(bracket.lower.r2m2.home, "Winner of LB-R1M2")).toBe(true);
    expect(isSource(bracket.lower.r2m2.away, "Loser of UB-SF1")).toBe(true);
  });

  it("LB-SF = Winner LB-R2M1 vs Winner LB-R2M2", () => {
    const bracket = resolveBracket([], fullStandings());
    expect(isSource(bracket.lower.sf.home, "Winner of LB-R2M1")).toBe(true);
    expect(isSource(bracket.lower.sf.away, "Winner of LB-R2M2")).toBe(true);
  });

  it("LB-F receives Winner LB-SF and Loser UB-F", () => {
    const bracket = resolveBracket([], fullStandings());
    expect(isSource(bracket.lower.final.home, "Winner of LB-SF")).toBe(true);
    expect(isSource(bracket.lower.final.away, "Loser of UB-F")).toBe(true);
  });

  it("GF1 receives Winner UB-F and Winner LB-F", () => {
    const bracket = resolveBracket([], fullStandings());
    expect(isSource(bracket.grandFinal.gf1.home, "Winner of UB-F")).toBe(true);
    expect(isSource(bracket.grandFinal.gf1.away, "Winner of LB-F")).toBe(true);
  });

  it("GF2 is conditional (If Necessary) with the same sources", () => {
    const bracket = resolveBracket([], fullStandings());
    expect(bracket.grandFinal.gf2.isConditionalReset).toBe(true);
    expect(bracket.grandFinal.gf2.match).toBeNull();
    expect(isSource(bracket.grandFinal.gf2.home, "Winner of UB-F")).toBe(true);
    expect(isSource(bracket.grandFinal.gf2.away, "Winner of LB-F")).toBe(true);
  });

  it("official matches replace only their exact topology node", () => {
    const qf1 = complete(nodeMatch("m1", "upper", 1, 1, "a1", "b4"), "a1");
    const bracket = resolveBracket([qf1], fullStandings());
    expect(bracket.isOfficial).toBe(true);
    expect(bracket.upper.qf1.match?.id).toBe("m1");
    expect(participantTeamId(bracket.upper.qf1.home)).toBe("a1");
    // Other nodes unaffected.
    expect(bracket.upper.qf2.match).toBeNull();
    expect(bracket.upper.sf1.match).toBeNull();
  });

  it("places Wheaties and Elevate into their next slots while QF3 is pending", () => {
    const qf4 = complete(nodeMatch("m4", "upper", 1, 4, "Wheaties", "Elevate"), "Wheaties", 4, 3);
    const bracket = resolveBracket([qf4], fullStandings());
    expect(bracket.upper.sf2.match).toBeNull();
    expect(bracket.lower.r1m2.match).toBeNull();
    expect(participantTeamId(bracket.upper.sf2.away)).toBe("Wheaties");
    expect(participantTeamId(bracket.lower.r1m2.away)).toBe("Elevate");
    expect(isSource(bracket.upper.sf2.home, "Winner of UB-QF3")).toBe(true);
    expect(isSource(bracket.lower.r1m2.home, "Loser of UB-QF3")).toBe(true);
  });

  it("an official semifinal row displays its actual database teams", () => {
    const sf1 = nodeMatch("m5", "upper", 2, 1, "a1", "b2");
    const bracket = resolveBracket([sf1], fullStandings());
    expect(bracket.upper.sf1.match?.id).toBe("m5");
    expect(participantTeamId(bracket.upper.sf1.home)).toBe("a1");
    expect(participantTeamId(bracket.upper.sf1.away)).toBe("b2");
  });

  it("an official lower-bracket row displays its actual database teams", () => {
    const lb = nodeMatch("m9", "lower", 1, 1, "b4", "a3");
    const bracket = resolveBracket([lb], fullStandings());
    expect(bracket.lower.r1m1.match?.id).toBe("m9");
    expect(participantTeamId(bracket.lower.r1m1.home)).toBe("b4");
    expect(participantTeamId(bracket.lower.r1m1.away)).toBe("a3");
  });

  it("an official GF1 row displays its actual database teams", () => {
    const gf1 = nodeMatch("m14", "grand_final", 1, 1, "a1", "b2");
    const bracket = resolveBracket([gf1], fullStandings());
    expect(bracket.grandFinal.gf1.match?.id).toBe("m14");
    expect(participantTeamId(bracket.grandFinal.gf1.home)).toBe("a1");
    expect(participantTeamId(bracket.grandFinal.gf1.away)).toBe("b2");
  });

  it("an official GF2 row displays its actual database teams", () => {
    const gf2 = nodeMatch("m15", "grand_final", 2, 1, "a1", "b2");
    gf2.is_bracket_reset = true;
    const bracket = resolveBracket([gf2], fullStandings());
    expect(bracket.grandFinal.gf2.match?.id).toBe("m15");
    expect(participantTeamId(bracket.grandFinal.gf2.home)).toBe("a1");
    expect(participantTeamId(bracket.grandFinal.gf2.away)).toBe("b2");
  });

  it("routes an away winner and a crossover loser and retracts a reopened result", () => {
    const sf = complete(nodeMatch("sf", "upper", 2, 2, "a", "b"), "b");
    const bracket = resolveBracket([sf], null);
    expect(participantTeamId(bracket.upper.final.away)).toBe("b");
    expect(participantTeamId(bracket.lower.r2m1.away)).toBe("a");
    for (const change of [{ status: "scheduled" }, { winner_season_team_id: "unknown" }, { publication_state: "draft" }]) {
      const pending = resolveBracket([{ ...sf, ...change }], null);
      expect(pending.upper.final.away.kind).toBe("source");
      expect(pending.lower.r2m1.away.kind).toBe("source");
    }
  });

  it("keeps the reset conditional until the lower finalist wins GF1", () => {
    const upper = complete(nodeMatch("u", "upper", 3, 1, "a", "b"), "a");
    const lower = complete(nodeMatch("l", "lower", 4, 1, "c", "b"), "c");
    const finals = resolveBracket([upper, lower], null).grandFinal;
    expect(participantTeamId(finals.gf1.home)).toBe("a");
    expect(finals.gf2.home.kind).toBe("source");
    const gf = complete(nodeMatch("g", "grand_final", 1, 1, "a", "c"), "c");
    const reset = resolveBracket([upper, lower, gf], null).grandFinal.gf2;
    expect(participantTeamId(reset.away)).toBe("c");
  });

  it("projected matches are not clickable (no match row)", () => {
    const bracket = resolveBracket([], fullStandings());
    expect(bracket.upper.qf1.match).toBeNull();
    expect(bracket.upper.sf1.match).toBeNull();
    expect(bracket.grandFinal.gf1.match).toBeNull();
  });

  it("official matches remain clickable (have a match row)", () => {
    const qf1 = nodeMatch("m1", "upper", 1, 1, "a1", "b4");
    const bracket = resolveBracket([qf1], fullStandings());
    expect(bracket.upper.qf1.match).not.toBeNull();
  });
});

describe("champion resolution", () => {
  it("a completed GF2 winner becomes champion", () => {
    const gf1 = complete(
      nodeMatch("m14", "grand_final", 1, 1, "a1", "b2"),
      "b2",
    );
    const gf2 = complete(
      nodeMatch("m15", "grand_final", 2, 1, "a1", "b2"),
      "a1",
    );
    gf2.is_bracket_reset = true;
    const bracket = resolveBracket([gf1, gf2], fullStandings());
    expect(bracket.championSeasonTeamId).toBe("a1");
    expect(bracket.resetRequired).toBe(false);
  });

  it("an Upper Bracket entrant winning GF1 becomes champion", () => {
    // GF1 home = upper entrant (a1), away = lower entrant (b2).
    const gf1 = complete(
      nodeMatch("m14", "grand_final", 1, 1, "a1", "b2"),
      "a1",
    );
    const bracket = resolveBracket([gf1], fullStandings());
    expect(bracket.championSeasonTeamId).toBe("a1");
    expect(bracket.resetRequired).toBe(false);
  });

  it("a Lower Bracket entrant winning GF1 does NOT become champion (reset required)", () => {
    const gf1 = complete(
      nodeMatch("m14", "grand_final", 1, 1, "a1", "b2"),
      "b2",
    );
    const bracket = resolveBracket([gf1], fullStandings());
    expect(bracket.championSeasonTeamId).toBeNull();
    expect(bracket.resetRequired).toBe(true);
  });

  it("resolveChampion handles an incomplete GF1 with no winner", () => {
    const bracket = resolveBracket([], fullStandings());
    expect(bracket.championSeasonTeamId).toBeNull();
    expect(bracket.resetRequired).toBe(false);
  });
});

describe("empty / readiness states", () => {
  it("treats empty groups as valid (no matches)", () => {
    const empty: GroupStandingsResponse = {
      season_id: "s8",
      source_match_count: 0,
      ranking_order: [],
      group_a: [],
      group_b: [],
    };
    const bracket = resolveBracket([], empty);
    expect(isTbd(bracket.upper.qf1.home)).toBe(true);
    expect(isTbd(bracket.upper.qf1.away)).toBe(true);
  });

  it("computeBracketReadiness reports failing checks", () => {
    const r = computeBracketReadiness({
      seasonStatus: "registration",
      standings: fullStandings(),
      hasOfficialBracket: false,
      incompleteGroupMatchCount: 2,
    });
    expect(r.ready).toBe(false);
    expect(r.seasonStatusIsPlayoffs).toBe(false);
    expect(r.groupMatchesComplete).toBe(false);
    expect(r.failing.length).toBeGreaterThan(0);
  });

  it("computeBracketReadiness passes when all checks pass", () => {
    const r = computeBracketReadiness({
      seasonStatus: "playoffs",
      standings: fullStandings(),
      hasOfficialBracket: false,
      incompleteGroupMatchCount: 0,
    });
    expect(r.ready).toBe(true);
    expect(r.failing).toEqual([]);
  });

  it("renders the exact current live state: UB-QF1 Eternity vs TBD, UB-QF4 Banana vs TBD, all later nodes as source placeholders", () => {
    const live: GroupStandingsResponse = {
      season_id: "s8",
      source_match_count: 1,
      ranking_order: [],
      group_a: [standing("eternity", "A", 1), standing("banana", "A", 2)],
      group_b: [],
    };
    const bracket = resolveBracket([], live);
    expect(participantTeamId(bracket.upper.qf1.home)).toBe("eternity");
    expect(isTbd(bracket.upper.qf1.away)).toBe(true);
    expect(isTbd(bracket.upper.qf2.home)).toBe(true);
    expect(isTbd(bracket.upper.qf2.away)).toBe(true);
    expect(isTbd(bracket.upper.qf3.home)).toBe(true);
    expect(isTbd(bracket.upper.qf3.away)).toBe(true);
    expect(participantTeamId(bracket.upper.qf4.home)).toBe("banana");
    expect(isTbd(bracket.upper.qf4.away)).toBe(true);
    expect(isSource(bracket.upper.sf1.home, "Winner of UB-QF1")).toBe(true);
    expect(isSource(bracket.upper.sf1.away, "Winner of UB-QF2")).toBe(true);
    expect(isSource(bracket.upper.sf2.home, "Winner of UB-QF3")).toBe(true);
    expect(isSource(bracket.upper.sf2.away, "Winner of UB-QF4")).toBe(true);
    expect(isSource(bracket.upper.final.home, "Winner of UB-SF1")).toBe(true);
    expect(isSource(bracket.upper.final.away, "Winner of UB-SF2")).toBe(true);
    expect(isSource(bracket.grandFinal.gf1.home, "Winner of UB-F")).toBe(true);
    expect(isSource(bracket.grandFinal.gf1.away, "Winner of LB-F")).toBe(true);
    expect(isSource(bracket.grandFinal.gf2.home, "Winner of UB-F")).toBe(true);
    expect(isSource(bracket.grandFinal.gf2.away, "Winner of LB-F")).toBe(true);
    expect(bracket.championSeasonTeamId).toBeNull();
  });
});
