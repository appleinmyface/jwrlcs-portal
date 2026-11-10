/**
 * Published-snapshot cutoff regressions for Power Rankings.
 *
 * Verifies that a historical publication's supporting statistics describe the
 * SAME scope its stored Power Score was calculated over — later matches must
 * NOT alter an earlier publication's records or explanation. Also verifies
 * the cutoff priority (period_end → ranking_date → none) and the missing-data
 * policy for matches with an unknown completion time.
 */
import { describe, it, expect } from "vitest";
import { computePowerRankingSupport } from "@/lib/league/powerRankingSupport";
import { resolveRankingEdition } from "@/lib/league/powerRankingSelectors";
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

/* ── Fixture Helpers (mirror powerRankingsSupport.test.tsx) ──────────── */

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
    played_at: "2026-09-01T00:30:00Z",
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

/* ── Shared fixture: an early match + a later match ──────────────────── */

function buildCutoffSnapshot(): {
  snap: PublicSnapshot;
  indexes: ReturnType<typeof buildIndexes>;
} {
  const season = mkSeason("s1");
  const t1 = mkTeam("t1", "Early Team");
  const t2 = mkTeam("t2", "Opponent");
  const st1 = mkSeasonTeam("st1", "s1", "t1");
  const st2 = mkSeasonTeam("st2", "s1", "t2");

  const earlyMatch: PubMatch = {
    ...mkMatch("m-early", "s1", "st1", "st2", "st1"),
    completed_at: "2026-09-01T01:00:00Z",
  };
  const laterMatch: PubMatch = {
    ...mkMatch("m-later", "s1", "st1", "st2", "st1"),
    completed_at: "2026-09-22T01:00:00Z",
  };

  const earlyGame = {
    ...mkGame("g-early", "m-early", 1, "st1", "st2", 3, 1),
    played_at: "2026-09-01T00:30:00Z",
  };
  const laterGame = {
    ...mkGame("g-later", "m-later", 1, "st1", "st2", 5, 0),
    played_at: "2026-09-22T00:30:00Z",
  };

  const earlyStat = mkStat("st-early", "g-early", "p1", "st1", 3, 1, 2, 5, 300);
  const laterStat = mkStat("st-later", "g-later", "p1", "st1", 5, 2, 1, 6, 500);

  const snap: PublicSnapshot = {
    seasons: [season],
    selectedSeasonId: "s1",
    teams: [t1, t2],
    seasonTeams: [st1, st2],
    players: [
      {
        id: "p1",
        display_name: "P1",
        slug: "p1",
        discord_username: null,
        official_jwrl_rating: 1500,
        country_code: null,
      },
    ],
    accounts: [],
    memberships: [],
    matches: [earlyMatch, laterMatch],
    games: [earlyGame, laterGame],
    stats: [earlyStat, laterStat],
    transactions: [],
  };
  return { snap, indexes: buildIndexes(snap) };
}

function mkEdition(opts: {
  periodEnd?: string | null;
  rankingDate?: string | null;
  powerScore?: number;
}): PowerRankingEditionWithEntries {
  return {
    id: "ed1",
    season_id: "s1",
    edition_number: 1,
    title: "Week 1",
    status: "published",
    ranking_type: "regular_season",
    ranking_date: opts.rankingDate ?? null,
    methodology: null,
    published_at: "2026-09-10T00:00:00Z",
    period_end: opts.periodEnd ?? null,
    period_start: null,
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
        power_score: opts.powerScore ?? 80.0,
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
        component_scores: null,
        rationale: "Early snapshot",
      },
    ],
  };
}

/* ── Suite ──────────────────────────────────────────────────────────── */

