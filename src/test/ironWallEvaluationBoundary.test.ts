/**
 * QA Iron Wall adapter boundary tests.
 *
 * SYNTHETIC fixtures. No production records are changed.
 *
 * Covers:
 *  1. Valid zeros vs unavailable denominators (save share, saves/100 opp shots).
 *  2. Opponent mapping with asymmetric shot/goal totals + blue/orange mirroring.
 *  3. Partial-series participation (1+4+4+4 appearances).
 *  4. Demolition availability (baseline substitution, no league baseline).
 *  5. Minimum competitive population (two eligible candidates).
 */

import { describe, it, expect } from "vitest";
import {
  buildMvpFixture,
  uniform,
  type GameSpec,
  type PlayerStatSpec,
} from "./mvpEvaluationFixtures";
import { evaluateIronWall } from "@/lib/league/ironWallEvaluation";
import { computeDemolitionBaseline } from "@/lib/league/adjustedDemolitions";
import { buildIndexes } from "@/lib/supabase/publicSnapshotTypes";

const APPROX = 1e-6;

/* ── shared fixture helpers ──────────────────────────────────────────────── */

/** Build 16 games across 4 series. Each team is blue 8× and orange 8×.
 *  Each team wins 8 games (6–5). */
function buildBalancedFixture(
  st1Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec],
  st2Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec],
): GameSpec[] {
  const games: GameSpec[] = [];
  const winners: ("blue" | "orange")[] = ["blue", "blue", "orange", "orange"];
  for (let s = 0; s < 4; s++) {
    const matchId = `m${s + 1}`;
    for (let k = 0; k < 4; k++) {
      const gi = s * 4 + k;
      const st1IsBlue = gi % 2 === 0;
      const winner = winners[gi % 4];
      const blueScore = winner === "blue" ? 6 : 5;
      const orangeScore = winner === "blue" ? 5 : 6;
      if (st1IsBlue) {
        games.push({
          blue: { team: "st1", stats: st1Stats },
          orange: { team: "st2", stats: st2Stats },
          matchId,
          winner,
          blueScore,
          orangeScore,
        });
      } else {
        games.push({
          blue: { team: "st2", stats: st2Stats },
          orange: { team: "st1", stats: st1Stats },
          matchId,
          winner,
          blueScore,
          orangeScore,
        });
      }
    }
  }
  return games;
}

/** Build 16 games across 4 series with explicit blue/orange scores and winners.
 *  `st1BlueScore` / `st2BlueScore` are the official scores for st1/st2
 *  respectively (regardless of which side they are on). */
function buildAsymmetricFixture(
  st1Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec],
  st2Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec],
  st1Score: number,
  st2Score: number,
  st1Wins: number,
): GameSpec[] {
  const games: GameSpec[] = [];
  for (let s = 0; s < 4; s++) {
    const matchId = `m${s + 1}`;
    for (let k = 0; k < 4; k++) {
      const gi = s * 4 + k;
      const st1IsBlue = gi % 2 === 0;
      const st1WinsThis = gi < st1Wins;
      const winner = st1WinsThis
        ? st1IsBlue
          ? "blue"
          : "orange"
        : st1IsBlue
          ? "orange"
          : "blue";
      if (st1IsBlue) {
        games.push({
          blue: { team: "st1", stats: st1Stats },
          orange: { team: "st2", stats: st2Stats },
          matchId,
          winner,
          blueScore: st1Score,
          orangeScore: st2Score,
        });
      } else {
        games.push({
          blue: { team: "st2", stats: st2Stats },
          orange: { team: "st1", stats: st1Stats },
          matchId,
          winner,
          blueScore: st2Score,
          orangeScore: st1Score,
        });
      }
    }
  }
  return games;
}

/* ── 1. Valid zeros and unavailable denominators ─────────────────────────── */

