/**
 * JWRL Overall — league context builder (eligible population + pooled rates).
 *
 * Builds the full eligible-player comparison population once per snapshot. It
 * never changes with search/team/week filters. Pooled league rates are summed
 * totals ÷ summed samples (NOT an average of player averages).
 *
 * Pure functions over the normalized snapshot. No network requests.
 */
import type {
  PublicSnapshot,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";
import type { PlayerSeasonStats } from "./playerStats";
import { computePlayerSeasonStats } from "./playerStats";
import { shootingPercentage } from "./publicStatsHelpers";
import { OVERALL_CONFIG } from "./overallRatingConfig";
import {
  buildContributionContext,
  type ContributionContext,
} from "./overallContribution";
import {
  adjustedAssistShare,
  leagueAssistedTeammateRate,
} from "./overallCreation";

/** Per-player raw inputs used by the rating. */
export interface PlayerInputs {
  stats: PlayerSeasonStats;
  mmr: number | null;
  gamesPlayed: number;
  seriesPlayed: number;
  gameWins: number;
  gameLosses: number;
  seriesWins: number;
  seriesLosses: number;
  goals: number;
  assists: number;
  saves: number;
  shots: number;
  demosInflicted: number | null;
  demosTaken: number | null;
  demosInfKnownGames: number;
  demosTakenKnownGames: number;
  totalEligibleGames: number;
  shootingEligible: boolean;
  contribution: ContributionContext | null;
}

export interface LeagueRates {
  goalsPerGame: number;
  shotsPerGame: number;
  assistsPerGame: number;
  savesPerGame: number;
  shootingPct: number;
  demosInflictedPerGame: number | null;
  demosTakenPerGame: number | null;
  gameWinRate: number;
  seriesWinRate: number;
  /** Pooled league assisted-teammate-goal rate (prior for the adjusted share). */
  assistedTeammateRate: number;
  count: number;
}

export interface OverallLeagueContext {
  rates: LeagueRates;
  goalsPerGame: number[];
  shotsPerGame: number[];
  assistsPerGame: number[];
  savesPerGame: number[];
  shootingPct: number[];
  demosInflictedPerGame: number[];
  demosTakenPerGame: number[];
  gameWinRates: number[];
  seriesWinRates: number[];
  mmrRatings: number[];
  /** Sample-adjusted assisted-teammate-goal share per eligible player. */
  adjustedAssistShares: number[];
  inputsByPlayer: Map<string, PlayerInputs>;
  eligibleCount: number;
}

/** Build the full eligible-player league context once per snapshot. */
export function buildOverallLeagueContext(
  snapshot: PublicSnapshot,
  indexes: SnapshotIndexes,
): OverallLeagueContext {
  const inputsByPlayer = new Map<string, PlayerInputs>();
  const eligible: PlayerInputs[] = [];

  for (const p of snapshot.players) {
    const stats = computePlayerSeasonStats(p.id, snapshot, indexes);
    const mmr = p.official_jwrl_rating;
    const inputs: PlayerInputs = {
      stats,
      mmr: mmr != null && Number.isFinite(mmr) ? mmr : null,
      gamesPlayed: stats.gamesPlayed,
      seriesPlayed: stats.seriesPlayed,
      gameWins: stats.gameWins,
      gameLosses: stats.gameLosses,
      seriesWins: stats.seriesWins,
      seriesLosses: stats.seriesLosses,
      goals: stats.goals,
      assists: stats.assists,
      saves: stats.saves,
      shots: stats.shots,
      demosInflicted: stats.demolitionsInflicted,
      demosTaken: stats.demolitionsTaken,
      demosInfKnownGames: stats.demosGamesWithVerified,
      demosTakenKnownGames: stats.demosGamesWithVerified,
      totalEligibleGames: stats.gamesPlayed,
      shootingEligible: stats.shots >= OVERALL_CONFIG.shootingMinShots,
      contribution: null,
    };
    inputsByPlayer.set(p.id, inputs);
    if (stats.gamesPlayed >= OVERALL_CONFIG.minGames) {
      eligible.push(inputs);
    }
  }

  for (const inp of eligible) {
    inp.contribution = buildContributionContext(
      inp.stats.playerId,
      snapshot,
      indexes,
    );
  }

  let sumGoals = 0,
    sumShots = 0,
    sumAssists = 0,
    sumSaves = 0,
    sumGames = 0,
    sumInf = 0,
    sumInfGames = 0,
    sumTaken = 0,
    sumTakenGames = 0,
    sumGameWins = 0,
    sumSeriesWins = 0,
    sumSeriesPlayed = 0;
  for (const inp of eligible) {
    const gp = inp.gamesPlayed;
    if (gp > 0) {
      sumGoals += inp.goals;
      sumShots += inp.shots;
      sumAssists += inp.assists;
      sumSaves += inp.saves;
      sumGames += gp;
      sumGameWins += inp.gameWins;
      sumSeriesWins += inp.seriesWins;
      sumSeriesPlayed += inp.seriesPlayed;
    }
    if (inp.demosInflicted != null && inp.demosInfKnownGames > 0) {
      sumInf += inp.demosInflicted;
      sumInfGames += inp.demosInfKnownGames;
    }
    if (inp.demosTaken != null && inp.demosTakenKnownGames > 0) {
      sumTaken += inp.demosTaken;
      sumTakenGames += inp.demosTakenKnownGames;
    }
  }
  const assistedTeammateRate = leagueAssistedTeammateRate({
    rates: {} as LeagueRates,
    goalsPerGame: [],
    shotsPerGame: [],
    assistsPerGame: [],
    savesPerGame: [],
    shootingPct: [],
    demosInflictedPerGame: [],
    demosTakenPerGame: [],
    gameWinRates: [],
    seriesWinRates: [],
    mmrRatings: [],
    adjustedAssistShares: [],
    inputsByPlayer,
    eligibleCount: eligible.length,
  });
  const rates: LeagueRates = {
    goalsPerGame: sumGames > 0 ? sumGoals / sumGames : 0,
    shotsPerGame: sumGames > 0 ? sumShots / sumGames : 0,
    assistsPerGame: sumGames > 0 ? sumAssists / sumGames : 0,
    savesPerGame: sumGames > 0 ? sumSaves / sumGames : 0,
    shootingPct: sumShots > 0 ? (sumGoals / sumShots) * 100 : 0,
    demosInflictedPerGame: sumInfGames > 0 ? sumInf / sumInfGames : null,
    demosTakenPerGame: sumTakenGames > 0 ? sumTaken / sumTakenGames : null,
    gameWinRate: sumGames > 0 ? sumGameWins / sumGames : 0,
    seriesWinRate: sumSeriesPlayed > 0 ? sumSeriesWins / sumSeriesPlayed : 0,
    assistedTeammateRate,
    count: eligible.length,
  };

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
  for (const inp of eligible) {
    if (inp.gamesPlayed > 0) {
      goalsPerGame.push(inp.goals / inp.gamesPlayed);
      shotsPerGame.push(inp.shots / inp.gamesPlayed);
      assistsPerGame.push(inp.assists / inp.gamesPlayed);
      savesPerGame.push(inp.saves / inp.gamesPlayed);
      gameWinRates.push(
        inp.gameWins + inp.gameLosses > 0
          ? inp.gameWins / (inp.gameWins + inp.gameLosses)
          : 0,
      );
      if (inp.seriesPlayed > 0)
        seriesWinRates.push(inp.seriesWins / inp.seriesPlayed);
      if (inp.shootingEligible)
        shootingPct.push(shootingPercentage(inp.goals, inp.shots));
    }
    if (inp.demosInflicted != null && inp.demosInfKnownGames > 0)
      demosInflictedPerGame.push(inp.demosInflicted / inp.demosInfKnownGames);
    if (inp.demosTaken != null && inp.demosTakenKnownGames > 0)
      demosTakenPerGame.push(inp.demosTaken / inp.demosTakenKnownGames);
    if (inp.mmr != null) mmrRatings.push(inp.mmr);
    const aas = adjustedAssistShare(inp.contribution, assistedTeammateRate);
    if (aas != null) adjustedAssistShares.push(aas);
  }

  return {
    rates,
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
    inputsByPlayer,
    eligibleCount: eligible.length,
  };
}
