/**
 * JWRL Overall rating — per-player category computation.
 *
 * Computes the four category scores (individual 50%, contribution 25%, team
 * success 5%, MMR 20%) and the weighted composite, mapped to a 50–100 display
 * scale. Pure functions over the prebuilt league context. No network requests.
 *
 * Team success is a small weight so a strong individual on a weaker team is not
 * penalised for losing, and a winning team does not lift every player to an
 * elite rating. At 5% the team-success category can move the displayed Overall
 * by at most 2.5 points across its entire range.
 *
 * The creation profile (inside individual) uses a sample-adjusted
 * assisted-teammate-goal share so one assist on one teammate goal is not
 * treated as elite playmaking, and zero teammate goals is an unavailable
 * assist opportunity (neutral), not 0% playmaking.
 *
 * League comparisons use tie-aware percentiles over the full eligible
 * population. Missing data is never zero; an unavailable component contributes
 * neutral 50 and is disclosed, never redistributed. Demolitions require
 * ≥4 known demo games and ≥60% coverage before they may distinguish a player.
 *
 * This module never mutates stored data, MMR, awards, archetypes, power
 * rankings, parser behavior, or league results.
 */
import type {
  PublicSnapshot,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";
import { shootingPercentage } from "./publicStatsHelpers";
import {
  OVERALL_CONFIG,
  type OverallRating,
  type OverallCategoryScore,
  type OverallMetricComparison,
} from "./overallRatingConfig";
import { buildMmrResult, mmrPercentile } from "./overallMmr";
import {
  creationProfileScore,
  adjustedAssistShare,
  percentileRank,
  NEUTRAL,
} from "./overallCreation";
import type {
  OverallLeagueContext,
  PlayerInputs,
} from "./overallRatingContext";

/* ── helpers ─────────────────────────────────────────────────────────── */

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
  adjustedShare: number | null,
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
    push(
      "Goals / Game",
      inp.goals / gp,
      ctx.rates.goalsPerGame,
      ctx.goalsPerGame,
      true,
    );
    push(
      "Assists / Game",
      inp.assists / gp,
      ctx.rates.assistsPerGame,
      ctx.assistsPerGame,
      true,
    );
    push(
      "Saves / Game",
      inp.saves / gp,
      ctx.rates.savesPerGame,
      ctx.savesPerGame,
      true,
    );
    push(
      "Shots / Game",
      inp.shots / gp,
      ctx.rates.shotsPerGame,
      ctx.shotsPerGame,
      true,
    );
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
  if (adjustedShare != null) {
    push(
      "Adj. assist share",
      adjustedShare,
      ctx.rates.assistedTeammateRate,
      ctx.adjustedAssistShares,
      true,
    );
  } else {
    out.push({
      label: "Adj. assist share",
      value: 0,
      leagueAverage: ctx.rates.assistedTeammateRate,
      percentile: NEUTRAL,
      qualifiedCount: ctx.adjustedAssistShares.length,
      available: false,
    });
  }
  return out;
}

/* ── category scores ─────────────────────────────────────────────────── */

/** Individual-performance category (50%): three profiles combined. */
function individualScore(
  inp: PlayerInputs,
  ctx: OverallLeagueContext,
  adjustedShare: number | null,
): { score: number; available: boolean; note: string } {
  const gp = inp.gamesPlayed;
  if (gp <= 0)
    return { score: NEUTRAL, available: false, note: "No games played." };

  const gpg = gp > 0 ? inp.goals / gp : 0;
  const spg = gp > 0 ? inp.shots / gp : 0;
  const pct = shootingPercentage(inp.goals, inp.shots);
  const gpgPct = percentileRank(gpg, ctx.goalsPerGame);
  const spgPct = percentileRank(spg, ctx.shotsPerGame);
  const pctPct = inp.shootingEligible
    ? percentileRank(pct, ctx.shootingPct)
    : NEUTRAL;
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

  const { attack, defensive } = OVERALL_CONFIG.individualProfiles;
  const attackScore =
    (gpgPct * attack.goalsPerGame +
      spgPct * attack.shotsPerGame +
      pctPct * attack.shootingPct) /
    100;
  const creation = creationProfileScore(inp.contribution, ctx, adjustedShare);
  const defensiveScore =
    (svpgPct * defensive.savesPerGame +
      dpgPct * defensive.demosInflictedPerGame) /
    100;

  const profiles = [
    { score: attackScore },
    { score: creation.score },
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
    c.goalInvolvement != null
      ? percentileRank(c.goalInvolvement, giPop)
      : NEUTRAL;
  const shares: { pct: number }[] = [];
  if (c.goalShare != null)
    shares.push({ pct: percentileRank(c.goalShare, goalSharePop) });
  if (c.assistShare != null)
    shares.push({ pct: percentileRank(c.assistShare, assistSharePop) });
  if (c.saveShare != null)
    shares.push({ pct: percentileRank(c.saveShare, saveSharePop) });
  shares.sort((a, b) => b.pct - a.pct);

  const {
    goalInvolvement: wGI,
    strongestShare: w1,
    secondShare: w2,
  } = OVERALL_CONFIG.contributionWeights;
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

/** Team-success category (5%): game win rate (70%) + series win rate (30%). */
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
  const { gameWinRate: wG, seriesWinRate: wS } =
    OVERALL_CONFIG.teamSuccessWeights;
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
  const adjustedShare = adjustedAssistShare(
    inp.contribution,
    ctx.rates.assistedTeammateRate,
  );
  const ind = individualScore(inp, ctx, adjustedShare);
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
    metricComparisons: metricComparisons(inp, ctx, adjustedShare),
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
          teammateGoals: inp.contribution.teammateGoals,
          adjustedAssistShare:
            adjustedShare != null ? round(adjustedShare, 3) : null,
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
