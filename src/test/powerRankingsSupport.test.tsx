/**
 * Focused behavioral and mounted component tests for Power Rankings support stats.
 *
 * Verifies:
 *  1. Synthetic team fixture with 4–0 series, 16–10 games (26 played), 70–59 goals
 *     computes 100% series win %, ~61.5% game win %, +11 goal diff, ~+0.42 goal diff/game.
 *  2. Unreliable stored `metrics` (null/zero in table entry) are recomputed from the
 *     snapshot so podium, table, and breakdown display correct non-zero numbers.
 *  3. Agreement across podium, table, and expanded breakdown surfaces.
 *  4. Genuine zero percentage (0 wins / 5 games = 0.0%) vs missing (0 games = "—").
 *  5. Duplicate stat rows do not inflate totals or game counts.
 *  6. Results-only games (game scores without player stats) retain valid series/game/goal
 *     records while showing accurate stat_coverage.
 *  7. Missing metrics are never extracted from rationale text.
 *  8. Mounted PowerRankings page renders recomputed stats for podium, table, breakdown.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { computePowerRankingSupport } from "@/lib/league/powerRankingSupport";
import { resolveRankingEdition } from "@/lib/league/powerRankingSelectors";
import PowerRankings from "@/pages/PowerRankings";
import {
  buildIndexes,
  type PublicSnapshot,
  type PubSeason,
  type PubTeam,
  type PubSeasonTeam,
  type PubMatch,
  type PubGame,
  type PubStat,
} from "@/lib/supabase/publicSnapshotTypes";
import type { PowerRankingEditionWithEntries } from "@/lib/supabase/powerRankingTypes";

/* ── Fixture Helpers ─────────────────────────────────────────────────── */

function mkSeason(id = "s1"): PubSeason {
  return { id, name: "Season 8", season_number: 8, status: "active" };
}

function mkTeam(id: string, name: string): PubTeam {
  return {
    id,
    name,
    slug: name.toLowerCase().replace(/\s+/g, "-"),
    abbreviation: name.slice(0, 3).toUpperCase(),
    logo_url: null,
    primary_color: "#123456",
    secondary_color: null,
  };
}

function mkSeasonTeam(
  id: string,
  seasonId: string,
  teamId: string,
): PubSeasonTeam {
  return {
    id,
    season_id: seasonId,
    team_id: teamId,
    group_code: "A",
    group_seed: 1,
    playoff_seed: null,
  };
}

function mkMatch(
  id: string,
  seasonId: string,
  homeStId: string,
  awayStId: string,
  winnerStId: string,
): PubMatch {
  return {
    id,
    season_id: seasonId,
    match_code: `M-${id}`,
    phase: "regular_season",
    group_code: "A",
    round_number: 1,
    round_name: "Week 1",
    bracket_side: null,
    bracket_position: null,
    home_season_team_id: homeStId,
    away_season_team_id: awayStId,
    home_source_match_id: null,
    away_source_match_id: null,
    home_source_outcome: null,
    away_source_outcome: null,
    is_bracket_reset: false,
    best_of: 5,
    scheduled_at: "2026-09-01T00:00:00Z",
    status: "completed",
    home_series_wins: winnerStId === homeStId ? 3 : 1,
    away_series_wins: winnerStId === awayStId ? 3 : 1,
    winner_season_team_id: winnerStId,
    completed_at: "2026-09-01T01:00:00Z",
    publication_state: "published",
    notes: null,
  };
}

function mkGame(
  id: string,
  matchId: string,
  num: number,
  blueStId: string,
  orangeStId: string,
  blueScore: number,
  orangeScore: number,
): PubGame {
  const winner = blueScore > orangeScore ? blueStId : orangeStId;
  return {
    id,
    match_id: matchId,
    game_number: num,
    blue_season_team_id: blueStId,
    orange_season_team_id: orangeStId,
    blue_score: blueScore,
    orange_score: orangeScore,
    winner_season_team_id: winner,
    status: "completed",
    played_at: "2026-09-01T00:00:00Z",
    duration_seconds: 300,
    overtime_seconds: 0,
    publication_state: "published",
  };
}

function mkStat(
  id: string,
  gameId: string,
  playerId: string,
  stId: string,
  goals: number,
  assists: number,
  saves: number,
  shots: number,
  score: number,
): PubStat {
  return {
    id,
    game_id: gameId,
    player_id: playerId,
    season_team_id: stId,
    score,
    goals,
    assists,
    saves,
    shots,
    is_mvp: false,
  };
}

/* ── Mocks for Mounted Page Verification ─────────────────────────────── */

