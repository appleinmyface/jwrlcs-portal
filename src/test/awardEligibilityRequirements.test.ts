import { describe, it, expect } from "vitest";
import {
  assessAwardEligibility,
  evaluateMetricAvailability,
  isRacePopulationSufficient,
  resolveMinSeries,
  DEFAULT_MIN_GAMES,
  DEFAULT_MIN_TEAM_GAME_FRACTION,
  SERIES_BASELINE_FRACTION,
  MIN_QUALIFIED_CANDIDATES,
  STANDARD_AWARD_REQUIRED_METRICS,
  type StandardRequirementsConfig,
  type RequiredMetricAvailability,
} from "@/lib/league/awardEligibility";
import {
  collectParticipation,
  collectTeamGameDenominators,
  resolveParticipationDenominator,
  buildFixture,
  resetGid,
} from "./awardEligibilityFixtures";

const DEFAULT_CONFIG: StandardRequirementsConfig = {
  minGames: DEFAULT_MIN_GAMES,
  scheduledSeries: 5,
  minTeamGameFraction: DEFAULT_MIN_TEAM_GAME_FRACTION,
};

const FULL_METRICS: RequiredMetricAvailability = {
  teamImpactShare: 0.3,
  teamGoalShare: null,
  adjustedShootingAvailable: true,
  demolitionBaselineAvailable: true,
  hasIndividualDemolitionSample: true,
};

describe("awardEligibility — standard participation requirements", () => {
  it("12 games, 4 series, 12/20 participation → eligible", () => {
    resetGid();
    const { snap, indexes } = buildFixture({
      team: "st1",
      opp: "st2",
      pid: "p1",
      playerGames: 12,
      games: 20,
      series: 4,
    });
    const parts = collectParticipation(snap, indexes);
    const teamDenoms = collectTeamGameDenominators(snap, indexes);
    const denom = resolveParticipationDenominator(parts.get("p1")!, teamDenoms);
    const res = assessAwardEligibility(
      "p1",
      "mvp",
      parts.get("p1")!,
      denom,
      STANDARD_AWARD_REQUIRED_METRICS.mvp,
      FULL_METRICS,
      DEFAULT_CONFIG,
      "provisional",
    );
    expect(res.state).toBe("eligible");
    expect(res.checks).toEqual({
      games: true,
      series: true,
      participation: true,
      metrics: true,
    });
  });

  it("12 games, 4 series, 12/21 participation → fails 60%", () => {
    resetGid();
    const { snap, indexes } = buildFixture({
      team: "st1",
      opp: "st2",
      pid: "p1",
      playerGames: 12,
      games: 21,
      series: 4,
    });
    const parts = collectParticipation(snap, indexes);
    const teamDenoms = collectTeamGameDenominators(snap, indexes);
    const denom = resolveParticipationDenominator(parts.get("p1")!, teamDenoms);
    const res = assessAwardEligibility(
      "p1",
      "mvp",
      parts.get("p1")!,
      denom,
      STANDARD_AWARD_REQUIRED_METRICS.mvp,
      FULL_METRICS,
      DEFAULT_CONFIG,
      "provisional",
    );
    expect(res.state).toBe("notYetMet");
    expect(res.checks.participation).toBe(false);
    expect(res.participationFraction).toBeCloseTo(12 / 21, 5);
  });

  it("12 games across 3 series → fails series requirement", () => {
    resetGid();
    const { snap, indexes } = buildFixture({
      team: "st1",
      opp: "st2",
      pid: "p1",
      playerGames: 12,
      games: 20,
      series: 3,
    });
    const parts = collectParticipation(snap, indexes);
    const teamDenoms = collectTeamGameDenominators(snap, indexes);
    const denom = resolveParticipationDenominator(parts.get("p1")!, teamDenoms);
    const res = assessAwardEligibility(
      "p1",
      "mvp",
      parts.get("p1")!,
      denom,
      STANDARD_AWARD_REQUIRED_METRICS.mvp,
      FULL_METRICS,
      DEFAULT_CONFIG,
      "provisional",
    );
    expect(res.state).toBe("notYetMet");
    expect(res.checks.series).toBe(false);
    expect(res.seriesCount).toBe(3);
  });

  it("10 games across 4 series → fails game requirement", () => {
    resetGid();
    const { snap, indexes } = buildFixture({
      team: "st1",
      opp: "st2",
      pid: "p1",
      playerGames: 10,
      games: 20,
      series: 4,
    });
    const parts = collectParticipation(snap, indexes);
    const teamDenoms = collectTeamGameDenominators(snap, indexes);
    const denom = resolveParticipationDenominator(parts.get("p1")!, teamDenoms);
    const res = assessAwardEligibility(
      "p1",
      "mvp",
      parts.get("p1")!,
      denom,
      STANDARD_AWARD_REQUIRED_METRICS.mvp,
      FULL_METRICS,
      DEFAULT_CONFIG,
      "provisional",
    );
    expect(res.state).toBe("notYetMet");
    expect(res.checks.games).toBe(false);
    expect(res.gameCount).toBe(10);
  });

  it("provisional shortfall is notYetMet; final shortfall is failed", () => {
    resetGid();
    const { snap, indexes } = buildFixture({
      team: "st1",
      opp: "st2",
      pid: "p1",
      playerGames: 10,
      games: 20,
      series: 4,
    });
    const parts = collectParticipation(snap, indexes);
    const teamDenoms = collectTeamGameDenominators(snap, indexes);
    const denom = resolveParticipationDenominator(parts.get("p1")!, teamDenoms);
    const prov = assessAwardEligibility(
      "p1",
      "mvp",
      parts.get("p1")!,
      denom,
      STANDARD_AWARD_REQUIRED_METRICS.mvp,
      FULL_METRICS,
      DEFAULT_CONFIG,
      "provisional",
    );
    const fin = assessAwardEligibility(
      "p1",
      "mvp",
      parts.get("p1")!,
      denom,
      STANDARD_AWARD_REQUIRED_METRICS.mvp,
      FULL_METRICS,
      DEFAULT_CONFIG,
      "final",
    );
    expect(prov.state).toBe("notYetMet");
    expect(fin.state).toBe("failed");
  });
});