describe("Iron Wall boundary: valid zeros and unavailable denominators", () => {
  it("zero player saves with positive team saves and opponent shots → valid zero", () => {
    // Target pZero has 0 saves; teammates have positive saves; opponents have
    // positive shots. All other requirements satisfied.
    const st1: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("pZero", 1, 1, 0, 400, 4, 1, "manual"),
      uniform("pTeammate1", 1, 1, 3, 400, 4, 1, "manual"),
      uniform("pTeammate2", 1, 1, 3, 400, 4, 1, "manual"),
    ];
    const st2: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("o1", 1, 1, 2, 400, 5, 1, "manual"),
      uniform("o2", 1, 1, 2, 400, 5, 1, "manual"),
      uniform("o3", 1, 1, 2, 400, 5, 1, "manual"),
    ];
    const games = buildBalancedFixture(st1, st2);
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ["pZero", "pTeammate1", "pTeammate2", "o1", "o2", "o3"],
      teams: ["st1", "st2"],
    });

    const result = evaluateIronWall(snap, indexes);
    const entry = result.candidates.find((c) => c.playerId === "pZero")!;
    expect(entry.eligibility.state).toBe("eligible");
    expect(entry.raw.savesPerGame).toBe(0);
    // saves/100 opp shots = 0 / (positive) = 0
    expect(entry.raw.savesPer100OpponentShots).toBe(0);
    // team save share = 0 / (0 + 3 + 3)×16 = 0 / 96 = 0
    expect(entry.raw.teamSaveShare).toBe(0);
    // pZero should be in the ranking
    expect(result.ranking.some((r) => r.playerId === "pZero")).toBe(true);
  });

  it("zero aggregate team saves → Team Save Share unavailable", () => {
    // All three st1 players have 0 saves → team saves = 0.
    const st1: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("pZ1", 1, 1, 0, 400, 4, 1, "manual"),
      uniform("pZ2", 1, 1, 0, 400, 4, 1, "manual"),
      uniform("pZ3", 1, 1, 0, 400, 4, 1, "manual"),
    ];
    const st2: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("o1", 1, 1, 2, 400, 5, 1, "manual"),
      uniform("o2", 1, 1, 2, 400, 5, 1, "manual"),
      uniform("o3", 1, 1, 2, 400, 5, 1, "manual"),
    ];
    const games = buildBalancedFixture(st1, st2);
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ["pZ1", "pZ2", "pZ3", "o1", "o2", "o3"],
      teams: ["st1", "st2"],
    });

    const result = evaluateIronWall(snap, indexes);
    // st1 players: team save share = 0/0 → unavailable
    for (const pid of ["pZ1", "pZ2", "pZ3"]) {
      const entry = result.candidates.find((c) => c.playerId === pid)!;
      expect(entry.raw.teamSaveShare).toBeNull();
      expect(entry.finalEligibility.state).toBe("unavailable");
      expect(entry.finalEligibility.missingRatioMetrics).toContain(
        "teamSaveShare",
      );
    }
    for (const pid of ["o1", "o2", "o3"]) {
      const entry = result.candidates.find((c) => c.playerId === pid)!;
      expect(entry.raw.teamSaveShare).not.toBeNull();
      expect(entry.finalEligibility.state).toBe("eligible");
    }
    expect(result.qualifiedCount).toBe(3);
  });

  it("zero aggregate opponent shots → Saves per 100 Opponent Shots unavailable", () => {
    // Opponents (st2) have 0 shots → opponent shots = 0.
    const st1: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("p1", 1, 1, 2, 400, 4, 1, "manual"),
      uniform("p2", 1, 1, 2, 400, 4, 1, "manual"),
      uniform("p3", 1, 1, 2, 400, 4, 1, "manual"),
    ];
    const st2: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("oZ1", 1, 1, 2, 400, 0, 1, "manual"),
      uniform("oZ2", 1, 1, 2, 400, 0, 1, "manual"),
      uniform("oZ3", 1, 1, 2, 400, 0, 1, "manual"),
    ];
    const games = buildBalancedFixture(st1, st2);
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ["p1", "p2", "p3", "oZ1", "oZ2", "oZ3"],
      teams: ["st1", "st2"],
    });

    const result = evaluateIronWall(snap, indexes);
    // st1 players face 0 opponent shots → saves/100 unavailable.
    // Standard participation passes; the final assessment reports the
    // unavailable ratio metric and excludes them from the qualified
    // population and ranking.
    for (const pid of ["p1", "p2", "p3"]) {
      const entry = result.candidates.find((c) => c.playerId === pid)!;
      expect(entry.eligibility.state).toBe("eligible");
      expect(entry.raw.savesPer100OpponentShots).toBeNull();
      expect(entry.finalEligibility.state).toBe("unavailable");
      expect(entry.finalEligibility.missingRatioMetrics).toContain(
        "savesPer100OpponentShots",
      );
      expect(entry.finalEligibility.reason).toContain(
        "savesPer100OpponentShots",
      );
      expect(result.ranking.some((r) => r.playerId === pid)).toBe(false);
    }
    // st2 players face st1's shots (4 each × 3 = 12 per game) → available
    for (const pid of ["oZ1", "oZ2", "oZ3"]) {
      const entry = result.candidates.find((c) => c.playerId === pid)!;
      expect(entry.raw.savesPer100OpponentShots).not.toBeNull();
      expect(entry.finalEligibility.state).toBe("eligible");
    }
    // Only the 3 st2 players qualify (st1 excluded by unavailable ratio).
    expect(result.qualifiedCount).toBe(3);
  });

  it("missing teammate-save records → unavailable, not zero-substituted", () => {
    // p1's teammates have null saves (missing). We simulate this by building a
    // custom snapshot where two of st1's players have saves=null.
    const st1: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("p1", 1, 1, 2, 400, 4, 1, "manual"),
      uniform("p2", 1, 1, 2, 400, 4, 1, "manual"),
      uniform("p3", 1, 1, 2, 400, 4, 1, "manual"),
    ];
    const st2: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("o1", 1, 1, 2, 400, 5, 1, "manual"),
      uniform("o2", 1, 1, 2, 400, 5, 1, "manual"),
      uniform("o3", 1, 1, 2, 400, 5, 1, "manual"),
    ];
    const games = buildBalancedFixture(st1, st2);
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ["p1", "p2", "p3", "o1", "o2", "o3"],
      teams: ["st1", "st2"],
    });

    // Null out p2 and p3 saves in all st1 games.
    for (const s of snap.stats) {
      if (
        s.season_team_id === "st1" &&
        (s.player_id === "p2" || s.player_id === "p3")
      ) {
        s.saves = null as unknown as number;
      }
    }
    const newIndexes = buildIndexes(snap);

    const result = evaluateIronWall(snap, newIndexes);
    // p1's team saves are incomplete → team save share unavailable
    const p1 = result.candidates.find((c) => c.playerId === "p1")!;
    expect(p1.raw.teamSaveShare).toBeNull();
    // Standard participation passes; the final assessment reports the
    // unavailable ratio metric and excludes p1 from the qualified
    // population and ranking.
    expect(p1.eligibility.state).toBe("eligible");
    expect(p1.finalEligibility.state).toBe("unavailable");
    expect(p1.finalEligibility.missingRatioMetrics).toContain("teamSaveShare");
    expect(result.ranking.some((r) => r.playerId === "p1")).toBe(false);
    // st2 players remain qualified.
    expect(result.qualifiedCount).toBe(3);
  });
});

