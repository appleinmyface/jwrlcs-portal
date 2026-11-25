import { describe, it, expect } from "vitest";
import { computeTeamImpactShare } from "@/lib/league/teamImpactShare";
import {
  buildIndexes,
  type PublicSnapshot,
  type SnapshotIndexes,
  type PubGame,
  type PubStat,
  type PubMatch,
  type PubSeasonTeam,
  type PubPlayer,
  type PubTeam,
  type PubSeason,
  type PubMembership,
  type PubAccount,
  type PubTransaction,
} from "@/lib/supabase/publicSnapshotTypes";

/**
 * Focused tests for the standalone Team Impact Share calculation.
 *
 * Expected values are independently hand-calculated (never derived by calling
 * the implementation under test). Snapshots are synthetic and explicitly
 * labeled as such; no production records are changed.
 */

const SEASON_ID = "s1";

interface SnapOpts {
  games: PubGame[];
  stats: PubStat[];
  players?: PubPlayer[];
  teams?: PubTeam[];
  seasonTeams?: PubSeasonTeam[];
  memberships?: PubMembership[];
}

function mkSnapshot(opts: SnapOpts): {
  snap: PublicSnapshot;
  indexes: SnapshotIndexes;
} {
  const seasons: PubSeason[] = [
    { id: SEASON_ID, name: "Season 8", season_number: 8, status: "active" },
  ];
  const matches: PubMatch[] = opts.games.map((g, i) => ({
    id: g.match_id,
    season_id: SEASON_ID,
    match_code: g.match_id,
    phase: "regular",
    group_code: "A",
    round_number: 1,
    round_name: null,
    bracket_side: null,
    bracket_position: null,
    home_season_team_id: null,
    away_season_team_id: null,
    home_source_match_id: null,
    away_source_match_id: null,
    home_source_outcome: null,
    away_source_outcome: null,
    is_bracket_reset: false,
    best_of: 7,
    scheduled_at: null,
    status: "completed",
    home_series_wins: null,
    away_series_wins: null,
    winner_season_team_id: null,
    completed_at: null,
    publication_state: "published",
    notes: null,
  }));
  // keep unique match ids (a series shares match_id across games)
  const seenMatch = new Set<string>();
  const uniqMatches = matches.filter((m) =>
    seenMatch.has(m.id) ? false : seenMatch.add(m.id),
  );
  const snap: PublicSnapshot = {
    seasons,
    selectedSeasonId: SEASON_ID,
    teams: opts.teams ?? [],
    seasonTeams: opts.seasonTeams ?? [],
    players: opts.players ?? [],
    accounts: [] as PubAccount[],
    memberships: opts.memberships ?? [],
    matches: uniqMatches,
    games: opts.games,
    stats: opts.stats,
    transactions: [] as PubTransaction[],
  };
  return { snap, indexes: buildIndexes(snap) };
}

let _gid = 0;
function mkGame(
  blueTeam: string,
  orangeTeam: string,
  blueScore: number,
  orangeScore: number,
  matchId?: string,
): PubGame {
  _gid++;
  const id = `g${_gid}`;
  return {
    id,
    match_id: matchId ?? id,
    game_number: 1,
    blue_season_team_id: blueTeam,
    orange_season_team_id: orangeTeam,
    blue_score: blueScore,
    orange_score: orangeScore,
    winner_season_team_id: blueScore >= orangeScore ? blueTeam : orangeTeam,
    status: "completed",
    played_at: null,
    duration_seconds: null,
    overtime_seconds: null,
    publication_state: "published",
    result_source: "replay",
  };
}

interface StatPart {
  goals?: number;
  assists?: number;
  saves?: number;
  shots?: number;
  score?: number;
  demolitions_inflicted?: number | null;
}

function mkStat(
  gameId: string,
  playerId: string,
  teamId: string,
  p: StatPart = {},
): PubStat {
  return {
    id: `${gameId}-${playerId}`,
    game_id: gameId,
    player_id: playerId,
    season_team_id: teamId,
    score: p.score ?? 0,
    goals: p.goals ?? 0,
    assists: p.assists ?? 0,
    saves: p.saves ?? 0,
    shots: p.shots ?? 0,
    is_mvp: false,
    demolitions_inflicted: p.demolitions_inflicted ?? null,
  };
}

