/**
 * Focused tests for the match comparison + estimated series-win-chance model.
 *
 * Verifies the pure logic:
 *  - tiePercentile: identical values share a percentile; empty → neutral 50.
 *  - estimateSeriesWinChance: equal strengths → 50/50; swapping teams swaps
 *    percentages; percentages sum to 100 and stay finite; insufficient
 *    evidence suppresses the estimate (no 0/100).
 *  - buildMatchupNotes: factual observations from comparison rows.
 *
 * These exercise the pure selectors only (no React, no network).
 */
import { describe, it, expect } from "vitest";
import {
  tiePercentile,
  estimateSeriesWinChance,
  buildMatchupNotes,
  MATCH_PREDICTOR_CONFIG,
} from "@/lib/league/matchPredictor";
import { buildTeamComparison } from "@/lib/league/matchComparison";
import { buildIndexes } from "@/lib/supabase/publicSnapshotTypes";
import type {
  PublicSnapshot,
  PubMatch,
  PubGame,
  PubStat,
} from "@/lib/supabase/publicSnapshotTypes";
import type { PowerRankingEditionWithEntries } from "@/lib/supabase/powerRankingTypes";

/* ── minimal snapshot builders ────────────────────────────────────────── */

function mkStat(
  gameId: string,
  playerId: string,
  teamId: string,
  goals = 0,
  assists = 0,
  saves = 0,
  shots = 0,
  score = 0,
): PubStat {
  return {
    id: `${gameId}:${playerId}`,
    game_id: gameId,
    player_id: playerId,
    season_team_id: teamId,
    score,
    goals,
    assists,
    saves,
    shots,
    is_mvp: false,
  };
}

function mkGame(
  id: string,
  matchId: string,
  num: number,
  blueId: string,
  orangeId: string,
  blueScore: number,
  orangeScore: number,
): PubGame {
  const winner =
    blueScore > orangeScore
      ? blueId
      : orangeScore > blueScore
        ? orangeId
        : null;
  return {
    id,
    match_id: matchId,
    game_number: num,
    blue_season_team_id: blueId,
    orange_season_team_id: orangeId,
    blue_score: blueScore,
    orange_score: orangeScore,
    winner_season_team_id: winner,
    status: "completed",
    played_at: null,
    duration_seconds: null,
    overtime_seconds: null,
    publication_state: "published",
  };
}

function mkMatch(
  id: string,
  homeId: string,
  awayId: string,
  status = "scheduled",
  homeWins = 0,
  awayWins = 0,
  winner: string | null = null,
): PubMatch {
  return {
    id,
    season_id: "s1",
    match_code: id,
    phase: "regular",
    group_code: null,
    round_number: 1,
    round_name: null,
    bracket_side: null,
    bracket_position: null,
    home_season_team_id: homeId,
    away_season_team_id: awayId,
    home_source_match_id: null,
    away_source_match_id: null,
    home_source_outcome: null,
    away_source_outcome: null,
    is_bracket_reset: false,
    best_of: 5,
    scheduled_at: null,
    status,
    home_series_wins: homeWins,
    away_series_wins: awayWins,
    winner_season_team_id: winner,
    completed_at: null,
    publication_state: "published",
    notes: null,
  };
}

interface TeamSpec {
  stId: string;
  teamId: string;
  name: string;
  powerScore: number | null;
}

function buildSnapshot(teams: TeamSpec[]): {
  snapshot: PublicSnapshot;
  indexes: ReturnType<typeof buildIndexes>;
} {
  const seasonTeams = teams.map((t) => ({
    id: t.stId,
    season_id: "s1",
    team_id: t.teamId,
    group_code: null,
    group_seed: null,
    playoff_seed: null,
  }));
  const teamRows = teams.map((t) => ({
    id: t.teamId,
    name: t.name,
    slug: t.name.toLowerCase(),
    abbreviation: t.name.slice(0, 3).toUpperCase(),
    logo_url: null,
    primary_color: "#365B9C",
    secondary_color: null,
  }));
  const players = teams.flatMap((t, ti) =>
    [0, 1, 2].map((pi) => ({
      id: `p${ti}_${pi}`,
      display_name: `Player ${ti}_${pi}`,
      slug: `p${ti}_${pi}`,
      discord_username: null,
      official_jwrl_rating: null,
      country_code: null,
    })),
  );
  const snapshot: PublicSnapshot = {
    seasons: [
      { id: "s1", name: "Season 1", season_number: 1, status: "active" },
    ],
    selectedSeasonId: "s1",
    teams: teamRows,
    seasonTeams,
    players,
    accounts: [],
    memberships: [],
    matches: [],
    games: [],
    stats: [],
    transactions: [],
  };
  return { snapshot, indexes: buildIndexes(snapshot) };
}

