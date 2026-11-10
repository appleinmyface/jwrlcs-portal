/**
 * Focused regression tests for the featured-leaderboard eligibility gate.
 *
 * Covers the requested behaviors:
 *  - A two-game statistical outlier is excluded from featured rankings.
 *  - Nine games fails eligibility; exactly 10 qualifies.
 *  - A substitute with 10 games can qualify (same rule as starters).
 *  - Duplicate stat rows and spectator records do not increase the count.
 *  - Filtering occurs before the top-five limit and correctly backfills.
 *  - Fewer than five eligible and zero eligible render correctly.
 *  - Per Game and Totals modes enforce the participation gate.
 *  - Season/phase/week changes recalculate eligibility (through-week scope;
 *    later weeks never qualify a player retrospectively for an earlier week).
 *  - Partial demolition metric coverage uses honest measured-game samples.
 *  - Excluded players remain visible in the full statistics table.
 *  - Substitute award eligibility (two-game minimum) is unchanged.
 *
 * No real league results. Pure fixtures built from the snapshot types.
 */
import { describe, it, expect } from "vitest";
import {
  buildIndexes,
  type PublicSnapshot,
  type PubMatch,
  type PubGame,
  type PubStat,
  type PubPlayer,
  type PubTeam,
  type PubSeasonTeam,
  type PubMembership,
} from "@/lib/supabase/publicSnapshotTypes";
import {
  MIN_FEATURED_GAMES,
  buildFeaturedEligibility,
  countPlayerSeasonGames,
  isPlayerFeaturedEligible,
  featuredMetricNote,
} from "@/lib/league/statsEligibility";
import { rankFeaturedPlayers } from "@/lib/league/featuredLeaderboardFilter";
import { computePlayerLeaderboard } from "@/lib/league/publicStats";
import { scopeSnapshotByWeek } from "@/lib/league/weekScope";
import { SUBSTITUTE_MIN_GAMES } from "@/lib/league/awardRaceConfig";

/* ── fixture builders ─────────────────────────────────────────────────── */

function mkPlayer(id: string): PubPlayer {
  return {
    id,
    display_name: id,
    slug: id.toLowerCase(),
    discord_username: null,
    official_jwrl_rating: 1500,
    country_code: null,
  };
}
function mkTeam(id: string): PubTeam {
  return {
    id,
    name: id,
    slug: id.toLowerCase(),
    abbreviation: id.slice(0, 3),
    logo_url: null,
    primary_color: "#365B9C",
    secondary_color: null,
  };
}
function mkSeasonTeam(teamId: string): PubSeasonTeam {
  return {
    id: `st-${teamId}`,
    season_id: "s1",
    team_id: teamId,
    group_code: "A",
    group_seed: 1,
    playoff_seed: null,
  };
}
function mkMatch(
  id: string,
  round: number,
  phase = "regular",
  status = "completed",
): PubMatch {
  return {
    id,
    season_id: "s1",
    match_code: id,
    phase,
    group_code: "A",
    round_number: round,
    round_name: null,
    bracket_side: null,
    bracket_position: null,
    home_season_team_id: "st-A",
    away_season_team_id: "st-B",
    home_source_match_id: null,
    away_source_match_id: null,
    home_source_outcome: null,
    away_source_outcome: null,
    is_bracket_reset: false,
    best_of: 5,
    scheduled_at: null,
    status,
    home_series_wins: null,
    away_series_wins: null,
    winner_season_team_id: "st-A",
    completed_at: null,
    publication_state: "published",
    notes: null,
  };
}
function mkGame(id: string, matchId: string, status = "completed"): PubGame {
  return {
    id,
    match_id: matchId,
    game_number: Number(id.replace("g", "")) || 1,
    blue_season_team_id: "st-A",
    orange_season_team_id: "st-B",
    blue_score: 2,
    orange_score: 1,
    winner_season_team_id: "st-A",
    status,
    played_at: "2026-01-01",
    duration_seconds: 300,
    overtime_seconds: null,
    publication_state: "published",
    result_source: "manual",
  };
}
function mkStat(
  gameId: string,
  playerId: string,
  teamSt: string,
  goals: number,
  assists: number,
  saves: number,
  shots: number,
  score = 100,
  over: Partial<PubStat> = {},
): PubStat {
  return {
    id: `${gameId}-${playerId}`,
    game_id: gameId,
    player_id: playerId,
    season_team_id: teamSt,
    score,
    goals,
    assists,
    saves,
    shots,
    is_mvp: goals > 0,
    ...over,
  };
}
function mkMembership(
  playerId: string,
  st: string,
  role = "starter",
): PubMembership {
  return {
    id: `mem-${playerId}-${st}`,
    season_id: "s1",
    season_team_id: st,
    player_id: playerId,
    membership_role: role,
    membership_status: "active",
    is_captain: false,
    joined_at: null,
    ended_at: null,
  };
}

