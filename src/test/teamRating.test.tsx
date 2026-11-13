/**
 * Team offensive/defensive statistical rating — calculation + coverage tests.
 * Covers hand-calculated totals/per-game/percentages, team/opponent mapping,
 * duplicate rows + incomplete shot data, valid zeros + unavailable percentages
 * + coverage boundaries, scoring direction + identical-value ties, independent
 * offensive/defensive availability, season-wide comparison, non-regular-season
 * exclusion, and the TeamRatingCards mount (populated + developing).
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { buildIndexes } from "@/lib/supabase/publicSnapshotTypes";
import {
  computeTeamRatings,
  TEAM_RATING_MIN_GAMES,
  type TeamRatingKindResult,
} from "@/lib/league/teamRating";
import {
  OFFENSIVE_WEIGHTS,
  DEFENSIVE_WEIGHTS,
} from "@/lib/league/teamRatingConfig";
import { TeamRatingCards } from "@/components/public/TeamRatingCards";
import {
  buildLeague,
  buildSnapshot,
  line,
  mkMatch,
  stFor,
  type PubStat,
} from "./teamRatingFixtures";

const mk3 = (t: string) => [`${t}P1`, `${t}P2`, `${t}P3`];
function membershipsFor(teams: string[]): Record<string, string> {
  const m: Record<string, string> = {};
  for (const t of teams) mk3(t).forEach((p) => (m[p] = stFor(t)));
  return m;
}

describe("teamRating: hand-calculated totals, per-game, percentages", () => {
  it("computes goals/shots per game and aggregate percentages from matched totals", () => {
    // 3 teams round-robin, 6 games per matchup → each team plays 12 games / 2 series.
    // T1 scores 3/game, T2 scores 1/game, T3 scores 2/game.
    const snap = buildLeague({
      teamCount: 3,
      gamesPerMatchup: 6,
      teamGoals: [3, 1, 2],
      teamShots: [6, 4, 5],
    });
    const out = computeTeamRatings(snap, buildIndexes(snap));
    const t1 = out.get("st-T1")!;
    expect(t1.offensive.values.goalsScoredPerGame).toBeCloseTo(3, 5);
    // T1 concedes goals from T2 (1) and T3 (2) → mean 1.5/game.
    expect(t1.defensive.values.goalsConcededPerGame).toBeCloseTo(1.5, 5);
    expect(t1.offensive.values.shotsPerGame).toBeCloseTo(6, 5);
    // shooting % = 36 goals / 72 shots = 50%.
    expect(t1.offensive.values.shootingPct).toBeCloseTo(50, 5);
    // opponent shots = mean of T2(4) and T3(5) = 4.5/game.
    expect(t1.defensive.values.opponentShotsPerGame).toBeCloseTo(4.5, 5);
    // opponent shooting % = 18 conceded / 54 opp shots = 33.33%.
    expect(t1.defensive.values.opponentShootingPct).toBeCloseTo(
      (18 / 54) * 100,
      2,
    );
  });
});

describe("teamRating: team/opponent mapping", () => {
  it("maps blue/orange sides correctly for both teams", () => {
    const teams = ["T1", "T2"];
    const players = [...mk3("T1"), ...mk3("T2")];
    const games = [];
    for (let s = 0; s < 2; s++)
      for (let g = 0; g < 3; g++)
        games.push({
          id: `g${s * 3 + g + 1}`,
          matchId: `m${s + 1}`,
          blueTeam: "T1",
          orangeTeam: "T2",
          blueScore: 4,
          orangeScore: 2,
          stats: [
            line("T1P1", "T1", 4, 0, 0, 8),
            line("T1P2", "T1", 0, 0, 0, 0),
            line("T1P3", "T1", 0, 0, 0, 0),
            line("T2P1", "T2", 2, 0, 0, 6),
            line("T2P2", "T2", 0, 0, 0, 0),
            line("T2P3", "T2", 0, 0, 0, 0),
          ],
        });
    const snap = buildSnapshot(games, players, teams, membershipsFor(teams));
    const out = computeTeamRatings(snap, buildIndexes(snap));
    const t1 = out.get("st-T1")!;
    const t2 = out.get("st-T2")!;
    expect(t1.offensive.values.goalsScoredPerGame).toBeCloseTo(4, 5);
    expect(t1.defensive.values.goalsConcededPerGame).toBeCloseTo(2, 5);
    expect(t2.offensive.values.goalsScoredPerGame).toBeCloseTo(2, 5);
    expect(t2.defensive.values.goalsConcededPerGame).toBeCloseTo(4, 5);
  });
});

describe("teamRating: duplicate rows + incomplete shot data", () => {
  it("dedupes duplicate player rows so shots are not double-counted", () => {
    const teams = ["T1", "T2"];
    const players = [...mk3("T1"), ...mk3("T2")];
    const games = [];
    for (let s = 0; s < 2; s++)
      for (let g = 0; g < 3; g++) {
        const base = [
          line("T1P1", "T1", 2, 0, 0, 6),
          line("T1P2", "T1", 0, 0, 0, 0),
          line("T1P3", "T1", 0, 0, 0, 0),
          line("T2P1", "T2", 1, 0, 0, 5),
          line("T2P2", "T2", 0, 0, 0, 0),
          line("T2P3", "T2", 0, 0, 0, 0),
          // duplicate T1P1 row (must be deduped).
          line("T1P1", "T1", 2, 0, 0, 6),
        ];
        games.push({
          id: `g${s * 3 + g + 1}`,
          matchId: `m${s + 1}`,
          blueTeam: "T1",
          orangeTeam: "T2",
          blueScore: 2,
          orangeScore: 1,
          stats: base,
        });
      }
    const snap = buildSnapshot(games, players, teams, membershipsFor(teams));
    const t1 = computeTeamRatings(snap, buildIndexes(snap)).get("st-T1")!;
    expect(t1.offensive.values.shotsPerGame).toBeCloseTo(6, 5);
    expect(t1.offensive.values.shootingPct).toBeCloseTo((12 / 36) * 100, 1);
  });

  it("skips incomplete team coverage for shots but measures a complete opponent", () => {
    const teams = ["T1", "T2"];
    const players = [...mk3("T1"), ...mk3("T2")];
    const games = [];
    for (let s = 0; s < 2; s++)
      for (let g = 0; g < 3; g++)
        games.push({
          id: `g${s * 3 + g + 1}`,
          matchId: `m${s + 1}`,
          blueTeam: "T1",
          orangeTeam: "T2",
          blueScore: 2,
          orangeScore: 1,
          stats: [
            line("T1P1", "T1", 2, 0, 0, 6),
            line("T1P2", "T1", 0, 0, 0, 0),
            // T1P3 missing → incomplete team appearance.
            line("T2P1", "T2", 1, 0, 0, 5),
            line("T2P2", "T2", 0, 0, 0, 0),
            line("T2P3", "T2", 0, 0, 0, 0),
          ],
        });
    const snap = buildSnapshot(games, players, teams, membershipsFor(teams));
    const t1 = computeTeamRatings(snap, buildIndexes(snap)).get("st-T1")!;
    expect(t1.offensive.values.shotsPerGame).toBeNull();
    expect(t1.offensive.values.shootingPct).toBeNull();
    // opponent (T2) complete → opponent shots measured for T1.
    expect(t1.defensive.values.opponentShotsPerGame).toBeCloseTo(5, 5);
  });
});

describe("teamRating: valid zeros, unavailable percentages, coverage boundaries", () => {
  it("treats zero goals with recorded shots as valid 0% shooting", () => {
    const teams = ["T1", "T2"];
    const players = [...mk3("T1"), ...mk3("T2")];
    const games = [];
    for (let s = 0; s < 2; s++)
      for (let g = 0; g < 3; g++)
        games.push({
          id: `g${s * 3 + g + 1}`,
          matchId: `m${s + 1}`,
          blueTeam: "T1",
          orangeTeam: "T2",
          blueScore: 0,
          orangeScore: 1,
          stats: [
            line("T1P1", "T1", 0, 0, 0, 6),
            line("T1P2", "T1", 0, 0, 0, 0),
            line("T1P3", "T1", 0, 0, 0, 0),
            line("T2P1", "T2", 1, 0, 0, 5),
            line("T2P2", "T2", 0, 0, 0, 0),
            line("T2P3", "T2", 0, 0, 0, 0),
          ],
        });
    const snap = buildSnapshot(games, players, teams, membershipsFor(teams));
    const t1 = computeTeamRatings(snap, buildIndexes(snap)).get("st-T1")!;
    expect(t1.offensive.values.shootingPct).toBe(0);
    expect(t1.offensive.values.goalsScoredPerGame).toBe(0);
  });

  it("makes shooting % unavailable when total shots are zero (not 0%)", () => {
    const teams = ["T1", "T2"];
    const players = [...mk3("T1"), ...mk3("T2")];
    const games = [];
    for (let s = 0; s < 2; s++)
      for (let g = 0; g < 3; g++)
        games.push({
          id: `g${s * 3 + g + 1}`,
          matchId: `m${s + 1}`,
          blueTeam: "T1",
          orangeTeam: "T2",
          blueScore: 2,
          orangeScore: 1,
          stats: [
            line("T1P1", "T1", 2, 0, 0, 0),
            line("T1P2", "T1", 0, 0, 0, 0),
            line("T1P3", "T1", 0, 0, 0, 0),
            line("T2P1", "T2", 1, 0, 0, 5),
            line("T2P2", "T2", 0, 0, 0, 0),
            line("T2P3", "T2", 0, 0, 0, 0),
          ],
        });
    const snap = buildSnapshot(games, players, teams, membershipsFor(teams));
    const t1 = computeTeamRatings(snap, buildIndexes(snap)).get("st-T1")!;
    expect(t1.offensive.values.shootingPct).toBeNull();
    expect(t1.offensive.values.goalsScoredPerGame).toBe(2);
  });

  it("develops below the minimum games threshold", () => {
    // 2 teams, 1 matchup, 5 games → each team plays 5 games, 1 series.
    const snap = buildLeague({
      teamCount: 2,
      gamesPerMatchup: TEAM_RATING_MIN_GAMES - 1,
    });
    const t1 = computeTeamRatings(snap, buildIndexes(snap)).get("st-T1")!;
    expect(t1.offensive.status).toBe("developing");
    expect(t1.offensive.rating).toBeNull();
    expect(t1.offensive.reason).toContain("eligible games");
  });

  it("develops below the minimum series threshold", () => {
    // 3 teams, 1 game per matchup → each team plays 2 games, 2 series (meets
    // series) but only 2 games (below minGames). To isolate the series gate,
    // bump gamesPerMatchup so games are sufficient but series stays at 2.
    // Actually: 3 teams round-robin = 2 matchups/team = 2 series. 1 game each
    // → 2 games/team. That fails minGames (6). To test the SERIES gate
    // specifically, use 2 teams (1 matchup = 1 series) with 6 games.
    const snap = buildLeague({
      teamCount: 2,
      gamesPerMatchup: TEAM_RATING_MIN_GAMES,
    });
    const t1 = computeTeamRatings(snap, buildIndexes(snap)).get("st-T1")!;
    expect(t1.offensive.status).toBe("developing");
    expect(t1.offensive.reason).toContain("series");
  });
});

describe("teamRating: scoring direction + identical-value ties", () => {
  it("ranks a lower-goals-conceded team higher on defense", () => {
    const snap = buildLeague({
      teamCount: 3,
      gamesPerTeam: 6,
      seriesPerTeam: 2,
      teamGoals: [2, 2, 2],
      oppGoals: [1, 3, 2],
      teamShots: [6, 6, 6],
      oppShots: [6, 6, 6],
    });
    const out = computeTeamRatings(snap, buildIndexes(snap));
    const t1 = out.get("st-T1")!;
    const t2 = out.get("st-T2")!;
    expect(t1.defensive.rating!).toBeGreaterThan(t2.defensive.rating!);
    expect(t1.defensive.values.goalsConcededPerGame!).toBeLessThan(
      t2.defensive.values.goalsConcededPerGame!,
    );
  });

  it("gives identical teams the same rating and shared rank 1", () => {
    const snap = buildLeague({
      teamCount: 3,
      gamesPerTeam: 6,
      seriesPerTeam: 2,
      teamGoals: [2, 2, 2],
      oppGoals: [2, 2, 2],
      teamShots: [6, 6, 6],
      oppShots: [6, 6, 6],
    });
    const out = computeTeamRatings(snap, buildIndexes(snap));
    const rs = ["st-T1", "st-T2", "st-T3"].map((id) => out.get(id)!.offensive);
    expect(rs[0].rating).toBeCloseTo(rs[1].rating!, 9);
    expect(rs[1].rating).toBeCloseTo(rs[2].rating!, 9);
    expect(rs.map((r) => r.rank)).toEqual([1, 1, 1]);
  });
});

describe("teamRating: independent offensive/defensive availability", () => {
  it("offense rated while defense developing (missing opponent shots)", () => {
    const teams = ["T1", "T2", "T3"];
    const players = [...mk3("T1"), ...mk3("T2"), ...mk3("T3")];
    const games = [];
    const opps = [
      { opp: "T2", p1: "T2P1", p2: "T2P2" },
      { opp: "T3", p1: "T3P1", p2: "T3P2" },
    ];
    let gc = 0;
    // T1 plays incomplete opponents → no opponent-shot measurement for T1.
    for (let s = 0; s < 2; s++)
      for (let g = 0; g < 3; g++) {
        const o = opps[s % 2];
        games.push({
          id: `g${++gc}`,
          matchId: `m${s + 1}`,
          blueTeam: "T1",
          orangeTeam: o.opp,
          blueScore: 2,
          orangeScore: 1,
          stats: [
            line("T1P1", "T1", 2, 0, 0, 6),
            line("T1P2", "T1", 0, 0, 0, 0),
            line("T1P3", "T1", 0, 0, 0, 0),
            line(o.p1, o.opp, 1, 0, 0, 5),
            line(o.p2, o.opp, 0, 0, 0, 0),
          ],
        });
      }
    // T2 vs T3 complete so the league has a rated defensive population.
    for (let s = 0; s < 2; s++)
      for (let g = 0; g < 3; g++)
        games.push({
          id: `g2${s}${g}`,
          matchId: `mm${s + 1}`,
          blueTeam: "T2",
          orangeTeam: "T3",
          blueScore: 2,
          orangeScore: 1,
          stats: [
            line("T2P1", "T2", 2, 0, 0, 6),
            line("T2P2", "T2", 0, 0, 0, 0),
            line("T2P3", "T2", 0, 0, 0, 0),
            line("T3P1", "T3", 1, 0, 0, 5),
            line("T3P2", "T3", 0, 0, 0, 0),
            line("T3P3", "T3", 0, 0, 0, 0),
          ],
        });
    const snap = buildSnapshot(games, players, teams, membershipsFor(teams));
    const t1 = computeTeamRatings(snap, buildIndexes(snap)).get("st-T1")!;
    expect(t1.offensive.status).toBe("rated");
    expect(t1.offensive.rating).not.toBeNull();
    expect(t1.defensive.status).toBe("developing");
    expect(t1.defensive.rating).toBeNull();
    expect(t1.defensive.reason).toContain("Opponent Shots");
  });
});

describe("teamRating: season-wide comparison when viewing one team", () => {
  it("a single team's rating reflects the league-wide population, not itself", () => {
    const snap = buildLeague({
      teamCount: 4,
      gamesPerTeam: 6,
      seriesPerTeam: 2,
      teamGoals: [4, 3, 2, 1],
      oppGoals: [1, 2, 3, 4],
      teamShots: [8, 7, 6, 5],
      oppShots: [5, 6, 7, 8],
    });
    const t1 = computeTeamRatings(snap, buildIndexes(snap)).get("st-T1")!;
    expect(t1.offensive.rank).toBe(1);
    expect(t1.offensive.qualifiedPopulation).toBe(4);
    expect(t1.offensive.rating).not.toBe(50);
    expect(t1.offensive.rating!).toBeGreaterThan(50);
  });
});

describe("teamRating: excludes non-regular-season games", () => {
  it("excludes playoff games from the rating", () => {
    const teams = ["T1", "T2"];
    const players = [...mk3("T1"), ...mk3("T2")];
    const games = [];
    for (let s = 0; s < 2; s++)
      for (let g = 0; g < 3; g++)
        games.push({
          id: `r${s * 3 + g + 1}`,
          matchId: `rm${s + 1}`,
          blueTeam: "T1",
          orangeTeam: "T2",
          blueScore: 2,
          orangeScore: 1,
          stats: [
            line("T1P1", "T1", 2, 0, 0, 6),
            line("T1P2", "T1", 0, 0, 0, 0),
            line("T1P3", "T1", 0, 0, 0, 0),
            line("T2P1", "T2", 1, 0, 0, 5),
            line("T2P2", "T2", 0, 0, 0, 0),
            line("T2P3", "T2", 0, 0, 0, 0),
          ],
        });
    const snap = buildSnapshot(games, players, teams, membershipsFor(teams));
    // Add a playoff match + game (should be excluded).
    snap.matches.push(
      mkMatch("playoff-m", "st-T1", "st-T2", "st-T1", "playoff"),
    );
    snap.games.push({
      id: "pg1",
      match_id: "playoff-m",
      game_number: 1,
      blue_season_team_id: "st-T1",
      orange_season_team_id: "st-T2",
      blue_score: 10,
      orange_score: 0,
      winner_season_team_id: "st-T1",
      status: "completed",
      played_at: "2026-01-01",
      duration_seconds: 300,
      overtime_seconds: null,
      publication_state: "published",
      result_source: "manual",
    });
    for (const p of players) {
      const t = p.startsWith("T1") ? "T1" : "T2";
      snap.stats.push({
        id: `pg1-${p}`,
        game_id: "pg1",
        player_id: p,
        season_team_id: stFor(t),
        score: 100,
        goals: t === "T1" ? 10 : 0,
        assists: 0,
        saves: 0,
        shots: t === "T1" ? 20 : 10,
        is_mvp: false,
      } as PubStat);
    }
    const t1 = computeTeamRatings(snap, buildIndexes(snap)).get("st-T1")!;
    expect(t1.offensive.gamesPlayed).toBe(6);
    expect(t1.offensive.values.goalsScoredPerGame).toBeCloseTo(2, 5);
  });
});

/* ── component mount ──────────────────────────────────────────────────── */

