/**
 * JWRL Overall rating selector — pure functions over the normalized snapshot.
 *
 * Computes a transparent, weighted season-performance rating for each eligible
 * player (≥4 distinct eligible completed games) against the full eligible
 * regular-season population. The Overall is a 0–100 composite mapped to a
 * 50–100 display scale; it is NOT a skill rating and NOT a probability.
 *
 * Category weights (see overallRatingConfig):
 *   individual 40% · contribution 25% · teamSuccess 15% · MMR 20%
 *
 * League comparisons use tie-aware percentiles over the full eligible
 * population. Pooled league rates are summed totals ÷ summed samples (NOT an
 * average of player averages). Missing data is never zero; an unavailable
 * component contributes neutral 50 and is disclosed. Demolitions require
 * ≥4 known demo games and ≥60% coverage before they may distinguish a player.
 *
 * This module never mutates stored data, MMR, awards, archetypes, power
 * rankings, parser behavior, or league results. It only reads the snapshot.
 */
import type {
  PublicSnapshot,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";
import type { PlayerSeasonStats } from "./playerStats";
import { computePlayerSeasonStats } from "./playerStats";
import { shootingPercentage } from "./publicStatsHelpers";
import {
  OVERALL_CONFIG,
  type OverallRating,
  type OverallCategoryScore,
  type OverallMetricComparison,
} from "./overallRatingConfig";
export type {
  OverallRating,
  OverallCategoryScore,
  OverallMetricComparison,
} from "./overallRatingConfig";
import {
  buildContributionContext,
  type ContributionContext,
} from "./overallContribution";
import { buildMmrResult, mmrPercentile } from "./overallMmr";

/* ── helpers ─────────────────────────────────────────────────────────── */

const NEUTRAL = 50;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function round(v: number, decimals = 2): number {
  const f = Math.pow(10, decimals);
  return Math.round(v * f) / f;
}

/** Display Overall from composite: round(clamp(50 + 0.5×c, 50, 100)). */
export function overallFromComposite(composite: number): number {
  const { base, scale, min, max } = OVERALL_CONFIG.display;
  return Math.round(clamp(base + scale * composite, min, max));
}

/** Tie-aware percentile (0–100) of a value in a population (ascending). */
function percentileRank(value: number, population: number[]): number {
  if (population.length === 0) return NEUTRAL;
  let less = 0;
  let equal = 0;
  for (const v of population) {
    if (v < value) less++;
    else if (v === value) equal++;
  }
  if (equal === population.length) return NEUTRAL; // non-discriminating
  const rank = less + (equal - 1) / 2;
  return (rank / (population.length - 1)) * 100;
}

/* ── per-player raw inputs ───────────────────────────────────────────── */

interface PlayerInputs {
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

/* ── league context ──────────────────────────────────────────────────── */

interface LeagueRates {
  goalsPerGame: number;
  shotsPerGame: number;
  assistsPerGame: number;
  savesPerGame: number;
  shootingPct: number;
  demosInflictedPerGame: number | null;
  demosTakenPerGame: number | null;
  gameWinRate: number;
  seriesWinRate: number;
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
  inputsByPlayer: Map<string, PlayerInputs>;
  eligibleCount: number;
}

/**
 * Build the full eligible-player league context once per snapshot. This is the
 * comparison population — it never changes with search/team/week filters.
 */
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

  // Team-contribution context for each eligible player (shared games).
  for (const inp of eligible) {
    inp.contribution = buildContributionContext(
      inp.stats.playerId,
      snapshot,
      indexes,
    );
  }

  // Pooled league rates: summed totals ÷ summed samples.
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
    count: eligible.length,
  };

  // Per-metric populations for percentiles.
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
    inputsByPlayer,
    eligibleCount: eligible.length,
  };
}

/* ── small-sample priors ─────────────────────────────────────────────── */

/** Per-game counting rate with a 5-game league-average prior. */
function priorRate(total: number, knownGames: number, leagueRate: number): number {
  const k = OVERALL_CONFIG.priors.perGamePriorGames;
  return (total + k * leagueRate) / (knownGames + k);
}