interface FixtureOpts {
  /** games p1 plays (regular season, week 1). */
  p1Games: number;
  /** games p2 plays (regular season, week 1). */
  p2Games: number;
  /** games p3 plays (regular season, week 1). */
  p3Games: number;
  /** p3's role (starter or substitute). */
  p3Role?: "starter" | "substitute";
  /** extra week-2 games for p1 (later-week scope test). */
  p1Week2Games?: number;
}

function buildFixture(opts: FixtureOpts): {
  snapshot: PublicSnapshot;
  indexes: ReturnType<typeof buildIndexes>;
} {
  const players = [mkPlayer("p1"), mkPlayer("p2"), mkPlayer("p3")];
  const teams = [mkTeam("A"), mkTeam("B")];
  const seasonTeams = [mkSeasonTeam("A"), mkSeasonTeam("B")];
  const memberships = [
    mkMembership("p1", "st-A", "starter"),
    mkMembership("p2", "st-A", "starter"),
    mkMembership("p3", "st-A", opts.p3Role ?? "starter"),
  ];
  const matches: PubMatch[] = [mkMatch("m1", 1)];
  const games: PubGame[] = [];
  const stats: PubStat[] = [];
  // p1 is the high-output outlier candidate; p2/p3 are balanced.
  let gi = 1;
  for (let i = 0; i < opts.p1Games; i++) {
    const gid = `g${gi++}`;
    games.push(mkGame(gid, "m1"));
    stats.push(mkStat(gid, "p1", "st-A", 5, 5, 0, 10, 1000));
  }
  for (let i = 0; i < opts.p2Games; i++) {
    const gid = `g${gi++}`;
    games.push(mkGame(gid, "m1"));
    stats.push(mkStat(gid, "p2", "st-A", 1, 1, 1, 3, 200));
  }
  for (let i = 0; i < opts.p3Games; i++) {
    const gid = `g${gi++}`;
    games.push(mkGame(gid, "m1"));
    stats.push(mkStat(gid, "p3", "st-A", 1, 1, 1, 3, 200));
  }
  // Optional week-2 games for p1 (later-week scope test).
  if (opts.p1Week2Games) {
    matches.push(mkMatch("m2", 2));
    for (let i = 0; i < opts.p1Week2Games; i++) {
      const gid = `g${gi++}`;
      games.push(mkGame(gid, "m2"));
      stats.push(mkStat(gid, "p1", "st-A", 5, 5, 0, 10, 1000));
    }
  }
  const snapshot: PublicSnapshot = {
    seasons: [
      { id: "s1", name: "Season 1", season_number: 1, status: "active" },
    ],
    selectedSeasonId: "s1",
    teams,
    seasonTeams,
    players,
    accounts: [],
    memberships,
    matches,
    games,
    stats,
    transactions: [],
  };
  return { snapshot, indexes: buildIndexes(snapshot) };
}

/* ── tests ────────────────────────────────────────────────────────────── */

