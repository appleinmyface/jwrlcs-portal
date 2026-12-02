/**
 * Second Man QA selector — integration & highest-MMR exclusion tests.
 *
 * Consumes REAL `evaluateMvp` output. SYNTHETIC fixtures.
 */

import { describe, it, expect } from "vitest";
import type { PlayoffOutlook } from "@/lib/league/playoffOutlook";
import { selectSecondMan } from "@/lib/league/secondManSelection";
import type { TeamRosterEvidence } from "@/lib/league/secondManSelection";
import {
  buildEvaluation,
  buildThreeTeamEvaluation,
  clinchedOutlooks,
  ST1,
  ST2,
  ST3,
} from "./secondManSelectionFixtures";

describe("second man selection — integration with real MVP evaluator", () => {
  it("nominates one representative per team; highest-MMR starter excluded", () => {
    const outlooks = clinchedOutlooks();
    const { mvpResult, teamIdResolver } = buildEvaluation(outlooks);

    const rosters: TeamRosterEvidence[] = [
      {
        seasonTeamId: ST1,
        starters: [
          { playerId: "p1a", seasonTeamId: ST1, mmr: 1800 },
          { playerId: "p2b", seasonTeamId: ST1, mmr: 1650 },
          { playerId: "p3c", seasonTeamId: ST1, mmr: 1450 },
        ],
      },
      {
        seasonTeamId: ST2,
        starters: [
          { playerId: "o1a", seasonTeamId: ST2, mmr: 1800 },
          { playerId: "o2b", seasonTeamId: ST2, mmr: 1650 },
          { playerId: "o3c", seasonTeamId: ST2, mmr: 1450 },
        ],
      },
    ];

    const result = selectSecondMan({
      mvpResult,
      rosters,
      outlookByTeam: outlooks,
      teamIdResolver,
    });

    // p1a (highest MMR) excluded; p2b vs p3c → p2b higher MVP.
    const st1Nom = result.nominees.find((n) => n.playerId === "p2b");
    expect(st1Nom).toBeTruthy();
    expect(result.nominees.length).toBe(2);
    expect(result.nomineeCount).toBe(2);
    expect(result.raceSufficient).toBe(false);
    expect(result.selection.kind).toBe("unavailable");

    // MVP scores and ranks preserved.
    expect(mvpResult.ranking.length).toBe(6);
    const p1a = mvpResult.ranking.find((c) => c.playerId === "p1a");
    expect(p1a).toBeTruthy();
    expect(p1a!.mvpScore).not.toBeNull();
    expect(p1a!.rank).toBe(1);
  });
});

describe("second man selection — sufficient race (≥ 3 nominees)", () => {
  it("tests the three-nominee minimum before the playoff winner filter", () => {
    const outlooks = new Map<string, PlayoffOutlook>([
      [ST1, "eliminated"],
      [ST2, "eliminated"],
      [ST3, "clinched"],
    ]);
    const { mvpResult, teamIdResolver, rosters } =
      buildThreeTeamEvaluation(outlooks);
    const result = selectSecondMan({
      mvpResult,
      teamIdResolver,
      rosters,
      outlookByTeam: outlooks,
    });
    expect(result.nomineeCount).toBe(3);
    expect(result.nominees).toHaveLength(1);
    expect(result.selection).toMatchObject({
      kind: "selected",
      playerId: "r2b",
    });
    outlooks.set(ST3, "eliminated");
    expect(
      selectSecondMan({
        mvpResult,
        teamIdResolver,
        rosters,
        outlookByTeam: outlooks,
      }).selection.kind,
    ).toBe("noEligible");
  });
  it("three teams each nominate one representative; highest MVP wins", () => {
    const outlooks = new Map<string, PlayoffOutlook>([
      [ST1, "clinched"],
      [ST2, "clinched"],
      [ST3, "clinched"],
    ]);
    const { mvpResult, teamIdResolver, rosters } =
      buildThreeTeamEvaluation(outlooks);

    const result = selectSecondMan({
      mvpResult,
      rosters,
      outlookByTeam: outlooks,
      teamIdResolver,
    });

    // Three teams → three nominees → sufficient race.
    expect(result.nomineeCount).toBe(3);
    expect(result.raceSufficient).toBe(true);

    // Selection resolves to the highest-MVP nominee (no exact tie).
    expect(result.selection.kind).toBe("selected");
    if (result.selection.kind !== "selected") return;
    expect(result.selection.playerId).toBe("r2b");

    // MVP scores and full ranking are preserved (not mutated).
    expect(mvpResult.ranking.length).toBe(9);
    const p1a = mvpResult.ranking.find((c) => c.playerId === "p1a");
    expect(p1a).toBeTruthy();
    expect(p1a!.rank).toBe(1);
  });
});