/** Win rate with a 3-game 0.5 prior. */
function priorWinRate(wins: number, games: number): number {
  const k = OVERALL_CONFIG.priors.winRatePriorGames;
  const r = OVERALL_CONFIG.priors.winRatePriorRate;
  return (wins + k * r) / (games + k);
}

/* ── metric comparisons for the breakdown display ────────────────────── */

function metricComparisons(
  inp: PlayerInputs,
  ctx: OverallLeagueContext,
): OverallMetricComparison[] {
  const gp = inp.gamesPlayed;
  const out: OverallMetricComparison[] = [];
  const push = (
    label: string,
    value: number,
    leagueAverage: number,
    pop: number[],
    available: boolean,
  ): void => {
    out.push({
      label,
      value: round(value, 3),
      leagueAverage: round(leagueAverage, 3),
      percentile: round(available ? percentileRank(value, pop) : NEUTRAL, 1),
      qualifiedCount: available ? pop.length : 0,
      available,
    });
  };
  if (gp > 0) {
    push("Goals / Game", inp.goals / gp, ctx.rates.goalsPerGame, ctx.goalsPerGame, true);
    push("Assists / Game", inp.assists / gp, ctx.rates.assistsPerGame, ctx.assistsPerGame, true);
    push("Saves / Game", inp.saves / gp, ctx.rates.savesPerGame, ctx.savesPerGame, true);
    push("Shots / Game", inp.shots / gp, ctx.rates.shotsPerGame, ctx.shotsPerGame, true);
  }
  push(
    "Shooting %",
    shootingPercentage(inp.goals, inp.shots),
    ctx.rates.shootingPct,
    ctx.shootingPct,
    inp.shootingEligible,
  );
  if (inp.demosInflicted != null && inp.demosInfKnownGames > 0) {
    push(
      "Demos / Game",
      inp.demosInflicted / inp.demosInfKnownGames,
      ctx.rates.demosInflictedPerGame ?? 0,
      ctx.demosInflictedPerGame,
      true,
    );
  } else {
    out.push({
      label: "Demos / Game",
      value: 0,
      leagueAverage: ctx.rates.demosInflictedPerGame ?? 0,
      percentile: NEUTRAL,
      qualifiedCount: ctx.demosInflictedPerGame.length,
      available: false,
    });
  }
  return out;
}

/* ── category scores ─────────────────────────────────────────────────── */

/** Individual-performance category (40%): three profiles combined. */
function individualScore(
  inp: PlayerInputs,
  ctx: OverallLeagueContext,
): { score: number; available: boolean; note: string } {
  const gp = inp.gamesPlayed;
  if (gp <= 0) return { score: NEUTRAL, available: false, note: "No games played." };

  const gpg = gp > 0 ? inp.goals / gp : 0;
  const spg = gp > 0 ? inp.shots / gp : 0;
  const pct = shootingPercentage(inp.goals, inp.shots);
  const gpgPct = percentileRank(gpg, ctx.goalsPerGame);
  const spgPct = percentileRank(spg, ctx.shotsPerGame);
  const pctPct = inp.shootingEligible
    ? percentileRank(pct, ctx.shootingPct)
    : NEUTRAL;
  const apg = gp > 0 ? inp.assists / gp : 0;
  const apgPct = percentileRank(apg, ctx.assistsPerGame);
  const gi = inp.contribution?.goalInvolvement ?? null;
  const giPop = Array.from(ctx.inputsByPlayer.values())
    .filter((i) => i.gamesPlayed >= OVERALL_CONFIG.minGames)
    .map((i) => i.contribution?.goalInvolvement)
    .filter((v): v is number => v != null && Number.isFinite(v));
  const giPct = gi != null ? percentileRank(gi, giPop) : NEUTRAL;
  const svpg = gp > 0 ? inp.saves / gp : 0;
  const svpgPct = percentileRank(svpg, ctx.savesPerGame);
  const demoCovered =
    inp.demosInflicted != null &&
    inp.demosInfKnownGames >= OVERALL_CONFIG.demoCoverage.minKnownGames &&
    inp.totalEligibleGames > 0 &&
    inp.demosInfKnownGames / inp.totalEligibleGames >=
      OVERALL_CONFIG.demoCoverage.minCoverageFraction;
  const dpg =
    inp.demosInflicted != null && inp.demosInfKnownGames > 0
      ? inp.demosInflicted / inp.demosInfKnownGames
      : 0;
  const dpgPct = demoCovered
    ? percentileRank(dpg, ctx.demosInflictedPerGame)
    : NEUTRAL;

  const { attack, creation, defensive } = OVERALL_CONFIG.individualProfiles;
  const attackScore =
    (gpgPct * attack.goalsPerGame +
      spgPct * attack.shotsPerGame +
      pctPct * attack.shootingPct) /
    100;
  const creationScore =
    (apgPct * creation.assistsPerGame + giPct * creation.goalInvolvement) / 100;
  const defensiveScore =
    (svpgPct * defensive.savesPerGame +
      dpgPct * defensive.demosInflictedPerGame) /
    100;

  const profiles = [
    { score: attackScore },
    { score: creationScore },
    { score: defensiveScore },
  ].sort((a, b) => b.score - a.score);
  const { strongest, second, third } = OVERALL_CONFIG.profileCombination;
  const composite =
    (profiles[0].score * strongest +
      profiles[1].score * second +
      profiles[2].score * third) /
    100;

  const note = demoCovered
    ? "Demos included (≥4 known games, ≥60% coverage)."
    : "Demos neutral — insufficient coverage (needs ≥4 known games, ≥60%).";
  return { score: composite, available: true, note };
}

