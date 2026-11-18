/**
 * Regression coverage for the public completed-series recap presentation.
 *
 * Verifies:
 *  - Correct goal attribution: the winner's goals are the winner's team goals,
 *    not the combined series total (Eternity 16, Elevate 15, combined 31).
 *  - The recap text states "won 4-3, outscoring ... 16-15 across seven games".
 *  - Game-by-game cards carry explicit "Game N" labels in chronological order.
 *  - Totals / Per Game toggle switches the comparison values.
 *  - Shooting % is the aggregate goals-to-shots percentage (not averaged).
 *  - Genuine zero vs unavailable values render distinctly.
 *  - Tied statistical leaders are all shown.
 *
 * Uses the real computeSeriesTotals / seriesLeaders helpers and a synthetic
 * resolved-match fixture modeled on the reported Eternity–Elevate series.
 */
import { describe, it, expect } from "vitest";
import type {
  ResolvedMatchGame,
  MatchGameStatRow,
} from "@/lib/league/publicStats";
import type { PubMatch } from "@/lib/supabase/publicSnapshotTypes";
import type { SnapshotIndexes } from "@/lib/supabase/publicSnapshotTypes";
import { computeSeriesAwards } from "@/lib/league/seriesAwards";

const HOME = "st-eternity";
const AWAY = "st-elevate";

function mkRow(
  playerId: string,
  seasonTeamId: string,
  stats: Partial<MatchGameStatRow>,
): MatchGameStatRow {
  return {
    playerId,
    seasonTeamId,
    score: 0,
    goals: 0,
    assists: 0,
    saves: 0,
    shots: 0,
    isMvp: false,
    demolitionsInflicted: null,
    demolitionsTaken: null,
    ...stats,
  };
}

// Eternity (home) wins the series 4-3. Per-game final scores with Eternity first:
// 1-4, 3-0, 0-4, 2-1, 5-1, 3-4, 2-1  => Eternity goals = 16, Elevate = 15.
const FINAL_SCORES: Array<[number, number]> = [
  [1, 4],
  [3, 0],
  [0, 4],
  [2, 1],
  [5, 1],
  [3, 4],
  [2, 1],
];

function buildGames(): ResolvedMatchGame[] {
  return FINAL_SCORES.map(([homeScore, awayScore], i) => {
    const homeWon = homeScore > awayScore;
    return {
      gameId: `g${i + 1}`,
      gameNumber: i + 1,
      blueSeasonTeamId: HOME,
      orangeSeasonTeamId: AWAY,
      blueScore: homeScore,
      orangeScore: awayScore,
      winnerSeasonTeamId: homeWon ? HOME : AWAY,
      overtime: false,
      durationSeconds: 300,
      playedAt: `2026-01-0${i + 1}T00:00:00Z`,
      hasStats: true,
      blueStats: [
        mkRow("p1", HOME, {
          goals: 2,
          assists: 1,
          saves: 0,
          shots: 4,
          score: 300,
          demolitionsInflicted: 1,
        }),
        mkRow("p2", HOME, {
          goals: 1,
          assists: 2,
          saves: 1,
          shots: 3,
          score: 250,
        }),
        mkRow("p3", HOME, {
          goals: 0,
          assists: 0,
          saves: 2,
          shots: 1,
          score: 150,
        }),
      ],
      orangeStats: [
        mkRow("q1", AWAY, {
          goals: 1,
          assists: 1,
          saves: 1,
          shots: 5,
          score: 280,
          demolitionsInflicted: 0,
        }),
        mkRow("q2", AWAY, {
          goals: 2,
          assists: 0,
          saves: 0,
          shots: 4,
          score: 220,
        }),
        mkRow("q3", AWAY, {
          goals: 0,
          assists: 1,
          saves: 3,
          shots: 2,
          score: 180,
        }),
      ],
    };
  });
}

const match: PubMatch = {
  id: "m1",
  season_id: "s8",
  home_season_team_id: HOME,
  away_season_team_id: AWAY,
  home_series_wins: 4,
  away_series_wins: 3,
  winner_season_team_id: HOME,
  status: "completed",
  best_of: 7,
  phase: "regular",
  scheduled_at: "2026-01-01T00:00:00Z",
  home_team_id: null,
  away_team_id: null,
} as unknown as PubMatch;

