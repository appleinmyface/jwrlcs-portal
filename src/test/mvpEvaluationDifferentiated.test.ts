/**
 * Differentiated and integration QA MVP evaluation tests.
 *
 * SYNTHETIC fixtures — no production records are changed. Values are
 * hand-calculated to exercise the complete snapshot-to-MVP-score path with
 * differentiated performance, magnitude independence, and edge cases.
 */

import { describe, it, expect } from "vitest";
import { evaluateMvp, MVP_WEIGHTS } from "@/lib/league/mvpEvaluation";
import {
  buildMvpFixture,
  uniform,
  type GameSpec,
  type PlayerStatSpec,
} from "./mvpEvaluationFixtures";
import { buildIndexes } from "@/lib/supabase/publicSnapshotTypes";

/* ── helpers ─────────────────────────────────────────────────────────────── */

/**
 * Build 16 games across 4 distinct series (m1–m4), 4 games each.
 * Series 1–2: st1 wins (blue winner). Series 3–4: st2 wins (orange winner).
 * Each team wins 2 series / 8 games. Official scores are 6–5 in every game
 * (the difference between summed player goals and official goals represents
 * an own goal; winners are NOT reconstructed from player totals).
 */
function buildBaseFixture(
  st1Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec],
  st2Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec],
): GameSpec[] {
  const games: GameSpec[] = [];
  const winners: ("blue" | "orange")[] = ["blue", "blue", "orange", "orange"];
  for (let s = 0; s < 4; s++) {
    const matchId = `m${s + 1}`;
    for (let k = 0; k < 4; k++) {
      games.push({
        blue: { team: "st1", stats: st1Stats },
        orange: { team: "st2", stats: st2Stats },
        matchId,
        winner: winners[s],
      });
    }
  }
  return games;
}

/* ── 1. differentiated end-to-end fixture ────────────────────────────────── */