/** Team-contribution category (25%): goal involvement + two strongest shares. */
function contributionScore(
  inp: PlayerInputs,
  ctx: OverallLeagueContext,
): { score: number; available: boolean; note: string } {
  const c = inp.contribution;
  if (!c || c.sharedGames === 0) {
    return {
      score: NEUTRAL,
      available: false,
      note: "No shared games with teammates; contribution is neutral (50).",
    };
  }
  const eligible = Array.from(ctx.inputsByPlayer.values()).filter(
    (i) => i.gamesPlayed >= OVERALL_CONFIG.minGames && i.contribution,
  );
  const giPop = eligible
    .map((i) => i.contribution?.goalInvolvement)
    .filter((v): v is number => v != null && Number.isFinite(v));
  const goalSharePop = eligible
    .map((i) => i.contribution?.goalShare)
    .filter((v): v is number => v != null && Number.isFinite(v));
  const assistSharePop = eligible
    .map((i) => i.contribution?.assistShare)
    .filter((v): v is number => v != null && Number.isFinite(v));
  const saveSharePop = eligible
    .map((i) => i.contribution?.saveShare)
    .filter((v): v is number => v != null && Number.isFinite(v));

  const giPct =
    c.goalInvolvement != null ? percentileRank(c.goalInvolvement, giPop) : NEUTRAL;
  const shares: { pct: number }[] = [];
  if (c.goalShare != null) shares.push({ pct: percentileRank(c.goalShare, goalSharePop) });
  if (c.assistShare != null) shares.push({ pct: percentileRank(c.assistShare, assistSharePop) });
  if (c.saveShare != null) shares.push({ pct: percentileRank(c.saveShare, saveSharePop) });
  shares.sort((a, b) => b.pct - a.pct);

  const { goalInvolvement: wGI, strongestShare: w1, secondShare: w2 } =
    OVERALL_CONFIG.contributionWeights;
  const firstShare = shares[0]?.pct ?? NEUTRAL;
  const secondShare = shares[1]?.pct ?? NEUTRAL;
  const score = (giPct * wGI + firstShare * w1 + secondShare * w2) / 100;

  const leadBits: string[] = [];
  if (c.leadsOffense) leadBits.push("leads team goals");
  if (c.leadsDefense) leadBits.push("leads team saves");
  if (c.leadsPhysical) leadBits.push("leads team demos");
  const note =
    `Shared games: ${c.sharedGames}. ` +
    `Goal involvement ${c.goalInvolvement != null ? round(c.goalInvolvement * 100, 1) + "%" : "—"}. ` +
    (leadBits.length ? `Player ${leadBits.join(", ")} in shared games. ` : "") +
    "Shares are contribution proxies, not causal estimates.";
  return { score, available: true, note };
}