/** Give a team `n` completed games with `wins` wins, returning games + stats. */
function addTeamGames(
  team: TeamSpec,
  n: number,
  wins: number,
  matchIdPrefix: string,
): { games: PubGame[]; stats: PubStat[] } {
  const games: PubGame[] = [];
  const stats: PubStat[] = [];
  const opp = "opp";
  for (let i = 0; i < n; i++) {
    const gid = `${matchIdPrefix}_g${i}`;
    const isWin = i < wins;
    const teamScore = isWin ? 3 : 1;
    const oppScore = isWin ? 1 : 3;
    games.push(
      mkGame(
        gid,
        `${matchIdPrefix}_m${i}`,
        i + 1,
        team.stId,
        opp,
        teamScore,
        oppScore,
      ),
    );
    // One player stat row per game so the team has covered games.
    stats.push(
      mkStat(
        gid,
        `p_${team.stId}`,
        team.stId,
        teamScore,
        1,
        1,
        teamScore + 1,
        100,
      ),
    );
  }
  return { games, stats };
}

function mkEdition(
  teams: TeamSpec[],
  scores: Record<string, number>,
): PowerRankingEditionWithEntries {
  const ranked = [...teams]
    .filter((t) => scores[t.stId] != null)
    .sort((a, b) => scores[b.stId]! - scores[a.stId]!);
  return {
    id: "ed1",
    season_id: "s1",
    edition_number: 1,
    title: "Edition 1",
    status: "published",
    ranking_type: "regular_season",
    ranking_date: "2026-01-01",
    methodology: null,
    published_at: "2026-01-01",
    period_start: null,
    period_end: null,
    calculation_version: "team-stat-v1",
    generated_automatically: true,
    source_match_count: null,
    source_game_count: null,
    calculation_details: null,
    created_at: null,
    updated_at: null,
    next_run_at: null,
    cron_schedule: null,
    formula: null,
    entries: ranked.map((t, i) => ({
      id: `e_${t.stId}`,
      edition_id: "ed1",
      season_team_id: t.stId,
      rank: i + 1,
      previous_rank: null,
      power_score: scores[t.stId]!,
      previous_power_score: null,
      series_played: null,
      series_wins: null,
      series_losses: null,
      series_win_pct: null,
      games_played: null,
      games_wins: null,
      games_losses: null,
      game_win_pct: null,
      goals_for: null,
      goals_against: null,
      goal_differential: null,
      goals_per_game: null,
      goals_against_per_game: null,
      goal_differential_per_game: null,
      team_score_per_game: null,
      assists_per_game: null,
      saves_per_game: null,
      shots_per_game: null,
      shooting_percentage: null,
      strength_of_schedule: null,
      stat_coverage: null,
      component_scores: null,
      rationale: null,
    })),
  };
}

/* ── tiePercentile ────────────────────────────────────────────────────── */

describe("tiePercentile", () => {
  it("returns neutral 50 for an empty population", () => {
    expect(tiePercentile(10, [])).toBe(50);
  });
  it("returns 50 when every value is identical", () => {
    expect(tiePercentile(5, [5, 5, 5, 5])).toBe(50);
  });
  it("gives identical values the same percentile", () => {
    const pop = [1, 2, 3, 3, 4];
    expect(tiePercentile(3, pop)).toBe(tiePercentile(3, pop));
    // 3 is the median-ish tied value
    const p = tiePercentile(3, pop);
    expect(p).toBeGreaterThan(0);
    expect(p).toBeLessThan(100);
  });
  it("ranks the minimum below the maximum", () => {
    const pop = [1, 2, 3, 4, 5];
    expect(tiePercentile(1, pop)).toBeLessThan(tiePercentile(5, pop));
  });
});

/* ── estimateSeriesWinChance ───────────────────────────────────────────── */

