/**
 * Design-system regression tests.
 *
 * These verify the invariants the redesign established:
 * - Per Game is the default stat mode everywhere.
 * - Shooting % is always total goals / total shots (never averaged).
 * - Goals > shots is valid (not an error).
 * - No NaN/Infinity in formatted stats.
 * - No UUID is ever used as a transaction display fallback.
 * - Trades group by transaction_batch_id.
 * - Signings with null source team are not discarded.
 * - Standings keep Group A and Group B separate.
 * - Playoff projection never advances teams through unresolved matches.
 * - GF2 is conditional; no champion before any grand final is played.
 * - Stat card keys are nonempty (no empty Radix SelectItem values).
 */
import { describe, it, expect } from "vitest";
import {
  buildPerfCards,
  buildSeriesPerfSummary,
  fmtMmr,
  normalizeStatMode,
  statModeToUrl,
  statModeFromUrl,
  DEFAULT_STAT_MODE,
  type StatDisplayMode,
} from "@/lib/league/statDisplay";
import {
  shootingPercentage,
  fmtPct,
  fmtNum,
  safeDiv,
} from "@/lib/league/publicStatsHelpers";
import type { PlayerSeasonStats } from "@/lib/league/playerStats";
import {
  resolveTransactionBatch,
  groupTransactionsByBatch,
  friendlyTransactionType,
  formatTransactionDate,
} from "@/lib/league/transactionDisplay";
import { resolveBracket, sortedGroup } from "@/lib/league/playoffSelectors";
import {
  playoffNodeKey,
  type GroupStanding,
} from "@/lib/supabase/playoffTypes";
import type {
  PubTransaction,
  PubPlayer,
  PubTeam,
  PubSeasonTeam,
  SnapshotIndexes,
  PublicSnapshot,
} from "@/lib/supabase/publicSnapshotTypes";
import { buildIndexes } from "@/lib/supabase/publicSnapshotTypes";

// ── Helpers ──

function makePlayer(id: string, name: string): PubPlayer {
  return {
    id,
    display_name: name,
    slug: name.toLowerCase().replace(/\s+/g, "-"),
    discord_username: null,
    official_jwrl_rating: 1500,
    country_code: null,
  };
}

function makeTeam(id: string, name: string, abbrev: string): PubTeam {
  return {
    id,
    name,
    slug: name.toLowerCase().replace(/\s+/g, "-"),
    abbreviation: abbrev,
    logo_url: null,
    primary_color: "#365B9C",
    secondary_color: null,
  };
}

function makeSeasonTeam(
  id: string,
  seasonId: string,
  teamId: string,
  group: "A" | "B",
): PubSeasonTeam {
  return {
    id,
    season_id: seasonId,
    team_id: teamId,
    group_code: group,
    group_seed: null,
    playoff_seed: null,
  };
}

function makeIndexes(
  players: PubPlayer[],
  teams: PubTeam[],
  seasonTeams: PubSeasonTeam[],
): SnapshotIndexes {
  const snap: PublicSnapshot = {
    seasons: [
      { id: "s1", name: "Season 8", season_number: 8, status: "registration" },
    ],
    selectedSeasonId: "s1",
    teams,
    seasonTeams,
    players,
    accounts: [],
    memberships: [],
    matches: [],
    games: [],
    stats: [],
    transactions: [],
  };
  return buildIndexes(snap);
}

function makeStanding(
  seasonTeamId: string,
  group: "A" | "B",
  rank: number,
): GroupStanding {
  return {
    season_team_id: seasonTeamId,
    season_id: "s1",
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
    goals_for: 10,
    goals_against: 8,
    goal_differential: 2,
  };
}

/** Build a minimal PlayerSeasonStats with the given core totals. */
function makePlayerStats(overrides: {
  gamesPlayed: number;
  totalScore: number;
  goals: number;
  assists: number;
  saves: number;
  shots: number;
}): PlayerSeasonStats {
  return {
    playerId: "p1",
    gamesPlayed: overrides.gamesPlayed,
    seriesPlayed: 1,
    gameWins: 4,
    gameLosses: 3,
    seriesWins: 0,
    seriesLosses: 1,
    totalScore: overrides.totalScore,
    avgScore: safeDiv(overrides.totalScore, overrides.gamesPlayed),
    goals: overrides.goals,
    avgGoals: safeDiv(overrides.goals, overrides.gamesPlayed),
    assists: overrides.assists,
    avgAssists: safeDiv(overrides.assists, overrides.gamesPlayed),
    saves: overrides.saves,
    avgSaves: safeDiv(overrides.saves, overrides.gamesPlayed),
    shots: overrides.shots,
    avgShots: safeDiv(overrides.shots, overrides.gamesPlayed),
    shootingPercentage: shootingPercentage(overrides.goals, overrides.shots),
    mvps: 0,
    demolitionsInflicted: null,
    demolitionsTaken: null,
    avgDemosInflicted: null,
    avgDemosTaken: null,
    demosGamesWithVerified: 0,
    currentSeasonTeamId: null,
    role: null,
    isCaptain: false,
  };
}

