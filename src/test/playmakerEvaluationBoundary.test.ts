/**
 * QA Playmaker evaluation boundary tests.
 *
 * SYNTHETIC fixtures — no production records are changed. Exercises the
 * complete snapshot-to-Playmaker-score path through the real adapter.
 */

import { describe, it, expect } from "vitest";
import { evaluatePlaymaker } from "@/lib/league/playmakerEvaluation";
import {
  buildMvpFixture,
  uniform,
  type GameSpec,
  type PlayerStatSpec,
} from "./mvpEvaluationFixtures";

/* ── helpers ─────────────────────────────────────────────────────────────── */

function buildBaseFixture(
  st1Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec],
  st2Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec],
  opts: { blueScore?: number; orangeScore?: number } = {},
): GameSpec[] {
  const games: GameSpec[] = [];
  const winners: ("blue" | "orange")[] = ["blue", "blue", "orange", "orange"];
  for (let s = 0; s < 4; s++) {
    const matchId = `m${s + 1}`;
    for (let k = 0; k < 4; k++) {
      const st1Wins = winners[s] === "blue";
      games.push({
        blue: { team: "st1", stats: st1Stats },
        orange: { team: "st2", stats: st2Stats },
        matchId,
        winner: winners[s],
        blueScore: opts.blueScore ?? (st1Wins ? 6 : 5),
        orangeScore: opts.orangeScore ?? (st1Wins ? 5 : 6),
      });
    }
  }
  return games;
}

const A = (id: string) => uniform(id, 0, 1, 0, 0, 0, 1, "manual");
const B = (id: string) => uniform(id, 0, 3, 0, 0, 0, 2, "manual");
const C = (id: string) => uniform(id, 0, 1, 0, 0, 0, 3, "manual");

function sixPlayerProfiles() {
  return {
    st1: [A("p1a"), B("p2b"), C("p3c")] as [
      PlayerStatSpec,
      PlayerStatSpec,
      PlayerStatSpec,
    ],
    st2: [A("o1a"), B("o2b"), C("o3c")] as [
      PlayerStatSpec,
      PlayerStatSpec,
      PlayerStatSpec,
    ],
  };
}

/* ── 1. zero assists with positive official denominator ─────────────────── */

describe("Playmaker evaluation — zero assists", () => {
  it("zero assists with positive official denominator is a valid zero share", () => {
    const { st1, st2 } = sixPlayerProfiles();
    // Make p1a have zero assists but keep verified demos.
    st1[0] = uniform("p1a", 0, 0, 0, 0, 0, 1, "manual");
    const games = buildBaseFixture(st1, st2);
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ["p1a", "p2b", "p3c", "o1a", "o2b", "o3c"],
      teams: ["st1", "st2"],
    });
    const r = evaluatePlaymaker(snap, indexes);
    expect(r.qualifiedCount).toBe(6);
    const p1a = r.candidates.find((c) => c.playerId === "p1a")!;
    expect(p1a.finalEligibility.state).toBe("eligible");
    expect(p1a.raw.teamGoalsAssisted).toBe(0);
    expect(p1a.raw.assistsPerGame).toBe(0);
  });
});

/* ── 2. zero official denominator / missing official scores ─────────────── */

describe("Playmaker evaluation — unavailable denominators", () => {
  it("zero official team goals makes teamGoalsAssisted unavailable", () => {
    const { st1, st2 } = sixPlayerProfiles();
    // All games 0-0 → zero official goals for both teams.
    const games = buildBaseFixture(st1, st2, { blueScore: 0, orangeScore: 0 });
    // Need a winner though; set winner blue but 0-0. Override winner to blue.
    for (const g of games) g.winner = "blue";
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ["p1a", "p2b", "p3c", "o1a", "o2b", "o3c"],
      teams: ["st1", "st2"],
    });
    const r = evaluatePlaymaker(snap, indexes);
    // Every player has zero official team goals → teamGoalsAssisted null.
    for (const c of r.candidates) {
      expect(c.raw.teamGoalsAssisted).toBeNull();
      expect(c.finalEligibility.state).toBe("unavailable");
    }
    expect(r.qualifiedCount).toBe(0);
  });

  it("missing official scores make teamGoalsAssisted unavailable", () => {
    const { st1, st2 } = sixPlayerProfiles();
    const games = buildBaseFixture(st1, st2);
    // Remove official scores (default 0-0 but winner set). Actually 0 is a
    // known value; to simulate missing, we need null scores. The fixture
    // builder defaults to 0, so instead omit blueScore/orangeScore entirely
    // and rely on default 0 — but 0 is known. Use a fixture where scores
    // are explicitly absent by building games without score overrides but
    // with winner. The mkGame defaults blue_score/orange_score to 0 (known).
    // To genuinely test missing, we construct a snapshot with null scores.
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ["p1a", "p2b", "p3c", "o1a", "o2b", "o3c"],
      teams: ["st1", "st2"],
    });
    // Force null scores on all games to simulate missing official scores.
    for (const g of snap.games) {
      g.blue_score = null as unknown as number;
      g.orange_score = null as unknown as number;
    }
    const r = evaluatePlaymaker(snap, indexes);
    for (const c of r.candidates) {
      expect(c.raw.teamGoalsAssisted).toBeNull();
      expect(c.finalEligibility.state).toBe("unavailable");
    }
    expect(r.qualifiedCount).toBe(0);
  });
});