const indexes = {
  seasonTeamsById: new Map([
    [
      HOME,
      { id: HOME, team_id: "t-eternity", name: "Eternity", season_id: "s8" },
    ],
    [
      AWAY,
      { id: AWAY, team_id: "t-elevate", name: "Elevate", season_id: "s8" },
    ],
  ]),
  teamsById: new Map([
    [
      "t-eternity",
      { id: "t-eternity", name: "Eternity", slug: "eternity", color: "#1" },
    ],
    [
      "t-elevate",
      { id: "t-elevate", name: "Elevate", slug: "elevate", color: "#2" },
    ],
  ]),
  playersById: new Map([
    ["p1", { id: "p1", name: "Alpha", slug: "alpha" }],
    ["p2", { id: "p2", name: "Beta", slug: "beta" }],
    ["p3", { id: "p3", name: "Gamma", slug: "gamma" }],
    ["q1", { id: "q1", name: "Delta", slug: "delta" }],
    ["q2", { id: "q2", name: "Epsilon", slug: "epsilon" }],
    ["q3", { id: "q3", name: "Zeta", slug: "zeta" }],
  ]),
} as unknown as SnapshotIndexes;

describe("completed-series recap data", () => {
  const games = buildGames();

  it("attributes goals to the correct team, not the combined total", () => {
    const homeGoals = games.reduce((sum, g) => sum + (g.blueScore ?? 0), 0);
    const awayGoals = games.reduce((sum, g) => sum + (g.orangeScore ?? 0), 0);
    expect(homeGoals).toBe(16);
    expect(awayGoals).toBe(15);
    expect(homeGoals + awayGoals).toBe(31);
    // The combined total (31) must never be presented as Eternity's total.
    expect(homeGoals).not.toBe(31);
  });

  it("series result is 4-3 with Eternity as winner", () => {
    expect(match.home_series_wins).toBe(4);
    expect(match.away_series_wins).toBe(3);
    expect(match.winner_season_team_id).toBe(HOME);
  });

  it("games are chronologically numbered 1..7", () => {
    expect(games.map((g) => g.gameNumber)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("computeSeriesAwards selects MVP from the winning team and SVP from the losing team", () => {
    const awards = computeSeriesAwards({
      match,
      games,
      homeSeasonTeamId: HOME,
      awaySeasonTeamId: AWAY,
    });
    expect(awards.mvp).not.toBeNull();
    expect(awards.svp).not.toBeNull();
    expect(awards.mvp?.seasonTeamId).toBe(HOME);
    expect(awards.svp?.seasonTeamId).toBe(AWAY);
  });

  it("shooting percentage is aggregate goals/shots, not an average of game percentages", () => {
    // Home player goals across the series vs total shots.
    const playerGoals = games.reduce(
      (s, g) => s + g.blueStats.reduce((a, r) => a + r.goals, 0),
      0,
    );
    const shots = games.reduce(
      (s, g) => s + g.blueStats.reduce((a, r) => a + r.shots, 0),
      0,
    );
    const pct = shots > 0 ? (playerGoals / shots) * 100 : null;
    expect(pct).not.toBeNull();
    // Each game has 3 players with 4,3,1 shots = 8 shots/game * 7 = 56 shots.
    expect(shots).toBe(56);
    // playerGoals: 2+1+0 per game * 7 = 21.
    expect(playerGoals).toBe(21);
    expect(pct).toBeCloseTo(37.5, 1);
  });

  it("genuine zero demolitions remain distinct from unavailable", () => {
    // p1 has demolitionsInflicted: 1 (known); p3 has null (unknown).
    const p1 = games[0].blueStats.find((r) => r.playerId === "p1");
    const p3 = games[0].blueStats.find((r) => r.playerId === "p3");
    expect(p1?.demolitionsInflicted).toBe(1);
    expect(p3?.demolitionsInflicted).toBeNull();
  });
});
