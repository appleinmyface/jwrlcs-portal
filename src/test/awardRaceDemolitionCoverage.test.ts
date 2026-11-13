/**
 * Demolition coverage-mode + score-effect tests for the Best Playmaker and
 * Defensive Player of the Season award races, exercised through the
 * production `computeAwardRaces` / `demolitionCoverageEnabled` /
 * `resolveRaceMetrics` entry points (no manually constructed
 * ActiveRaceResult).
 */
import { describe, it, expect } from "vitest";
import {
  computePlayerAwardMetrics,
  computeAwardRaces,
  demolitionCoverageEnabled,
  resolveRaceMetrics,
} from "@/lib/league/awardRace";
import { getActiveAward } from "@/lib/league/awardRaceConfig";
import { AWARD_DEMOLITION_COVERAGE_THRESHOLD } from "@/lib/league/awardRaceCoverage";
import { buildIndexes } from "@/lib/supabase/publicSnapshotTypes";
import { buildCoverageFixture } from "./awardRaceCoverageFixtures";

const playmaker = getActiveAward("bestPlaymaker")!;
const defensive = getActiveAward("defensivePlayer")!;

function weightMap(
  metrics: { key: string; weight: number }[],
): Map<string, number> {
  return new Map(metrics.map((m) => [m.key, m.weight]));
}

function qualifiedMetrics(
  snap: ReturnType<typeof buildCoverageFixture>,
  ids: string[],
) {
  const m = computePlayerAwardMetrics(snap, buildIndexes(snap));
  return ids.map((id) => m.get(id)!);
}