/* ── 3. unrelated missing statistics do not affect Playmaker ────────────── */

describe("Playmaker evaluation — unrelated statistics", () => {
  it("missing goals/saves/score/shots do not disqualify a Playmaker candidate", () => {
    const { st1, st2 } = sixPlayerProfiles();
    // Null out goals/saves/score/shots on p1a — Playmaker does not consume them.
    st1[0] = {
      playerId: "p1a",
      goals: null as unknown as number,
      assists: 1,
      saves: null as unknown as number,
      score: null as unknown as number,
      shots: null as unknown as number,
      demolitions_inflicted: 1,
      demolitions_inflicted_source: "manual",
    };
    const games = buildBaseFixture(st1, st2);
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ["p1a", "p2b", "p3c", "o1a", "o2b", "o3c"],
      teams: ["st1", "st2"],
    });
    const r = evaluatePlaymaker(snap, indexes);
    expect(r.qualifiedCount).toBe(6);
    const p1a = r.candidates.find((c) => c.playerId === "p1a")!;
    expect(p1a.finalEligibility.state).toBe("eligible");
  });
});

/* ── 4. conflicting duplicate rows ─────────────────────────────────────── */

describe("Playmaker evaluation — conflicting duplicates", () => {
  it("conflicting assists produce invalid-input in both row orders", () => {
    const { st1, st2 } = sixPlayerProfiles();
    const games = buildBaseFixture(st1, st2);
    const base = buildMvpFixture({
      games,
      players: ["p1a", "p2b", "p3c", "o1a", "o2b", "o3c"],
      teams: ["st1", "st2"],
    });

    // Find p1a's first stat row and add a conflicting duplicate (different assists).
    const firstRow = base.snap.stats.find((s) => s.player_id === "p1a")!;
    const conflicting: typeof firstRow = {
      ...firstRow,
      id: `${firstRow.game_id}-p1a-conflict`,
      assists: 99,
    };

    // Order 1: original then conflicting.
    const snap1: typeof base.snap = {
      ...base.snap,
      stats: [...base.snap.stats, conflicting],
    };
    const r1 = evaluatePlaymaker(snap1, base.indexes);
    expect(r1.inputValid).toBe(false);
    expect(r1.ranking.length).toBe(0);

    // Order 2: conflicting then original.
    const snap2: typeof base.snap = {
      ...base.snap,
      stats: [conflicting, ...base.snap.stats],
    };
    const r2 = evaluatePlaymaker(snap2, base.indexes);
    expect(r2.inputValid).toBe(false);
    expect(r2.ranking.length).toBe(0);
  });

  it("identical duplicate rows do not invalidate the evaluation", () => {
    const { st1, st2 } = sixPlayerProfiles();
    const games = buildBaseFixture(st1, st2);
    const base = buildMvpFixture({
      games,
      players: ["p1a", "p2b", "p3c", "o1a", "o2b", "o3c"],
      teams: ["st1", "st2"],
    });
    const firstRow = base.snap.stats.find((s) => s.player_id === "p1a")!;
    const exactDup: typeof firstRow = {
      ...firstRow,
      id: `${firstRow.game_id}-p1a-dup`,
    };
    const snap: typeof base.snap = {
      ...base.snap,
      stats: [...base.snap.stats, exactDup],
    };
    const r = evaluatePlaymaker(snap, base.indexes);
    expect(r.inputValid).toBe(true);
    expect(r.qualifiedCount).toBe(6);
  });
});

/* ── 5. asymmetric color mapping ───────────────────────────────────────── */