function players(ids: string[]): PubPlayer[] {
  return ids.map((id) => ({
    id,
    display_name: id,
    slug: id,
    discord_username: null,
    official_jwrl_rating: null,
    country_code: null,
  }));
}

function teams(ids: string[]): PubTeam[] {
  return ids.map((id) => ({
    id: `team-${id}`,
    name: id,
    slug: id,
    abbreviation: id,
    logo_url: null,
    primary_color: null,
    secondary_color: null,
  }));
}

function seasonTeams(ids: string[], group = "A"): PubSeasonTeam[] {
  return ids.map((id, i) => ({
    id,
    season_id: SEASON_ID,
    team_id: `team-${id}`,
    group_code: group,
    group_seed: i + 1,
    playoff_seed: null,
  }));
}

// Three-player team fixtures used across cases.
const ST1 = "st1";
const ST2 = "st2";
const ST3 = "st3";
const ST4 = "st4";

describe("computeTeamImpactShare — aggregate ratios (not averaged per-game %)", () => {
  it("aggregates 1/3 and 1/9 → 2/12, not their per-game average", () => {
    // st1 vs st2, two games. Target pA on st1.
    // g1: pA GA=1, pB GA=1, pC GA=1 → team 3, pA 1/3.
    // g2: pA GA=1, pB GA=5, pC GA=5 → team 11, pA 1/11.
    // Aggregate: 2/14.
    const g1 = mkGame(ST1, ST2, 3, 2);
    const g2 = mkGame(ST1, ST2, 6, 2);
    const stats: PubStat[] = [
      // g1
      mkStat(g1.id, "pA", ST1, {
        goals: 0,
        assists: 1,
        saves: 1,
        shots: 2,
        score: 100,
      }),
      mkStat(g1.id, "pB", ST1, {
        goals: 1,
        assists: 0,
        saves: 1,
        shots: 2,
        score: 100,
      }),
      mkStat(g1.id, "pC", ST1, {
        goals: 1,
        assists: 0,
        saves: 1,
        shots: 2,
        score: 100,
      }),
      mkStat(g1.id, "qA", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 2,
        score: 100,
      }),
      mkStat(g1.id, "qB", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 2,
        score: 100,
      }),
      mkStat(g1.id, "qC", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 2,
        score: 100,
      }),
      // g2
      mkStat(g2.id, "pA", ST1, {
        goals: 0,
        assists: 1,
        saves: 1,
        shots: 2,
        score: 100,
      }),
      mkStat(g2.id, "pB", ST1, {
        goals: 5,
        assists: 0,
        saves: 1,
        shots: 2,
        score: 100,
      }),
      mkStat(g2.id, "pC", ST1, {
        goals: 5,
        assists: 0,
        saves: 1,
        shots: 2,
        score: 100,
      }),
      mkStat(g2.id, "qA", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 2,
        score: 100,
      }),
      mkStat(g2.id, "qB", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 2,
        score: 100,
      }),
      mkStat(g2.id, "qC", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 2,
        score: 100,
      }),
    ];
    const { snap, indexes } = mkSnapshot({
      games: [g1, g2],
      stats,
      players: players(["pA", "pB", "pC", "qA", "qB", "qC"]),
      teams: teams([ST1, ST2]),
      seasonTeams: seasonTeams([ST1, ST2]),
    });

    const r = computeTeamImpactShare(snap, indexes, "pA");
    expect(r.kind).toBe("ok");
    if (r.kind !== "ok") return;
    // Aggregate ratio: (1+1)/(3+11) = 2/14 = 1/7 ≈ 0.142857.
    expect(r.offensive.numerator).toBe(2);
    expect(r.offensive.denominator).toBe(14);
    expect(r.offensive.share).toBeCloseTo(2 / 14, 8);
    // The per-game arithmetic average would be (1/3 + 1/11)/2 ≈ 0.2121 —
    // confirm the result is NOT that value.
    const perGameAvg = (1 / 3 + 1 / 11) / 2;
    expect(r.offensive.share).not.toBeCloseTo(perGameAvg, 2);
  });
});