describe("demolitionCoverageEnabled — coverage gate", () => {
  it("enables the demolition component when all qualified meet coverage + min games", () => {
    const snap = buildCoverageFixture({
      games: 20,
      series: 20,
      qualified: [
        { id: "Q1", demoGames: 16, demosPerGame: 1 },
        { id: "Q2", demoGames: 16, demosPerGame: 1 },
        { id: "Q3", demoGames: 16, demosPerGame: 1 },
      ],
    });
    const q = qualifiedMetrics(snap, ["Q1", "Q2", "Q3"]);
    expect(demolitionCoverageEnabled(playmaker, q)).toBe(true);
    expect(demolitionCoverageEnabled(defensive, q)).toBe(true);
  });

  it("selects fallback when one qualified candidate is below coverage", () => {
    const snap = buildCoverageFixture({
      games: 20,
      series: 20,
      qualified: [
        { id: "Q1", demoGames: 20, demosPerGame: 1 },
        { id: "Q2", demoGames: 20, demosPerGame: 1 },
        { id: "Q3", demoGames: 15, demosPerGame: 1 },
      ],
    });
    const q = qualifiedMetrics(snap, ["Q1", "Q2", "Q3"]);
    expect(demolitionCoverageEnabled(playmaker, q)).toBe(false);
    expect(demolitionCoverageEnabled(defensive, q)).toBe(false);
  });

  it("selects fallback when one qualified candidate is below the measured-game minimum", () => {
    const snap = buildCoverageFixture({
      games: 20,
      series: 20,
      qualified: [
        { id: "Q1", demoGames: 20, demosPerGame: 1 },
        { id: "Q2", demoGames: 20, demosPerGame: 1 },
        { id: "Q3", demoGames: 9, demosPerGame: 1 },
      ],
    });
    const q = qualifiedMetrics(snap, ["Q1", "Q2", "Q3"]);
    expect(demolitionCoverageEnabled(playmaker, q)).toBe(false);
  });

  it("coverage boundary: 16/20 meets 80%, 15/20 fails", () => {
    const snap16 = buildCoverageFixture({
      games: 20,
      series: 20,
      qualified: [
        { id: "Q1", demoGames: 16, demosPerGame: 1 },
        { id: "Q2", demoGames: 16, demosPerGame: 1 },
        { id: "Q3", demoGames: 16, demosPerGame: 1 },
      ],
    });
    expect(
      demolitionCoverageEnabled(
        playmaker,
        qualifiedMetrics(snap16, ["Q1", "Q2", "Q3"]),
      ),
    ).toBe(true);

    const snap15 = buildCoverageFixture({
      games: 20,
      series: 20,
      qualified: [
        { id: "Q1", demoGames: 15, demosPerGame: 1 },
        { id: "Q2", demoGames: 15, demosPerGame: 1 },
        { id: "Q3", demoGames: 15, demosPerGame: 1 },
      ],
    });
    expect(
      demolitionCoverageEnabled(
        playmaker,
        qualifiedMetrics(snap15, ["Q1", "Q2", "Q3"]),
      ),
    ).toBe(false);
  });

  it("9/10 meets 90% coverage but fails the measured-game minimum", () => {
    const snap = buildCoverageFixture({
      games: 10,
      series: 10,
      qualified: [
        { id: "Q1", demoGames: 9, demosPerGame: 1 },
        { id: "Q2", demoGames: 9, demosPerGame: 1 },
        { id: "Q3", demoGames: 9, demosPerGame: 1 },
      ],
    });
    const q = qualifiedMetrics(snap, ["Q1", "Q2", "Q3"]);
    expect(demolitionCoverageEnabled(playmaker, q)).toBe(false);
  });

  it("known zero demos count as measured observations", () => {
    const snap = buildCoverageFixture({
      games: 20,
      series: 20,
      qualified: [
        { id: "Q1", demoGames: 20, demosPerGame: 0 },
        { id: "Q2", demoGames: 20, demosPerGame: 0 },
        { id: "Q3", demoGames: 20, demosPerGame: 0 },
      ],
    });
    const m = computePlayerAwardMetrics(snap, buildIndexes(snap));
    const q1 = m.get("Q1")!;
    expect(q1.demolitionsInflictedGames).toBe(20);
    expect(q1.demolitionsInflictedPerGame).toBe(0);
    expect(
      demolitionCoverageEnabled(
        playmaker,
        qualifiedMetrics(snap, ["Q1", "Q2", "Q3"]),
      ),
    ).toBe(true);
  });

  it("missing demolitions do not remove an otherwise-qualified candidate", () => {
    const snap = buildCoverageFixture({
      games: 20,
      series: 20,
      qualified: [
        { id: "Q1", demoGames: 20, demosPerGame: 1 },
        { id: "Q2", demoGames: 20, demosPerGame: 1 },
        { id: "Q3", demoGames: 0, demosPerGame: 0 },
      ],
    });
    const m = computePlayerAwardMetrics(snap, buildIndexes(snap));
    const q3 = m.get("Q3")!;
    expect(q3.appearances).toBe(20);
    expect(q3.demolitionsInflictedGames).toBe(0);
    expect(q3.demolitionsInflictedPerGame).toBeNull();
    const { byId } = computeAwardRaces(snap, buildIndexes(snap));
    const pm = byId.get("bestPlaymaker")!;
    if (pm.kind === "active") {
      expect(pm.includesDemos).toBe(false);
      expect(pm.qualifiedCount).toBeGreaterThanOrEqual(3);
    }
  });

  it("an ineligible candidate cannot force fallback", () => {
    const snap = buildCoverageFixture({
      games: 20,
      series: 20,
      qualified: [
        { id: "Q1", demoGames: 20, demosPerGame: 1 },
        { id: "Q2", demoGames: 20, demosPerGame: 1 },
        { id: "Q3", demoGames: 20, demosPerGame: 1 },
      ],
      fillers: [{ id: "F1", games: 2 }], // ineligible: 2 < 10
    });
    const m = computePlayerAwardMetrics(snap, buildIndexes(snap));
    expect(m.get("F1")!.appearances).toBe(2);
    expect(
      demolitionCoverageEnabled(
        playmaker,
        qualifiedMetrics(snap, ["Q1", "Q2", "Q3"]),
      ),
    ).toBe(true);
  });

  it("an empty qualified population does not claim verified demolition coverage", () => {
    const snap = buildCoverageFixture({
      games: 2,
      series: 2, // nobody reaches 10 games
      qualified: [
        { id: "Q1", demoGames: 2, demosPerGame: 1 },
        { id: "Q2", demoGames: 2, demosPerGame: 1 },
        { id: "Q3", demoGames: 2, demosPerGame: 1 },
      ],
    });
    const { byId } = computeAwardRaces(snap, buildIndexes(snap));
    const pm = byId.get("bestPlaymaker")!;
    if (pm.kind === "active") {
      expect(pm.status).toBe("developing");
      expect(pm.candidates).toHaveLength(0);
      expect(pm.includesDemos).toBe(false);
    }
  });
});