describe("Playmaker evaluation — color mapping", () => {
  it("mirroring blue/orange identities preserves scores and ranks", () => {
    const { st1, st2 } = sixPlayerProfiles();
    const games = buildBaseFixture(st1, st2);
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ["p1a", "p2b", "p3c", "o1a", "o2b", "o3c"],
      teams: ["st1", "st2"],
    });
    const r1 = evaluatePlaymaker(snap, indexes);

    // Mirror: swap blue/orange team ids and scores on every game.
    for (const g of snap.games) {
      const bt = g.blue_season_team_id;
      const ot = g.orange_season_team_id;
      const bs = g.blue_score;
      const os = g.orange_score;
      g.blue_season_team_id = ot;
      g.orange_season_team_id = bt;
      g.blue_score = os;
      g.orange_score = bs;
      // Swap winner side too.
      g.winner_season_team_id =
        g.winner_season_team_id === bt
          ? ot
          : g.winner_season_team_id === ot
            ? bt
            : g.winner_season_team_id;
    }
    const r2 = evaluatePlaymaker(snap, indexes);

    // Same scores and ranks for each player.
    const scoreBy = (r: typeof r1, pid: string) =>
      r.ranking.find((c) => c.playerId === pid)?.playmakerScore;
    const rankBy = (r: typeof r1, pid: string) =>
      r.ranking.find((c) => c.playerId === pid)?.rank;
    for (const pid of ["p1a", "p2b", "p3c", "o1a", "o2b", "o3c"]) {
      expect(scoreBy(r2, pid)).toBeCloseTo(scoreBy(r1, pid)!, 8);
      expect(rankBy(r2, pid)).toBe(rankBy(r1, pid));
    }
  });
});

/* ── 6. partial participation ───────────────────────────────────────────── */

describe("Playmaker evaluation — partial participation", () => {
  it("uses actual appearance counts for numerators and series rates", () => {
    const { st1, st2 } = sixPlayerProfiles();
    // p1a plays 1 + 4 + 4 + 4 = 13 games; misses 3 games in series 1.
    // Replace with a substitute in those 3 games.
    const sub = uniform("p1aSub", 0, 1, 0, 0, 0, 1, "manual");
    const games: GameSpec[] = [];
    const winners: ("blue" | "orange")[] = ["blue", "blue", "orange", "orange"];
    for (let s = 0; s < 4; s++) {
      const matchId = `m${s + 1}`;
      const gamesInSeries = 4;
      for (let k = 0; k < gamesInSeries; k++) {
        // In series 1 (s=0), skip p1a in games k=1,2,3 (play only game 0).
        const p1aPlays = !(s === 0 && k > 0);
        const blueStats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
          p1aPlays ? st1[0] : sub,
          st1[1],
          st1[2],
        ];
        const st1Wins = winners[s] === "blue";
        games.push({
          blue: { team: "st1", stats: blueStats },
          orange: { team: "st2", stats: st2 },
          matchId,
          winner: winners[s],
          blueScore: st1Wins ? 6 : 5,
          orangeScore: st1Wins ? 5 : 6,
        });
      }
    }
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ["p1a", "p2b", "p3c", "o1a", "o2b", "o3c", "p1aSub"],
      teams: ["st1", "st2"],
    });

    // Assert fixture participation before evaluation.
    const p1aGames = new Set(
      snap.stats.filter((r) => r.player_id === "p1a").map((r) => r.game_id),
    );
    expect(p1aGames.size).toBe(13);
    const p1aMatches = new Set(
      snap.stats
        .filter((r) => r.player_id === "p1a")
        .map((r) => {
          const g = snap.games.find((gg) => gg.id === r.game_id)!;
          return g.match_id;
        }),
    );
    expect(p1aMatches.size).toBe(4);

    const r = evaluatePlaymaker(snap, indexes);
    const p1a = r.candidates.find((c) => c.playerId === "p1a")!;
    expect(p1a.finalEligibility.state).toBe("eligible");
    expect(p1a.raw.appearances).toBe(13);
    // Assists/game = 13 assists / 13 appearances = 1.
    expect(p1a.raw.assistsPerGame).toBeCloseTo(1, 10);
  });
});

/* ── 7. demolition availability ─────────────────────────────────────────── */