describe("computeTeamImpactShare — unequal component shares", () => {
  it("[0.50, 0.25, 0.20, 0.40] produces an impact share of 0.3375", () => {
    // One game; blue_score is a scoreboard red herring (99), distinct from
    // summed player score (2). Proves Score Share uses player score, not
    // scoreboard goals.
    const g1 = mkGame(ST1, ST2, 99, 1);
    // st1: pA(target), pB, pC.
    // pA: score=1, GA=1, saves=1, shots=2
    // pB: score=1, GA=2, saves=2, shots=2
    // pC: score=0, GA=1, saves=2, shots=1
    // team: score=2, GA=4, saves=5, shots=5 → pA shares 0.5/0.25/0.2/0.4
    const stats: PubStat[] = [
      mkStat(g1.id, "pA", ST1, {
        goals: 0,
        assists: 1,
        saves: 1,
        shots: 2,
        score: 1,
      }),
      mkStat(g1.id, "pB", ST1, {
        goals: 2,
        assists: 0,
        saves: 2,
        shots: 2,
        score: 1,
      }),
      mkStat(g1.id, "pC", ST1, {
        goals: 1,
        assists: 0,
        saves: 2,
        shots: 1,
        score: 0,
      }),
      mkStat(g1.id, "qA", ST2, {
        goals: 1,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 1,
      }),
      mkStat(g1.id, "qB", ST2, {
        goals: 1,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 1,
      }),
      mkStat(g1.id, "qC", ST2, {
        goals: 1,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 1,
      }),
    ];
    const { snap, indexes } = mkSnapshot({
      games: [g1],
      stats,
      players: players(["pA", "pB", "pC", "qA", "qB", "qC"]),
      teams: teams([ST1, ST2]),
      seasonTeams: seasonTeams([ST1, ST2]),
    });

    const r = computeTeamImpactShare(snap, indexes, "pA");
    expect(r.kind).toBe("ok");
    if (r.kind !== "ok") return;
    expect(r.score.share).toBeCloseTo(1 / 2, 8); // 0.5 (player score 1 / team 2)
    expect(r.offensive.share).toBeCloseTo(1 / 4, 8); // 0.25
    expect(r.save.share).toBeCloseTo(1 / 5, 8); // 0.2
    expect(r.shot.share).toBeCloseTo(2 / 5, 8); // 0.4
    expect(r.teamImpactShare).toBeCloseTo(0.3375, 8);
    expect(r.includedAppearances).toBe(1);
  });
});

describe("computeTeamImpactShare — missed games excluded from denominators", () => {
  it("a game the player missed does not enter their team denominators", () => {
    // g1: pA plays (team GA = 3, pA GA = 1).
    // g2: pA is absent; st1 still has 3 other participants. pA's denominators
    // must reflect only g1.
    const g1 = mkGame(ST1, ST2, 3, 2);
    const g2 = mkGame(ST1, ST2, 5, 1);
    const stats: PubStat[] = [
      mkStat(g1.id, "pA", ST1, {
        goals: 0,
        assists: 1,
        saves: 1,
        shots: 2,
        score: 10,
      }),
      mkStat(g1.id, "pB", ST1, {
        goals: 1,
        assists: 0,
        saves: 1,
        shots: 2,
        score: 10,
      }),
      mkStat(g1.id, "pC", ST1, {
        goals: 1,
        assists: 0,
        saves: 1,
        shots: 2,
        score: 10,
      }),
      mkStat(g1.id, "qA", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 10,
      }),
      mkStat(g1.id, "qB", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 10,
      }),
      mkStat(g1.id, "qC", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 10,
      }),
      // g2 — pA absent; st1 has pB, pC, pD
      mkStat(g2.id, "pB", ST1, {
        goals: 9,
        assists: 0,
        saves: 9,
        shots: 9,
        score: 90,
      }),
      mkStat(g2.id, "pC", ST1, {
        goals: 9,
        assists: 0,
        saves: 9,
        shots: 9,
        score: 90,
      }),
      mkStat(g2.id, "pD", ST1, {
        goals: 9,
        assists: 0,
        saves: 9,
        shots: 9,
        score: 90,
      }),
      mkStat(g2.id, "qA", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 10,
      }),
      mkStat(g2.id, "qB", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 10,
      }),
      mkStat(g2.id, "qC", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 10,
      }),
    ];
    const { snap, indexes } = mkSnapshot({
      games: [g1, g2],
      stats,
      players: players(["pA", "pB", "pC", "pD", "qA", "qB", "qC"]),
      teams: teams([ST1, ST2]),
      seasonTeams: seasonTeams([ST1, ST2]),
    });

    const r = computeTeamImpactShare(snap, indexes, "pA");
    expect(r.kind).toBe("ok");
    if (r.kind !== "ok") return;
    expect(r.includedAppearances).toBe(1);
    // Only g1: pA GA=1, team GA=3.
    expect(r.offensive.numerator).toBe(1);
    expect(r.offensive.denominator).toBe(3);
    expect(r.offensive.share).toBeCloseTo(1 / 3, 8);
  });
});