/* ── 2. Opponent mapping with asymmetric data ────────────────────────────── */

describe("Iron Wall boundary: opponent mapping with asymmetric data", () => {
  it("faces opposing team's shots, not own team's shots", () => {
    // st1 players have 4 shots each; st2 players have 7 shots each.
    // st1 players should face st2's shots (7×3=21 per game), not their own (4×3=12).
    const st1: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("p1a", 3, 1, 1, 600, 4, 1, "manual"),
      uniform("p2b", 1, 3, 2, 450, 4, 2, "manual"),
      uniform("p3c", 1, 1, 4, 400, 4, 3, "manual"),
    ];
    const st2: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("o1a", 3, 1, 1, 600, 7, 1, "manual"),
      uniform("o2b", 1, 3, 2, 450, 7, 2, "manual"),
      uniform("o3c", 1, 1, 4, 400, 7, 3, "manual"),
    ];
    // Asymmetric: st1 scores 7, st2 scores 5, st1 wins 8.
    const games = buildAsymmetricFixture(st1, st2, 7, 5, 8);
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ["p1a", "p2b", "p3c", "o1a", "o2b", "o3c"],
      teams: ["st1", "st2"],
    });

    const result = evaluateIronWall(snap, indexes);
    const p1a = result.candidates.find((c) => c.playerId === "p1a")!;
    // p1a faces st2's shots: 7×3=21 per game × 16 = 336
    // saves/100 = 100 × (1×16) / 336 = 1600/336 ≈ 4.7619
    expect(p1a.raw.savesPer100OpponentShots).toBeCloseTo(
      (100 * 16) / 336,
      APPROX,
    );
    // goals against = st2's official score (5) × 16 / 16 = 5
    expect(p1a.raw.teamGoalsAgainstPerGame).toBeCloseTo(5, APPROX);

    const o1a = result.candidates.find((c) => c.playerId === "o1a")!;
    // o1a faces st1's shots: 4×3=12 per game × 16 = 192
    expect(o1a.raw.savesPer100OpponentShots).toBeCloseTo(
      (100 * 16) / 192,
      APPROX,
    );
    // goals against = st1's official score (7) × 16 / 16 = 7
    expect(o1a.raw.teamGoalsAgainstPerGame).toBeCloseTo(7, APPROX);
  });

  it("mirroring blue/orange identities preserves all metrics", () => {
    // Same fixture but swap which team is blue in every game.
    const st1: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("p1a", 3, 1, 1, 600, 4, 1, "manual"),
      uniform("p2b", 1, 3, 2, 450, 4, 2, "manual"),
      uniform("p3c", 1, 1, 4, 400, 4, 3, "manual"),
    ];
    const st2: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("o1a", 3, 1, 1, 600, 7, 1, "manual"),
      uniform("o2b", 1, 3, 2, 450, 7, 2, "manual"),
      uniform("o3c", 1, 1, 4, 400, 7, 3, "manual"),
    ];

    // Version A: st1 is blue when gi%2===0 (default buildAsymmetricFixture).
    const gamesA = buildAsymmetricFixture(st1, st2, 7, 5, 8);

    // Version B: swap blue/orange in every game (st1 is blue when gi%2===1).
    const gamesB: GameSpec[] = [];
    for (let s = 0; s < 4; s++) {
      const matchId = `m${s + 1}`;
      for (let k = 0; k < 4; k++) {
        const gi = s * 4 + k;
        const st1IsBlue = gi % 2 === 1; // swapped
        const st1WinsThis = gi < 8;
        const winner = st1WinsThis
          ? st1IsBlue
            ? "blue"
            : "orange"
          : st1IsBlue
            ? "orange"
            : "blue";
        if (st1IsBlue) {
          gamesB.push({
            blue: { team: "st1", stats: st1 },
            orange: { team: "st2", stats: st2 },
            matchId,
            winner,
            blueScore: 7,
            orangeScore: 5,
          });
        } else {
          gamesB.push({
            blue: { team: "st2", stats: st2 },
            orange: { team: "st1", stats: st1 },
            matchId,
            winner,
            blueScore: 5,
            orangeScore: 7,
          });
        }
      }
    }

    const players = ["p1a", "p2b", "p3c", "o1a", "o2b", "o3c"];
    const teams = ["st1", "st2"];
    const { snap: snapA, indexes: idxA } = buildMvpFixture({
      games: gamesA,
      players,
      teams,
    });
    const { snap: snapB, indexes: idxB } = buildMvpFixture({
      games: gamesB,
      players,
      teams,
    });

    const resA = evaluateIronWall(snapA, idxA);
    const resB = evaluateIronWall(snapB, idxB);

    const mapA = new Map(resA.ranking.map((r) => [r.playerId, r]));
    const mapB = new Map(resB.ranking.map((r) => [r.playerId, r]));

    for (const pid of players) {
      const a = mapA.get(pid)!;
      const b = mapB.get(pid)!;
      expect(a.ironWallScore).toBeCloseTo(b.ironWallScore, APPROX);
      expect(a.rank).toBe(b.rank);
    }
  });
});