describe("estimateSeriesWinChance", () => {
  const cfg = MATCH_PREDICTOR_CONFIG;

  function setupEqual() {
    const teams: TeamSpec[] = [
      { stId: "A", teamId: "tA", name: "Alpha", powerScore: 50 },
      { stId: "B", teamId: "tB", name: "Bravo", powerScore: 50 },
      { stId: "C", teamId: "tC", name: "Charlie", powerScore: 50 },
      { stId: "D", teamId: "tD", name: "Delta", powerScore: 50 },
    ];
    const { snapshot, indexes } = buildSnapshot(teams);
    const allGames: PubGame[] = [];
    const allStats: PubStat[] = [];
    for (const t of teams) {
      const { games, stats } = addTeamGames(t, 6, 3, t.stId);
      allGames.push(...games);
      allStats.push(...stats);
    }
    const snap: PublicSnapshot = {
      ...snapshot,
      games: allGames,
      stats: allStats,
    };
    return { snap, indexes: buildIndexes(snap), teams };
  }

  it("produces 50/50 for equal strengths", () => {
    const { snap, indexes, teams } = setupEqual();
    const edition = mkEdition(teams, { A: 50, B: 50, C: 50, D: 50 });
    const match = mkMatch("m1", "A", "B");
    const r = estimateSeriesWinChance(match, snap, indexes, [edition]);
    expect(r.available).toBe(true);
    expect(r.homePct).toBe(50);
    expect(r.awayPct).toBe(50);
    expect(r.homePct + r.awayPct).toBe(100);
  });

  it("swapping teams swaps the percentages", () => {
    const { snap, indexes, teams } = setupEqual();
    const edition = mkEdition(teams, { A: 80, B: 40, C: 50, D: 50 });
    const matchAB = mkMatch("m1", "A", "B");
    const matchBA = mkMatch("m2", "B", "A");
    const rAB = estimateSeriesWinChance(matchAB, snap, indexes, [edition]);
    const rBA = estimateSeriesWinChance(matchBA, snap, indexes, [edition]);
    expect(rAB.available).toBe(true);
    expect(rBA.available).toBe(true);
    expect(rAB.homePct).toBe(rBA.awayPct);
    expect(rAB.awayPct).toBe(rBA.homePct);
  });

  it("percentages sum to 100 and remain finite", () => {
    const { snap, indexes, teams } = setupEqual();
    const edition = mkEdition(teams, { A: 90, B: 10, C: 50, D: 50 });
    const r = estimateSeriesWinChance(mkMatch("m1", "A", "B"), snap, indexes, [
      edition,
    ]);
    expect(Number.isFinite(r.homeChance)).toBe(true);
    expect(Number.isFinite(r.awayChance)).toBe(true);
    expect(r.homePct + r.awayPct).toBe(100);
    expect(r.homePct).toBeGreaterThan(0);
    expect(r.homePct).toBeLessThan(100);
  });

  it("suppresses when fewer than 4 eligible teams", () => {
    const teams: TeamSpec[] = [
      { stId: "A", teamId: "tA", name: "Alpha", powerScore: 50 },
      { stId: "B", teamId: "tB", name: "Bravo", powerScore: 50 },
    ];
    const { snapshot, indexes } = buildSnapshot(teams);
    const { games, stats } = addTeamGames(teams[0], 6, 3, "A");
    const snap: PublicSnapshot = { ...snapshot, games, stats };
    const edition = mkEdition(teams, { A: 50, B: 50 });
    const r = estimateSeriesWinChance(
      mkMatch("m1", "A", "B"),
      snap,
      buildIndexes(snap),
      [edition],
    );
    expect(r.available).toBe(false);
    expect(r.unavailableReason).toBeTruthy();
  });

  it("suppresses when a team has fewer than min games", () => {
    const teams: TeamSpec[] = [
      { stId: "A", teamId: "tA", name: "Alpha", powerScore: 50 },
      { stId: "B", teamId: "tB", name: "Bravo", powerScore: 50 },
      { stId: "C", teamId: "tC", name: "Charlie", powerScore: 50 },
      { stId: "D", teamId: "tD", name: "Delta", powerScore: 50 },
    ];
    const { snapshot, indexes } = buildSnapshot(teams);
    const allGames: PubGame[] = [];
    const allStats: PubStat[] = [];
    for (const t of teams) {
      const n = t.stId === "A" ? 2 : 6; // A under the minimum
      const { games, stats } = addTeamGames(t, n, 3, t.stId);
      allGames.push(...games);
      allStats.push(...stats);
    }
    const snap: PublicSnapshot = {
      ...snapshot,
      games: allGames,
      stats: allStats,
    };
    const edition = mkEdition(teams, { A: 50, B: 50, C: 50, D: 50 });
    const r = estimateSeriesWinChance(
      mkMatch("m1", "A", "B"),
      snap,
      buildIndexes(snap),
      [edition],
    );
    expect(r.available).toBe(false);
  });

  it("suppresses when no regular-season power ranking exists", () => {
    const { snap, indexes, teams } = setupEqual();
    const preseasonEdition: PowerRankingEditionWithEntries = {
      ...mkEdition(teams, { A: 50, B: 50, C: 50, D: 50 }),
      ranking_type: "preseason",
    };
    const r = estimateSeriesWinChance(mkMatch("m1", "A", "B"), snap, indexes, [
      preseasonEdition,
    ]);
    expect(r.available).toBe(false);
  });

  it("never returns 0% or 100%", () => {
    const { snap, indexes, teams } = setupEqual();
    // Extreme power-score gap.
    const edition = mkEdition(teams, { A: 9999, B: 1, C: 50, D: 50 });
    const r = estimateSeriesWinChance(mkMatch("m1", "A", "B"), snap, indexes, [
      edition,
    ]);
    if (r.available) {
      expect(r.homePct).toBeGreaterThan(0);
      expect(r.homePct).toBeLessThan(100);
    }
  });
});

