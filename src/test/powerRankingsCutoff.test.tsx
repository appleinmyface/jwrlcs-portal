/**
 * Published-snapshot cutoff scope regressions for Power Rankings.
 *
 * Verifies that a historical publication's supporting statistics describe the
 * SAME scope its stored Power Score was calculated over — later matches must
 * NOT alter an earlier publication's records or explanation. Also verifies:
 *  - the cutoff priority (period_end → ranking_date → none),
 *  - the missing-data policy for matches with an unknown completion time,
 *  - the live/current view uses all completed results (explicit isLiveView),
 *  - a published edition WITHOUT a trustworthy cutoff marks its supporting
 *    statistics as unavailable (never silently using current totals), and a
 *    later match does not populate that historical edition with current stats.
 *  - the mounted page displays the unavailable state correctly.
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
  storedSeriesWins?: number;
  storedGoalsFor?: number;
  rationale?: string;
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
        series_wins: opts.storedSeriesWins ?? 0,
        series_losses: 0,
        series_win_pct: 0,
        games_played: 0,
        games_wins: 0,
        games_losses: 0,
        game_win_pct: 0,
        goals_for: opts.storedGoalsFor ?? 0,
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
        rationale: opts.rationale ?? "Early snapshot",
      },
    ],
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

  it("a live/current view (isLiveView) uses all completed matches", () => {
    const { snap, indexes } = buildCutoffSnapshot();

    // Live/current view: no cutoff → both matches count.
    const res = computePowerRankingSupport("st1", snap, indexes);
    expect(res.series_played).toBe(2);
    expect(res.games_played).toBe(2);
    expect(res.goals_for).toBe(8); // 3 + 5
    expect(res.team_score_per_game).toBe(400); // (300 + 500) / 2
  });

  it("resolveRankingEdition scopes a historical edition by period_end then ranking_date", () => {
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
    expect(resolved.supportScope).toBe("historical");
    expect(resolved.supportUnavailable).toBe(false);
    expect(resolved.cutoffIso).toBe("2026-09-10");
    expect(r.entry.series_played).toBe(1);
    expect(r.entry.goals_for).toBe(3);
    expect(r.powerScore).toBe(80); // stored score preserved
    expect(r.supportUnavailable).toBe(false);

    // ranking_date only (no period_end) → cutoff = ranking_date.
    const resolved2 = resolveRankingEdition(
      mkEdition({ periodEnd: null, rankingDate: "2026-09-10" }),
      indexes,
      snap,
    );
    expect(resolved2.supportScope).toBe("historical");
    expect(resolved2.ranked[0].entry.series_played).toBe(1);
    expect(resolved2.ranked[0].entry.goals_for).toBe(3);

    // Live/current view (isLiveView=true) → no cutoff, all matches count.
    const resolved3 = resolveRankingEdition(
      mkEdition({ periodEnd: null, rankingDate: null }),
      indexes,
      snap,
      true, // explicitly live/current
    );
    expect(resolved3.supportScope).toBe("live");
    expect(resolved3.supportUnavailable).toBe(false);
    expect(resolved3.cutoffIso).toBeNull();
    expect(resolved3.ranked[0].entry.series_played).toBe(2);
    expect(resolved3.ranked[0].entry.goals_for).toBe(8);
  });

  it("a published edition WITHOUT a trustworthy cutoff marks supporting stats unavailable (never current totals)", () => {
    const { snap, indexes } = buildCutoffSnapshot();

    // A published/historical edition with NO period_end and NO ranking_date.
    // Its cutoff cannot be established, so supporting stats must NOT be
    // recomputed from current totals (which would include the later match).
    const edition = mkEdition({
      periodEnd: null,
      rankingDate: null,
      powerScore: 77.7,
      storedSeriesWins: 1,
      storedGoalsFor: 3,
      rationale: "Historical publication with missing cutoff metadata",
    });
    const resolved = resolveRankingEdition(edition, indexes, snap);

    expect(resolved.supportScope).toBe("unavailable");
    expect(resolved.supportUnavailable).toBe(true);
    expect(resolved.cutoffIso).toBeNull();

    const r = resolved.ranked[0];
    // Stored authoritative ranking values are preserved.
    expect(r.powerScore).toBe(77.7);
    expect(r.rank).toBe(1);
    expect(r.rationale).toBe(
      "Historical publication with missing cutoff metadata",
    );
    // Supporting stats are NOT recomputed from current totals — the stored
    // (unreliable) values remain on the entry, but supportUnavailable=true so
    // the page renders them as an explicit unavailable state. Critically, the
    // later match (goals_for would be 8 if current totals were used) does NOT
    // populate this historical edition.
    expect(r.supportUnavailable).toBe(true);
    expect(r.entry.series_wins).toBe(1); // stored value, not recomputed
    expect(r.entry.goals_for).toBe(3); // stored value, not 8 (current totals)
  });

  it("adding a later match does not silently populate a missing-cutoff historical edition with current stats", () => {
    // Build a snapshot with ONLY the early match first, then add the later
    // match and confirm the missing-cutoff historical edition is unaffected.
    const season = mkSeason("s1");
    const st1 = mkSeasonTeam("st1", "s1", "t1");
    const st2 = mkSeasonTeam("st2", "s1", "t2");
    const earlyMatch: PubMatch = {
      ...mkMatch("m-early", "s1", "st1", "st2", "st1"),
      completed_at: "2026-09-01T01:00:00Z",
    };
    const earlyGame = {
      ...mkGame("g-early", "m-early", 1, "st1", "st2", 3, 1),
      played_at: "2026-09-01T00:30:00Z",
    };
    const earlyStat = mkStat(
      "st-early",
      "g-early",
      "p1",
      "st1",
      3,
      1,
      2,
      5,
      300,
    );

    const baseSnap: PublicSnapshot = {
      seasons: [season],
      selectedSeasonId: "s1",
      teams: [mkTeam("t1", "Early Team"), mkTeam("t2", "Opponent")],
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
      matches: [earlyMatch],
      games: [earlyGame],
      stats: [earlyStat],
      transactions: [],
    };

    const edition = mkEdition({
      periodEnd: null,
      rankingDate: null,
      powerScore: 77.7,
      storedSeriesWins: 1,
      storedGoalsFor: 3,
    });

    // Before the later match: unavailable, stored values preserved.
    const before = resolveRankingEdition(
      edition,
      buildIndexes(baseSnap),
      baseSnap,
    );
    expect(before.supportUnavailable).toBe(true);
    expect(before.ranked[0].entry.goals_for).toBe(3);

    // Add a later match (completed 2026-09-22) to the snapshot.
    const laterMatch: PubMatch = {
      ...mkMatch("m-later", "s1", "st1", "st2", "st1"),
      completed_at: "2026-09-22T01:00:00Z",
    };
    const laterGame = {
      ...mkGame("g-later", "m-later", 1, "st1", "st2", 5, 0),
      played_at: "2026-09-22T00:30:00Z",
    };
    const laterStat = mkStat(
      "st-later",
      "g-later",
      "p1",
      "st1",
      5,
      2,
      1,
      6,
      500,
    );
    const afterSnap: PublicSnapshot = {
      ...baseSnap,
      matches: [earlyMatch, laterMatch],
      games: [earlyGame, laterGame],
      stats: [earlyStat, laterStat],
    };

    const after = resolveRankingEdition(
      edition,
      buildIndexes(afterSnap),
      afterSnap,
    );
    // The later match did NOT silently populate the historical edition with
    // current totals. It remains unavailable with stored values preserved.
    expect(after.supportUnavailable).toBe(true);
    expect(after.ranked[0].entry.goals_for).toBe(3); // not 8
    expect(after.ranked[0].entry.series_wins).toBe(1); // not 2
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

  it("mounted page displays the unavailable state for a missing-cutoff historical edition", () => {
    const { snap, indexes } = buildCutoffSnapshot();
    mockSnapState.snapshot = snap;
    mockSnapState.indexes = indexes;

    // A published edition with no period_end and no ranking_date. The page
    // never asserts a live view, so this edition is treated as a published
    // snapshot with a missing cutoff → supporting stats unavailable.
    mockPowerState.editions = [
      mkEdition({
        periodEnd: null,
        rankingDate: null,
        powerScore: 77.7,
        storedSeriesWins: 1,
        storedGoalsFor: 3,
        rationale: "Missing cutoff historical edition",
      }),
    ];

    render(
      <MemoryRouter>
        <PowerRankings />
      </MemoryRouter>,
    );

    // The explicit unavailable banner is shown (may also appear in the scope
    // label, so accept multiple matches).
    expect(
      screen.getAllByText(
        "Historical supporting statistics are unavailable for this edition",
      ).length,
    ).toBeGreaterThan(0);

    // The stored Power Score is still shown (authoritative).
    expect(screen.getAllByText("77.7").length).toBeGreaterThan(0);

    // The scope label discloses the unavailable scope (not omitted).
    expect(
      screen.getAllByText(
        /Historical supporting statistics are unavailable for this edition/,
      ).length,
    ).toBeGreaterThanOrEqual(1);
  });
});