describe("MVP evaluation — differentiated performance", () => {
  it("produces the expected six-player ranking with correct scores and ranks", () => {
    // Each team has one player with each profile.
    // Profile A: goals 3, assists 1, saves 1, score 600, shots 8
    // Profile B: goals 1, assists 3, saves 2, score 450, shots 5
    // Profile C: goals 1, assists 1, saves 4, score 400, shots 4
    const st1Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("p1a", 3, 1, 1, 600, 8),
      uniform("p2b", 1, 3, 2, 450, 5),
      uniform("p3c", 1, 1, 4, 400, 4),
    ];
    const st2Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("o1a", 3, 1, 1, 600, 8),
      uniform("o2b", 1, 3, 2, 450, 5),
      uniform("o3c", 1, 1, 4, 400, 4),
    ];

    const games = buildBaseFixture(st1Stats, st2Stats);
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ["p1a", "p2b", "p3c", "o1a", "o2b", "o3c"],
      teams: ["st1", "st2"],
    });

    const result = evaluateMvp(snap, indexes);

    // Assert exactly six qualified identities before numerical checks.
    expect(result.qualifiedCount).toBe(6);
    expect(result.ranking.length).toBe(6);

    const ids = result.ranking.map((c) => c.playerId).sort();
    expect(ids).toEqual(["o1a", "o2b", "o3c", "p1a", "p2b", "p3c"]);

    // All six are eligible with 16 games, 4 series, 100% participation.
    for (const c of result.ranking) {
      expect(c.eligibility.state).toBe("eligible");
      expect(c.eligibility.gameCount).toBe(16);
      expect(c.eligibility.seriesCount).toBe(4);
    }

    // ── raw inputs ──────────────────────────────────────────────────────
    // League shooting baseline: aggregate goals / aggregate shots.
    // Per game: A=3, B=1, C=1 → 5 goals; A=8, B=5, C=4 → 17 shots.
    // 16 games × (5 goals, 17 shots) → 80 goals / 272 shots = 5/17.
    const baseline = 5 / 17;

    // Adjusted shooting: (playerGoals + 20 × baseline) / (playerShots + 20)
    // A: (48 + 20 × 5/17) / (128 + 20) = (48 + 100/17) / 148
    //    = (816/17 + 100/17) / 148 = (916/17) / 148 = 916 / (17 × 148) = 916/2516
    //    = 229/629
    const adjA = (48 + 20 * baseline) / (128 + 20);
    const adjB = (16 + 20 * baseline) / (80 + 20);
    const adjC = (16 + 20 * baseline) / (64 + 20);

    expect(adjA).toBeCloseTo(229 / 629, 10);
    expect(adjB).toBeCloseTo(93 / 425, 10);
    expect(adjC).toBeCloseTo(31 / 119, 10);

    // Team Impact Share (per game, aggregated):
    // Per game team totals: score = 600+450+400 = 1450; goals+assists = 4+4+2 = 10;
    //   saves = 1+2+4 = 7; shots = 8+5+4 = 17.
    // A: score 600/1450, off (3+1)/10 = 4/10, save 1/7, shot 8/17
    // B: score 450/1450, off (1+3)/10 = 4/10, save 2/7, shot 5/17
    // C: score 400/1450, off (1+1)/10 = 2/10, save 4/7, shot 4/17
    const tisA = (600 / 1450 + 4 / 10 + 1 / 7 + 8 / 17) / 4;
    const tisB = (450 / 1450 + 4 / 10 + 2 / 7 + 5 / 17) / 4;
    const tisC = (400 / 1450 + 2 / 10 + 4 / 7 + 4 / 17) / 4;

    expect(tisA).toBeCloseTo(0.356809620399884, 12);
    expect(tisB).toBeCloseTo(0.322544190089829, 12);
    expect(tisC).toBeCloseTo(0.320646189510287, 12);

    // Team game-win percentage: 8/16 = 0.5 for everyone.
    for (const c of result.ranking) {
      expect(c.raw.teamGameWinPct).toBeCloseTo(0.5, 5);
      expect(c.raw.teamGameCount).toBe(16);
      expect(c.raw.teamWins).toBe(8);
    }

    // ── final scores and ranks ──────────────────────────────────────────
    // Revised 7-component weights (no team game-win component):
    //   goals=.20, assists=.15, saves=.15, score=.20, shots=.075,
    //   adjustedShooting=.05, teamImpactShare=.175
    // Expected:
    //   A (×2): 54.988737424981, rank 1
    //   B (×2): 48.514180061577, rank 3
    //   C (×2): 42.057830484257, rank 5
    const byId = new Map(result.ranking.map((c) => [c.playerId, c]));
    const a1 = byId.get("p1a")!;
    const a2 = byId.get("o1a")!;
    const b1 = byId.get("p2b")!;
    const b2 = byId.get("o2b")!;
    const c1 = byId.get("p3c")!;
    const c2 = byId.get("o3c")!;

    expect(a1.mvpScore).toBeCloseTo(54.988737424981, 6);
    expect(a2.mvpScore).toBeCloseTo(54.988737424981, 6);
    expect(b1.mvpScore).toBeCloseTo(48.514180061577, 6);
    expect(b2.mvpScore).toBeCloseTo(48.514180061577, 6);
    expect(c1.mvpScore).toBeCloseTo(42.057830484257, 6);
    expect(c2.mvpScore).toBeCloseTo(42.057830484257, 6);

    expect(a1.rank).toBe(1);
    expect(a2.rank).toBe(1);
    expect(b1.rank).toBe(3);
    expect(b2.rank).toBe(3);
    expect(c1.rank).toBe(5);
    expect(c2.rank).toBe(5);

    // All six retained in the full ranking (proves >5 display limit).
    expect(result.ranking.length).toBe(6);
  });

  it("component breakdown for one A-profile player matches independent calculation", () => {
    const st1Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("p1a", 3, 1, 1, 600, 8),
      uniform("p2b", 1, 3, 2, 450, 5),
      uniform("p3c", 1, 1, 4, 400, 4),
    ];
    const st2Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("o1a", 3, 1, 1, 600, 8),
      uniform("o2b", 1, 3, 2, 450, 5),
      uniform("o3c", 1, 1, 4, 400, 4),
    ];

    const games = buildBaseFixture(st1Stats, st2Stats);
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ["p1a", "p2b", "p3c", "o1a", "o2b", "o3c"],
      teams: ["st1", "st2"],
    });

    const result = evaluateMvp(snap, indexes);
    const c = result.ranking.find((x) => x.playerId === "p1a")!;

    // Raw per-game rates.
    expect(c.raw.goalsPerGame).toBeCloseTo(3, 10);
    expect(c.raw.assistsPerGame).toBeCloseTo(1, 10);
    expect(c.raw.savesPerGame).toBeCloseTo(1, 10);
    expect(c.raw.scorePerGame).toBeCloseTo(600, 10);
    expect(c.raw.shotsPerGame).toBeCloseTo(8, 10);
    expect(c.raw.adjustedShooting).toBeCloseTo(229 / 629, 10);
    expect(c.raw.teamImpactShare).toBeCloseTo(0.356809620399884, 12);
    expect(c.raw.teamGameWinPct).toBeCloseTo(0.5, 10);

    // Every metric has a non-null normalization result.
    for (const key of Object.keys(
      MVP_WEIGHTS,
    ) as (keyof typeof MVP_WEIGHTS)[]) {
      expect(c.metrics[key]).not.toBeNull();
    }

    // ── permanent reconciliation against the returned scorer object ──
    // Each contribution equals hybridScore × weight (weight is a fraction,
    // so contribution = hybridScore × weight; no /100 needed since weight
    // is already 0–1).
    const expectedComponents: Record<
      string,
      { hybrid: number; contrib: number; raw: number }
    > = {
      goalsPerGame: { hybrid: 70.714286, contrib: 14.142857, raw: 3 },
      assistsPerGame: { hybrid: 35.625, contrib: 5.34375, raw: 1 },
      savesPerGame: { hybrid: 25.0, contrib: 3.75, raw: 1 },
      scorePerGame: { hybrid: 64.038462, contrib: 12.807692, raw: 600 },
      shotsPerGame: { hybrid: 66.402439, contrib: 4.980183, raw: 8 },
      adjustedShooting: {
        hybrid: 64.820428,
        contrib: 3.241021,
        raw: 229 / 629,
      },
      teamImpactShare: {
        hybrid: 61.275621,
        contrib: 10.723234,
        raw: 0.356809620399884,
      },
    };

    // Exactly seven weighted components; teamGameWinPct is not weighted.
    expect(Object.keys(MVP_WEIGHTS)).toHaveLength(7);
    expect(Object.keys(MVP_WEIGHTS)).not.toContain("teamGameWinPct");
    const totalWeight = Object.values(MVP_WEIGHTS).reduce((a, b) => a + b, 0);
    expect(totalWeight).toBeCloseTo(1, 10);

    let total = 0;
    for (const key of Object.keys(
      MVP_WEIGHTS,
    ) as (keyof typeof MVP_WEIGHTS)[]) {
      const m = c.metrics[key]!;
      const exp = expectedComponents[key];
      // Raw input matches.
      expect(m.rawValue).toBeCloseTo(exp.raw, 8);
      // Hybrid score matches independent calculation.
      expect(m.hybridScore).toBeCloseTo(exp.hybrid, 4);
      // Contribution = hybridScore × weight.
      expect(m.weightedContribution).toBeCloseTo(m.hybridScore * m.weight, 10);
      // Contribution matches independent expectation.
      expect(m.weightedContribution).toBeCloseTo(exp.contrib, 4);
      total += m.weightedContribution;
    }

    // Sum of returned contributions equals returned final score (full precision).
    expect(c.mvpScore).toBeCloseTo(total, 10);
    expect(c.mvpScore).toBeCloseTo(54.988737424981, 6);
  });
});