describe("computeTeamImpactShare — historical team attribution after a transfer", () => {
  it("uses the recorded season_team_id per game, not current roster", () => {
    // pA has an ENDED membership on st1 and an ACTIVE membership on st2,
    // tempting a current-roster inference. But g1 records pA on st1 and
    // g2 records pA on st2. Each game's denominator must use that game's
    // teammates.
    const g1 = mkGame(ST1, ST3, 3, 2); // pA on st1
    const g2 = mkGame(ST2, ST4, 4, 2); // pA on st2
    const stats: PubStat[] = [
      // g1 — st1: pA(GA=1), pB(GA=1), pC(GA=1) → team GA 3
      mkStat(g1.id, "pA", ST1, {
        goals: 0,
        assists: 1,
        saves: 1,
        shots: 2,
        score: 10,
      }),
      mkStat(g1.id, "pB", ST1, {
        goals: 1,
        assists: 0,
        saves: 1,
        shots: 2,
        score: 10,
      }),
      mkStat(g1.id, "pC", ST1, {
        goals: 1,
        assists: 0,
        saves: 1,
        shots: 2,
        score: 10,
      }),
      mkStat(g1.id, "rA", ST3, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 10,
      }),
      mkStat(g1.id, "rB", ST3, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 10,
      }),
      mkStat(g1.id, "rC", ST3, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 10,
      }),
      // g2 — st2: pA(GA=1), pD(GA=5), pE(GA=5) → team GA 11
      mkStat(g2.id, "pA", ST2, {
        goals: 0,
        assists: 1,
        saves: 1,
        shots: 2,
        score: 10,
      }),
      mkStat(g2.id, "pD", ST2, {
        goals: 5,
        assists: 0,
        saves: 1,
        shots: 2,
        score: 10,
      }),
      mkStat(g2.id, "pE", ST2, {
        goals: 5,
        assists: 0,
        saves: 1,
        shots: 2,
        score: 10,
      }),
      mkStat(g2.id, "sA", ST4, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 10,
      }),
      mkStat(g2.id, "sB", ST4, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 10,
      }),
      mkStat(g2.id, "sC", ST4, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 10,
      }),
    ];
    const memberships: PubMembership[] = [
      {
        id: "m1",
        season_id: SEASON_ID,
        season_team_id: ST1,
        player_id: "pA",
        membership_role: "starter",
        membership_status: "ended",
        is_captain: false,
        joined_at: null,
        ended_at: "2026-01-01",
      },
      {
        id: "m2",
        season_id: SEASON_ID,
        season_team_id: ST2,
        player_id: "pA",
        membership_role: "starter",
        membership_status: "active",
        is_captain: false,
        joined_at: "2026-02-01",
        ended_at: null,
      },
    ];
    const { snap, indexes } = mkSnapshot({
      games: [g1, g2],
      stats,
      players: players([
        "pA",
        "pB",
        "pC",
        "pD",
        "pE",
        "rA",
        "rB",
        "rC",
        "sA",
        "sB",
        "sC",
      ]),
      teams: teams([ST1, ST2, ST3, ST4]),
      seasonTeams: seasonTeams([ST1, ST2, ST3, ST4]),
      memberships,
    });

    const r = computeTeamImpactShare(snap, indexes, "pA");
    expect(r.kind).toBe("ok");
    if (r.kind !== "ok") return;
    expect(r.includedAppearances).toBe(2);
    // Aggregate team GA: g1 st1 (1+1+1=3) + g2 st2 (1+5+5=11) = 14; pA GA = 2.
    expect(r.offensive.denominator).toBe(14);
    expect(r.offensive.numerator).toBe(2);
    expect(r.offensive.share).toBeCloseTo(2 / 14, 8);
    // If current-roster (st2) were misused for g1, denom would be 11 + 11.
    expect(r.offensive.denominator).not.toBe(22);
  });
});