describe("awardEligibility — configurable season length", () => {
  it("minSeries defaults to ceiling of 80% of scheduled series", () => {
    expect(resolveMinSeries({ ...DEFAULT_CONFIG, scheduledSeries: 5 })).toBe(4);
    expect(resolveMinSeries({ ...DEFAULT_CONFIG, scheduledSeries: 10 })).toBe(
      8,
    );
    expect(resolveMinSeries({ ...DEFAULT_CONFIG, scheduledSeries: 3 })).toBe(3);
  });

  it("explicit minSeries overrides the 80% baseline", () => {
    expect(
      resolveMinSeries({ ...DEFAULT_CONFIG, scheduledSeries: 5, minSeries: 3 }),
    ).toBe(3);
  });

  it("the baseline is not derived from published-so-far counts", () => {
    const minSeries = resolveMinSeries({
      minGames: 12,
      scheduledSeries: 5,
      minTeamGameFraction: 0.6,
    });
    expect(minSeries).toBe(4);
    expect(SERIES_BASELINE_FRACTION).toBe(0.8);
  });
});

describe("awardEligibility — required-metric availability", () => {
  it("nullable Team Impact Share is rejected as unavailable", () => {
    const res = evaluateMetricAvailability(
      STANDARD_AWARD_REQUIRED_METRICS.mvp,
      { ...FULL_METRICS, teamImpactShare: null },
    );
    expect(res.available).toBe(false);
    expect(res.missing).toContain("teamImpactShare");
  });

  it("missing shooting inputs remain unavailable", () => {
    const res = evaluateMetricAvailability(
      STANDARD_AWARD_REQUIRED_METRICS.offensiveEngine,
      { ...FULL_METRICS, adjustedShootingAvailable: false },
    );
    expect(res.available).toBe(false);
    expect(res.missing).toContain("adjustedShooting");
  });

  it("no individual demolition sample is acceptable with a verified baseline", () => {
    const res = evaluateMetricAvailability(
      STANDARD_AWARD_REQUIRED_METRICS.ironWall,
      { ...FULL_METRICS, hasIndividualDemolitionSample: false },
    );
    expect(res.available).toBe(true);
  });

  it("no reliable league demolition baseline remains unavailable", () => {
    const res = evaluateMetricAvailability(
      STANDARD_AWARD_REQUIRED_METRICS.ironWall,
      { ...FULL_METRICS, demolitionBaselineAvailable: false },
    );
    expect(res.available).toBe(false);
    expect(res.missing).toContain("demolitionBaseline");
  });

  it("genuine zero-shot performance remains eligible when inputs available", () => {
    resetGid();
    const { snap, indexes } = buildFixture({
      team: "st1",
      opp: "st2",
      pid: "p1",
      playerGames: 12,
      games: 20,
      series: 4,
    });
    const parts = collectParticipation(snap, indexes);
    const teamDenoms = collectTeamGameDenominators(snap, indexes);
    const denom = resolveParticipationDenominator(parts.get("p1")!, teamDenoms);
    const res = assessAwardEligibility(
      "p1",
      "offensiveEngine",
      parts.get("p1")!,
      denom,
      STANDARD_AWARD_REQUIRED_METRICS.offensiveEngine,
      { ...FULL_METRICS, teamGoalShare: 0.2 },
      DEFAULT_CONFIG,
      "provisional",
    );
    expect(res.state).toBe("eligible");
  });

  it("null team goal share is rejected for Offensive Engine", () => {
    const res = evaluateMetricAvailability(
      STANDARD_AWARD_REQUIRED_METRICS.offensiveEngine,
      { ...FULL_METRICS, teamGoalShare: null },
    );
    expect(res.available).toBe(false);
    expect(res.missing).toContain("teamGoalShare");
  });

  it("valid zero team goal share is accepted for Offensive Engine", () => {
    const res = evaluateMetricAvailability(
      STANDARD_AWARD_REQUIRED_METRICS.offensiveEngine,
      { ...FULL_METRICS, teamGoalShare: 0 },
    );
    expect(res.available).toBe(true);
    expect(res.missing).not.toContain("teamGoalShare");
  });

  it("null team goal share does not affect awards that do not require it", () => {
    const res = evaluateMetricAvailability(
      STANDARD_AWARD_REQUIRED_METRICS.mvp,
      { ...FULL_METRICS, teamGoalShare: null },
    );
    expect(res.available).toBe(true);
    expect(res.missing).not.toContain("teamGoalShare");
  });

  it("missing metric observations remain distinct from participation counts", () => {
    resetGid();
    const { snap, indexes } = buildFixture({
      team: "st1",
      opp: "st2",
      pid: "p1",
      playerGames: 12,
      games: 20,
      series: 4,
    });
    const parts = collectParticipation(snap, indexes);
    const teamDenoms = collectTeamGameDenominators(snap, indexes);
    const denom = resolveParticipationDenominator(parts.get("p1")!, teamDenoms);
    const res = assessAwardEligibility(
      "p1",
      "mvp",
      parts.get("p1")!,
      denom,
      STANDARD_AWARD_REQUIRED_METRICS.mvp,
      { ...FULL_METRICS, teamImpactShare: null },
      DEFAULT_CONFIG,
      "provisional",
    );
    expect(res.state).toBe("unavailable");
    expect(res.gameCount).toBe(12);
    expect(res.checks.games).toBe(true);
    expect(res.missingMetrics).toContain("teamImpactShare");
  });
});