/* ── 2. magnitude independence ───────────────────────────────────────────── */

describe("MVP evaluation — magnitude matters independently of percentile", () => {
  it("increasing A's goals changes the goals hybrid score via magnitude, not percentile", () => {
    // Base fixture: A=3 goals, B=1, C=1. Goals population = [3,3,1,1,1,1].
    // Percentile of A (value 3): below=4, equal=2 → (4 + (2-1)/2)/(5) = (4+0.5)/5 = 90.
    // Mean = (3+3+1+1+1+1)/6 = 10/6 = 5/3.
    // Magnitude (higher) = 100 × 3/(3 + 5/3) = 100 × 3/(14/3) = 100 × 9/14 = 64.2857...
    // Hybrid = 0.25×90 + 0.75×64.2857 = 22.5 + 48.2143 = 70.7143...
    // Weighted contribution = 0.20 × 70.7143 = 14.1429...

    const st1Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("p1a", 3, 1, 1, 600, 8),
      uniform("p2b", 1, 3, 2, 450, 5),
      uniform("p3c", 1, 1, 4, 400, 4),
    ];
    const st2Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("o1a", 3, 1, 1, 600, 8),
      uniform("o2b", 1, 3, 2, 450, 5),
      uniform("o3c", 1, 1, 4, 400, 4),
    ];

    const games = buildBaseFixture(st1Stats, st2Stats);
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ["p1a", "p2b", "p3c", "o1a", "o2b", "o3c"],
      teams: ["st1", "st2"],
    });

    const baseResult = evaluateMvp(snap, indexes);
    const baseA = baseResult.ranking.find((x) => x.playerId === "p1a")!;
    const baseGoals = baseA.metrics.goalsPerGame!;

    expect(baseGoals.percentile).toBeCloseTo(90, 10);
    expect(baseGoals.populationMean).toBeCloseTo(5 / 3, 10);
    expect(baseGoals.magnitude).toBeCloseTo(64.2857142857, 6);
    expect(baseGoals.hybridScore).toBeCloseTo(70.7142857143, 6);
    expect(baseGoals.weightedContribution).toBeCloseTo(14.1428571429, 6);

    // Variant: increase both A players from 3 to 4 goals per game.
    // Goals population = [4,4,1,1,1,1]. Percentile of A (value 4): below=4, equal=2
    //   → (4 + (2-1)/2)/5 = 90 (unchanged).
    // Mean = (4+4+1+1+1+1)/6 = 12/6 = 2.
    // Magnitude = 100 × 4/(4+2) = 100 × 4/6 = 66.6667...
    // Hybrid = 0.25×90 + 0.75×66.6667 = 22.5 + 50 = 72.5.
    // Weighted contribution = 0.20 × 72.5 = 14.5.
    const st1StatsV: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("p1a", 4, 1, 1, 600, 8),
      uniform("p2b", 1, 3, 2, 450, 5),
      uniform("p3c", 1, 1, 4, 400, 4),
    ];
    const st2StatsV: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("o1a", 4, 1, 1, 600, 8),
      uniform("o2b", 1, 3, 2, 450, 5),
      uniform("o3c", 1, 1, 4, 400, 4),
    ];

    const gamesV = buildBaseFixture(st1StatsV, st2StatsV);
    const { snap: snapV, indexes: indexesV } = buildMvpFixture({
      games: gamesV,
      players: ["p1a", "p2b", "p3c", "o1a", "o2b", "o3c"],
      teams: ["st1", "st2"],
    });

    const varResult = evaluateMvp(snapV, indexesV);
    const varA = varResult.ranking.find((x) => x.playerId === "p1a")!;
    const varGoals = varA.metrics.goalsPerGame!;

    expect(varGoals.percentile).toBeCloseTo(90, 10);
    expect(varGoals.populationMean).toBeCloseTo(2, 10);
    expect(varGoals.magnitude).toBeCloseTo(66.6666666667, 6);
    expect(varGoals.hybridScore).toBeCloseTo(72.5, 6);
    expect(varGoals.weightedContribution).toBeCloseTo(14.5, 6);

    // Percentile unchanged; magnitude and hybrid increased.
    expect(varGoals.percentile).toBeCloseTo(baseGoals.percentile, 10);
    expect(varGoals.magnitude).toBeGreaterThan(baseGoals.magnitude);
    expect(varGoals.hybridScore).toBeGreaterThan(baseGoals.hybridScore);
  });
});