/* ── 3. Partial-series participation ─────────────────────────────────────── */

describe("Iron Wall boundary: partial-series participation", () => {
  it("1+4+4+4 appearances across four series uses correct denominators", () => {
    // Target pPartial appears in 1 game of series 1, then all 4 games of
    // series 2-4. A substitute replaces them in the 3 missed games of series 1.
    const target = uniform("pPartial", 1, 1, 2, 400, 5, 2, "manual");
    const sub = uniform("pPartialSub", 1, 1, 2, 400, 5, 2, "manual");
    const t2 = uniform("pT2", 1, 1, 2, 400, 5, 2, "manual");
    const t3 = uniform("pT3", 1, 1, 2, 400, 5, 2, "manual");
    const st1Full: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      target,
      t2,
      t3,
    ];
    const st1Sub: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      sub,
      t2,
      t3,
    ];

    const st2: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("o1", 1, 1, 2, 400, 5, 2, "manual"),
      uniform("o2", 1, 1, 2, 400, 5, 2, "manual"),
      uniform("o3", 1, 1, 2, 400, 5, 2, "manual"),
    ];

    const games: GameSpec[] = [];
    const winners: ("blue" | "orange")[] = ["blue", "blue", "orange", "orange"];
    for (let s = 0; s < 4; s++) {
      const matchId = `m${s + 1}`;
      for (let k = 0; k < 4; k++) {
        const gi = s * 4 + k;
        const st1IsBlue = gi % 2 === 0;
        const winner = winners[gi % 4];
        const blueScore = winner === "blue" ? 6 : 5;
        const orangeScore = winner === "blue" ? 5 : 6;
        // Series 1 (s=0): pPartial plays only game 0; games 1-3 use substitute.
        const st1Lineup = s === 0 && k > 0 ? st1Sub : st1Full;
        if (st1IsBlue) {
          games.push({
            blue: { team: "st1", stats: st1Lineup },
            orange: { team: "st2", stats: st2 },
            matchId,
            winner,
            blueScore,
            orangeScore,
          });
        } else {
          games.push({
            blue: { team: "st2", stats: st2 },
            orange: { team: "st1", stats: st1Lineup },
            matchId,
            winner,
            blueScore,
            orangeScore,
          });
        }
      }
    }

    const players = ["pPartial", "pPartialSub", "pT2", "pT3", "o1", "o2", "o3"];
    const { snap, indexes } = buildMvpFixture({
      games,
      players,
      teams: ["st1", "st2"],
    });

    // Assert fixture participation before evaluation.
    const pApps = new Set(
      snap.stats
        .filter((r) => r.player_id === "pPartial")
        .map((r) => r.game_id),
    );
    expect(pApps.size).toBe(13);
    const pSeries = new Set(
      snap.stats
        .filter((r) => r.player_id === "pPartial")
        .map((r) => {
          const g = snap.games.find((gg) => gg.id === r.game_id);
          return g?.match_id;
        }),
    );
    expect(pSeries.size).toBe(4);
    // First series: 1 appearance; others: 4 each.
    const s1Apps = snap.stats
      .filter((r) => r.player_id === "pPartial" && r.game_id.startsWith("g"))
      .filter((r) => {
        const g = snap.games.find((gg) => gg.id === r.game_id);
        return g?.match_id === "m1";
      });
    expect(s1Apps).toHaveLength(1);

    // Team has 16 applicable games.
    const teamGames = new Set(
      snap.games
        .filter(
          (g) =>
            g.blue_season_team_id === "st1" ||
            g.orange_season_team_id === "st1",
        )
        .map((g) => g.id),
    );
    expect(teamGames.size).toBe(16);

    // Participation = 13/16 = 0.8125 ≥ 0.6.
    const result = evaluateIronWall(snap, indexes);
    const entry = result.candidates.find((c) => c.playerId === "pPartial")!;
    expect(entry.eligibility.state).toBe("eligible");
    expect(entry.eligibility.participationFraction).toBeCloseTo(
      13 / 16,
      APPROX,
    );

    // Saves/game = (2 × 13) / 13 = 2.
    expect(entry.raw.savesPerGame).toBeCloseTo(2, APPROX);

    // Opponent shots: 5×3=15 per game × 13 = 195.
    // saves/100 = 100 × 26 / 195 ≈ 13.3333
    expect(entry.raw.savesPer100OpponentShots).toBeCloseTo(
      (100 * 26) / 195,
      APPROX,
    );

    // Team save share: pPartial saves = 26; teammates (t2+t3) = 2×2×13 = 52 each
    // → total = 26 + 52 + 52 = 130. Share = 26/130 = 0.2.
    expect(entry.raw.teamSaveShare).toBeCloseTo(26 / 130, APPROX);

    // Goals against = 5 × 13 / 13 = 5 (opponents score 5 in games pPartial plays;
    // but winners alternate — need to check actual opponent scores).
    // In the balanced fixture, each game is 6-5. pPartial plays 13 games; the
    // opponent's score in each is either 5 or 6. Let's compute exactly.
    let goalsAgainst = 0;
    for (const r of snap.stats.filter((r) => r.player_id === "pPartial")) {
      const g = snap.games.find((gg) => gg.id === r.game_id)!;
      const oppScore =
        g.blue_season_team_id === "st1" ? g.orange_score : g.blue_score;
      goalsAgainst += oppScore;
    }
    expect(entry.raw.teamGoalsAgainstPerGame).toBeCloseTo(
      goalsAgainst / 13,
      APPROX,
    );

    // Adjusted demolitions: pPartial has 2 demos × 13 = 26 verified demos,
    // 13 verified appearances. League baseline includes all 7 players.
    // Baseline = total verified demos / total verified appearances.
    // All 7 players have 2 demos/game with manual source.
    // pPartialSub: 3 appearances × 2 = 6. Others: pT2/pT3 = 16×2=32 each,
    // o1/o2/o3 = 16×2=32 each. pPartial = 13×2=26.
    // Total demos = 6 + 32 + 32 + 32 + 32 + 32 + 26 = 192.
    // Total appearances = 3 + 16 + 16 + 16 + 16 + 16 + 13 = 96.
    // Baseline = 192/96 = 2.
    // Adjusted = (26 + 6×2) / (13 + 6) = 38/19 = 2.
    expect(entry.raw.adjustedDemolitionsPerGame).toBeCloseTo(2, APPROX);

    // pPartial should be in the ranking.
    expect(result.ranking.some((r) => r.playerId === "pPartial")).toBe(true);
  });
});

