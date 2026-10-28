/**
 * Focused invariance test: the player Overall must NOT depend on team-result
 * fields (game/series wins & losses). Changing only team results while holding
 * individual statistics, contribution inputs, MMR, and sample size constant must
 * leave the Overall unchanged. Team success was removed from the model.
 */
import { describe, it, expect } from "vitest";
import { computeOverallRating } from "@/lib/league/overallRatingCompute";
import type {
  OverallLeagueContext,
  PlayerInputs,
} from "@/lib/league/overallRatingContext";
import type {
  PublicSnapshot,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";
import type { PlayerSeasonStats } from "@/lib/league/playerStats";
import type { ContributionContext } from "@/lib/league/overallContribution";

function stubStats(playerId: string): PlayerSeasonStats {
  return {
    playerId,
    gamesPlayed: 12,
    seriesPlayed: 6,
    gameWins: 0,
    gameLosses: 0,
    seriesWins: 0,
    seriesLosses: 0,
    totalScore: 2400,
    avgScore: 200,
    goals: 18,
    avgGoals: 1.5,
    assists: 10,
    avgAssists: 0.83,
    saves: 20,
    avgSaves: 1.67,
    shots: 60,
    avgShots: 5,
    shootingPercentage: 30,
    mvps: 2,
    demolitionsInflicted: 8,
    demolitionsTaken: 5,
    avgDemosInflicted: 0.67,
    avgDemosTaken: 0.42,
    demosGamesWithVerified: 12,
    currentSeasonTeamId: "team-a",
    role: null,
    isCaptain: false,
  };
}

function stubContribution(): ContributionContext {
  return {
    goalInvolvement: 0.65,
    goalShare: 0.4,
    assistShare: 0.35,
    saveShare: 0.3,
    demoShare: 0.5,
    teammateGoals: 27,
    playerAssists: 10,
    leadsOffense: true,
    leadsDefense: false,
    leadsPhysical: true,
    sharedGames: 12,
  } as ContributionContext;
}

function stubInputs(
  playerId: string,
  overrides: Partial<PlayerInputs>,
): PlayerInputs {
  const stats = stubStats(playerId);
  return {
    stats,
    mmr: 1500,
    gamesPlayed: 12,
    seriesPlayed: 6,
    gameWins: 9,
    gameLosses: 3,
    seriesWins: 4,
    seriesLosses: 2,
    goals: 18,
    assists: 10,
    saves: 20,
    shots: 60,
    demosInflicted: 8,
    demosTaken: 5,
    demosInfKnownGames: 12,
    demosTakenKnownGames: 12,
    totalEligibleGames: 12,
    shootingEligible: true,
    contribution: stubContribution(),
    ...overrides,
  };
}

/** Build a minimal league context with a few eligible players for comparison. */
function buildContext(inputs: PlayerInputs[]): OverallLeagueContext {
  const byPlayer = new Map<string, PlayerInputs>();
  for (const i of inputs) byPlayer.set(i.stats.playerId, i);

  const eligible = inputs.filter((i) => i.gamesPlayed >= 4);
  const goalsPerGame: number[] = [];
  const shotsPerGame: number[] = [];
  const assistsPerGame: number[] = [];
  const savesPerGame: number[] = [];
  const shootingPct: number[] = [];
  const demosInflictedPerGame: number[] = [];
  const demosTakenPerGame: number[] = [];
  const gameWinRates: number[] = [];
  const seriesWinRates: number[] = [];
  const mmrRatings: number[] = [];
  const adjustedAssistShares: number[] = [];

  let sumGoals = 0,
    sumShots = 0,
    sumAssists = 0,
    sumSaves = 0,
    sumGames = 0,
    sumInf = 0,
    sumInfGames = 0,
    sumTaken = 0,
    sumTakenGames = 0;
  for (const i of eligible) {
    const gp = i.gamesPlayed;
    if (gp > 0) {
      goalsPerGame.push(i.goals / gp);
      shotsPerGame.push(i.shots / gp);
      assistsPerGame.push(i.assists / gp);
      savesPerGame.push(i.saves / gp);
      shootingPct.push(i.shots > 0 ? (i.goals / i.shots) * 100 : 0);
      gameWinRates.push(
        i.gameWins + i.gameLosses > 0
          ? i.gameWins / (i.gameWins + i.gameLosses)
          : 0,
      );
      if (i.seriesPlayed > 0)
        seriesWinRates.push(i.seriesWins / i.seriesPlayed);
      sumGoals += i.goals;
      sumShots += i.shots;
      sumAssists += i.assists;
      sumSaves += i.saves;
      sumGames += gp;
    }
    if (i.demosInflicted != null && i.demosInfKnownGames > 0) {
      demosInflictedPerGame.push(i.demosInflicted / i.demosInfKnownGames);
      sumInf += i.demosInflicted;
      sumInfGames += i.demosInfKnownGames;
    }
    if (i.demosTaken != null && i.demosTakenKnownGames > 0) {
      demosTakenPerGame.push(i.demosTaken / i.demosTakenKnownGames);
      sumTaken += i.demosTaken;
      sumTakenGames += i.demosTakenKnownGames;
    }
    if (i.mmr != null) mmrRatings.push(i.mmr);
    adjustedAssistShares.push(0.4);
  }

  return {
    rates: {
      goalsPerGame: sumGames > 0 ? sumGoals / sumGames : 0,
      shotsPerGame: sumGames > 0 ? sumShots / sumGames : 0,
      assistsPerGame: sumGames > 0 ? sumAssists / sumGames : 0,
      savesPerGame: sumGames > 0 ? sumSaves / sumGames : 0,
      shootingPct: sumShots > 0 ? (sumGoals / sumShots) * 100 : 0,
      demosInflictedPerGame: sumInfGames > 0 ? sumInf / sumInfGames : null,
      demosTakenPerGame: sumTakenGames > 0 ? sumTaken / sumTakenGames : null,
      gameWinRate: sumGames > 0 ? 0.5 : 0,
      seriesWinRate: 0.5,
      assistedTeammateRate: 0.4,
      count: eligible.length,
    },
    goalsPerGame,
    shotsPerGame,
    assistsPerGame,
    savesPerGame,
    shootingPct,
    demosInflictedPerGame,
    demosTakenPerGame,
    gameWinRates,
    seriesWinRates,
    mmrRatings,
    adjustedAssistShares,
    inputsByPlayer: byPlayer,
    eligibleCount: eligible.length,
  };
}

const EMPTY_SNAP = { players: [] } as unknown as PublicSnapshot;
const EMPTY_INDEXES = {
  membershipsByPlayerId: new Map(),
  membershipsBySeasonTeamId: new Map(),
  playersById: new Map(),
} as unknown as SnapshotIndexes;

describe("Overall excludes team success", () => {
  it("changing only team wins/losses does not change the Overall", () => {
    const base = stubInputs("p1", {});
    const winning = stubInputs("p1", {
      gameWins: 12,
      gameLosses: 0,
      seriesWins: 6,
      seriesLosses: 0,
    });
    const losing = stubInputs("p1", {
      gameWins: 0,
      gameLosses: 12,
      seriesWins: 0,
      seriesLosses: 6,
    });

    // The comparison population must be stable across the three runs; only the
    // target player's team results change. Build a shared population of extras.
    const extras = [
      stubInputs("p2", { mmr: 1400, goals: 10, shots: 40, saves: 15 }),
      stubInputs("p3", { mmr: 1600, goals: 25, shots: 70, saves: 30 }),
      stubInputs("p4", { mmr: 1550, goals: 14, shots: 55, saves: 22 }),
    ];

    const ctxBase = buildContext([base, ...extras]);
    const ctxWin = buildContext([winning, ...extras]);
    const ctxLose = buildContext([losing, ...extras]);

    const rBase = computeOverallRating(
      "p1",
      ctxBase,
      EMPTY_SNAP,
      EMPTY_INDEXES,
    )!;
    const rWin = computeOverallRating("p1", ctxWin, EMPTY_SNAP, EMPTY_INDEXES)!;
    const rLose = computeOverallRating(
      "p1",
      ctxLose,
      EMPTY_SNAP,
      EMPTY_INDEXES,
    )!;

    expect(rWin.overall).toBe(rBase.overall);
    expect(rLose.overall).toBe(rBase.overall);
    expect(rWin.composite).toBe(rBase.composite);
    expect(rLose.composite).toBe(rBase.composite);

    // No team-success category should be present.
    const keys = rBase.categories.map((c) => c.key);
    expect(keys).not.toContain("teamSuccess");
    expect(keys).toEqual(["individual", "contribution", "mmr"]);
  });
});
