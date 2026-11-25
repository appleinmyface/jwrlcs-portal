import { describe, it, expect } from "vitest";
import {
  computeShootingBaseline,
  computeAdjustedShooting,
  SHOOTING_PRIOR,
  type ShootingBaseline,
} from "@/lib/league/adjustedShooting";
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
 * Focused tests for the standalone adjusted shooting percentage calculation.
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
  const matchIds = [...new Set(opts.games.map((g) => g.match_id))];
  const matches: PubMatch[] = matchIds.map((mid) => ({
    id: mid,
    season_id: SEASON_ID,
    match_code: mid,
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
  const snap: PublicSnapshot = {
    seasons,
    selectedSeasonId: SEASON_ID,
    teams: opts.teams ?? [],
    seasonTeams: opts.seasonTeams ?? [],
    players: opts.players ?? [],
    accounts: [] as PubAccount[],
    memberships: opts.memberships ?? [],
    matches,
    games: opts.games,
    stats: opts.stats,
    transactions: [] as PubTransaction[],
  };
  return { snap, indexes: buildIndexes(snap) };
}

function mkGame(
  id: string,
  matchId: string,
  blue: string,
  orange: string,
  blueScore = 0,
  orangeScore = 0,
): PubGame {
  return {
    id,
    match_id: matchId,
    game_number: 1,
    blue_season_team_id: blue,
    orange_season_team_id: orange,
    blue_score: blueScore,
    orange_score: orangeScore,
    winner_season_team_id: null,
    status: "completed",
    played_at: null,
    duration_seconds: null,
    overtime_seconds: null,
    publication_state: "published",
    result_source: "replay",
  };
}

function mkStat(
  gameId: string,
  playerId: string,
  teamId: string,
  goals: number,
  shots: number,
  opts: Partial<PubStat> = {},
): PubStat {
  return {
    id: `${gameId}-${playerId}`,
    game_id: gameId,
    player_id: playerId,
    season_team_id: teamId,
    score: 0,
    goals,
    assists: 0,
    saves: 0,
    shots,
    is_mvp: false,
    ...opts,
  };
}

describe("adjustedShooting — baseline", () => {
  it("computes the league baseline from aggregate totals (not averages)", () => {
    // Two players: 5/10 and 15/40 → aggregate 20/50 = 0.40
    const { snap, indexes } = mkSnapshot({
      games: [mkGame("g1", "m1", "st1", "st2")],
      stats: [
        mkStat("g1", "p1", "st1", 5, 10),
        mkStat("g1", "p2", "st1", 0, 0),
        mkStat("g1", "p3", "st1", 0, 0),
        mkStat("g1", "p4", "st2", 15, 40),
        mkStat("g1", "p5", "st2", 0, 0),
        mkStat("g1", "p6", "st2", 0, 0),
      ],
    });
    const base = computeShootingBaseline(snap, indexes);
    expect(base.leagueGoals).toBe(20);
    expect(base.leagueShots).toBe(50);
    expect(base.leagueShootingRate).toBeCloseTo(0.4, 10);
  });

  it("returns null rate when aggregate league shots are zero", () => {
    const { snap, indexes } = mkSnapshot({
      games: [mkGame("g1", "m1", "st1", "st2")],
      stats: [
        mkStat("g1", "p1", "st1", 0, 0),
        mkStat("g1", "p2", "st1", 0, 0),
        mkStat("g1", "p3", "st1", 0, 0),
        mkStat("g1", "p4", "st2", 0, 0),
        mkStat("g1", "p5", "st2", 0, 0),
        mkStat("g1", "p6", "st2", 0, 0),
      ],
    });
    const base = computeShootingBaseline(snap, indexes);
    expect(base.leagueShots).toBe(0);
    expect(base.leagueShootingRate).toBeNull();
  });
});

describe("adjustedShooting — adjusted rate", () => {
  it("baseline 20/100 (0.20), player 5/10 → adjusted rate 0.30", () => {
    // league: 20 goals / 100 shots = 0.20
    // player: 5 goals / 10 shots
    // adjusted = (5 + 20×0.20) / (10 + 20) = (5 + 4) / 30 = 9/30 = 0.30
    const { snap, indexes } = mkSnapshot({
      games: [mkGame("g1", "m1", "st1", "st2")],
      stats: [
        mkStat("g1", "p1", "st1", 5, 10),
        mkStat("g1", "p2", "st1", 5, 30),
        mkStat("g1", "p3", "st1", 5, 30),
        mkStat("g1", "p4", "st2", 5, 30),
        mkStat("g1", "p5", "st2", 0, 0),
        mkStat("g1", "p6", "st2", 0, 0),
      ],
    });
    const base = computeShootingBaseline(snap, indexes);
    expect(base.leagueShootingRate).toBeCloseTo(0.2, 10);
    const res = computeAdjustedShooting(snap, indexes, "p1", base);
    expect(res.kind).toBe("ok");
    if (res.kind !== "ok") return;
    expect(res.playerGoals).toBe(5);
    expect(res.playerShots).toBe(10);
    expect(res.prior).toBe(SHOOTING_PRIOR);
    expect(res.adjustedRate).toBeCloseTo(0.3, 10);
  });

  it("verified shooting 0/0 returns the league baseline", () => {
    // league: 20/100 = 0.20
    // player: 0 goals / 0 shots
    // adjusted = (0 + 20×0.20) / (0 + 20) = 4/20 = 0.20
    const { snap, indexes } = mkSnapshot({
      games: [mkGame("g1", "m1", "st1", "st2")],
      stats: [
        mkStat("g1", "p1", "st1", 0, 0),
        mkStat("g1", "p2", "st1", 5, 25),
        mkStat("g1", "p3", "st1", 5, 25),
        mkStat("g1", "p4", "st2", 5, 25),
        mkStat("g1", "p5", "st2", 5, 25),
        mkStat("g1", "p6", "st2", 0, 0),
      ],
    });
    const base = computeShootingBaseline(snap, indexes);
    expect(base.leagueShootingRate).toBeCloseTo(0.2, 10);
    const res = computeAdjustedShooting(snap, indexes, "p1", base);
    expect(res.kind).toBe("ok");
    if (res.kind !== "ok") return;
    expect(res.playerGoals).toBe(0);
    expect(res.playerShots).toBe(0);
    expect(res.adjustedRate).toBeCloseTo(0.2, 10);
  });

  it("unequal samples prove the baseline uses aggregate totals", () => {
    // Player A: 10/20 (50%), Player B: 2/80 (2.5%)
    // Aggregate: 12/100 = 0.12 (NOT the average of 0.50 and 0.025 = 0.2625)
    const { snap, indexes } = mkSnapshot({
      games: [mkGame("g1", "m1", "st1", "st2")],
      stats: [
        mkStat("g1", "p1", "st1", 10, 20),
        mkStat("g1", "p2", "st1", 2, 80),
        mkStat("g1", "p3", "st1", 0, 0),
        mkStat("g1", "p4", "st2", 0, 0),
        mkStat("g1", "p5", "st2", 0, 0),
        mkStat("g1", "p6", "st2", 0, 0),
      ],
    });
    const base = computeShootingBaseline(snap, indexes);
    expect(base.leagueGoals).toBe(12);
    expect(base.leagueShots).toBe(100);
    expect(base.leagueShootingRate).toBeCloseTo(0.12, 10);
  });

  it("missing shooting data excludes that appearance and flags it", () => {
    // p1 has a valid appearance (5/10) and a missing-shots appearance.
    // League baseline is computed from all valid rows.
    const { snap, indexes } = mkSnapshot({
      games: [
        mkGame("g1", "m1", "st1", "st2"),
        mkGame("g2", "m1", "st1", "st2"),
      ],
      stats: [
        mkStat("g1", "p1", "st1", 5, 10),
        mkStat("g1", "p2", "st1", 5, 10),
        mkStat("g1", "p3", "st1", 5, 10),
        mkStat("g1", "p4", "st2", 5, 10),
        mkStat("g1", "p5", "st2", 5, 10),
        mkStat("g1", "p6", "st2", 5, 10),
        // g2: p1 has missing shots (NaN)
        mkStat("g2", "p1", "st1", 3, Number.NaN),
        mkStat("g2", "p2", "st1", 5, 10),
        mkStat("g2", "p3", "st1", 5, 10),
        mkStat("g2", "p4", "st2", 5, 10),
        mkStat("g2", "p5", "st2", 5, 10),
        mkStat("g2", "p6", "st2", 5, 10),
      ],
    });
    const res = computeAdjustedShooting(snap, indexes, "p1");
    expect(res.kind).toBe("ok");
    if (res.kind !== "ok") return;
    // Only the valid g1 appearance counts.
    expect(res.playerAppearances).toBe(1);
    expect(res.playerGoals).toBe(5);
    expect(res.playerShots).toBe(10);
    expect(res.flags.length).toBeGreaterThan(0);
    expect(res.flags.some((f) => f.includes("missing"))).toBe(true);
  });

  it("unavailable baseline (zero aggregate league shots) returns unavailable", () => {
    const { snap, indexes } = mkSnapshot({
      games: [mkGame("g1", "m1", "st1", "st2")],
      stats: [
        mkStat("g1", "p1", "st1", 0, 0),
        mkStat("g1", "p2", "st1", 0, 0),
        mkStat("g1", "p3", "st1", 0, 0),
        mkStat("g1", "p4", "st2", 0, 0),
        mkStat("g1", "p5", "st2", 0, 0),
        mkStat("g1", "p6", "st2", 0, 0),
      ],
    });
    const res = computeAdjustedShooting(snap, indexes, "p1");
    expect(res.kind).toBe("unavailable");
  });

  it("flags goals exceeding shots without modifying the values", () => {
    const { snap, indexes } = mkSnapshot({
      games: [mkGame("g1", "m1", "st1", "st2")],
      stats: [
        mkStat("g1", "p1", "st1", 5, 3), // goals > shots
        mkStat("g1", "p2", "st1", 5, 20),
        mkStat("g1", "p3", "st1", 5, 20),
        mkStat("g1", "p4", "st2", 5, 20),
        mkStat("g1", "p5", "st2", 5, 20),
        mkStat("g1", "p6", "st2", 5, 20),
      ],
    });
    const res = computeAdjustedShooting(snap, indexes, "p1");
    expect(res.kind).toBe("ok");
    if (res.kind !== "ok") return;
    // Original values preserved.
    expect(res.playerGoals).toBe(5);
    expect(res.playerShots).toBe(3);
    expect(res.flags.some((f) => f.includes("exceed shots"))).toBe(true);
  });

  it("excludes unpublished, incomplete, and playoff records", () => {
    // g1: published completed regular — counts.
    // g2: unpublished game — excluded.
    // g3: incomplete (not completed) — excluded.
    // g4: playoff match — excluded.
    const games: PubGame[] = [
      mkGame("g1", "m1", "st1", "st2"),
      { ...mkGame("g2", "m2", "st1", "st2"), publication_state: "draft" },
      { ...mkGame("g3", "m3", "st1", "st2"), status: "scheduled" },
      mkGame("g4", "m4", "st1", "st2"),
    ];
    const stats: PubStat[] = [
      // g1 valid
      mkStat("g1", "p1", "st1", 5, 10),
      mkStat("g1", "p2", "st1", 5, 10),
      mkStat("g1", "p3", "st1", 5, 10),
      mkStat("g1", "p4", "st2", 5, 10),
      mkStat("g1", "p5", "st2", 5, 10),
      mkStat("g1", "p6", "st2", 5, 10),
      // g2 unpublished — should be excluded
      mkStat("g2", "p1", "st1", 100, 100),
      mkStat("g2", "p2", "st1", 0, 0),
      mkStat("g2", "p3", "st1", 0, 0),
      mkStat("g2", "p4", "st2", 0, 0),
      mkStat("g2", "p5", "st2", 0, 0),
      mkStat("g2", "p6", "st2", 0, 0),
      // g3 incomplete — excluded
      mkStat("g3", "p1", "st1", 100, 100),
      mkStat("g3", "p2", "st1", 0, 0),
      mkStat("g3", "p3", "st1", 0, 0),
      mkStat("g3", "p4", "st2", 0, 0),
      mkStat("g3", "p5", "st2", 0, 0),
      mkStat("g3", "p6", "st2", 0, 0),
      // g4 playoff — excluded
      mkStat("g4", "p1", "st1", 100, 100),
      mkStat("g4", "p2", "st1", 0, 0),
      mkStat("g4", "p3", "st1", 0, 0),
      mkStat("g4", "p4", "st2", 0, 0),
      mkStat("g4", "p5", "st2", 0, 0),
      mkStat("g4", "p6", "st2", 0, 0),
    ];
    const { snap, indexes } = mkSnapshot({
      games,
      stats,
      // Override matches: m4 is playoff
    });
    // Patch m4 to playoff phase
    snap.matches = snap.matches.map((m) =>
      m.id === "m4" ? { ...m, phase: "playoff" } : m,
    );
    const rebuilt = buildIndexes(snap);
    const base = computeShootingBaseline(snap, rebuilt);
    // Only g1 contributes: 30 goals / 60 shots = 0.50
    expect(base.leagueGoals).toBe(30);
    expect(base.leagueShots).toBe(60);
    expect(base.leagueShootingRate).toBeCloseTo(0.5, 10);

    const res = computeAdjustedShooting(snap, rebuilt, "p1", base);
    expect(res.kind).toBe("ok");
    if (res.kind !== "ok") return;
    expect(res.playerGoals).toBe(5);
    expect(res.playerShots).toBe(10);
  });

  it("duplicate rows are counted once", () => {
    const { snap, indexes } = mkSnapshot({
      games: [mkGame("g1", "m1", "st1", "st2")],
      stats: [
        mkStat("g1", "p1", "st1", 5, 10),
        mkStat("g1", "p1", "st1", 5, 10), // duplicate
        mkStat("g1", "p2", "st1", 5, 10),
        mkStat("g1", "p3", "st1", 5, 10),
        mkStat("g1", "p4", "st2", 5, 10),
        mkStat("g1", "p5", "st2", 5, 10),
        mkStat("g1", "p6", "st2", 5, 10),
      ],
    });
    const base = computeShootingBaseline(snap, indexes);
    // Duplicate p1 row collapsed: 30 goals / 60 shots (not 35/70)
    expect(base.leagueGoals).toBe(30);
    expect(base.leagueShots).toBe(60);

    const res = computeAdjustedShooting(snap, indexes, "p1", base);
    expect(res.kind).toBe("ok");
    if (res.kind !== "ok") return;
    expect(res.playerGoals).toBe(5);
    expect(res.playerShots).toBe(10);
    expect(res.playerAppearances).toBe(1);
  });
});