describe("resolveRaceMetrics — effective weights", () => {
  it("Playmaker full weights are 45/30/20/5; fallback 50/30/20", () => {
    expect(playmaker.fullMetrics).toBeDefined();
    const full = weightMap(playmaker.fullMetrics!);
    expect(full.get("assistsPerGame")).toBe(45);
    expect(full.get("teamGoalsAssistedPct")).toBe(30);
    expect(full.get("teamGoalsPerGame")).toBe(20);
    expect(full.get("demolitionsInflictedPerGame")).toBe(5);
    const fb = weightMap(playmaker.metrics);
    expect(fb.get("assistsPerGame")).toBe(50);
    expect(fb.get("teamGoalsAssistedPct")).toBe(30);
    expect(fb.get("teamGoalsPerGame")).toBe(20);
  });

  it("Defensive Player full weights are 35/35/25/5; fallback 40/35/25", () => {
    expect(defensive.fullMetrics).toBeDefined();
    const full = weightMap(defensive.fullMetrics!);
    expect(full.get("savesPerGame")).toBe(35);
    expect(full.get("savesPer100OpponentShots")).toBe(35);
    expect(full.get("teamGoalsConcededPerGame")).toBe(25);
    expect(full.get("demolitionsInflictedPerGame")).toBe(5);
    const fb = weightMap(defensive.metrics);
    expect(fb.get("savesPerGame")).toBe(40);
    expect(fb.get("savesPer100OpponentShots")).toBe(35);
    expect(fb.get("teamGoalsConcededPerGame")).toBe(25);
  });

  it("returns fullMetrics when coverage enabled, else fallback", () => {
    const snapFull = buildCoverageFixture({
      games: 20,
      series: 20,
      qualified: [
        { id: "Q1", demoGames: 20, demosPerGame: 1 },
        { id: "Q2", demoGames: 20, demosPerGame: 1 },
        { id: "Q3", demoGames: 20, demosPerGame: 1 },
      ],
    });
    expect(
      resolveRaceMetrics(
        playmaker,
        qualifiedMetrics(snapFull, ["Q1", "Q2", "Q3"]),
      ),
    ).toBe(playmaker.fullMetrics);

    const snapFb = buildCoverageFixture({
      games: 20,
      series: 20,
      qualified: [
        { id: "Q1", demoGames: 20, demosPerGame: 1 },
        { id: "Q2", demoGames: 20, demosPerGame: 1 },
        { id: "Q3", demoGames: 5, demosPerGame: 1 },
      ],
    });
    expect(
      resolveRaceMetrics(
        playmaker,
        qualifiedMetrics(snapFb, ["Q1", "Q2", "Q3"]),
      ),
    ).toBe(playmaker.metrics);
  });
});