// ── Stat display mode tests ──

describe("Stat display mode defaults", () => {
  it("defaults to perGame", () => {
    expect(DEFAULT_STAT_MODE).toBe("perGame");
  });

  it("normalizes absent/invalid mode to perGame", () => {
    expect(normalizeStatMode(null)).toBe("perGame");
    expect(normalizeStatMode(undefined)).toBe("perGame");
    expect(normalizeStatMode("invalid")).toBe("perGame");
    expect(normalizeStatMode("totals")).toBe("totals");
  });

  it("round-trips URL mode values at a single boundary", () => {
    expect(statModeToUrl("perGame")).toBe("per-game");
    expect(statModeToUrl("totals")).toBe("totals");
    expect(statModeFromUrl("per-game")).toBe("perGame");
    expect(statModeFromUrl("totals")).toBe("totals");
    expect(statModeFromUrl(null)).toBe("perGame");
  });
});

// ── Per-game calculation tests ──

describe("Per-game statistics", () => {
  const stats = makePlayerStats({
    gamesPlayed: 7,
    totalScore: 1582,
    goals: 5,
    assists: 1,
    saves: 3,
    shots: 20,
  });

  it("builds per-game cards by default", () => {
    const cards = buildPerfCards(stats, "perGame");
    expect(cards).toHaveLength(6);
    expect(cards[0].label).toBe("Score / Game");
    expect(cards[0].value).toBe("226.00");
    expect(cards[1].label).toBe("Goals / Game");
    expect(cards[1].value).toBe("0.71");
  });

  it("builds totals cards in totals mode", () => {
    const cards = buildPerfCards(stats, "totals");
    expect(cards[0].label).toBe("Total Score");
    expect(cards[0].value).toBe("1,582");
    expect(cards[1].label).toBe("Goals");
    expect(cards[1].value).toBe("5");
  });

  it("shooting percentage is identical in both modes (never averaged)", () => {
    const pg = buildPerfCards(stats, "perGame");
    const tot = buildPerfCards(stats, "totals");
    expect(pg[5].value).toBe(tot[5].value);
    expect(pg[5].value).toBe("25.0%");
  });

  it("series perf summary follows the selected mode", () => {
    const seriesTotals = {
      score: 1582,
      goals: 5,
      assists: 1,
      saves: 3,
      shots: 20,
      gamesPlayed: 7,
    };
    const pg = buildSeriesPerfSummary(seriesTotals, "perGame");
    expect(pg).toContain("226.00 Score/G");
    expect(pg).toContain("25.0%");
    const tot = buildSeriesPerfSummary(seriesTotals, "totals");
    expect(tot).toContain("1,582 Score");
    expect(tot).toContain("25.0%");
  });
});

// ── Goals > shots validity ──

describe("Goals greater than shots", () => {
  it("is valid and does not produce NaN", () => {
    const sp = shootingPercentage(1, 0);
    expect(sp).toBe(0); // 0 shots → 0%, not Infinity or NaN
    const stats = makePlayerStats({
      gamesPlayed: 1,
      totalScore: 100,
      goals: 1,
      assists: 0,
      saves: 0,
      shots: 0,
    });
    const cards = buildPerfCards(stats, "perGame");
    expect(cards[5].value).toBe("0.0%");
    expect(cards[5].value).not.toBe("NaN");
    expect(cards[5].value).not.toBe("Infinity%");
  });

  it("fmtPct never returns NaN or Infinity", () => {
    expect(fmtPct(NaN)).toBe("0%");
    expect(fmtPct(Infinity)).toBe("0%");
    expect(fmtPct(50)).toBe("50.0%");
  });

  it("fmtNum never returns NaN", () => {
    expect(fmtNum(NaN)).toBe("—");
    expect(fmtNum(1000)).toBe("1,000");
    expect(fmtNum(226, 1)).toBe("226.0");
  });

  it("safeDiv returns 0 for divide-by-zero", () => {
    expect(safeDiv(10, 0)).toBe(0);
    expect(safeDiv(10, 2)).toBe(5);
  });
});

// ── MMR formatting ──