describe("computeTeamImpactShare — substitute appearances count", () => {
  it("a sub who actually participated is included", () => {
    // st1 has starter pair pB, pC and a sub pA who came in; all three have
    // stat rows in the completed game.
    const g1 = mkGame(ST1, ST2, 4, 2);
    const stats: PubStat[] = [
      mkStat(g1.id, "pA", ST1, {
        goals: 0,
        assists: 2,
        saves: 0,
        shots: 1,
        score: 50,
      }),
      mkStat(g1.id, "pB", ST1, {
        goals: 2,
        assists: 0,
        saves: 2,
        shots: 3,
        score: 120,
      }),
      mkStat(g1.id, "pC", ST1, {
        goals: 1,
        assists: 1,
        saves: 1,
        shots: 2,
        score: 80,
      }),
      mkStat(g1.id, "qA", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 10,
      }),
      mkStat(g1.id, "qB", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 10,
      }),
      mkStat(g1.id, "qC", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 10,
      }),
    ];
    const memberships: PubMembership[] = [
      {
        id: "ms1",
        season_id: SEASON_ID,
        season_team_id: ST1,
        player_id: "pA",
        membership_role: "substitute",
        membership_status: "active",
        is_captain: false,
        joined_at: null,
        ended_at: null,
      },
    ];
    const { snap, indexes } = mkSnapshot({
      games: [g1],
      stats,
      players: players(["pA", "pB", "pC", "qA", "qB", "qC"]),
      teams: teams([ST1, ST2]),
      seasonTeams: seasonTeams([ST1, ST2]),
      memberships,
    });

    const r = computeTeamImpactShare(snap, indexes, "pA");
    expect(r.kind).toBe("ok");
    if (r.kind !== "ok") return;
    expect(r.includedAppearances).toBe(1);
    expect(r.excludedAppearances).toBe(0);
    // pA GA=2, team GA=(2)+(2)+(1+1)=2+2+2=6 → 2/6.
    expect(r.offensive.share).toBeCloseTo(2 / 6, 8);
  });
});