/* ── 4. Demolition availability ──────────────────────────────────────────── */

describe("Iron Wall boundary: demolition availability", () => {
  it("no verified individual demolition sample → baseline substitution available", () => {
    // pNoDemo has no demolition source (unverified). League baseline exists
    // from other players.
    const st1: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      {
        ...uniform("pNoDemo", 1, 1, 2, 400, 5),
        demolitions_inflicted: 5,
        demolitions_inflicted_source: undefined,
      },
      uniform("p2", 1, 1, 2, 400, 5, 2, "manual"),
      uniform("p3", 1, 1, 2, 400, 5, 2, "manual"),
    ];
    const st2: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("o1", 1, 1, 2, 400, 5, 2, "manual"),
      uniform("o2", 1, 1, 2, 400, 5, 2, "manual"),
      uniform("o3", 1, 1, 2, 400, 5, 2, "manual"),
    ];
    const games = buildBalancedFixture(st1, st2);
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ["pNoDemo", "p2", "p3", "o1", "o2", "o3"],
      teams: ["st1", "st2"],
    });

    const result = evaluateIronWall(snap, indexes);
    const entry = result.candidates.find((c) => c.playerId === "pNoDemo")!;

    // League baseline exists (other players have verified demos).
    const baseline = computeDemolitionBaseline(snap, indexes);
    expect(baseline.leagueDemosPerGame).not.toBeNull();

    // pNoDemo has 0 verified appearances but baseline is available → adjusted
    // demolitions = baseline (with absentIndividualSample disclosure).
    expect(entry.raw.adjustedDemolitionsPerGame).not.toBeNull();
    expect(entry.raw.adjustedDemolitionsPerGame).toBeCloseTo(
      baseline.leagueDemosPerGame!,
      APPROX,
    );
    // pNoDemo remains eligible.
    expect(entry.eligibility.state).toBe("eligible");
  });

  it("no verified league demolition exposure → unavailable", () => {
    // No player has verified demolition data.
    const st1: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("p1", 1, 1, 2, 400, 5), // no demo source
      uniform("p2", 1, 1, 2, 400, 5),
      uniform("p3", 1, 1, 2, 400, 5),
    ];
    const st2: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("o1", 1, 1, 2, 400, 5),
      uniform("o2", 1, 1, 2, 400, 5),
      uniform("o3", 1, 1, 2, 400, 5),
    ];
    const games = buildBalancedFixture(st1, st2);
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ["p1", "p2", "p3", "o1", "o2", "o3"],
      teams: ["st1", "st2"],
    });

    const baseline = computeDemolitionBaseline(snap, indexes);
    expect(baseline.leagueDemosPerGame).toBeNull();

    const result = evaluateIronWall(snap, indexes);
    // All candidates: adjusted demolitions unavailable → ineligible.
    for (const c of result.candidates) {
      expect(c.raw.adjustedDemolitionsPerGame).toBeNull();
      expect(c.eligibility.state).not.toBe("eligible");
    }
    expect(result.qualifiedCount).toBe(0);
    expect(result.raceSufficient).toBe(false);
  });
});