describe("Power Rankings published-snapshot cutoff scope", () => {
  it("a later match does not alter an earlier published ranking's supporting stats", () => {
    const { snap, indexes } = buildCutoffSnapshot();

    // Historical edition published 2026-09-10 — only the early match (completed
    // 2026-09-01) is in scope. The later match (2026-09-22) must NOT count.
    const cutoff = "2026-09-10";
    const res = computePowerRankingSupport("st1", snap, indexes, cutoff);

    expect(res.series_played).toBe(1); // only early match
    expect(res.series_wins).toBe(1);
    expect(res.games_played).toBe(1); // only early game
    expect(res.goals_for).toBe(3); // early game only, not 3+5=8
    expect(res.goals_against).toBe(1);
    expect(res.goal_differential).toBe(2);
    expect(res.team_score_per_game).toBe(300); // early stat only, not 300+500
  });

  it("without a cutoff (latest edition), all completed matches are in scope", () => {
    const { snap, indexes } = buildCutoffSnapshot();

    // Latest/current edition: no cutoff → both matches count.
    const res = computePowerRankingSupport("st1", snap, indexes);
    expect(res.series_played).toBe(2);
    expect(res.games_played).toBe(2);
    expect(res.goals_for).toBe(8); // 3 + 5
    expect(res.team_score_per_game).toBe(400); // (300 + 500) / 2
  });

  it("resolveRankingEdition derives the cutoff from period_end then ranking_date", () => {
    const { snap, indexes } = buildCutoffSnapshot();

    // period_end (2026-09-10) takes priority over ranking_date (2026-09-15).
    const resolved = resolveRankingEdition(
      mkEdition({
        periodEnd: "2026-09-10",
        rankingDate: "2026-09-15",
        powerScore: 80,
      }),
      indexes,
      snap,
    );
    const r = resolved.ranked[0];
    expect(r.entry.series_played).toBe(1);
    expect(r.entry.goals_for).toBe(3);
    expect(r.powerScore).toBe(80); // stored score preserved

    // ranking_date only (no period_end) → cutoff = ranking_date.
    const resolved2 = resolveRankingEdition(
      mkEdition({ periodEnd: null, rankingDate: "2026-09-10" }),
      indexes,
      snap,
    );
    expect(resolved2.ranked[0].entry.series_played).toBe(1);
    expect(resolved2.ranked[0].entry.goals_for).toBe(3);

    // Neither period_end nor ranking_date → no cutoff (latest).
    const resolved3 = resolveRankingEdition(
      mkEdition({ periodEnd: null, rankingDate: null }),
      indexes,
      snap,
    );
    expect(resolved3.ranked[0].entry.series_played).toBe(2);
    expect(resolved3.ranked[0].entry.goals_for).toBe(8);
  });

  it("a match with a null completed_at is excluded under a cutoff (missing-data policy)", () => {
    const season = mkSeason("s1");
    const st1 = mkSeasonTeam("st1", "s1", "t1");
    const st2 = mkSeasonTeam("st2", "s1", "t2");
    const unknownMatch: PubMatch = {
      ...mkMatch("m-unknown", "s1", "st1", "st2", "st1"),
      completed_at: null, // unknown completion time
    };
    const game = {
      ...mkGame("g-unknown", "m-unknown", 1, "st1", "st2", 3, 1),
      played_at: null,
    };
    const snap: PublicSnapshot = {
      seasons: [season],
      selectedSeasonId: "s1",
      teams: [mkTeam("t1", "T1"), mkTeam("t2", "T2")],
      seasonTeams: [st1, st2],
      players: [],
      accounts: [],
      memberships: [],
      matches: [unknownMatch],
      games: [game],
      stats: [],
      transactions: [],
    };
    const indexes = buildIndexes(snap);

    // Under a cutoff, the unknown-time match is excluded (missing-data policy).
    const resCut = computePowerRankingSupport(
      "st1",
      snap,
      indexes,
      "2026-09-10",
    );
    expect(resCut.series_played).toBe(0);
    expect(resCut.games_played).toBe(0);

    // Without a cutoff, the completed match still counts (status=completed).
    const resNoCut = computePowerRankingSupport("st1", snap, indexes);
    expect(resNoCut.series_played).toBe(1);
    expect(resNoCut.games_played).toBe(1);
  });
});
