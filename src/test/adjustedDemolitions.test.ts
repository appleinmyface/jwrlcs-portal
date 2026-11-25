import { describe, it, expect } from "vitest";
import {
  computeDemolitionBaseline,
  computeAdjustedDemolitions,
  DEMOLITION_PRIOR,
  type DemolitionBaseline,
} from "@/lib/league/adjustedDemolitions";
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
 * Focused tests for the standalone adjusted demolitions per game calculation.
 *
 * Expected values are independently hand-calculated (never derived by calling
 * the implementation under test). Snapshots are synthetic and explicitly
 * labeled as such; no production records are changed.
 *
 * Verification source: a demolition value is "verified" when
 * `demolitions_inflicted_source` is "parser_verified", "manual", or
 * "admin_corrected". A non-null numeric value alone is insufficient.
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
): PubGame {
  return {
    id,
    match_id: matchId,
    game_number: 1,
    blue_season_team_id: blue,
    orange_season_team_id: orange,
    blue_score: 0,
    orange_score: 0,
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
  demos: number | null,
  source: string | null | undefined,
  opts: Partial<PubStat> = {},
): PubStat {
  return {
    id: `${gameId}-${playerId}`,
    game_id: gameId,
    player_id: playerId,
    season_team_id: teamId,
    score: 0,
    goals: 0,
    assists: 0,
    saves: 0,
    shots: 0,
    is_mvp: false,
    demolitions_inflicted: demos,
    demolitions_inflicted_source: source,
    ...opts,
  };
}

const V = "parser_verified" as const;
const M = "manual" as const;
const C = "admin_corrected" as const;

describe("adjustedDemolitions — baseline", () => {
  it("computes the league baseline from verified totals / verified appearances", () => {
    // 6 players across 2 games. Verified appearances:
    // g1: p1(4,V), p2(2,V), p3(0,V) → 3 verified, 6 demos
    // g2: p4(3,V), p5(0,V), p6 unverified → 2 verified, 3 demos
    // Total: 5 verified appearances, 9 demos → 9/5 = 1.8
    const { snap, indexes } = mkSnapshot({
      games: [
        mkGame("g1", "m1", "st1", "st2"),
        mkGame("g2", "m1", "st1", "st2"),
      ],
      stats: [
        mkStat("g1", "p1", "st1", 4, V),
        mkStat("g1", "p2", "st1", 2, V),
        mkStat("g1", "p3", "st1", 0, V),
        mkStat("g1", "p4", "st2", 0, "unknown"),
        mkStat("g1", "p5", "st2", 0, "unknown"),
        mkStat("g1", "p6", "st2", 0, "unknown"),
        mkStat("g2", "p1", "st1", 3, V),
        mkStat("g2", "p2", "st1", 0, V),
        mkStat("g2", "p3", "st1", 5, null), // unverified (null source)
        mkStat("g2", "p4", "st2", 0, "unknown"),
        mkStat("g2", "p5", "st2", 0, "unknown"),
        mkStat("g2", "p6", "st2", 0, "unknown"),
      ],
    });
    const base = computeDemolitionBaseline(snap, indexes);
    expect(base.leagueDemos).toBe(9);
    expect(base.leagueGames).toBe(5);
    expect(base.leagueDemosPerGame).toBeCloseTo(1.8, 10);
  });

  it("returns null baseline when no verified appearances exist", () => {
    const { snap, indexes } = mkSnapshot({
      games: [mkGame("g1", "m1", "st1", "st2")],
      stats: [
        mkStat("g1", "p1", "st1", 4, "unknown"),
        mkStat("g1", "p2", "st1", 2, null),
        mkStat("g1", "p3", "st1", 0, undefined),
        mkStat("g1", "p4", "st2", 0, "unknown"),
        mkStat("g1", "p5", "st2", 0, null),
        mkStat("g1", "p6", "st2", 0, undefined),
      ],
    });
    const base = computeDemolitionBaseline(snap, indexes);
    expect(base.leagueDemos).toBe(0);
    expect(base.leagueGames).toBe(0);
    expect(base.leagueDemosPerGame).toBeNull();
  });
});

describe("adjustedDemolitions — adjusted rate", () => {
  it("baseline 2, player 12 demos across 3 verified appearances → adjusted rate 24/9", () => {
    // league baseline: 2 demos/game
    // player: 12 demos / 3 verified games
    // adjusted = (12 + 6×2) / (3 + 6) = (12 + 12) / 9 = 24/9 ≈ 2.6667
    const baseline: DemolitionBaseline = {
      leagueDemos: 20,
      leagueGames: 10,
      leagueDemosPerGame: 2,
    };
    const { snap, indexes } = mkSnapshot({
      games: [
        mkGame("g1", "m1", "st1", "st2"),
        mkGame("g2", "m1", "st1", "st2"),
        mkGame("g3", "m1", "st1", "st2"),
      ],
      stats: [
        mkStat("g1", "p1", "st1", 4, V),
        mkStat("g1", "p2", "st1", 0, V),
        mkStat("g1", "p3", "st1", 0, V),
        mkStat("g1", "p4", "st2", 0, V),
        mkStat("g1", "p5", "st2", 0, V),
        mkStat("g1", "p6", "st2", 0, V),
        mkStat("g2", "p1", "st1", 4, V),
        mkStat("g2", "p2", "st1", 0, V),
        mkStat("g2", "p3", "st1", 0, V),
        mkStat("g2", "p4", "st2", 0, V),
        mkStat("g2", "p5", "st2", 0, V),
        mkStat("g2", "p6", "st2", 0, V),
        mkStat("g3", "p1", "st1", 4, V),
        mkStat("g3", "p2", "st1", 0, V),
        mkStat("g3", "p3", "st1", 0, V),
        mkStat("g3", "p4", "st2", 0, V),
        mkStat("g3", "p5", "st2", 0, V),
        mkStat("g3", "p6", "st2", 0, V),
      ],
    });
    const res = computeAdjustedDemolitions(snap, indexes, "p1", baseline);
    expect(res.kind).toBe("ok");
    if (res.kind !== "ok") return;
    expect(res.verifiedDemos).toBe(12);
    expect(res.verifiedGames).toBe(3);
    expect(res.prior).toBe(DEMOLITION_PRIOR);
    expect(res.adjustedRate).toBeCloseTo(24 / 9, 10);
    expect(res.absentIndividualSample).toBe(false);
  });

  it("no verified individual sample → available league baseline", () => {
    // Player p1 has 0 verified demolition appearances (all unverified),
    // but the league baseline exists.
    // adjusted = (0 + 6×2) / (0 + 6) = 12/6 = 2.0 = league baseline
    const baseline: DemolitionBaseline = {
      leagueDemos: 20,
      leagueGames: 10,
      leagueDemosPerGame: 2,
    };
    const { snap, indexes } = mkSnapshot({
      games: [mkGame("g1", "m1", "st1", "st2")],
      stats: [
        mkStat("g1", "p1", "st1", 5, "unknown"), // unverified
        mkStat("g1", "p2", "st1", 0, V),
        mkStat("g1", "p3", "st1", 0, V),
        mkStat("g1", "p4", "st2", 0, V),
        mkStat("g1", "p5", "st2", 0, V),
        mkStat("g1", "p6", "st2", 0, V),
      ],
    });
    const res = computeAdjustedDemolitions(snap, indexes, "p1", baseline);
    expect(res.kind).toBe("ok");
    if (res.kind !== "ok") return;
    expect(res.verifiedDemos).toBe(0);
    expect(res.verifiedGames).toBe(0);
    expect(res.absentIndividualSample).toBe(true);
    expect(res.adjustedRate).toBeCloseTo(2.0, 10);
    expect(res.notes.some((n) => n.includes("no verified individual"))).toBe(
      true,
    );
  });

  it("verified zero demolition appearances affect the denominator correctly", () => {
    // Player: 6 demos in 1 verified game, plus 2 verified-zero games.
    // verifiedGames = 3, verifiedDemos = 6.
    // baseline 2 → adjusted = (6 + 6×2) / (3 + 6) = 18/9 = 2.0
    const baseline: DemolitionBaseline = {
      leagueDemos: 20,
      leagueGames: 10,
      leagueDemosPerGame: 2,
    };
    const { snap, indexes } = mkSnapshot({
      games: [
        mkGame("g1", "m1", "st1", "st2"),
        mkGame("g2", "m1", "st1", "st2"),
        mkGame("g3", "m1", "st1", "st2"),
      ],
      stats: [
        mkStat("g1", "p1", "st1", 6, V),
        mkStat("g1", "p2", "st1", 0, V),
        mkStat("g1", "p3", "st1", 0, V),
        mkStat("g1", "p4", "st2", 0, V),
        mkStat("g1", "p5", "st2", 0, V),
        mkStat("g1", "p6", "st2", 0, V),
        mkStat("g2", "p1", "st1", 0, V), // verified zero
        mkStat("g2", "p2", "st1", 0, V),
        mkStat("g2", "p3", "st1", 0, V),
        mkStat("g2", "p4", "st2", 0, V),
        mkStat("g2", "p5", "st2", 0, V),
        mkStat("g2", "p6", "st2", 0, V),
        mkStat("g3", "p1", "st1", 0, V), // verified zero
        mkStat("g3", "p2", "st1", 0, V),
        mkStat("g3", "p3", "st1", 0, V),
        mkStat("g3", "p4", "st2", 0, V),
        mkStat("g3", "p5", "st2", 0, V),
        mkStat("g3", "p6", "st2", 0, V),
      ],
    });
    const res = computeAdjustedDemolitions(snap, indexes, "p1", baseline);
    expect(res.kind).toBe("ok");
    if (res.kind !== "ok") return;
    expect(res.verifiedDemos).toBe(6);
    expect(res.verifiedGames).toBe(3);
    expect(res.adjustedRate).toBeCloseTo(2.0, 10);
  });

  it("unknown and legacy-unverified demolition records are excluded from verified exposure", () => {
    const baseline: DemolitionBaseline = {
      leagueDemos: 20,
      leagueGames: 10,
      leagueDemosPerGame: 2,
    };
    const { snap, indexes } = mkSnapshot({
      games: [mkGame("g1", "m1", "st1", "st2")],
      stats: [
        mkStat("g1", "p1", "st1", 10, "unknown"), // unverified
        mkStat("g1", "p2", "st1", 10, null), // unverified (null source)
        mkStat("g1", "p3", "st1", 10, undefined), // unverified (absent)
        mkStat("g1", "p4", "st2", 0, V),
        mkStat("g1", "p5", "st2", 0, V),
        mkStat("g1", "p6", "st2", 0, V),
      ],
    });
    const res = computeAdjustedDemolitions(snap, indexes, "p1", baseline);
    expect(res.kind).toBe("ok");
    if (res.kind !== "ok") return;
    // p1's 10 demos are unverified → not counted.
    expect(res.verifiedDemos).toBe(0);
    expect(res.verifiedGames).toBe(0);
    expect(res.absentIndividualSample).toBe(true);
    expect(res.applicableAppearances).toBe(1);
    expect(res.coverage).toBe(0);
  });

  it("no verified league baseline → unavailable", () => {
    const { snap, indexes } = mkSnapshot({
      games: [mkGame("g1", "m1", "st1", "st2")],
      stats: [
        mkStat("g1", "p1", "st1", 10, "unknown"),
        mkStat("g1", "p2", "st1", 10, null),
        mkStat("g1", "p3", "st1", 10, undefined),
        mkStat("g1", "p4", "st2", 10, "unknown"),
        mkStat("g1", "p5", "st2", 10, null),
        mkStat("g1", "p6", "st2", 10, undefined),
      ],
    });
    const res = computeAdjustedDemolitions(snap, indexes, "p1");
    expect(res.kind).toBe("unavailable");
  });

  it("excludes unpublished, incomplete, and playoff records", () => {
    const baseline: DemolitionBaseline = {
      leagueDemos: 12,
      leagueGames: 6,
      leagueDemosPerGame: 2,
    };
    const games: PubGame[] = [
      mkGame("g1", "m1", "st1", "st2"),
      { ...mkGame("g2", "m2", "st1", "st2"), publication_state: "draft" },
      { ...mkGame("g3", "m3", "st1", "st2"), status: "scheduled" },
      mkGame("g4", "m4", "st1", "st2"),
    ];
    const stats: PubStat[] = [
      mkStat("g1", "p1", "st1", 4, V),
      mkStat("g1", "p2", "st1", 0, V),
      mkStat("g1", "p3", "st1", 0, V),
      mkStat("g1", "p4", "st2", 0, V),
      mkStat("g1", "p5", "st2", 0, V),
      mkStat("g1", "p6", "st2", 0, V),
      // g2 unpublished — excluded
      mkStat("g2", "p1", "st1", 100, V),
      mkStat("g2", "p2", "st1", 0, V),
      mkStat("g2", "p3", "st1", 0, V),
      mkStat("g2", "p4", "st2", 0, V),
      mkStat("g2", "p5", "st2", 0, V),
      mkStat("g2", "p6", "st2", 0, V),
      // g3 incomplete — excluded
      mkStat("g3", "p1", "st1", 100, V),
      mkStat("g3", "p2", "st1", 0, V),
      mkStat("g3", "p3", "st1", 0, V),
      mkStat("g3", "p4", "st2", 0, V),
      mkStat("g3", "p5", "st2", 0, V),
      mkStat("g3", "p6", "st2", 0, V),
      // g4 playoff — excluded
      mkStat("g4", "p1", "st1", 100, V),
      mkStat("g4", "p2", "st1", 0, V),
      mkStat("g4", "p3", "st1", 0, V),
      mkStat("g4", "p4", "st2", 0, V),
      mkStat("g4", "p5", "st2", 0, V),
      mkStat("g4", "p6", "st2", 0, V),
    ];
    const { snap, indexes } = mkSnapshot({ games, stats });
    snap.matches = snap.matches.map((m) =>
      m.id === "m4" ? { ...m, phase: "playoff" } : m,
    );
    const rebuilt = buildIndexes(snap);
    const res = computeAdjustedDemolitions(snap, rebuilt, "p1", baseline);
    expect(res.kind).toBe("ok");
    if (res.kind !== "ok") return;
    // Only g1 counts: 4 demos / 1 verified game.
    expect(res.verifiedDemos).toBe(4);
    expect(res.verifiedGames).toBe(1);
    expect(res.applicableAppearances).toBe(1);
  });

  it("duplicate/corrected records are counted once", () => {
    const baseline: DemolitionBaseline = {
      leagueDemos: 12,
      leagueGames: 6,
      leagueDemosPerGame: 2,
    };
    const { snap, indexes } = mkSnapshot({
      games: [mkGame("g1", "m1", "st1", "st2")],
      stats: [
        mkStat("g1", "p1", "st1", 4, V),
        mkStat("g1", "p1", "st1", 4, V), // duplicate
        mkStat("g1", "p2", "st1", 0, V),
        mkStat("g1", "p3", "st1", 0, V),
        mkStat("g1", "p4", "st2", 0, V),
        mkStat("g1", "p5", "st2", 0, V),
        mkStat("g1", "p6", "st2", 0, V),
      ],
    });
    const res = computeAdjustedDemolitions(snap, indexes, "p1", baseline);
    expect(res.kind).toBe("ok");
    if (res.kind !== "ok") return;
    expect(res.verifiedDemos).toBe(4);
    expect(res.verifiedGames).toBe(1);
  });

  it("manual and admin_corrected sources are also verified", () => {
    const baseline: DemolitionBaseline = {
      leagueDemos: 12,
      leagueGames: 6,
      leagueDemosPerGame: 2,
    };
    const { snap, indexes } = mkSnapshot({
      games: [
        mkGame("g1", "m1", "st1", "st2"),
        mkGame("g2", "m1", "st1", "st2"),
        mkGame("g3", "m1", "st1", "st2"),
      ],
      stats: [
        mkStat("g1", "p1", "st1", 4, M),
        mkStat("g1", "p2", "st1", 0, V),
        mkStat("g1", "p3", "st1", 0, V),
        mkStat("g1", "p4", "st2", 0, V),
        mkStat("g1", "p5", "st2", 0, V),
        mkStat("g1", "p6", "st2", 0, V),
        mkStat("g2", "p1", "st1", 4, C),
        mkStat("g2", "p2", "st1", 0, V),
        mkStat("g2", "p3", "st1", 0, V),
        mkStat("g2", "p4", "st2", 0, V),
        mkStat("g2", "p5", "st2", 0, V),
        mkStat("g2", "p6", "st2", 0, V),
        mkStat("g3", "p1", "st1", 4, V),
        mkStat("g3", "p2", "st1", 0, V),
        mkStat("g3", "p3", "st1", 0, V),
        mkStat("g3", "p4", "st2", 0, V),
        mkStat("g3", "p5", "st2", 0, V),
        mkStat("g3", "p6", "st2", 0, V),
      ],
    });
    const res = computeAdjustedDemolitions(snap, indexes, "p1", baseline);
    expect(res.kind).toBe("ok");
    if (res.kind !== "ok") return;
    expect(res.verifiedDemos).toBe(12);
    expect(res.verifiedGames).toBe(3);
  });
});