/* ── buildTeamComparison + buildMatchupNotes ──────────────────────────── */

describe("buildTeamComparison", () => {
  it("computes per-game goals from authoritative game scores / team games", () => {
    const teams: TeamSpec[] = [
      { stId: "A", teamId: "tA", name: "Alpha", powerScore: null },
      { stId: "B", teamId: "tB", name: "Bravo", powerScore: null },
    ];
    const { snapshot, indexes } = buildSnapshot(teams);
    const games: PubGame[] = [];
    const stats: PubStat[] = [];
    // A: 2 games, scores 3-1 and 2-2 → 5 goals / 2 games = 2.50
    games.push(mkGame("g1", "m1", 1, "A", "B", 3, 1));
    games.push(mkGame("g2", "m1", 2, "A", "B", 2, 2));
    stats.push(mkStat("g1", "pA", "A", 3, 0, 0, 4, 100));
    stats.push(mkStat("g2", "pA", "A", 2, 0, 0, 3, 100));
    const snap: PublicSnapshot = { ...snapshot, games, stats };
    const comp = buildTeamComparison(
      mkMatch("m1", "A", "B"),
      snap,
      buildIndexes(snap),
      [],
    );
    const goalsRow = comp.rows.find((r) => r.key === "goalsPerGame")!;
    // Goals/game uses authoritative game scores / team games (not player coverage).
    expect(goalsRow.left).toBe(2.5); // A: 5 goals / 2 games
    expect(goalsRow.right).toBe(1.5); // B: 3 goals / 2 games
  });

  it("treats missing demos as null, never zero", () => {
    const teams: TeamSpec[] = [
      { stId: "A", teamId: "tA", name: "Alpha", powerScore: null },
      { stId: "B", teamId: "tB", name: "Bravo", powerScore: null },
    ];
    const { snapshot } = buildSnapshot(teams);
    const games: PubGame[] = [mkGame("g1", "m1", 1, "A", "B", 3, 1)];
    const stats: PubStat[] = [mkStat("g1", "pA", "A", 3, 0, 0, 4, 100)];
    const snap: PublicSnapshot = { ...snapshot, games, stats };
    const comp = buildTeamComparison(
      mkMatch("m1", "A", "B"),
      snap,
      buildIndexes(snap),
      [],
    );
    const demosRow = comp.rows.find((r) => r.key === "demosInflictedPerGame")!;
    expect(demosRow.left).toBeNull();
  });
});

describe("buildMatchupNotes", () => {
  it("returns at most three notes", () => {
    const teams: TeamSpec[] = [
      { stId: "A", teamId: "tA", name: "Alpha", powerScore: null },
      { stId: "B", teamId: "tB", name: "Bravo", powerScore: null },
    ];
    const { snapshot } = buildSnapshot(teams);
    const games: PubGame[] = [mkGame("g1", "m1", 1, "A", "B", 5, 1)];
    const stats: PubStat[] = [mkStat("g1", "pA", "A", 5, 0, 0, 6, 100)];
    const snap: PublicSnapshot = { ...snapshot, games, stats };
    const comp = buildTeamComparison(
      mkMatch("m1", "A", "B"),
      snap,
      buildIndexes(snap),
      [],
    );
    const notes = buildMatchupNotes(comp);
    expect(notes.length).toBeLessThanOrEqual(3);
  });

  it("uses actual team names, not Home/Away", () => {
    const teams: TeamSpec[] = [
      { stId: "A", teamId: "tA", name: "Catalyst", powerScore: null },
      { stId: "B", teamId: "tB", name: "Tormented", powerScore: null },
    ];
    const { snapshot } = buildSnapshot(teams);
    const games: PubGame[] = [mkGame("g1", "m1", 1, "A", "B", 5, 1)];
    const stats: PubStat[] = [mkStat("g1", "pA", "A", 5, 0, 0, 6, 100)];
    const snap: PublicSnapshot = { ...snapshot, games, stats };
    const comp = buildTeamComparison(
      mkMatch("m1", "A", "B"),
      snap,
      buildIndexes(snap),
      [],
    );
    const notes = buildMatchupNotes(comp);
    const joined = notes.map((n) => `${n.lead}: ${n.text}`).join(" ");
    expect(joined).not.toContain("Home");
    expect(joined).not.toContain("Away");
    expect(joined).toContain("Catalyst");
  });
});
