/**
 * Second Man QA selector — MMR ties, MVP-score ties, and missing evidence.
 *
 * Consumes REAL `evaluateMvp` output. SYNTHETIC fixtures.
 */

import { describe, it, expect } from "vitest";
import { evaluateMvp } from "@/lib/league/mvpEvaluation";
import { selectSecondMan } from "@/lib/league/secondManSelection";
import type { TeamRosterEvidence } from "@/lib/league/secondManSelection";
import type { PlayoffOutlook } from "@/lib/league/playoffOutlook";
import {
  buildBaseFixture,
  buildEvaluation,
  clinchedOutlooks,
  makeTeamIdResolver,
  ST1,
  ST2,
  ALL_TEAMS,
} from "./secondManSelectionFixtures";
import {
  buildMvpFixture,
  uniform,
  type PlayerStatSpec,
} from "./mvpEvaluationFixtures";

describe("second man selection — MMR ties", () => {
  it("equal MMR between the two lower-rated starters is harmless", () => {
    const outlooks = clinchedOutlooks();
    const { mvpResult, teamIdResolver } = buildEvaluation(outlooks);

    const rosters: TeamRosterEvidence[] = [
      {
        seasonTeamId: ST1,
        starters: [
          { playerId: "p1a", seasonTeamId: ST1, mmr: 2000 },
          { playerId: "p2b", seasonTeamId: ST1, mmr: 1500 },
          { playerId: "p3c", seasonTeamId: ST1, mmr: 1500 },
        ],
      },
      {
        seasonTeamId: ST2,
        starters: [
          { playerId: "o1a", seasonTeamId: ST2, mmr: 2000 },
          { playerId: "o2b", seasonTeamId: ST2, mmr: 1500 },
          { playerId: "o3c", seasonTeamId: ST2, mmr: 1500 },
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

  it("ambiguous highest-MMR tie without starter ordering → unresolved", () => {
    const outlooks = clinchedOutlooks();
    const { mvpResult, teamIdResolver } = buildEvaluation(outlooks);

    const rosters: TeamRosterEvidence[] = [
      {
        seasonTeamId: ST1,
        starters: [
          { playerId: "p1a", seasonTeamId: ST1, mmr: 2000 },
          { playerId: "p2b", seasonTeamId: ST1, mmr: 2000 },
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

    const st1Unresolved = result.nominations.find(
      (n) => n.kind === "unresolved" && n.seasonTeamId === ST1,
    );
    expect(st1Unresolved).toBeTruthy();
    expect(result.nominees.find((n) => n.seasonTeamId === ST2)).toBeTruthy();
  });

  it("ambiguous highest-MMR tie resolved by authoritative starterRank", () => {
    const outlooks = clinchedOutlooks();
    const { mvpResult, teamIdResolver } = buildEvaluation(outlooks);

    const rosters: TeamRosterEvidence[] = [
      {
        seasonTeamId: ST1,
        starters: [
          { playerId: "p1a", seasonTeamId: ST1, mmr: 2000, starterRank: 1 },
          { playerId: "p2b", seasonTeamId: ST1, mmr: 2000, starterRank: 2 },
          { playerId: "p3c", seasonTeamId: ST1, mmr: 1400, starterRank: 3 },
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
    expect(result.nominees.find((n) => n.playerId === "p1a")).toBeUndefined();
  });
});

describe("second man selection — MVP-score ties", () => {
  it("exact MVP-score tie between two eligible starters → unresolved nomination", () => {
    const outlooks = clinchedOutlooks();
    const st1Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("p1a", 5, 2, 3, 700, 8, 1, "manual"),
      uniform("p2b", 1, 3, 2, 450, 5, 2, "manual"),
      uniform("p3c", 1, 3, 2, 450, 5, 2, "manual"),
    ];
    const st2Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
      uniform("o1a", 3, 1, 1, 600, 8, 1, "manual"),
      uniform("o2b", 1, 3, 2, 450, 5, 2, "manual"),
      uniform("o3c", 1, 1, 4, 400, 4, 3, "manual"),
    ];
    const games = buildBaseFixture(st1Stats, st2Stats);
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ["p1a", "p2b", "p3c", "o1a", "o2b", "o3c"],
      teams: ALL_TEAMS,
    });
    const mvpResult = evaluateMvp(
      snap,
      indexes,
      undefined,
      undefined,
      outlooks,
    );
    const teamIdResolver = makeTeamIdResolver(snap);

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

    const st1Tie = result.nominations.find(
      (n) =>
        n.kind === "unresolved" &&
        n.seasonTeamId === ST1 &&
        n.tiedPlayerIds?.includes("p2b"),
    );
    expect(st1Tie).toBeTruthy();
    if (st1Tie && st1Tie.kind === "unresolved" && st1Tie.tiedPlayerIds) {
      expect([...st1Tie.tiedPlayerIds].sort()).toEqual(["p2b", "p3c"]);
    }
    expect(result.nominees.find((n) => n.seasonTeamId === ST1)).toBeUndefined();
  });
});

describe("second man selection — missing evidence and transfers", () => {
  it("missing roster evidence → no nominee", () => {
    const outlooks = clinchedOutlooks();
    const { mvpResult, teamIdResolver } = buildEvaluation(outlooks);

    const rosters: TeamRosterEvidence[] = [
      { seasonTeamId: ST1, starters: [] },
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

    expect(result.nominations.find((n) => n.kind === "noNominee")).toBeTruthy();
    expect(result.nomineeCount).toBe(1);
  });

  it("wrong starter count → unresolved", () => {
    const outlooks = clinchedOutlooks();
    const { mvpResult, teamIdResolver } = buildEvaluation(outlooks);

    const rosters: TeamRosterEvidence[] = [
      {
        seasonTeamId: ST1,
        starters: [
          { playerId: "p1a", seasonTeamId: ST1, mmr: 2000 },
          { playerId: "p2b", seasonTeamId: ST1, mmr: 1500 },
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

    expect(
      result.nominations.find((n) => n.kind === "unresolved"),
    ).toBeTruthy();
  });
});