/* ── 3. remaining integration cases ──────────────────────────────────────── */

describe("MVP evaluation — integration edge cases", () => {
  it("missing required metrics produce unavailable eligibility, not zero inputs", () => {
    // p1 has valid stats; p2 has null shots (missing) → adjusted shooting
    // unavailable → p2 ineligible on metric grounds. But p1's TIS may also be
    // affected if p2's missing shots exclude the whole appearance from TIS.
    // Use a fixture where p1's TIS is still computable.
    //
    // To isolate: give p2 null shots. TIS requires all 3 teammates to have
    // valid stats, so p1's TIS becomes unavailable too (missing teammate
    // data). That makes p1 ineligible on teamImpactShare grounds.
    //
    // This proves: missing teammate stats can make other players' TIS
    // unavailable — a legitimate dependency.
    const mkStatWithMissingShots = (
      playerId: string,
      teamId: string,
      gameId: string,
      goals: number,
      assists: number,
      saves: number,
      score: number,
      shots: number | null,
    ) => ({
      id: `${gameId}-${playerId}`,
      game_id: gameId,
      player_id: playerId,
      season_team_id: teamId,
      score,
      goals,
      assists,
      saves,
      shots: shots ?? 0, // PubStat requires number; we simulate missing via 0
      is_mvp: false,
      demolitions_inflicted: null,
    });

    // Use the standard fixture builder but with a player who has 0 shots
    // (simulating missing shooting data). The adjustedShooting helper treats
    // 0 shots as valid (verified zero), so to truly test "missing" we need
    // a different approach: use a fixture where one player's shots are
    // genuinely unavailable.
    //
    // Since PubStat.shots is a non-optional number, "missing" in the
    // adjusted-shooting sense means the stat row is absent or the value is
    // non-finite. The helper's validStat() rejects non-finite values.
    // We test the eligibility path: a player with no valid shooting
    // appearances gets adjustedShooting=null → unavailable.

    // Simpler: build a fixture where one team has only 2 participants in
    // some games (incomplete lineup). That player's TIS is unavailable.
    // Actually, the cleanest test: a player who appears in games but whose
    // teammate has invalid stats → TIS excludes those appearances → if all
    // excluded, TIS unavailable → player ineligible.

    // For this test, use the missed-games approach: p1 plays 12/16 games
    // but in those 12 games a teammate has invalid (negative) score.
    // TIS excludes all → unavailable → p1 ineligible.
    const st1Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("p1", 2, 1, 3, 100, 5),
      { ...uniform("p2", 2, 1, 3, 100, 5), score: -1 },
      uniform("p3", 2, 1, 3, 100, 5),
    ];
    const st2Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("o1", 2, 1, 3, 100, 5),
      uniform("o2", 2, 1, 3, 100, 5),
      uniform("o3", 2, 1, 3, 100, 5),
    ];

    const games = buildBaseFixture(st1Stats, st2Stats);
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ["p1", "p2", "p3", "o1", "o2", "o3"],
      teams: ["st1", "st2"],
    });

    const result = evaluateMvp(snap, indexes);

    // p1: TIS unavailable because teammate p2 has invalid score in every
    // game → all appearances excluded → TIS null → ineligible.
    const p1 = result.candidates.find((c) => c.playerId === "p1")!;
    expect(p1.eligibility.state).toBe("unavailable");
    expect(p1.eligibility.missingMetrics).toContain("teamImpactShare");
    expect(p1.raw.teamImpactShare).toBeNull();

    // p2 (the player with invalid score): TIS also unavailable.
    const p2 = result.candidates.find((c) => c.playerId === "p2")!;
    expect(p2.eligibility.state).toBe("unavailable");
    expect(p2.eligibility.missingMetrics).toContain("teamImpactShare");
  });

  it("verified zero goals and zero shots remain eligible when adjusted shooting is available", () => {
    // A player with 0 goals and 0 shots every game. Adjusted shooting
    // returns the league baseline (prior dominates). As long as the league
    // baseline exists (other players have shots), this player is eligible.
    const st1Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("p1zero", 0, 1, 3, 100, 0),
      uniform("p2", 2, 1, 3, 100, 5),
      uniform("p3", 2, 1, 3, 100, 5),
    ];
    const st2Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("o1", 2, 1, 3, 100, 5),
      uniform("o2", 2, 1, 3, 100, 5),
      uniform("o3", 2, 1, 3, 100, 5),
    ];

    const games = buildBaseFixture(st1Stats, st2Stats);
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ["p1zero", "p2", "p3", "o1", "o2", "o3"],
      teams: ["st1", "st2"],
    });

    const result = evaluateMvp(snap, indexes);
    const p1 = result.candidates.find((c) => c.playerId === "p1zero")!;

    // ── Zero-shot fixture identity and aggregate totals ──
    // This is a SEPARATE fixture from the differentiated one. It is NOT derived
    // from the differentiated fixture by zeroing one A player.
    // Players: p1zero (0 goals, 0 shots) + 5 others (2 goals, 5 shots each).
    // 16 games, 6 players per game = 96 stat rows (p1zero contributes 0 goals/0 shots).
    // Aggregate goals = 5 players × 2 goals × 16 games = 160.
    // Aggregate shots = 5 players × 5 shots × 16 games = 400.
    // League baseline = 160 / 400 = 0.4.
    let totalGoals = 0;
    let totalShots = 0;
    for (const s of snap.stats) {
      totalGoals += s.goals;
      totalShots += s.shots;
    }
    expect(totalGoals).toBe(160);
    expect(totalShots).toBe(400);
    const baseline = totalGoals / totalShots;
    expect(baseline).toBeCloseTo(0.4, 10);

    // Adjusted shooting is available (league baseline exists).
    expect(p1.raw.adjustedShooting).not.toBeNull();
    // p1zero: (0 + 20×0.4) / (0 + 20) = 8/20 = 0.4 (prior dominates).
    expect(p1.raw.adjustedShooting).toBeCloseTo(0.4, 10);

    // TIS: p1 has 0 goals + 1 assist = 1 offensive contribution.
    // Team offensive = (0+1) + (2+1) + (2+1) = 7. So off share = 1/7.
    // That's valid (non-null). All components valid → TIS available.
    expect(p1.raw.teamImpactShare).not.toBeNull();

    // Eligible (16 games, 4 series, 100% participation, all metrics available).
    expect(p1.eligibility.state).toBe("eligible");
  });

  it("ambiguous transfer attribution remains unavailable", () => {
    // p1 plays 8 games for st1 and 8 games for st2 (a transfer).
    // Multi-team history → denominator unresolved → unavailable.
    const st1Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("p1", 2, 1, 3, 100, 5),
      uniform("p2", 2, 1, 3, 100, 5),
      uniform("p3", 2, 1, 3, 100, 5),
    ];
    const st2Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("p1", 2, 1, 3, 100, 5),
      uniform("o2", 2, 1, 3, 100, 5),
      uniform("o3", 2, 1, 3, 100, 5),
    ];

    const games: GameSpec[] = [];
    const winners: ("blue" | "orange")[] = ["blue", "blue", "orange", "orange"];
    for (let s = 0; s < 4; s++) {
      const matchId = `m${s + 1}`;
      for (let k = 0; k < 4; k++) {
        // In series 1-2 (s=0,1), p1 plays for st1 (blue).
        // In series 3-4 (s=2,3), p1 plays for st2 (orange).
        const blue =
          s < 2
            ? st1Stats
            : ([
                uniform("p4", 2, 1, 3, 100, 5),
                uniform("p2", 2, 1, 3, 100, 5),
                uniform("p3", 2, 1, 3, 100, 5),
              ] as [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec]);
        const orange =
          s < 2
            ? ([
                uniform("o1", 2, 1, 3, 100, 5),
                uniform("o2", 2, 1, 3, 100, 5),
                uniform("o3", 2, 1, 3, 100, 5),
              ] as [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec])
            : st2Stats;
        games.push({
          blue: { team: "st1", stats: blue },
          orange: { team: "st2", stats: orange },
          matchId,
          winner: winners[s],
        });
      }
    }

    const { snap, indexes } = buildMvpFixture({
      games,
      players: ["p1", "p2", "p3", "p4", "o1", "o2", "o3"],
      teams: ["st1", "st2"],
    });

    const result = evaluateMvp(snap, indexes);
    const p1 = result.candidates.find((c) => c.playerId === "p1")!;

    // p1 represented both st1 and st2 → ambiguous multi-team history.
    expect(p1.eligibility.state).toBe("unavailable");
    expect(p1.eligibility.denominatorResolved).toBe(false);
    expect(p1.eligibility.unresolvedReason).toContain("ambiguous");
  });

  it("exact duplicates are counted once", () => {
    const st1Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("p1", 2, 1, 3, 100, 5),
      uniform("p2", 2, 1, 3, 100, 5),
      uniform("p3", 2, 1, 3, 100, 5),
    ];
    const st2Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("o1", 2, 1, 3, 100, 5),
      uniform("o2", 2, 1, 3, 100, 5),
      uniform("o3", 2, 1, 3, 100, 5),
    ];

    const games = buildBaseFixture(st1Stats, st2Stats);
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ["p1", "p2", "p3", "o1", "o2", "o3"],
      teams: ["st1", "st2"],
    });

    // Add exact duplicate stat rows for p1 in every game.
    const dupStats = [...snap.stats];
    for (const g of snap.games) {
      const orig = snap.stats.find(
        (s) => s.game_id === g.id && s.player_id === "p1",
      )!;
      dupStats.push({ ...orig, id: `${orig.id}-dup` });
    }
    const dupSnap = { ...snap, stats: dupStats };

    const { indexes: dupIndexes } = buildMvpFixture({
      games,
      players: ["p1", "p2", "p3", "o1", "o2", "o3"],
      teams: ["st1", "st2"],
    });
    // Rebuild indexes with the duplicate stats.
    const dupIdx = buildIndexes(dupSnap);

    const baseResult = evaluateMvp(snap, indexes);
    const dupResult = evaluateMvp(dupSnap, dupIdx);

    // Duplicate rows must not change any result.
    expect(dupResult.qualifiedCount).toBe(baseResult.qualifiedCount);
    expect(dupResult.ranking.length).toBe(baseResult.ranking.length);
    for (let i = 0; i < baseResult.ranking.length; i++) {
      expect(dupResult.ranking[i].playerId).toBe(
        baseResult.ranking[i].playerId,
      );
      expect(dupResult.ranking[i].mvpScore).toBeCloseTo(
        baseResult.ranking[i].mvpScore!,
        10,
      );
    }
  });

  it("fewer than three qualified candidates prevents competitive scoring without changing individual eligibility", () => {
    // Only 2 players meet the 12-game / 4-series / 60% requirement.
    // Build a fixture with 2 full-time players and 4 part-time players.
    const fullStats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("p1", 2, 1, 3, 100, 5),
      uniform("p2", 2, 1, 3, 100, 5),
      uniform("p3", 2, 1, 3, 100, 5),
    ];
    const st2Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("o1", 2, 1, 3, 100, 5),
      uniform("o2", 2, 1, 3, 100, 5),
      uniform("o3", 2, 1, 3, 100, 5),
    ];

    // p3 and o3 only play in series 1 (4 games, 1 series) → notYetMet.
    // p1, p2, o1, o2 play all 16 games → eligible.
    // That's 4 qualified, which is ≥3. To get <3, make p2 and o2 also part-time.
    //
    // Simpler: 2 teams, but only st1's 3 players play all games, and st2
    // rotates. Actually, the easiest: use a 2-team fixture where only
    // 2 players appear in all 16 games.
    //
    // Let's make p3, o2, o3 part-time (only series 1). Then p1, p2, o1
    // are full-time = 3 qualified. To get 2, make o1 part-time too.
    //
    // p1, p2 full-time (16 games, 4 series). Everyone else part-time.
    const games: GameSpec[] = [];
    const winners: ("blue" | "orange")[] = ["blue", "blue", "orange", "orange"];
    for (let s = 0; s < 4; s++) {
      const matchId = `m${s + 1}`;
      for (let k = 0; k < 4; k++) {
        // st1: p1, p2 always; p3 only in series 1 (s=0).
        const st1Lineup: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] =
          s === 0
            ? fullStats
            : [
                uniform("p1", 2, 1, 3, 100, 5),
                uniform("p2", 2, 1, 3, 100, 5),
                uniform("p3sub", 2, 1, 3, 100, 5),
              ];
        // st2: all part-time (only series 1).
        const st2Lineup =
          s === 0
            ? st2Stats
            : ([
                uniform("o1sub", 2, 1, 3, 100, 5),
                uniform("o2sub", 2, 1, 3, 100, 5),
                uniform("o3sub", 2, 1, 3, 100, 5),
              ] as [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec]);
        games.push({
          blue: { team: "st1", stats: st1Lineup },
          orange: { team: "st2", stats: st2Lineup },
          matchId,
          winner: winners[s],
        });
      }
    }

    const { snap, indexes } = buildMvpFixture({
      games,
      players: [
        "p1",
        "p2",
        "p3",
        "p3sub",
        "o1",
        "o2",
        "o3",
        "o1sub",
        "o2sub",
        "o3sub",
      ],
      teams: ["st1", "st2"],
    });

    const result = evaluateMvp(snap, indexes);

    // p1 and p2 are full-time (16 games, 4 series, 100%) → eligible.
    const p1 = result.candidates.find((c) => c.playerId === "p1")!;
    const p2 = result.candidates.find((c) => c.playerId === "p2")!;
    expect(p1.eligibility.state).toBe("eligible");
    expect(p2.eligibility.state).toBe("eligible");

    // p3, o1, o2, o3 only play series 1 (4 games, 1 series) → notYetMet.
    const p3 = result.candidates.find((c) => c.playerId === "p3")!;
    expect(p3.eligibility.state).toBe("notYetMet");

    // Only 2 qualified → race not sufficient.
    expect(result.qualifiedCount).toBe(2);
    expect(result.raceSufficient).toBe(false);

    // Individual eligibility is unchanged: p1 and p2 are still "eligible".
    // The race insufficiency does not retroactively change their state.
    expect(p1.eligibility.state).toBe("eligible");
    expect(p2.eligibility.state).toBe("eligible");
  });
});