describe("featured-leaderboard eligibility", () => {
  it("excludes a two-game statistical outlier", () => {
    const { snapshot, indexes } = buildFixture({
      p1Games: 2,
      p2Games: 10,
      p3Games: 10,
    });
    const elig = buildFeaturedEligibility(snapshot, indexes, "all");
    expect(elig.get("p1")?.seasonGames).toBe(2);
    expect(elig.get("p2")?.seasonGames).toBe(10);
    // p1 has huge per-game output but only 2 games → ineligible.
    expect(
      isPlayerFeaturedEligible({ playerId: "p1" }, elig, "avgGoals", true),
    ).toBe(false);
    expect(
      isPlayerFeaturedEligible({ playerId: "p2" }, elig, "avgGoals", true),
    ).toBe(true);
  });

  it("nine games fails eligibility; exactly 10 qualifies", () => {
    const nine = buildFixture({ p1Games: 9, p2Games: 10, p3Games: 10 });
    const elig9 = buildFeaturedEligibility(nine.snapshot, nine.indexes, "all");
    expect(elig9.get("p1")?.seasonGames).toBe(9);
    expect(
      isPlayerFeaturedEligible({ playerId: "p1" }, elig9, "goals", false),
    ).toBe(false);
    expect(
      isPlayerFeaturedEligible({ playerId: "p2" }, elig9, "goals", false),
    ).toBe(true);

    const ten = buildFixture({ p1Games: 10, p2Games: 10, p3Games: 10 });
    const elig10 = buildFeaturedEligibility(ten.snapshot, ten.indexes, "all");
    expect(elig10.get("p1")?.seasonGames).toBe(10);
    expect(
      isPlayerFeaturedEligible({ playerId: "p1" }, elig10, "goals", false),
    ).toBe(true);
  });

  it("a substitute with 10 games can qualify (same rule as starters)", () => {
    const { snapshot, indexes } = buildFixture({
      p1Games: 10,
      p2Games: 10,
      p3Games: 10,
      p3Role: "substitute",
    });
    const elig = buildFeaturedEligibility(snapshot, indexes, "all");
    expect(elig.get("p3")?.seasonGames).toBe(10);
    expect(
      isPlayerFeaturedEligible({ playerId: "p3" }, elig, "avgGoals", true),
    ).toBe(true);
  });

  it("duplicate stat rows and spectator records do not increase the count", () => {
    const { snapshot, indexes } = buildFixture({
      p1Games: 10,
      p2Games: 10,
      p3Games: 10,
    });
    // Add a duplicate stat row for p1 in game g1 (same game id).
    const dupStat = mkStat("g1", "p1", "st-A", 5, 5, 0, 10, 1000, {
      id: "g1-p1-dup",
    });
    // Add a spectator: a player with a membership but no stat rows.
    const spectator = mkPlayer("p4");
    snapshot.players.push(spectator);
    snapshot.memberships.push(mkMembership("p4", "st-A", "starter"));
    snapshot.stats.push(dupStat);
    const indexes2 = buildIndexes(snapshot);
    const elig = buildFeaturedEligibility(snapshot, indexes2, "all");
    // Duplicate row does not inflate p1's count (still 10).
    expect(elig.get("p1")?.seasonGames).toBe(10);
    // Spectator has zero appearances.
    expect(elig.get("p4")?.seasonGames).toBe(0);
  });

  it("filters before the top-five limit and backfills positions", () => {
    // p1 is a 2-game outlier with the highest per-game output. p2/p3/p4/p5
    // each have 10 games. The outlier must NOT consume slot #1; the next
    // eligible player backfills.
    const snap = buildFixture({ p1Games: 2, p2Games: 10, p3Games: 10 });
    // Add two more 10-game players.
    snap.snapshot.players.push(mkPlayer("p4"), mkPlayer("p5"));
    snap.snapshot.memberships.push(
      mkMembership("p4", "st-A", "starter"),
      mkMembership("p5", "st-A", "starter"),
    );
    let gi = 100;
    for (const pid of ["p4", "p5"]) {
      for (let i = 0; i < 10; i++) {
        const gid = `g${gi++}`;
        snap.snapshot.matches.push(mkMatch(`m-${gid}`, 1));
        snap.snapshot.games.push(mkGame(gid, `m-${gid}`));
        snap.snapshot.stats.push(mkStat(gid, pid, "st-A", 1, 1, 1, 3, 200));
      }
    }
    const indexes = buildIndexes(snap.snapshot);
    const elig = buildFeaturedEligibility(snap.snapshot, indexes, "all");
    const leaders = computePlayerLeaderboard(snap.snapshot, indexes);
    const top = rankFeaturedPlayers(leaders, elig, "avgGoals", true, false, 5);
    // p1 (outlier) is excluded; the four 10-game players fill the slots.
    expect(top.map((r) => r.playerId)).not.toContain("p1");
    expect(top).toHaveLength(4);
    // p2/p3/p4/p5 all present (p2/p3 from fixture, p4/p5 added).
    expect(top.map((r) => r.playerId).sort()).toEqual(
      ["p2", "p3", "p4", "p5"].sort(),
    );
  });

  it("backfills a full top-five from six+ eligible, dropping pre-filter outliers", () => {
    // Six eligible 10-game players plus two 2-game outliers that rank ABOVE
    // the eligible players before filtering. An implementation that limits
    // BEFORE removing ineligible players would show the outliers and leave
    // a gap; the correct result is exactly the five highest-ranked
    // ELIGIBLE players in order.
    const snap = buildFixture({ p1Games: 2, p2Games: 10, p3Games: 10 });
    // Add four more 10-game players (p4..p7) and a second 2-game outlier (p8).
    snap.snapshot.players.push(
      mkPlayer("p4"),
      mkPlayer("p5"),
      mkPlayer("p6"),
      mkPlayer("p7"),
      mkPlayer("p8"),
    );
    snap.snapshot.memberships.push(
      mkMembership("p4", "st-A", "starter"),
      mkMembership("p5", "st-A", "starter"),
      mkMembership("p6", "st-A", "starter"),
      mkMembership("p7", "st-A", "starter"),
      mkMembership("p8", "st-A", "starter"),
    );
    let gi = 200;
    // Distinct per-game output so the ranking is deterministic:
    // p7 > p6 > p5 > p4 > p3 > p2 (eligible), and the two outliers p1, p8
    // rank above all of them on raw per-game goals.
    const eligible: Array<[string, number]> = [
      ["p2", 1],
      ["p3", 2],
      ["p4", 3],
      ["p5", 4],
      ["p6", 5],
      ["p7", 6],
    ];
    for (const [pid, goals] of eligible) {
      for (let i = 0; i < 10; i++) {
        const gid = `g${gi++}`;
        snap.snapshot.matches.push(mkMatch(`m-${gid}`, 1));
        snap.snapshot.games.push(mkGame(gid, `m-${gid}`));
        snap.snapshot.stats.push(
          mkStat(gid, pid, "st-A", goals, 1, 1, 3, 200),
        );
      }
    }
    // p8: 2-game outlier with the highest per-game output of all.
    for (let i = 0; i < 2; i++) {
      const gid = `g${gi++}`;
      snap.snapshot.matches.push(mkMatch(`m-${gid}`, 1));
      snap.snapshot.games.push(mkGame(gid, `m-${gid}`));
      snap.snapshot.stats.push(mkStat(gid, "p8", "st-A", 9, 1, 1, 3, 200));
    }
    const indexes = buildIndexes(snap.snapshot);
    const elig = buildFeaturedEligibility(snap.snapshot, indexes, "all");
    const leaders = computePlayerLeaderboard(snap.snapshot, indexes);
    const top = rankFeaturedPlayers(leaders, elig, "avgGoals", true, false, 5);
    // Exactly five eligible players; outliers excluded.
    expect(top).toHaveLength(5);
    expect(top.map((r) => r.playerId)).not.toContain("p1");
    expect(top.map((r) => r.playerId)).not.toContain("p8");
    // Ordered by per-game goals descending: p7, p6, p5, p4, p3.
    expect(top.map((r) => r.playerId)).toEqual([
      "p7",
      "p6",
      "p5",
      "p4",
      "p3",
    ]);
  });

  it("fewer than five eligible render fewer rows", () => {
    const { snapshot, indexes } = buildFixture({
      p1Games: 10,
      p2Games: 10,
      p3Games: 2,
    });
    const elig = buildFeaturedEligibility(snapshot, indexes, "all");
    const leaders = computePlayerLeaderboard(snapshot, indexes);
    const top = rankFeaturedPlayers(leaders, elig, "avgGoals", true, false, 5);
    expect(top).toHaveLength(2);
    expect(top.map((r) => r.playerId).sort()).toEqual(["p1", "p2"].sort());
  });

  it("zero eligible render an empty list (developing state)", () => {
    const { snapshot, indexes } = buildFixture({
      p1Games: 2,
      p2Games: 5,
      p3Games: 9,
    });
    const elig = buildFeaturedEligibility(snapshot, indexes, "all");
    const leaders = computePlayerLeaderboard(snapshot, indexes);
    const top = rankFeaturedPlayers(leaders, elig, "avgGoals", true, false, 5);
    expect(top).toHaveLength(0);
  });

  it("Per Game and Totals modes both enforce the participation gate", () => {
    const { snapshot, indexes } = buildFixture({
      p1Games: 2,
      p2Games: 10,
      p3Games: 10,
    });
    const elig = buildFeaturedEligibility(snapshot, indexes, "all");
    // Per Game (avgGoals)
    expect(
      isPlayerFeaturedEligible({ playerId: "p1" }, elig, "avgGoals", true),
    ).toBe(false);
    // Totals (goals)
    expect(
      isPlayerFeaturedEligible({ playerId: "p1" }, elig, "goals", false),
    ).toBe(false);
    expect(
      isPlayerFeaturedEligible({ playerId: "p2" }, elig, "goals", false),
    ).toBe(true);
  });

  it("later weeks never qualify a player retrospectively for an earlier week", () => {
    // p1 plays 2 games in week 1 and 8 games in week 2 (10 season-total).
    const { snapshot, indexes } = buildFixture({
      p1Games: 2,
      p2Games: 10,
      p3Games: 10,
      p1Week2Games: 8,
    });
    // Week 1 scope: p1 has only 2 games through week 1 → ineligible.
    const eligW1 = buildFeaturedEligibility(snapshot, indexes, "1");
    expect(eligW1.get("p1")?.seasonGames).toBe(2);
    expect(
      isPlayerFeaturedEligible({ playerId: "p1" }, eligW1, "avgGoals", true),
    ).toBe(false);
    // All Weeks scope: p1 has 10 season-total → eligible.
    const eligAll = buildFeaturedEligibility(snapshot, indexes, "all");
    expect(eligAll.get("p1")?.seasonGames).toBe(10);
    expect(
      isPlayerFeaturedEligible({ playerId: "p1" }, eligAll, "avgGoals", true),
    ).toBe(true);
  });

  it("week scope recalculates eligibility; displayed stats respect the week filter", () => {
    const { snapshot, indexes } = buildFixture({
      p1Games: 10,
      p2Games: 10,
      p3Games: 10,
      p1Week2Games: 5,
    });
    // All Weeks: p1 has 15 games (10 week-1 + 5 week-2).
    const eligAll = buildFeaturedEligibility(snapshot, indexes, "all");
    expect(eligAll.get("p1")?.seasonGames).toBe(15);
    // Week 2 scope: p1 has 15 games through week 2 (10 + 5) → eligible.
    const eligW2 = buildFeaturedEligibility(snapshot, indexes, "2");
    expect(eligW2.get("p1")?.seasonGames).toBe(15);
    // Week 1 scope: p1 has only 10 games through week 1.
    const eligW1 = buildFeaturedEligibility(snapshot, indexes, "1");
    expect(eligW1.get("p1")?.seasonGames).toBe(10);
    // Displayed stats: the week-scoped snapshot only contains week-2 games.
    const scoped = scopeSnapshotByWeek(snapshot, indexes, "2");
    const scopedLeaders = computePlayerLeaderboard(
      scoped.snapshot,
      scoped.indexes,
    );
    const p1Scoped = scopedLeaders.find((r) => r.playerId === "p1");
    // p1's displayed gamesPlayed reflects only week 2 (5 games).
    expect(p1Scoped?.gamesPlayed).toBe(5);
  });

  it("partial demolition coverage uses honest measured-game samples", () => {
    // p1 has 10 games but only 2 have verified demolition data.
    const { snapshot, indexes } = buildFixture({
      p1Games: 10,
      p2Games: 10,
      p3Games: 10,
    });
    // Add verified demolition data to only 2 of p1's stat rows.
    const p1Stats = snapshot.stats.filter((s) => s.player_id === "p1");
    p1Stats[0].demolitions_inflicted = 3;
    p1Stats[1].demolitions_inflicted = 4;
    const indexes2 = buildIndexes(snapshot);
    const elig = buildFeaturedEligibility(snapshot, indexes2, "all");
    expect(elig.get("p1")?.seasonGames).toBe(10);
    expect(elig.get("p1")?.demoGamesMeasured).toBe(2);
    // Per-game demolition metric requires 10 measured games → ineligible.
    expect(
      isPlayerFeaturedEligible(
        { playerId: "p1" },
        elig,
        "avgDemosInflicted",
        true,
      ),
    ).toBe(false);
    // Totals demolition metric only requires the participation gate → eligible.
    expect(
      isPlayerFeaturedEligible(
        { playerId: "p1" },
        elig,
        "demolitionsInflicted",
        false,
      ),
    ).toBe(true);
    // Missing demolition data does NOT exclude p1 from goals leaderboard.
    expect(
      isPlayerFeaturedEligible({ playerId: "p1" }, elig, "avgGoals", true),
    ).toBe(true);
    // Metric note surfaces the measured-game requirement.
    expect(featuredMetricNote("avgDemosInflicted", true)).toContain(
      "verified demolition data",
    );
    expect(featuredMetricNote("avgGoals", true)).toBeNull();
  });

  it("excluded players remain visible in the full statistics table", () => {
    const { snapshot, indexes } = buildFixture({
      p1Games: 2,
      p2Games: 10,
      p3Games: 10,
    });
    // The full leaderboard (unfiltered by eligibility) still includes p1.
    const leaders = computePlayerLeaderboard(snapshot, indexes);
    expect(leaders.map((r) => r.playerId)).toContain("p1");
    // The eligibility gate excludes p1 from featured rankings only.
    const elig = buildFeaturedEligibility(snapshot, indexes, "all");
    const top = rankFeaturedPlayers(leaders, elig, "avgGoals", true, false, 5);
    expect(top.map((r) => r.playerId)).not.toContain("p1");
  });

  it("substitute award eligibility (two-game minimum) is unchanged", () => {
    // The Stats eligibility gate (10 games) does not alter the substitute
    // award's own two-game minimum constant.
    expect(SUBSTITUTE_MIN_GAMES).toBe(2);
    expect(MIN_FEATURED_GAMES).toBe(10);
  });

  it("playoff games and unplayed games do not count toward eligibility", () => {
    const { snapshot, indexes } = buildFixture({
      p1Games: 8,
      p2Games: 10,
      p3Games: 10,
    });
    // Add 2 playoff games for p1 — must not count toward the 10-game gate.
    const playoffMatch = mkMatch("m-playoff", 1, "playoff");
    snapshot.matches.push(playoffMatch);
    for (let i = 0; i < 2; i++) {
      const gid = `gp${i}`;
      snapshot.games.push(mkGame(gid, "m-playoff"));
      snapshot.stats.push(mkStat(gid, "p1", "st-A", 5, 5, 0, 10, 1000));
    }
    // Add 2 unplayed (scheduled) games for p1 — must not count.
    const scheduledMatch = mkMatch("m-sched", 1, "regular", "scheduled");
    snapshot.matches.push(scheduledMatch);
    for (let i = 0; i < 2; i++) {
      const gid = `gs${i}`;
      snapshot.games.push(mkGame(gid, "m-sched", "scheduled"));
      snapshot.stats.push(mkStat(gid, "p1", "st-A", 5, 5, 0, 10, 1000));
    }
    const indexes2 = buildIndexes(snapshot);
    const elig = buildFeaturedEligibility(snapshot, indexes2, "all");
    // p1 still has only 8 eligible regular-season completed games.
    expect(elig.get("p1")?.seasonGames).toBe(8);
    expect(
      isPlayerFeaturedEligible({ playerId: "p1" }, elig, "avgGoals", true),
    ).toBe(false);
  });

  it("countPlayerSeasonGames dedupes by game id", () => {
    const { snapshot, indexes } = buildFixture({
      p1Games: 10,
      p2Games: 10,
      p3Games: 10,
    });
    const { seasonGames } = countPlayerSeasonGames(
      "p1",
      snapshot,
      indexes,
      "all",
    );
    expect(seasonGames).toBe(10);
  });

  it("shooting percentage distinguishes a valid 0% from an unavailable no-shot row", () => {
    // p1: 10 games, 0 goals from 20 shots → a VALID 0% (rankable).
    // p2: 10 games, 0 goals from 0 shots → unavailable (no recorded shots).
    // p3: 10 games, 5 goals from 20 shots → 25%.
    const { snapshot, indexes } = buildFixture({
      p1Games: 10,
      p2Games: 10,
      p3Games: 10,
    });
    const p1Stats = snapshot.stats.filter((s) => s.player_id === "p1");
    const p2Stats = snapshot.stats.filter((s) => s.player_id === "p2");
    const p3Stats = snapshot.stats.filter((s) => s.player_id === "p3");
    for (const s of p1Stats) {
      s.goals = 0;
      s.shots = 2;
    }
    for (const s of p2Stats) {
      s.goals = 0;
      s.shots = 0;
    }
    // p3: alternate 0/1 goals so the total is 5 over 10 games, 2 shots each.
    p3Stats.forEach((s, i) => {
      s.goals = i % 2;
      s.shots = 2;
    });
    const indexes2 = buildIndexes(snapshot);
    const elig = buildFeaturedEligibility(snapshot, indexes2, "all");
    const leaders = computePlayerLeaderboard(snapshot, indexes2);
    // All three pass the 10-game participation gate.
    expect(elig.get("p1")?.seasonGames).toBe(10);
    expect(elig.get("p2")?.seasonGames).toBe(10);
    expect(elig.get("p3")?.seasonGames).toBe(10);
    // Shooting % ranking: p3 (25%) and p1 (valid 0%) are rankable; p2 (no
    // shots) is unavailable and excluded. The valid 0% is NOT dropped by a
    // "percentage greater than zero" check.
    const top = rankFeaturedPlayers(
      leaders,
      elig,
      "shootingPercentage",
      true,
      true,
      5,
    );
    const ids = top.map((r) => r.playerId);
    expect(ids).toContain("p3");
    expect(ids).toContain("p1"); // valid 0% with recorded shots
    expect(ids).not.toContain("p2"); // no recorded shots → unavailable
    // p3 ranks above p1 (25% > 0%).
    expect(ids.indexOf("p3")).toBeLessThan(ids.indexOf("p1"));
  });
});