describe("awardEligibility — race population sufficiency", () => {
  it("two individually eligible candidates remain eligible while race is insufficient", () => {
    expect(isRacePopulationSufficient(2)).toBe(false);
    expect(MIN_QUALIFIED_CANDIDATES).toBe(3);
  });

  it("three qualified candidates make the race sufficient", () => {
    expect(isRacePopulationSufficient(3)).toBe(true);
    expect(isRacePopulationSufficient(5)).toBe(true);
  });

  it("race insufficiency does not change individual eligibility", () => {
    resetGid();
    const { snap, indexes } = buildFixture({
      team: "st1",
      opp: "st2",
      pid: "p1",
      playerGames: 12,
      games: 20,
      series: 4,
    });
    const parts = collectParticipation(snap, indexes);
    const teamDenoms = collectTeamGameDenominators(snap, indexes);
    const denom = resolveParticipationDenominator(parts.get("p1")!, teamDenoms);
    const res = assessAwardEligibility(
      "p1",
      "mvp",
      parts.get("p1")!,
      denom,
      STANDARD_AWARD_REQUIRED_METRICS.mvp,
      FULL_METRICS,
      DEFAULT_CONFIG,
      "provisional",
    );
    expect(res.state).toBe("eligible");
    expect(isRacePopulationSufficient(1)).toBe(false);
  });
});

describe("awardEligibility — winner restrictions do not remove candidates", () => {
  it("eliminated-team players remain in the statistical candidate population", () => {
    resetGid();
    const { snap, indexes } = buildFixture({
      team: "st1",
      opp: "st2",
      pid: "p1",
      playerGames: 12,
      games: 20,
      series: 4,
    });
    const parts = collectParticipation(snap, indexes);
    expect(parts.get("p1")).toBeDefined();
    expect(parts.get("p1")!.gameCount).toBe(12);
  });
});