describe("Tournament MMR formatting", () => {
  it("formats whole numbers", () => {
    expect(fmtMmr(1675)).toBe("1,675");
  });

  it("shows em-dash for missing MMR", () => {
    expect(fmtMmr(null)).toBe("—");
    expect(fmtMmr(undefined)).toBe("—");
    expect(fmtMmr(NaN)).toBe("—");
  });
});

// ── Transaction display tests ──

describe("Transaction display", () => {
  const players = [makePlayer("p1", "Alice"), makePlayer("p2", "Bob")];
  const teams = [
    makeTeam("t1", "Eternity", "ETN"),
    makeTeam("t2", "Banana", "BAN"),
  ];
  const seasonTeams = [
    makeSeasonTeam("st1", "s1", "t1", "A"),
    makeSeasonTeam("st2", "s1", "t2", "B"),
  ];
  const indexes = makeIndexes(players, teams, seasonTeams);

  function makeTransaction(overrides: Partial<PubTransaction>): PubTransaction {
    return {
      id: "tx1",
      season_id: "s1",
      transaction_batch_id: "batch1",
      transaction_type: "signing",
      player_id: "p1",
      from_season_team_id: null,
      to_season_team_id: "st1",
      effective_at: "2026-09-03T00:00:00Z",
      summary: "Signed",
      details: {},
      publication_state: "published",
      published_at: "2026-09-03T00:00:00Z",
      ...overrides,
    };
  }

  it("never uses a UUID as a display fallback for an unresolvable player", () => {
    const rows = [makeTransaction({ player_id: "nonexistent-uuid" })];
    const batch = resolveTransactionBatch(rows, indexes);
    expect(batch.movements[0].player.name).toBe("Unknown player");
    expect(batch.movements[0].player.name).not.toBe("nonexistent-uuid");
  });

  it("never uses a UUID as a display fallback for an unresolvable team", () => {
    const rows = [makeTransaction({ to_season_team_id: "nonexistent-st" })];
    const batch = resolveTransactionBatch(rows, indexes);
    expect(batch.movements[0].toTeam).toBeNull();
  });

  it("groups trades by transaction_batch_id", () => {
    const rows: PubTransaction[] = [
      makeTransaction({
        id: "tx1",
        transaction_batch_id: "batch-trade-1",
        transaction_type: "trade",
        player_id: "p1",
        from_season_team_id: "st1",
        to_season_team_id: "st2",
        summary: "Trade",
      }),
      makeTransaction({
        id: "tx2",
        transaction_batch_id: "batch-trade-1",
        transaction_type: "trade",
        player_id: "p2",
        from_season_team_id: "st2",
        to_season_team_id: "st1",
        summary: "Trade",
      }),
    ];
    const groups = groupTransactionsByBatch(rows);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toHaveLength(2);
    const batch = resolveTransactionBatch(groups[0], indexes);
    expect(batch.isTrade).toBe(true);
    expect(batch.receivedByTeam).toHaveLength(2);
  });

  it("does not discard signings with null source team", () => {
    const rows = [
      makeTransaction({
        transaction_type: "signing",
        player_id: "p1",
        from_season_team_id: null,
        to_season_team_id: "st1",
        details: { destination_role: "substitute" },
      }),
    ];
    const batch = resolveTransactionBatch(rows, indexes);
    expect(batch.movements).toHaveLength(1);
    expect(batch.movements[0].fromTeam).toBeNull();
    expect(batch.movements[0].toTeam?.name).toBe("Eternity");
    expect(batch.movements[0].role).toBe("substitute");
  });

  it("uses friendly transaction type labels", () => {
    expect(friendlyTransactionType("trade")).toBe("Trade");
    expect(friendlyTransactionType("signing")).toBe("Signing");
    expect(friendlyTransactionType("release")).toBe("Release");
    expect(friendlyTransactionType("substitution")).toBe("Substitution");
    expect(friendlyTransactionType("coach_add")).toBe("Coach Added");
    expect(friendlyTransactionType("coach_remove")).toBe("Coach Removed");
    expect(friendlyTransactionType("rename")).toBe("Team Rename");
    expect(friendlyTransactionType("other")).toBe("Other");
    expect(friendlyTransactionType("unknown")).toBe("Other");
  });

  it("formats dates without ISO timestamps artifacts", () => {
    const d = formatTransactionDate("2026-09-03T00:00:00Z");
    expect(d).not.toContain("T");
    expect(d).not.toContain("Z");
    expect(d).toContain("2026");
    expect(formatTransactionDate(null)).toBe("");
  });
});

// ── Standings separation ──