/** Team-success category (15%): game win rate (70%) + series win rate (30%). */
function teamSuccessScore(
  inp: PlayerInputs,
  ctx: OverallLeagueContext,
): { score: number; available: boolean; note: string } {
  if (inp.gamesPlayed <= 0)
    return { score: NEUTRAL, available: false, note: "No games played." };
  const gp = inp.gameWins + inp.gameLosses;
  const gwr = priorWinRate(inp.gameWins, gp);
  const gwrPct = percentileRank(gwr, ctx.gameWinRates);
  const swr = inp.seriesPlayed > 0 ? inp.seriesWins / inp.seriesPlayed : 0;
  const swrPct =
    inp.seriesPlayed > 0 ? percentileRank(swr, ctx.seriesWinRates) : NEUTRAL;
  const { gameWinRate: wG, seriesWinRate: wS } = OVERALL_CONFIG.teamSuccessWeights;
  const score = (gwrPct * wG + swrPct * wS) / 100;
  const note =
    `Games ${inp.gameWins}-${inp.gameLosses}` +
    (inp.seriesPlayed > 0
      ? `, series ${inp.seriesWins}-${inp.seriesLosses}.`
      : ".");
  return { score, available: true, note };
}

/* ── top-level rating ─────────────────────────────────────────────────── */

/**
 * Compute the Overall rating for one player against the prebuilt league
 * context. Returns null only when the player is absent from the snapshot.
 * Below minGames → unrated (overall 0, status "unrated"). 4–9 games →
 * "provisional". ≥10 → "rated". The composite is unrounded for sorting;
 * `overall` is the rounded display value (50–100).
 */
