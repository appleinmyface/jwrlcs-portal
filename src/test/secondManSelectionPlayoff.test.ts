/**
 * Second Man QA selector — playoff eligibility, MVP exclusivity, and preservation.
 *
 * Consumes REAL `evaluateMvp` output. SYNTHETIC fixtures.
 */

import { describe, it, expect } from "vitest";
import { selectSecondMan } from "@/lib/league/secondManSelection";
import type { TeamRosterEvidence } from "@/lib/league/secondManSelection";
import type { PlayoffOutlook } from "@/lib/league/playoffOutlook";
import {
  buildEvaluation,
  clinchedOutlooks,
  ST1,
  ST2,
} from "./secondManSelectionFixtures";

describe("second man selection — playoff eligibility", () => {
  it("contention nominees remain projection-eligible", () => {
    const outlooks = new Map<string, PlayoffOutlook>([
      [ST1, "contention"],
      [ST2, "contention"],
    ]);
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

    for (const n of result.nominees) {
      expect(n.playoff.status).toBe("contention");
      expect(n.projectionEligible).toBe(true);
    }
  });

  it("eliminated nominee is not projection-eligible", () => {
    const outlooks = new Map<string, PlayoffOutlook>([
      [ST1, "eliminated"],
      [ST2, "clinched"],
    ]);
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

    const st1Nom = result.nominations.find(
      (n) => n.kind === "nominated" && n.seasonTeamId === ST1,
    ) as
      | Extract<(typeof result.nominations)[number], { kind: "nominated" }>
      | undefined;
    expect(st1Nom).toBeTruthy();
    expect(st1Nom!.playoff.status).toBe("eliminated");
    expect(st1Nom!.projectionEligible).toBe(false);
  });

  it("insufficient race (< 3 nominees) → unavailable selection", () => {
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

    expect(result.nomineeCount).toBe(2);
    expect(result.raceSufficient).toBe(false);
    expect(result.selection.kind).toBe("unavailable");
  });
});

describe("second man selection — MVP exclusivity does not apply", () => {
  it("the MVP winner can also be a Second Man nominee", () => {
    const outlooks = clinchedOutlooks();
    const { mvpResult, teamIdResolver } = buildEvaluation(outlooks);

    // p2b is highest MMR (excluded); p1a (MVP leader) and p3c are the lower pair.
    const rosters: TeamRosterEvidence[] = [
      {
        seasonTeamId: ST1,
        starters: [
          { playerId: "p2b", seasonTeamId: ST1, mmr: 2000 },
          { playerId: "p1a", seasonTeamId: ST1, mmr: 1500 },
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

    const p1aNom = result.nominees.find((n) => n.playerId === "p1a");
    expect(p1aNom).toBeTruthy();
    const p1aMvp = mvpResult.ranking.find((c) => c.playerId === "p1a");
    expect(p1aMvp!.rank).toBe(1);
  });
});

describe("second man selection — preservation of MVP outputs", () => {
  it("selection does not mutate MVP statistical rankings", () => {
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

    const rankingBefore = mvpResult.ranking.map((c) => ({
      playerId: c.playerId,
      mvpScore: c.mvpScore,
      rank: c.rank,
    }));

    selectSecondMan({
      mvpResult,
      rosters,
      outlookByTeam: outlooks,
      teamIdResolver,
    });

    expect(
      mvpResult.ranking.map((c) => ({
        playerId: c.playerId,
        mvpScore: c.mvpScore,
        rank: c.rank,
      })),
    ).toEqual(rankingBefore);
  });
});