function renderCards(off: TeamRatingKindResult, def: TeamRatingKindResult) {
  return render(
    <MemoryRouter>
      <TeamRatingCards offensive={off} defensive={def} />
    </MemoryRouter>,
  );
}

function ratedOff(): TeamRatingKindResult {
  return {
    kind: "offensive",
    status: "rated",
    rating: 72.5,
    rank: 2,
    qualifiedPopulation: 6,
    gamesPlayed: 10,
    seriesPlayed: 4,
    values: {
      goalsScoredPerGame: 3.2,
      shotsPerGame: 8.1,
      shootingPct: 39.5,
      goalsConcededPerGame: 1.1,
      opponentShotsPerGame: 5.0,
      opponentShootingPct: 22.0,
    },
    measuredGames: {
      goalsScoredPerGame: 10,
      shotsPerGame: 10,
      shootingPct: 10,
      goalsConcededPerGame: 10,
      opponentShotsPerGame: 9,
      opponentShootingPct: 9,
    },
    coveragePct: {
      goalsScoredPerGame: 100,
      shotsPerGame: 100,
      shootingPct: 100,
      goalsConcededPerGame: 100,
      opponentShotsPerGame: 90,
      opponentShootingPct: 90,
    },
    weights: OFFENSIVE_WEIGHTS,
    reason: null,
  };
}