describe("computeTeamImpactShare — duplicate records protection", () => {
  it("a duplicate (game, player) row is collapsed, not double-counted", () => {
    // The published data model carries `result_source` at the game level, not
    // per stat row. Duplicate (g1, pA) rows are collapsed by keeping the first
    // occurrence (matching the existing `computePlayerAwardMetrics` pattern);
    // the duplicate must never be summed into team totals or denominators.
    const g1 = mkGame(ST1, ST2, 3, 2);
    const stats: PubStat[] = [
      // first occurrence — authoritative (kept)
      mkStat(g1.id, "pA", ST1, {
        goals: 1,
        assists: 1,
        saves: 1,
        shots: 2,
        score: 10,
      }),
      // duplicate row for the same (g1, pA) — must be discarded
      mkStat(g1.id, "pA", ST1, {
        goals: 5,
        assists: 0,
        saves: 9,
        shots: 9,
        score: 99,
      }),
      mkStat(g1.id, "pB", ST1, {
        goals: 1,
        assists: 0,
        saves: 1,
        shots: 2,
        score: 10,
      }),
      mkStat(g1.id, "pC", ST1, {
        goals: 1,
        assists: 0,
        saves: 1,
        shots: 2,
        score: 10,
      }),
      mkStat(g1.id, "qA", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 10,
      }),
      mkStat(g1.id, "qB", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 10,
      }),
      mkStat(g1.id, "qC", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 10,
      }),
    ];
    const { snap, indexes } = mkSnapshot({
      games: [g1],
      stats,
      players: players(["pA", "pB", "pC", "qA", "qB", "qC"]),
      teams: teams([ST1, ST2]),
      seasonTeams: seasonTeams([ST1, ST2]),
    });

    const r = computeTeamImpactShare(snap, indexes, "pA");
    expect(r.kind).toBe("ok");
    if (r.kind !== "ok") return;
    expect(r.includedAppearances).toBe(1);
    // Kept pA GA = 2; team GA = 2 + 1 + 1 = 4 → 2/4 = 0.5.
    // If the duplicate row (GA=5) were also counted, numerator would be 7.
    expect(r.offensive.numerator).toBe(2);
    expect(r.offensive.denominator).toBe(4);
    expect(r.offensive.share).toBeCloseTo(0.5, 8);
  });
});

describe("computeTeamImpactShare — missing teammate data excludes the whole appearance", () => {
  it("an appearance with an invalid teammate stat is excluded from all components", () => {
    // g1: valid. g2: one teammate has an invalid (NaN) shot — the whole g2
    // appearance must be excluded from every component, so denominators
    // reflect only g1.
    const g1 = mkGame(ST1, ST2, 3, 2);
    const g2 = mkGame(ST1, ST2, 5, 1);
    const stats: PubStat[] = [
      // g1 — valid
      mkStat(g1.id, "pA", ST1, {
        goals: 0,
        assists: 1,
        saves: 1,
        shots: 2,
        score: 10,
      }),
      mkStat(g1.id, "pB", ST1, {
        goals: 1,
        assists: 0,
        saves: 1,
        shots: 2,
        score: 10,
      }),
      mkStat(g1.id, "pC", ST1, {
        goals: 1,
        assists: 0,
        saves: 1,
        shots: 2,
        score: 10,
      }),
      mkStat(g1.id, "qA", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 10,
      }),
      mkStat(g1.id, "qB", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 10,
      }),
      mkStat(g1.id, "qC", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 10,
      }),
      // g2 — pB has invalid shots (NaN)
      mkStat(g2.id, "pA", ST1, {
        goals: 0,
        assists: 1,
        saves: 1,
        shots: 2,
        score: 10,
      }),
      mkStat(g2.id, "pB", ST1, {
        goals: 9,
        assists: 0,
        saves: 9,
        shots: NaN as number,
        score: 90,
      }),
      mkStat(g2.id, "pC", ST1, {
        goals: 9,
        assists: 0,
        saves: 9,
        shots: 9,
        score: 90,
      }),
      mkStat(g2.id, "qA", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 10,
      }),
      mkStat(g2.id, "qB", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 10,
      }),
      mkStat(g2.id, "qC", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 10,
      }),
    ];
    const { snap, indexes } = mkSnapshot({
      games: [g1, g2],
      stats,
      players: players(["pA", "pB", "pC", "qA", "qB", "qC"]),
      teams: teams([ST1, ST2]),
      seasonTeams: seasonTeams([ST1, ST2]),
    });

    const r = computeTeamImpactShare(snap, indexes, "pA");
    expect(r.kind).toBe("ok");
    if (r.kind !== "ok") return;
    expect(r.includedAppearances).toBe(1);
    expect(r.excludedAppearances).toBe(1);
    expect(r.exclusionReasons.join("; ")).toContain("invalid or missing");
    // Only g1: pA GA=1, team GA=3.
    expect(r.offensive.numerator).toBe(1);
    expect(r.offensive.denominator).toBe(3);
    expect(r.save.numerator).toBe(1);
    expect(r.save.denominator).toBe(3);
    expect(r.shot.numerator).toBe(2);
    expect(r.shot.denominator).toBe(6);
  });
});