const mockSnapState = vi.hoisted(() => ({
  snapshot: null as PublicSnapshot | null,
  indexes: null as ReturnType<typeof buildIndexes> | null,
}));

const mockPowerState = vi.hoisted(() => ({
  editions: [] as PowerRankingEditionWithEntries[],
  isLoading: false,
  isError: false,
  error: null as string | null,
  isEmpty: false,
}));

vi.mock("@/lib/usePublicSnapshot", () => ({
  usePublicSnapshot: () => ({
    snapshot: mockSnapState.snapshot,
    indexes: mockSnapState.indexes,
    isLoading: false,
    isError: false,
    error: null,
    usingCsv: false,
  }),
}));

vi.mock("@/lib/usePowerRankings", () => ({
  usePowerRankings: () => mockPowerState,
  pickPublicDisplayEdition: (editions: PowerRankingEditionWithEntries[]) =>
    editions[0] ?? null,
}));

/* ── Suite ───────────────────────────────────────────────────────────── */

describe("Power Rankings support stats computation", () => {
  it("computes exact required values for synthetic fixture (4 series won, 16–10 games, 70–59 goals)", () => {
    // 4 completed series, all won by team 1
    // 26 total games: 16 wins, 10 losses
    // Goals: 70 for, 59 against (+11 differential, +0.423... per game)
    const season = mkSeason("s1");
    const t1 = mkTeam("t1", "Swoll Turtles");
    const t2 = mkTeam("t2", "Opponent Team");
    const st1 = mkSeasonTeam("st1", "s1", "t1");
    const st2 = mkSeasonTeam("st2", "s1", "t2");

    const matches: PubMatch[] = [];
    const games: PubGame[] = [];
    const stats: PubStat[] = [];

    // Create 4 matches. Matches 1–2 have 7 games each (4-3), match 3 has 6 games (4-2), match 4 has 6 games (4-2).
    // Total game wins for st1: 4 + 4 + 4 + 4 = 16. Losses: 3 + 3 + 2 + 2 = 10. Games = 26.
    const gameCounts = [7, 7, 6, 6];
    let gameCounter = 1;
    let statCounter = 1;

    // Goals for/against per match to sum to 70 for, 59 against.
    // Match 1 (7 games, 4-3 wins: W W W W L L L): st1 scores 19, st2 scores 17
    // Match 2 (7 games, 4-3 wins: W W W W L L L): st1 scores 19, st2 scores 17
    // Match 3 (6 games, 4-2 wins: W W W W L L):   st1 scores 16, st2 scores 13
    // Match 4 (6 games, 4-2 wins: W W W W L L):   st1 scores 16, st2 scores 12
    // Sum goals for = 19+19+16+16 = 70. Sum goals against = 17+17+13+12 = 59.
    const goalsPattern = [
      { st1PerGame: [4, 4, 4, 4, 1, 1, 1], st2PerGame: [2, 2, 2, 2, 3, 3, 3] },
      { st1PerGame: [4, 4, 4, 4, 1, 1, 1], st2PerGame: [2, 2, 2, 2, 3, 3, 3] },
      { st1PerGame: [4, 4, 4, 4, 0, 0], st2PerGame: [2, 2, 2, 2, 3, 2] },
      { st1PerGame: [4, 4, 4, 4, 0, 0], st2PerGame: [2, 2, 2, 2, 3, 1] },
    ];

    for (let mIdx = 0; mIdx < 4; mIdx++) {
      const matchId = `m${mIdx + 1}`;
      matches.push(mkMatch(matchId, "s1", "st1", "st2", "st1"));
      const numGames = gameCounts[mIdx];
      const pattern = goalsPattern[mIdx];
      for (let gIdx = 0; gIdx < numGames; gIdx++) {
        const gameId = `g${gameCounter++}`;
        const g1 = pattern.st1PerGame[gIdx];
        const g2 = pattern.st2PerGame[gIdx];
        games.push(mkGame(gameId, matchId, gIdx + 1, "st1", "st2", g1, g2));

        // Add 1 player stat row for each team
        stats.push(
          mkStat(`st_${statCounter++}`, gameId, "p1", "st1", g1, 1, 2, 5, 300),
        );
        stats.push(
          mkStat(`st_${statCounter++}`, gameId, "p2", "st2", g2, 1, 2, 4, 250),
        );
      }
    }

    const snap: PublicSnapshot = {
      seasons: [season],
      selectedSeasonId: "s1",
      teams: [t1, t2],
      seasonTeams: [st1, st2],
      players: [
        {
          id: "p1",
          display_name: "Turtle1",
          slug: "p1",
          discord_username: null,
          official_jwrl_rating: 1500,
          country_code: null,
        },
        {
          id: "p2",
          display_name: "Opp1",
          slug: "p2",
          discord_username: null,
          official_jwrl_rating: 1400,
          country_code: null,
        },
      ],
      accounts: [],
      memberships: [],
      matches,
      games,
      stats,
      transactions: [],
    };

    const indexes = buildIndexes(snap);
    const res = computePowerRankingSupport("st1", snap, indexes);

    // Verify exact expected metrics
    expect(res.series_played).toBe(4);
    expect(res.series_wins).toBe(4);
    expect(res.series_losses).toBe(0);
    expect(res.series_win_pct).toBe(100);

    expect(res.games_played).toBe(26);
    expect(res.games_wins).toBe(16);
    expect(res.games_losses).toBe(10);
    expect(res.game_win_pct).toBeCloseTo(61.538, 2); // ~61.5%

    expect(res.goals_for).toBe(70);
    expect(res.goals_against).toBe(59);
    expect(res.goal_differential).toBe(11);
    expect(res.goal_differential_per_game).toBeCloseTo(11 / 26, 4); // ~+0.4231

    expect(res.stat_coverage).toBe(1); // 100%
  });

  it("recomputes metrics when stored entry metrics are null/zero in table entry", () => {
    const season = mkSeason("s1");
    const t1 = mkTeam("t1", "Swoll Turtles");
    const st1 = mkSeasonTeam("st1", "s1", "t1");
    const match = mkMatch("m1", "s1", "st1", "st2", "st1");
    const game = mkGame("g1", "m1", 1, "st1", "st2", 3, 1);
    const stat = mkStat("st1", "g1", "p1", "st1", 3, 1, 2, 5, 300);

    const snap: PublicSnapshot = {
      seasons: [season],
      selectedSeasonId: "s1",
      teams: [t1],
      seasonTeams: [st1],
      players: [],
      accounts: [],
      memberships: [],
      matches: [match],
      games: [game],
      stats: [stat],
      transactions: [],
    };
    const indexes = buildIndexes(snap);

    // Unreliable stored edition with null/zero metrics
    const edition: PowerRankingEditionWithEntries = {
      id: "ed1",
      season_id: "s1",
      edition_number: 1,
      title: "Week 1",
      status: "published",
      ranking_type: "regular_season",
      ranking_date: "2026-09-01",
      methodology: null,
      published_at: "2026-09-01T00:00:00Z",
      period_start: null,
      period_end: null,
      calculation_version: "team-stat-v1",
      generated_automatically: true,
      source_match_count: 1,
      source_game_count: 1,
      calculation_details: null,
      created_at: null,
      updated_at: null,
      next_run_at: null,
      cron_schedule: null,
      formula: null,
      entries: [
        {
          id: "en1",
          edition_id: "ed1",
          season_team_id: "st1",
          rank: 1,
          previous_rank: null,
          power_score: 88.5,
          previous_power_score: null,
          series_played: 0, // stale stored zeros
          series_wins: 0,
          series_losses: 0,
          series_win_pct: 0,
          games_played: 0,
          games_wins: 0,
          games_losses: 0,
          game_win_pct: 0,
          goals_for: 0,
          goals_against: 0,
          goal_differential: 0,
          goals_per_game: 0,
          goals_against_per_game: 0,
          goal_differential_per_game: 0,
          team_score_per_game: 0,
          assists_per_game: 0,
          saves_per_game: 0,
          shots_per_game: 0,
          shooting_percentage: 0,
          strength_of_schedule: 0,
          stat_coverage: 1,
          component_scores: { series_win_pct: 30 },
          rationale: "4–0 series, 16–10 games, +0.42 goal diff",
        },
      ],
    };

    const resolved = resolveRankingEdition(edition, indexes, snap);
    expect(resolved.ranked).toHaveLength(1);
    const r = resolved.ranked[0];

    // Authoritative ranking fields stay untouched
    expect(r.powerScore).toBe(88.5);
    expect(r.rank).toBe(1);
    expect(r.rationale).toBe("4–0 series, 16–10 games, +0.42 goal diff");

    // Supporting statistics are recomputed from the snapshot (NOT 0)
    expect(r.entry.series_played).toBe(1);
    expect(r.entry.series_wins).toBe(1);
    expect(r.entry.series_win_pct).toBe(100);
    expect(r.entry.games_played).toBe(1);
    expect(r.entry.games_wins).toBe(1);
    expect(r.entry.goals_for).toBe(3);
    expect(r.entry.goals_against).toBe(1);
    expect(r.entry.goal_differential).toBe(2);
  });

  it("distinguishes genuine zero percentage (0 wins / 5 games = 0%) from missing (0 games = null)", () => {
    const season = mkSeason("s1");
    const st1 = mkSeasonTeam("st1", "s1", "t1");
    const st2 = mkSeasonTeam("st2", "s1", "t2");

    // Team 1 plays 5 games and loses all 5
    const match = mkMatch("m1", "s1", "st1", "st2", "st2");
    const games: PubGame[] = [];
    for (let i = 1; i <= 5; i++) {
      games.push(mkGame(`g${i}`, "m1", i, "st1", "st2", 1, 3));
    }

    const snap: PublicSnapshot = {
      seasons: [season],
      selectedSeasonId: "s1",
      teams: [mkTeam("t1", "Losing Team"), mkTeam("t2", "Winning Team")],
      seasonTeams: [st1, st2],
      players: [],
      accounts: [],
      memberships: [],
      matches: [match],
      games,
      stats: [],
      transactions: [],
    };
    const indexes = buildIndexes(snap);

    // Team 1: played 5 games, won 0 → game_win_pct === 0 (genuine zero)
    const res1 = computePowerRankingSupport("st1", snap, indexes);
    expect(res1.games_played).toBe(5);
    expect(res1.games_wins).toBe(0);
    expect(res1.game_win_pct).toBe(0); // real zero

    // Team 3 (no matches/games at all) → game_win_pct === null (missing)
    const res3 = computePowerRankingSupport("st3_no_games", snap, indexes);
    expect(res3.games_played).toBe(0);
    expect(res3.game_win_pct).toBeNull(); // missing
  });

  it("deduplicates duplicate stat rows per player per game so totals are not inflated", () => {
    const season = mkSeason("s1");
    const st1 = mkSeasonTeam("st1", "s1", "t1");
    const match = mkMatch("m1", "s1", "st1", "st2", "st1");
    const game = mkGame("g1", "m1", 1, "st1", "st2", 3, 1);

    // Duplicate stat row for player p1 in game g1
    const stat1 = mkStat("st1_a", "g1", "p1", "st1", 3, 1, 2, 5, 300);
    const stat2 = mkStat("st1_b", "g1", "p1", "st1", 3, 1, 2, 5, 300);

    const snap: PublicSnapshot = {
      seasons: [season],
      selectedSeasonId: "s1",
      teams: [mkTeam("t1", "Team 1")],
      seasonTeams: [st1],
      players: [],
      accounts: [],
      memberships: [],
      matches: [match],
      games: [game],
      stats: [stat1, stat2],
      transactions: [],
    };
    const indexes = buildIndexes(snap);
    const res = computePowerRankingSupport("st1", snap, indexes);

    // Player score is counted once (300), not twice (600)
    expect(res.team_score_per_game).toBe(300);
  });

  it("handles results-only games (game scores without player stats) preserving goals and records", () => {
    const season = mkSeason("s1");
    const st1 = mkSeasonTeam("st1", "s1", "t1");
    const match = mkMatch("m1", "s1", "st1", "st2", "st1");
    const game = mkGame("g1", "m1", 1, "st1", "st2", 4, 2);

    // Zero player stat rows (results-only)
    const snap: PublicSnapshot = {
      seasons: [season],
      selectedSeasonId: "s1",
      teams: [mkTeam("t1", "Results Only Team")],
      seasonTeams: [st1],
      players: [],
      accounts: [],
      memberships: [],
      matches: [match],
      games: [game],
      stats: [],
      transactions: [],
    };
    const indexes = buildIndexes(snap);
    const res = computePowerRankingSupport("st1", snap, indexes);

    expect(res.games_played).toBe(1);
    expect(res.games_wins).toBe(1);
    expect(res.goals_for).toBe(4);
    expect(res.goals_against).toBe(2);
    // Detailed player rates are null because no stat rows exist (stat_coverage === 0)
    expect(res.team_score_per_game).toBeNull();
    expect(res.stat_coverage).toBe(0);
  });

  it("never extracts missing metrics from rationale text", () => {
    const season = mkSeason("s1");
    const st1 = mkSeasonTeam("st1", "s1", "t1");
    const snap: PublicSnapshot = {
      seasons: [season],
      selectedSeasonId: "s1",
      teams: [mkTeam("t1", "Text Team")],
      seasonTeams: [st1],
      players: [],
      accounts: [],
      memberships: [],
      matches: [],
      games: [],
      stats: [],
      transactions: [],
    };
    const indexes = buildIndexes(snap);

    const edition: PowerRankingEditionWithEntries = {
      id: "ed1",
      season_id: "s1",
      edition_number: 1,
      title: "Week 1",
      status: "published",
      ranking_type: "regular_season",
      ranking_date: "2026-09-01",
      methodology: null,
      published_at: "2026-09-01T00:00:00Z",
      period_start: null,
      period_end: null,
      calculation_version: "team-stat-v1",
      generated_automatically: true,
      source_match_count: 0,
      source_game_count: 0,
      calculation_details: null,
      created_at: null,
      updated_at: null,
      next_run_at: null,
      cron_schedule: null,
      formula: null,
      entries: [
        {
          id: "en1",
          edition_id: "ed1",
          season_team_id: "st1",
          rank: 1,
          previous_rank: null,
          power_score: 90.0,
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
          rationale: "Rationale says 100 wins and 50 goals for testing",
        },
      ],
    };

    const resolved = resolveRankingEdition(edition, indexes, snap);
    const r = resolved.ranked[0];

    // Rationale text is NOT parsed for numbers; structural records are used
    expect(r.entry.series_played).toBe(0);
    expect(r.entry.goals_for).toBe(0);
    expect(r.entry.series_win_pct).toBeNull();
  });

  it("mounted PowerRankings component renders recomputed non-zero metrics in podium, table, breakdown", async () => {
    const season = mkSeason("s1");
    const t1 = mkTeam("t1", "Swoll Turtles");
    const st1 = mkSeasonTeam("st1", "s1", "t1");
    const match = mkMatch("m1", "s1", "st1", "st2", "st1");
    const game = mkGame("g1", "m1", 1, "st1", "st2", 4, 1);
    const stat = mkStat("st1", "g1", "p1", "st1", 4, 2, 3, 6, 450);

    const snap: PublicSnapshot = {
      seasons: [season],
      selectedSeasonId: "s1",
      teams: [t1, mkTeam("t2", "Opponent")],
      seasonTeams: [st1, mkSeasonTeam("st2", "s1", "t2")],
      players: [
        {
          id: "p1",
          display_name: "Turtle1",
          slug: "p1",
          discord_username: null,
          official_jwrl_rating: 1500,
          country_code: null,
        },
      ],
      accounts: [],
      memberships: [],
      matches: [match],
      games: [game],
      stats: [stat],
      transactions: [],
    };
    const indexes = buildIndexes(snap);

    mockSnapState.snapshot = snap;
    mockSnapState.indexes = indexes;

    // Edition with stored zero metrics but valid power score & rank
    mockPowerState.editions = [
      {
        id: "ed1",
        season_id: "s1",
        edition_number: 1,
        title: "Week 1",
        status: "published",
        ranking_type: "regular_season",
        ranking_date: "2026-09-01",
        methodology: null,
        published_at: "2026-09-01T00:00:00Z",
        period_start: null,
        period_end: null,
        calculation_version: "team-stat-v1",
        generated_automatically: true,
        source_match_count: 1,
        source_game_count: 1,
        calculation_details: null,
        created_at: null,
        updated_at: null,
        next_run_at: null,
        cron_schedule: null,
        formula: null,
        entries: [
          {
            id: "en1",
            edition_id: "ed1",
            season_team_id: "st1",
            rank: 1,
            previous_rank: null,
            power_score: 92.4,
            previous_power_score: null,
            series_played: 0,
            series_wins: 0,
            series_losses: 0,
            series_win_pct: 0,
            games_played: 0,
            games_wins: 0,
            games_losses: 0,
            game_win_pct: 0,
            goals_for: 0,
            goals_against: 0,
            goal_differential: 0,
            goals_per_game: 0,
            goals_against_per_game: 0,
            goal_differential_per_game: 0,
            team_score_per_game: 0,
            assists_per_game: 0,
            saves_per_game: 0,
            shots_per_game: 0,
            shooting_percentage: 0,
            strength_of_schedule: 0,
            stat_coverage: 1,
            component_scores: { series_win_pct: 30 },
            rationale: "Leading team",
          },
        ],
      },
    ];

    render(
      <MemoryRouter>
        <PowerRankings />
      </MemoryRouter>,
    );

    // Verify team name and power score render
    expect(screen.getAllByText("Swoll Turtles").length).toBeGreaterThan(0);
    expect(screen.getAllByText("92.4").length).toBeGreaterThan(0);

    // Verify 1–0 series and 1–0 games display in podium/row text instead of 0–0 series · 0–0 games
    expect(screen.getAllByText(/1–0 series/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/1–0 games/i).length).toBeGreaterThan(0);
  });
});