export function computeOverallRating(
  playerId: string,
  ctx: OverallLeagueContext,
  snapshot: PublicSnapshot,
  indexes: SnapshotIndexes,
): OverallRating | null {
  const inp = ctx.inputsByPlayer.get(playerId);
  if (!inp) return null;

  if (inp.gamesPlayed < OVERALL_CONFIG.minGames) {
    return {
      playerId,
      composite: 0,
      overall: 0,
      status: "unrated",
      poolSize: ctx.eligibleCount,
      poolLimited: ctx.eligibleCount < OVERALL_CONFIG.limitedPoolThreshold,
      gamesPlayed: inp.gamesPlayed,
      categories: [],
      metricComparisons: [],
      contribution: null,
      mmr: null,
      eligibilityNote: `Unrated — ${OVERALL_CONFIG.minGames} games required (${inp.gamesPlayed} played).`,
      coverage: {
        gamesPlayed: inp.gamesPlayed,
        seriesPlayed: inp.seriesPlayed,
        demoInflictedKnownGames: inp.demosInfKnownGames,
        demoInflictedCoverage:
          inp.totalEligibleGames > 0
            ? round(inp.demosInfKnownGames / inp.totalEligibleGames, 2)
            : null,
        demoTakenKnownGames: inp.demosTakenKnownGames,
        demoTakenCoverage:
          inp.totalEligibleGames > 0
            ? round(inp.demosTakenKnownGames / inp.totalEligibleGames, 2)
            : null,
        shootingEligible: inp.shootingEligible,
        mmrBaseline: inp.mmr != null ? "current" : "missing",
      },
    };
  }

  const poolLimited = ctx.eligibleCount < OVERALL_CONFIG.limitedPoolThreshold;
  const ind = individualScore(inp, ctx);
  const con = contributionScore(inp, ctx);
  const team = teamSuccessScore(inp, ctx);
  const mmrResult = buildMmrResult(
    playerId,
    inp.mmr,
    ctx.mmrRatings,
    snapshot,
    indexes,
  );

  // When the pool is limited, keep unstable league comparisons neutral so a tiny
  // population cannot manufacture specialization. MMR uses its own rated pool.
  const indScore = poolLimited ? NEUTRAL : ind.score;
  const conScore = poolLimited ? NEUTRAL : con.score;
  const teamScoreVal = poolLimited ? NEUTRAL : team.score;

  const w = OVERALL_CONFIG.categoryWeights;
  const composite =
    (indScore * w.individual +
      conScore * w.contribution +
      teamScoreVal * w.teamSuccess +
      mmrResult.percentile * w.mmr) /
    100;

  const status: OverallRating["status"] =
    inp.gamesPlayed < OVERALL_CONFIG.provisionalGames ? "provisional" : "rated";

  const categories: OverallCategoryScore[] = [
    {
      key: "individual",
      label: "Individual Performance",
      score: round(indScore, 1),
      weight: w.individual,
      available: ind.available && !poolLimited,
      note: poolLimited
        ? "Comparison pool limited; individual score neutral."
        : ind.note,
    },
    {
      key: "contribution",
      label: "Team Contribution",
      score: round(conScore, 1),
      weight: w.contribution,
      available: con.available && !poolLimited,
      note: poolLimited
        ? "Comparison pool limited; contribution score neutral."
        : con.note,
    },
    {
      key: "teamSuccess",
      label: "Team Success",
      score: round(teamScoreVal, 1),
      weight: w.teamSuccess,
      available: team.available && !poolLimited,
      note: poolLimited
        ? "Comparison pool limited; team-success score neutral."
        : team.note,
    },
    {
      key: "mmr",
      label: "JWRL MMR",
      score: round(mmrResult.percentile, 1),
      weight: w.mmr,
      available: mmrResult.rating != null,
      note: mmrResult.note,
    },
  ];

  const eligibilityNote =
    status === "provisional"
      ? `Provisional — ${inp.gamesPlayed} games (rated at ≥${OVERALL_CONFIG.provisionalGames}).`
      : `${inp.gamesPlayed} games sampled.`;

  return {
    playerId,
    composite: round(composite, 4),
    overall: overallFromComposite(composite),
    status,
    poolSize: ctx.eligibleCount,
    poolLimited,
    gamesPlayed: inp.gamesPlayed,
    categories,
    metricComparisons: metricComparisons(inp, ctx),
    contribution: inp.contribution
      ? {
          goalInvolvement:
            inp.contribution.goalInvolvement != null
              ? round(inp.contribution.goalInvolvement, 3)
              : null,
          goalShare:
            inp.contribution.goalShare != null
              ? round(inp.contribution.goalShare, 3)
              : null,
          assistShare:
            inp.contribution.assistShare != null
              ? round(inp.contribution.assistShare, 3)
              : null,
          saveShare:
            inp.contribution.saveShare != null
              ? round(inp.contribution.saveShare, 3)
              : null,
          demoShare:
            inp.contribution.demoShare != null
              ? round(inp.contribution.demoShare, 3)
              : null,
          leadsOffense: inp.contribution.leadsOffense,
          leadsDefense: inp.contribution.leadsDefense,
          leadsPhysical: inp.contribution.leadsPhysical,
          sharedGames: inp.contribution.sharedGames,
          note: con.note,
        }
      : null,
    mmr: {
      rating: mmrResult.rating,
      baseline: mmrResult.baseline,
      percentile: round(mmrResult.percentile, 1),
      qualifiedCount: mmrResult.qualifiedCount,
      position: mmrResult.position,
      ratedTeammates: mmrResult.ratedTeammates,
      note: mmrResult.note,
    },
    eligibilityNote,
    coverage: {
      gamesPlayed: inp.gamesPlayed,
      seriesPlayed: inp.seriesPlayed,
      demoInflictedKnownGames: inp.demosInfKnownGames,
      demoInflictedCoverage:
        inp.totalEligibleGames > 0
          ? round(inp.demosInfKnownGames / inp.totalEligibleGames, 2)
          : null,
      demoTakenKnownGames: inp.demosTakenKnownGames,
      demoTakenCoverage:
        inp.totalEligibleGames > 0
          ? round(inp.demosTakenKnownGames / inp.totalEligibleGames, 2)
          : null,
      shootingEligible: inp.shootingEligible,
      mmrBaseline: mmrResult.baseline,
    },
  };
}

/** Re-export the percentile helper for tests. */
export { mmrPercentile };