describe("computeTeamImpactShare — valid individual zeros", () => {
  it("a player with all-zero stats is included and produces zero shares", () => {
    const g1 = mkGame(ST1, ST2, 3, 2);
    const stats: PubStat[] = [
      mkStat(g1.id, "pA", ST1, {
        goals: 0,
        assists: 0,
        saves: 0,
        shots: 0,
        score: 0,
      }),
      mkStat(g1.id, "pB", ST1, {
        goals: 1,
        assists: 1,
        saves: 2,
        shots: 3,
        score: 50,
      }),
      mkStat(g1.id, "pC", ST1, {
        goals: 1,
        assists: 1,
        saves: 2,
        shots: 3,
        score: 50,
      }),
      mkStat(g1.id, "qA", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 10,
      }),
      mkStat(g1.id, "qB", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 10,
      }),
      mkStat(g1.id, "qC", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 10,
      }),
    ];
    const { snap, indexes } = mkSnapshot({
      games: [g1],
      stats,
      players: players(["pA", "pB", "pC", "qA", "qB", "qC"]),
      teams: teams([ST1, ST2]),
      seasonTeams: seasonTeams([ST1, ST2]),
    });

    const r = computeTeamImpactShare(snap, indexes, "pA");
    expect(r.kind).toBe("ok");
    if (r.kind !== "ok") return;
    expect(r.includedAppearances).toBe(1);
    expect(r.excludedAppearances).toBe(0);
    expect(r.offensive.share).toBe(0); // 0 / 4
    expect(r.save.share).toBe(0); // 0 / 4
    expect(r.shot.share).toBe(0); // 0 / 6
    expect(r.score.share).toBe(0); // 0 / 100
    expect(r.teamImpactShare).toBe(0);
  });
});

describe("computeTeamImpactShare — zero aggregate denominator returns unavailable", () => {
  it("a zero score category total makes Score Share and the composite unavailable", () => {
    // A 0-0-style game: all three st1 players have score=0 (valid zero), but
    // non-zero goals/assists/saves/shots so only the score denominator is 0.
    const g1 = mkGame(ST1, ST2, 0, 0);
    const stats: PubStat[] = [
      mkStat(g1.id, "pA", ST1, {
        goals: 1,
        assists: 1,
        saves: 1,
        shots: 2,
        score: 0,
      }),
      mkStat(g1.id, "pB", ST1, {
        goals: 1,
        assists: 0,
        saves: 1,
        shots: 2,
        score: 0,
      }),
      mkStat(g1.id, "pC", ST1, {
        goals: 0,
        assists: 1,
        saves: 1,
        shots: 2,
        score: 0,
      }),
      mkStat(g1.id, "qA", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 0,
      }),
      mkStat(g1.id, "qB", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 0,
      }),
      mkStat(g1.id, "qC", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 0,
      }),
    ];
    const { snap, indexes } = mkSnapshot({
      games: [g1],
      stats,
      players: players(["pA", "pB", "pC", "qA", "qB", "qC"]),
      teams: teams([ST1, ST2]),
      seasonTeams: seasonTeams([ST1, ST2]),
    });

    const r = computeTeamImpactShare(snap, indexes, "pA");
    expect(r.kind).toBe("ok");
    if (r.kind !== "ok") return;
    expect(r.includedAppearances).toBe(1);
    // Score aggregate denominator is 0 → unavailable, even though other
    // components remain available.
    expect(r.score.denominator).toBe(0);
    expect(r.score.share).toBeNull();
    expect(r.offensive.share).not.toBeNull();
    expect(r.save.share).not.toBeNull();
    expect(r.shot.share).not.toBeNull();
    // The composite is unavailable because one component is unavailable.
    expect(r.teamImpactShare).toBeNull();
  });
});