describe("second man selection — highest-MMR exclusion", () => {
  it("excludes the highest-MMR starter regardless of statistical score", () => {
    const outlooks = clinchedOutlooks();
    const { mvpResult, teamIdResolver } = buildEvaluation(outlooks);

    const rosters: TeamRosterEvidence[] = [
      {
        seasonTeamId: ST1,
        starters: [
          { playerId: "p1a", seasonTeamId: ST1, mmr: 2000 },
          { playerId: "p2b", seasonTeamId: ST1, mmr: 1500 },
          { playerId: "p3c", seasonTeamId: ST1, mmr: 1400 },
        ],
      },
      {
        seasonTeamId: ST2,
        starters: [
          { playerId: "o1a", seasonTeamId: ST2, mmr: 2000 },
          { playerId: "o2b", seasonTeamId: ST2, mmr: 1500 },
          { playerId: "o3c", seasonTeamId: ST2, mmr: 1400 },
        ],
      },
    ];

    const result = selectSecondMan({
      mvpResult,
      rosters,
      outlookByTeam: outlooks,
      teamIdResolver,
    });

    expect(result.nominees.find((n) => n.playerId === "p1a")).toBeUndefined();
    expect(result.nominees.find((n) => n.playerId === "p2b")).toBeTruthy();
  });

  it("at most one nominee per team", () => {
    const outlooks = clinchedOutlooks();
    const { mvpResult, teamIdResolver } = buildEvaluation(outlooks);

    const rosters: TeamRosterEvidence[] = [
      {
        seasonTeamId: ST1,
        starters: [
          { playerId: "p1a", seasonTeamId: ST1, mmr: 2000 },
          { playerId: "p2b", seasonTeamId: ST1, mmr: 1500 },
          { playerId: "p3c", seasonTeamId: ST1, mmr: 1400 },
        ],
      },
      {
        seasonTeamId: ST2,
        starters: [
          { playerId: "o1a", seasonTeamId: ST2, mmr: 2000 },
          { playerId: "o2b", seasonTeamId: ST2, mmr: 1500 },
          { playerId: "o3c", seasonTeamId: ST2, mmr: 1400 },
        ],
      },
    ];

    const result = selectSecondMan({
      mvpResult,
      rosters,
      outlookByTeam: outlooks,
      teamIdResolver,
    });

    expect(result.nominees.filter((n) => n.seasonTeamId === ST1).length).toBe(
      1,
    );
    expect(result.nominees.filter((n) => n.seasonTeamId === ST2).length).toBe(
      1,
    );
  });
});

describe("second man selection — either lower-rated starter can win", () => {
  it("the lower-rated starter with the higher MVP score is nominated", () => {
    const outlooks = clinchedOutlooks();
    const { mvpResult, teamIdResolver } = buildEvaluation(outlooks);

    const rosters: TeamRosterEvidence[] = [
      {
        seasonTeamId: ST1,
        starters: [
          { playerId: "p1a", seasonTeamId: ST1, mmr: 2000 },
          { playerId: "p2b", seasonTeamId: ST1, mmr: 1500 },
          { playerId: "p3c", seasonTeamId: ST1, mmr: 1400 },
        ],
      },
      {
        seasonTeamId: ST2,
        starters: [
          { playerId: "o1a", seasonTeamId: ST2, mmr: 2000 },
          { playerId: "o2b", seasonTeamId: ST2, mmr: 1500 },
          { playerId: "o3c", seasonTeamId: ST2, mmr: 1400 },
        ],
      },
    ];

    const result = selectSecondMan({
      mvpResult,
      rosters,
      outlookByTeam: outlooks,
      teamIdResolver,
    });

    const st1Nom = result.nominees.find((n) => n.seasonTeamId === ST1);
    expect(st1Nom).toBeTruthy();
    expect(st1Nom!.playerId).toBe("p2b");
  });
});