/* ── 5. Minimum competitive population ───────────────────────────────────── */

describe("Iron Wall boundary: minimum competitive population", () => {
  it("exactly two eligible candidates → race insufficient, no competitive scores", () => {
    // Only p1 and o1 play all 16 games across 4 series. The other 4 players
    // (p2, p3, o2, o3) play only the first 2 series (8 games, 2 series) → fail
    // the 4-series requirement. Substitutes fill the remaining games to keep
    // 3v3 lineups complete.
    const p1 = uniform("p1", 1, 1, 2, 400, 5, 2, "manual");
    const o1 = uniform("o1", 1, 1, 2, 400, 5, 2, "manual");

    // p2/p3/o2/o3 play only series m1 and m2.
    const p2 = uniform("p2", 1, 1, 2, 400, 5, 2, "manual");
    const p3 = uniform("p3", 1, 1, 2, 400, 5, 2, "manual");
    const o2 = uniform("o2", 1, 1, 2, 400, 5, 2, "manual");
    const o3 = uniform("o3", 1, 1, 2, 400, 5, 2, "manual");

    // Substitutes for series m3 and m4.
    const pSub2 = uniform("psub2", 1, 1, 2, 400, 5, 2, "manual");
    const pSub3 = uniform("psub3", 1, 1, 2, 400, 5, 2, "manual");
    const oSub2 = uniform("osub2", 1, 1, 2, 400, 5, 2, "manual");
    const oSub3 = uniform("osub3", 1, 1, 2, 400, 5, 2, "manual");

    const st1Full: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      p1,
      p2,
      p3,
    ];
    const st1Partial: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      p1,
      pSub2,
      pSub3,
    ];
    const st2Full: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      o1,
      o2,
      o3,
    ];
    const st2Partial: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      o1,
      oSub2,
      oSub3,
    ];

    const games: GameSpec[] = [];
    const winners: ("blue" | "orange")[] = ["blue", "blue", "orange", "orange"];
    for (let s = 0; s < 4; s++) {
      const matchId = `m${s + 1}`;
      const st1Stats = s < 2 ? st1Full : st1Partial;
      const st2Stats = s < 2 ? st2Full : st2Partial;
      for (let k = 0; k < 4; k++) {
        const gi = s * 4 + k;
        const st1IsBlue = gi % 2 === 0;
        const winner = winners[gi % 4];
        const blueScore = winner === "blue" ? 6 : 5;
        const orangeScore = winner === "blue" ? 5 : 6;
        if (st1IsBlue) {
          games.push({
            blue: { team: "st1", stats: st1Stats },
            orange: { team: "st2", stats: st2Stats },
            matchId,
            winner,
            blueScore,
            orangeScore,
          });
        } else {
          games.push({
            blue: { team: "st2", stats: st2Stats },
            orange: { team: "st1", stats: st1Stats },
            matchId,
            winner,
            blueScore,
            orangeScore,
          });
        }
      }
    }

    const allPlayers = [
      "p1",
      "p2",
      "p3",
      "o1",
      "o2",
      "o3",
      "psub2",
      "psub3",
      "osub2",
      "osub3",
    ];
    const { snap, indexes } = buildMvpFixture({
      games,
      players: allPlayers,
      teams: ["st1", "st2"],
    });

    const result = evaluateIronWall(snap, indexes);

    // p1 and o1 played all 16 games across 4 series → eligible.
    for (const pid of ["p1", "o1"]) {
      const e = result.candidates.find((c) => c.playerId === pid)!;
      expect(e).toBeTruthy();
      expect(e.eligibility.state).toBe("eligible");
    }

    // p2, p3, o2, o3 played only 8 games across 2 series → fail series req.
    for (const pid of ["p2", "p3", "o2", "o3"]) {
      const e = result.candidates.find((c) => c.playerId === pid)!;
      expect(e).toBeTruthy();
      expect(e.eligibility.state).not.toBe("eligible");
    }

    // Substitutes also fail (only 8 games, 2 series).
    for (const pid of ["psub2", "psub3", "osub2", "osub3"]) {
      const e = result.candidates.find((c) => c.playerId === pid)!;
      expect(e).toBeTruthy();
      expect(e.eligibility.state).not.toBe("eligible");
    }

    // Exactly two qualified candidates.
    expect(result.qualifiedCount).toBe(2);
    expect(result.raceSufficient).toBe(false);
    // No competitive ranking produced.
    expect(result.ranking).toHaveLength(0);
    // Limitations mention insufficient candidates.
    expect(result.limitations.some((l) => /insufficient/i.test(l))).toBe(true);
    // Requirements were not relaxed — the two eligible candidates have 16 games
    // and 4 series each, not the substitutes.
    const p1Entry = result.candidates.find((c) => c.playerId === "p1")!;
    expect(p1Entry.eligibility.gameCount).toBe(16);
    expect(p1Entry.eligibility.seriesCount).toBe(4);
  });
});