describe("computeTeamImpactShare — summed goals+assists distinct from scoreboard", () => {
  it("offensive denominator uses summed (goals+assists), not blue_score", () => {
    // blue_score (scoreboard) = 5, but the three st1 players' goals+assists
    // sum to 3. The offensive denominator must be 3, not 5.
    const g1 = mkGame(ST1, ST2, 5, 2);
    const stats: PubStat[] = [
      mkStat(g1.id, "pA", ST1, {
        goals: 0,
        assists: 1,
        saves: 1,
        shots: 2,
        score: 10,
      }),
      mkStat(g1.id, "pB", ST1, {
        goals: 1,
        assists: 0,
        saves: 1,
        shots: 2,
        score: 10,
      }),
      mkStat(g1.id, "pC", ST1, {
        goals: 1,
        assists: 0,
        saves: 1,
        shots: 2,
        score: 10,
      }),
      mkStat(g1.id, "qA", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 10,
      }),
      mkStat(g1.id, "qB", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 10,
      }),
      mkStat(g1.id, "qC", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 10,
      }),
    ];
    const { snap, indexes } = mkSnapshot({
      games: [g1],
      stats,
      players: players(["pA", "pB", "pC", "qA", "qB", "qC"]),
      teams: teams([ST1, ST2]),
      seasonTeams: seasonTeams([ST1, ST2]),
    });

    const r = computeTeamImpactShare(snap, indexes, "pA");
    expect(r.kind).toBe("ok");
    if (r.kind !== "ok") return;
    expect(r.offensive.denominator).toBe(3); // summed GA, not blue_score 5
    expect(r.offensive.numerator).toBe(1);
    expect(r.offensive.share).toBeCloseTo(1 / 3, 8);
  });
});

describe("computeTeamImpactShare — no complete appearances", () => {
  it("a player with no eligible appearances is unavailable", () => {
    const g1 = mkGame(ST1, ST2, 3, 2);
    const stats: PubStat[] = [
      mkStat(g1.id, "pB", ST1, {
        goals: 1,
        assists: 0,
        saves: 1,
        shots: 2,
        score: 10,
      }),
      mkStat(g1.id, "pC", ST1, {
        goals: 1,
        assists: 0,
        saves: 1,
        shots: 2,
        score: 10,
      }),
      mkStat(g1.id, "pD", ST1, {
        goals: 1,
        assists: 0,
        saves: 1,
        shots: 2,
        score: 10,
      }),
      mkStat(g1.id, "qA", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 10,
      }),
      mkStat(g1.id, "qB", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 10,
      }),
      mkStat(g1.id, "qC", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 10,
      }),
    ];
    const { snap, indexes } = mkSnapshot({
      games: [g1],
      stats,
      players: players(["pA", "pB", "pC", "pD", "qA", "qB", "qC"]),
      teams: teams([ST1, ST2]),
      seasonTeams: seasonTeams([ST1, ST2]),
    });

    const r = computeTeamImpactShare(snap, indexes, "pA");
    expect(r.kind).toBe("unavailable");
    if (r.kind === "unavailable") expect(r.reason).toContain("no complete");
  });

  it("a player whose only appearance is incomplete is unavailable", () => {
    // st1 has only 2 participants in g1 → incomplete → no included appearances.
    const g1 = mkGame(ST1, ST2, 3, 2);
    const stats: PubStat[] = [
      mkStat(g1.id, "pA", ST1, {
        goals: 0,
        assists: 1,
        saves: 1,
        shots: 2,
        score: 10,
      }),
      mkStat(g1.id, "pB", ST1, {
        goals: 1,
        assists: 0,
        saves: 1,
        shots: 2,
        score: 10,
      }),
      // only 2 st1 participants
      mkStat(g1.id, "qA", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 10,
      }),
      mkStat(g1.id, "qB", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 10,
      }),
      mkStat(g1.id, "qC", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 10,
      }),
    ];
    const { snap, indexes } = mkSnapshot({
      games: [g1],
      stats,
      players: players(["pA", "pB", "qA", "qB", "qC"]),
      teams: teams([ST1, ST2]),
      seasonTeams: seasonTeams([ST1, ST2]),
    });

    const r = computeTeamImpactShare(snap, indexes, "pA");
    expect(r.kind).toBe("unavailable");
  });
});