describe("TeamRatingCards mount", () => {
  it("renders the populated rated state", () => {
    const off = ratedOff();
    renderCards(off, {
      ...off,
      kind: "defensive",
      rating: 64.0,
      rank: 3,
      weights: DEFENSIVE_WEIGHTS,
    });
    expect(screen.getByText("Offensive Rating")).toBeTruthy();
    expect(screen.getByText("Defensive Rating")).toBeTruthy();
    expect(screen.getByText("72.5")).toBeTruthy();
    expect(screen.getByText("64.0")).toBeTruthy();
    expect(screen.getByText(/Rank 2 of 6/)).toBeTruthy();
    expect(screen.getByText("Goals / Game")).toBeTruthy();
    expect(screen.getByText("Goals Conceded / Game")).toBeTruthy();
    expect(screen.getAllByText(/How this rating is calculated/).length).toBe(2);
  });

  it("renders the developing state with a reason, no fabricated score", () => {
    const dev: TeamRatingKindResult = {
      kind: "offensive",
      status: "developing",
      rating: null,
      rank: null,
      qualifiedPopulation: 0,
      gamesPlayed: 3,
      seriesPlayed: 1,
      values: {
        goalsScoredPerGame: null,
        shotsPerGame: null,
        shootingPct: null,
        goalsConcededPerGame: null,
        opponentShotsPerGame: null,
        opponentShootingPct: null,
      },
      measuredGames: {
        goalsScoredPerGame: 3,
        shotsPerGame: 3,
        shootingPct: 3,
        goalsConcededPerGame: 3,
        opponentShotsPerGame: 3,
        opponentShootingPct: 3,
      },
      coveragePct: {
        goalsScoredPerGame: 100,
        shotsPerGame: 100,
        shootingPct: 100,
        goalsConcededPerGame: 100,
        opponentShotsPerGame: 100,
        opponentShootingPct: 100,
      },
      weights: OFFENSIVE_WEIGHTS,
      reason: "Fewer than 6 eligible games",
    };
    renderCards(dev, { ...dev, kind: "defensive", weights: DEFENSIVE_WEIGHTS });
    expect(screen.getAllByText("Fewer than 6 eligible games").length).toBe(2);
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
  });
});