describe("computeAwardRaces — score effects of demolition performance", () => {
  function buildScoreFixture(opts: {
    subjectDemos: number;
    othersDemos: number;
    demoGames: number;
    games: number;
    series: number;
    /**
     * demoGames for the last qualified candidate; lower than the others to
     * force the shared fallback for the whole race when set.
     */
    q3DemoGames?: number;
  }): ReturnType<typeof buildCoverageFixture> {
    // A complete fixed 3v3 fixture: six qualified participants (three per
    // team), all with verified demolition data on `demoGames` appearances.
    // Q1 is given a clear core-performance edge (more assists) so it stays
    // inside the displayed top five regardless of its demolition volume; only
    // Q1's demolition volume varies between scenarios, so the qualified
    // population and every core metric stay identical and the demolition score
    // effect is isolated.
    return buildCoverageFixture({
      games: opts.games,
      series: opts.series,
      qualified: [
        {
          id: "Q1",
          demoGames: opts.demoGames,
          demosPerGame: opts.subjectDemos,
          assists: 3,
        },
        { id: "Q2", demoGames: opts.demoGames, demosPerGame: opts.othersDemos },
        { id: "Q3", demoGames: opts.demoGames, demosPerGame: opts.othersDemos },
        { id: "Q4", demoGames: opts.demoGames, demosPerGame: opts.othersDemos },
        { id: "Q5", demoGames: opts.demoGames, demosPerGame: opts.othersDemos },
        {
          id: "Q6",
          demoGames: opts.q3DemoGames ?? opts.demoGames,
          demosPerGame: opts.othersDemos,
        },
      ],
    });
  }

  function subjectScore(
    snap: ReturnType<typeof buildCoverageFixture>,
    awardId: "bestPlaymaker" | "defensivePlayer",
  ): { score: number; includesDemos: boolean } {
    const { byId } = computeAwardRaces(snap, buildIndexes(snap));
    const r = byId.get(awardId)!;
    if (r.kind !== "active") throw new Error("expected active race");
    const c = r.candidates.find((x) => x.playerId === "Q1");
    if (!c) throw new Error("Q1 not in candidate display slice");
    return { score: c.raceScore, includesDemos: r.includesDemos };
  }

  it("Playmaker: changing demolition performance changes an inclusive score by <=5 points", () => {
    const common = { othersDemos: 2, demoGames: 20, games: 20, series: 20 };
    const high = subjectScore(
      buildScoreFixture({ ...common, subjectDemos: 10 }),
      "bestPlaymaker",
    );
    const low = subjectScore(
      buildScoreFixture({ ...common, subjectDemos: 0 }),
      "bestPlaymaker",
    );
    expect(high.includesDemos).toBe(true);
    expect(low.includesDemos).toBe(true);
    const diff = Math.abs(high.score - low.score);
    expect(diff).toBeLessThanOrEqual(5 + 1e-9);
    expect(diff).toBeGreaterThan(1e-9);
  });

  it("Defensive Player: changing demolition performance changes an inclusive score by <=5 points", () => {
    const common = { othersDemos: 2, demoGames: 20, games: 20, series: 20 };
    const high = subjectScore(
      buildScoreFixture({ ...common, subjectDemos: 10 }),
      "defensivePlayer",
    );
    const low = subjectScore(
      buildScoreFixture({ ...common, subjectDemos: 0 }),
      "defensivePlayer",
    );
    expect(high.includesDemos).toBe(true);
    expect(low.includesDemos).toBe(true);
    const diff = Math.abs(high.score - low.score);
    expect(diff).toBeLessThanOrEqual(5 + 1e-9);
    expect(diff).toBeGreaterThan(1e-9);
  });

  it("Under fallback, demolition values do not affect the score", () => {
    const common = { othersDemos: 2, demoGames: 20, games: 20, series: 20 };
    // Q6 has only 5 demo games → fallback for the whole race.
    const high = subjectScore(
      buildScoreFixture({ ...common, subjectDemos: 10, q3DemoGames: 5 }),
      "bestPlaymaker",
    );
    const low = subjectScore(
      buildScoreFixture({ ...common, subjectDemos: 0, q3DemoGames: 5 }),
      "bestPlaymaker",
    );
    expect(high.includesDemos).toBe(false);
    expect(low.includesDemos).toBe(false);
    expect(Math.abs(high.score - low.score)).toBeLessThan(1e-9);
  });

  it("Playmaker inclusive mode uses the 45/30/20/5 weights in the result", () => {
    const snap = buildCoverageFixture({
      games: 20,
      series: 20,
      qualified: [
        { id: "Q1", demoGames: 20, demosPerGame: 1 },
        { id: "Q2", demoGames: 20, demosPerGame: 1 },
        { id: "Q3", demoGames: 20, demosPerGame: 1 },
      ],
    });
    const { byId } = computeAwardRaces(snap, buildIndexes(snap));
    const pm = byId.get("bestPlaymaker")!;
    if (pm.kind !== "active") throw new Error("expected active");
    expect(pm.includesDemos).toBe(true);
    const w = weightMap(pm.raceMetrics);
    expect(w.get("assistsPerGame")).toBe(45);
    expect(w.get("demolitionsInflictedPerGame")).toBe(5);
  });

  it("Defensive Player fallback mode uses the 40/35/25 weights in the result", () => {
    const snap = buildCoverageFixture({
      games: 20,
      series: 20,
      qualified: [
        { id: "Q1", demoGames: 20, demosPerGame: 1 },
        { id: "Q2", demoGames: 20, demosPerGame: 1 },
        { id: "Q3", demoGames: 5, demosPerGame: 1 },
      ],
    });
    const { byId } = computeAwardRaces(snap, buildIndexes(snap));
    const dp = byId.get("defensivePlayer")!;
    if (dp.kind !== "active") throw new Error("expected active");
    expect(dp.includesDemos).toBe(false);
    const w = weightMap(dp.raceMetrics);
    expect(w.get("savesPerGame")).toBe(40);
    expect(w.has("demolitionsInflictedPerGame")).toBe(false);
  });
});

describe("other awards — demolition disclosure scoping", () => {
  it("All-Star, Second Man, and Substitute have no fullMetrics (separate behavior)", () => {
    expect(getActiveAward("allStarClass")!.fullMetrics).toBeUndefined();
    expect(getActiveAward("bestSecondMan")!.fullMetrics).toBeUndefined();
    expect(getActiveAward("bestSubstitute")!.fullMetrics).toBeUndefined();
  });

  it("only Playmaker and Defensive Player declare fullMetrics", () => {
    expect(getActiveAward("bestPlaymaker")!.fullMetrics).toBeDefined();
    expect(getActiveAward("defensivePlayer")!.fullMetrics).toBeDefined();
  });
});

describe("AWARD_DEMOLITION_COVERAGE_THRESHOLD", () => {
  it("is 0.8 (80%)", () => {
    expect(AWARD_DEMOLITION_COVERAGE_THRESHOLD).toBe(0.8);
  });
});