describe("Playmaker evaluation — demolition availability", () => {
  it("no verified individual demolition sample uses league baseline", () => {
    const { st1, st2 } = sixPlayerProfiles();
    // Remove p1a's demolition provenance (unverified) but keep the value.
    st1[0] = {
      ...st1[0],
      demolitions_inflicted: 1,
      demolitions_inflicted_source: null,
    };
    const games = buildBaseFixture(st1, st2);
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ["p1a", "p2b", "p3c", "o1a", "o2b", "o3c"],
      teams: ["st1", "st2"],
    });
    const r = evaluatePlaymaker(snap, indexes);
    // p1a has no verified individual sample but league baseline exists.
    // Adjusted demos should be the league baseline (2).
    const p1a = r.candidates.find((c) => c.playerId === "p1a")!;
    expect(p1a.finalEligibility.state).toBe("eligible");
    // League baseline from the other 5 verified players:
    // 5 players × 16 games, demos A=1(o1a),B=2,B=2,C=3,C=3 = 1+2+2+3+3 per game...
    // Actually verified: o1a(1),p2b(2),o2b(2),p3c(3),o3c(3) = 11 demos/game ×16=176
    // verified apps = 5×16 = 80. baseline = 176/80 = 2.2
    // p1a adjusted = (0 + 6×2.2)/(0+6) = 13.2/6 = 2.2
    expect(p1a.raw.adjustedDemolitionsPerGame).toBeCloseTo(2.2, 4);
  });

  it("no verified league demolition baseline makes demolitions unavailable", () => {
    const { st1, st2 } = sixPlayerProfiles();
    // Remove all demolition provenance.
    const strip = (arr: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec]) =>
      arr.map((s) => ({ ...s, demolitions_inflicted_source: null })) as [
        PlayerStatSpec,
        PlayerStatSpec,
        PlayerStatSpec,
      ];
    const games = buildBaseFixture(strip(st1), strip(st2));
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ["p1a", "p2b", "p3c", "o1a", "o2b", "o3c"],
      teams: ["st1", "st2"],
    });
    const r = evaluatePlaymaker(snap, indexes);
    // No verified baseline → demolitions unavailable → all candidates unavailable.
    expect(r.qualifiedCount).toBe(0);
    for (const c of r.candidates) {
      expect(c.raw.adjustedDemolitionsPerGame).toBeNull();
      expect(c.finalEligibility.state).toBe("unavailable");
    }
  });
});

/* ── 8. fewer than three qualified candidates ──────────────────────────── */

describe("Playmaker evaluation — insufficient race", () => {
  it("two qualified candidates preserve eligibility but withhold competitive scoring", () => {
    // Only p1a and o1a play all 16 games; others play 8 games (2 series) → fail.
    const sub2 = uniform("sub2b", 0, 3, 0, 0, 0, 2, "manual");
    const sub3 = uniform("sub3c", 0, 1, 0, 0, 0, 3, "manual");
    const osub2 = uniform("osub2b", 0, 3, 0, 0, 0, 2, "manual");
    const osub3 = uniform("osub3c", 0, 1, 0, 0, 0, 3, "manual");

    const games: GameSpec[] = [];
    const winners: ("blue" | "orange")[] = ["blue", "blue", "orange", "orange"];
    for (let s = 0; s < 4; s++) {
      const matchId = `m${s + 1}`;
      for (let k = 0; k < 4; k++) {
        // p2b/p3c/o2b/o3c only play in series 0 and 1 (8 games).
        const playsFull = s < 2;
        const blueStats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
          A("p1a"),
          playsFull ? B("p2b") : sub2,
          playsFull ? C("p3c") : sub3,
        ];
        const orangeStats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
          A("o1a"),
          playsFull ? B("o2b") : osub2,
          playsFull ? C("o3c") : osub3,
        ];
        const st1Wins = winners[s] === "blue";
        games.push({
          blue: { team: "st1", stats: blueStats },
          orange: { team: "st2", stats: orangeStats },
          matchId,
          winner: winners[s],
          blueScore: st1Wins ? 6 : 5,
          orangeScore: st1Wins ? 5 : 6,
        });
      }
    }
    const { snap, indexes } = buildMvpFixture({
      games,
      players: [
        "p1a",
        "p2b",
        "p3c",
        "o1a",
        "o2b",
        "o3c",
        "sub2b",
        "sub3c",
        "osub2b",
        "osub3c",
      ],
      teams: ["st1", "st2"],
    });

    // Assert every game has 3 distinct participants per team.
    for (const g of snap.games) {
      const blue = new Set(
        snap.stats
          .filter((s) => s.game_id === g.id && s.season_team_id === "st1")
          .map((s) => s.player_id),
      );
      const orange = new Set(
        snap.stats
          .filter((s) => s.game_id === g.id && s.season_team_id === "st2")
          .map((s) => s.player_id),
      );
      expect(blue.size).toBe(3);
      expect(orange.size).toBe(3);
    }

    const r = evaluatePlaymaker(snap, indexes);
    // p1a and o1a qualify (16 games, 4 series, 100%).
    // p2b/p3c/o2b/o3c play 8 games, 2 series → fail participation.
    // subs play 8 games, 2 series → fail.
    expect(r.qualifiedCount).toBe(2);
    expect(r.raceSufficient).toBe(false);
    expect(r.ranking.length).toBe(0);

    // The two qualified candidates retain eligible diagnostics.
    const p1a = r.candidates.find((c) => c.playerId === "p1a")!;
    const o1a = r.candidates.find((c) => c.playerId === "o1a")!;
    expect(p1a.finalEligibility.state).toBe("eligible");
    expect(o1a.finalEligibility.state).toBe("eligible");
  });
});