describe("Standings group separation", () => {
  it("keeps Group A and Group B separate", () => {
    const groupA = [makeStanding("st1", "A", 1), makeStanding("st2", "A", 2)];
    const groupB = [makeStanding("st3", "B", 1), makeStanding("st4", "B", 2)];
    const standings = {
      season_id: "s1",
      source_match_count: 1,
      ranking_order: [],
      group_a: groupA,
      group_b: groupB,
    };
    const a = sortedGroup(standings as never, "A");
    const b = sortedGroup(standings as never, "B");
    expect(a.map((s) => s.season_team_id)).toEqual(["st1", "st2"]);
    expect(b.map((s) => s.season_team_id)).toEqual(["st3", "st4"]);
    expect(a).not.toEqual(b);
  });
});

// ── Playoff node identity & projection ──

describe("Playoff node identity", () => {
  it("includes bracket_side in the node key", () => {
    expect(playoffNodeKey("upper", 1, 1)).toBe("upper:1:1");
    expect(playoffNodeKey("lower", 1, 1)).toBe("lower:1:1");
  });

  it("upper and lower round-1 position-1 do not collide", () => {
    expect(playoffNodeKey("upper", 1, 1)).not.toBe(
      playoffNodeKey("lower", 1, 1),
    );
  });
});

describe("Playoff projection (no advancement)", () => {
  const groupA = [
    makeStanding("st-etn", "A", 1),
    makeStanding("st-ban", "A", 2),
  ];
  const groupB: GroupStanding[] = [];
  const standings = {
    season_id: "s1",
    source_match_count: 1,
    ranking_order: [],
    group_a: groupA,
    group_b: groupB,
  };

  const bracket = resolveBracket([], standings);

  it("does not advance a known quarterfinal team into the semifinal", () => {
    expect(bracket.upper.qf1.home.kind).toBe("team");
    expect(bracket.upper.sf1.home.kind).toBe("source");
    expect(bracket.upper.sf1.away.kind).toBe("source");
  });

  it("does not advance any team into the championship", () => {
    expect(bracket.grandFinal.gf1.home.kind).toBe("source");
    expect(bracket.grandFinal.gf1.away.kind).toBe("source");
  });

  it("renders TBD for missing seeds", () => {
    expect(bracket.upper.qf1.away.kind).toBe("tbd");
  });

  it("projected matches are not clickable (no official match row)", () => {
    expect(bracket.upper.qf1.match).toBeNull();
    expect(bracket.upper.sf1.match).toBeNull();
    expect(bracket.grandFinal.gf1.match).toBeNull();
  });

  it("GF2 is conditional (If Necessary)", () => {
    expect(bracket.grandFinal.gf2.isConditionalReset).toBe(true);
    expect(bracket.grandFinal.gf2.match).toBeNull();
  });
});

// ── Champion resolution ──

describe("Champion resolution", () => {
  const groupA = [makeStanding("st-etn", "A", 1)];
  const groupB: GroupStanding[] = [];
  const standings = {
    season_id: "s1",
    source_match_count: 1,
    ranking_order: [],
    group_a: groupA,
    group_b: groupB,
  };

  it("declares no champion before any grand final is played", () => {
    const bracket = resolveBracket([], standings);
    expect(bracket.championSeasonTeamId).toBeNull();
    expect(bracket.resetRequired).toBe(false);
  });
});

// ── No empty stat card keys (Radix SelectItem safety) ──

describe("Stat card keys are nonempty", () => {
  it("per-game cards have nonempty keys", () => {
    const stats = makePlayerStats({
      gamesPlayed: 1,
      totalScore: 100,
      goals: 1,
      assists: 0,
      saves: 0,
      shots: 1,
    });
    const cards = buildPerfCards(stats, "perGame");
    for (const c of cards) {
      expect(c.key).toBeTruthy();
      expect(c.key).not.toBe("");
    }
  });

  it("totals cards have nonempty keys", () => {
    const stats = makePlayerStats({
      gamesPlayed: 1,
      totalScore: 100,
      goals: 1,
      assists: 0,
      saves: 0,
      shots: 1,
    });
    const cards = buildPerfCards(stats, "totals");
    for (const c of cards) {
      expect(c.key).toBeTruthy();
      expect(c.key).not.toBe("");
    }
  });
});

// ── StatDisplayMode type guard ──

describe("StatDisplayMode vocabulary", () => {
  it("uses exactly two modes", () => {
    const modes: StatDisplayMode[] = ["perGame", "totals"];
    expect(modes).toHaveLength(2);
    expect(modes).toContain("perGame");
    expect(modes).toContain("totals");
  });
});
