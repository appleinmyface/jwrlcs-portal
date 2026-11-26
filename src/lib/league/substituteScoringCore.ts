/**
 * Shared Substitute scoring core (consolidated JWRLCS awards revision plan).
 *
 * QA-only: NOT connected to any live award scorer, player rating, Stats
 * leaderboard, winner selection, or finalization. This is a bounded,
 * reusable primitive. Existing live scorers (e.g. `substituteRace.ts`) are
 * unchanged; this module deliberately does not modify them or their
 * consumers.
 *
 * Contract
 * --------
 * Accept the complete, already-qualified substitute population with prepared
 * metrics. Participation eligibility (≥ 2 substitute games), source
 * validation, and the minimum race-population gate belong to the snapshot
 * adapter.
 *
 * Final score = 0.65 × Performance + 0.25 × TotalProduction + 0.10 × Confidence
 *
 * Performance (normalized, then × 0.65):
 *   Goals/Game            20
 *   Assists/Game          15
 *   Saves/Game            15
 *   Score/Game            15
 *   Shots/Game            7.5
 *   Adjusted Shooting      5
 *   Adjusted Impact Share 12.5
 *   (sum = 90; divide by 90 when combining normalized metric scores)
 *
 * TotalProduction (normalized, then × 0.25):
 *   Goals 30%, Assists 25%, Saves 25%, Shots 10%, Score 10%
 *
 * Confidence (applied directly at 0.10):
 *   100 × subGames / (subGames + 6)
 *
 * All Performance and TotalProduction metrics use the established 25%
 * percentile / 75% magnitude hybrid normalization against the full qualified
 * substitute population.
 *
 * Missing or invalid required inputs produce an explicit unavailable result.
 * Weights are never redistributed. Full precision is preserved.
 */

import {
  computeHybridNormalization,
  type HybridNormalizationResult,
  type HybridMemberResult,
} from "./hybridNormalization";

/* ── weights ──────────────────────────────────────────────────────────── */

/** Performance relative weights (sum to 90). */
export const SUBSTITUTE_PERFORMANCE_WEIGHTS = {
  goalsPerGame: 20,
  assistsPerGame: 15,
  savesPerGame: 15,
  scorePerGame: 15,
  shotsPerGame: 7.5,
  adjustedShooting: 5,
  adjustedImpactShare: 12.5,
} as const;

/** Performance weight total (divide normalized metric scores by this). */
export const SUBSTITUTE_PERFORMANCE_TOTAL = 90;

/** Outer weights (sum to 1). */
export const SUBSTITUTE_OUTER_WEIGHTS = {
  performance: 0.65,
  totalProduction: 0.25,
  confidence: 0.1,
} as const;

/** TotalProduction internal weights (sum to 1). */
export const SUBSTITUTE_PRODUCTION_WEIGHTS = {
  goals: 0.3,
  assists: 0.25,
  saves: 0.25,
  shots: 0.1,
  score: 0.1,
} as const;

/** Confidence prior games. */
export const SUBSTITUTE_CONFIDENCE_PRIOR = 6;

/* ── candidate input ─────────────────────────────────────────────────────── */

export interface SubstituteCandidate {
  /** Stable player identifier. */
  playerId: string;
  /** Distinct substitute games played. */
  subGames: number;
  /** Adjusted goals per game (shrunk toward league prior). */
  goalsPerGame: number;
  /** Adjusted assists per game. */
  assistsPerGame: number;
  /** Adjusted saves per game. */
  savesPerGame: number;
  /** Adjusted score per game. */
  scorePerGame: number;
  /** Adjusted shots per game. */
  shotsPerGame: number;
  /** Adjusted shooting rate (fraction 0–1) from the 20-shot prior. */
  adjustedShooting: number;
  /** Adjusted Team Impact Share (fraction 0–1), shrunk toward 1/3. */
  adjustedImpactShare: number;
  /** Raw substitute-only total goals. */
  totalGoals: number;
  /** Raw substitute-only total assists. */
  totalAssists: number;
  /** Raw substitute-only total saves. */
  totalSaves: number;
  /** Raw substitute-only total shots. */
  totalShots: number;
  /** Raw substitute-only total score. */
  totalScore: number;
}

/* ── component breakdown ─────────────────────────────────────────────────── */

export interface SubstituteComponentBreakdown {
  key: string;
  /** Outer weight (0–1) for the parent component. */
  outerWeight: number;
  /** Inner weight (0–1 within the parent component). */
  innerWeight: number;
  /** Raw input value. */
  value: number;
  /** Hybrid normalization score (0–100), or null for confidence. */
  hybridScore: number | null;
  /** Final weighted contribution to the score. */
  weightedContribution: number;
  /** Normalization member detail (when applicable). */
  member?: HybridMemberResult;
}

/* ── candidate result ────────────────────────────────────────────────────── */

export interface SubstituteCandidateResult {
  playerId: string;
  /** Final Substitute score. */
  substituteScore: number;
  /** Shared statistical rank (1 = best). */
  rank: number;
  /** Performance component score (0–100). */
  performance: number;
  /** TotalProduction component score (0–100). */
  totalProduction: number;
  /** Confidence component score (0–100). */
  confidence: number;
  /** Component breakdowns. */
  components: SubstituteComponentBreakdown[];
  /** Raw season inputs. */
  raw: SubstituteCandidate;
}

/* ── output ─────────────────────────────────────────────────────────────── */

export interface SubstituteScoringSuccess {
  kind: "ok";
  candidates: SubstituteCandidateResult[];
  /** Candidates sorted by score descending, with shared ranks. */
  ranking: SubstituteCandidateResult[];
  /** Qualified population size. */
  populationSize: number;
}

export type SubstituteScoringOutput =
  SubstituteScoringSuccess | { kind: "unavailable"; reason: string };

/* ── internal helpers ─────────────────────────────────────────────────────── */

/** Performance metric keys. */
type PerfMetricKey = keyof typeof SUBSTITUTE_PERFORMANCE_WEIGHTS;

/** Build a normalization population for one Performance metric. */
function perfPopulation(
  candidates: SubstituteCandidate[],
  key: PerfMetricKey,
): number[] {
  return candidates.map((c) => c[key] as number);
}

/** Compute a single Performance metric's hybrid normalization. */
function normalizePerf(
  candidates: SubstituteCandidate[],
  key: PerfMetricKey,
): HybridNormalizationResult {
  return computeHybridNormalization(perfPopulation(candidates, key), "higher");
}

/** TotalProduction metric keys. */
type ProdMetricKey =
  "totalGoals" | "totalAssists" | "totalSaves" | "totalShots" | "totalScore";

const PROD_KEY_TO_WEIGHT: Record<ProdMetricKey, number> = {
  totalGoals: SUBSTITUTE_PRODUCTION_WEIGHTS.goals,
  totalAssists: SUBSTITUTE_PRODUCTION_WEIGHTS.assists,
  totalSaves: SUBSTITUTE_PRODUCTION_WEIGHTS.saves,
  totalShots: SUBSTITUTE_PRODUCTION_WEIGHTS.shots,
  totalScore: SUBSTITUTE_PRODUCTION_WEIGHTS.score,
};

/**
 * Assign shared ranks. Candidates with identical scores share the same rank;
 * the next distinct score skips ranks (e.g. [50, 50, 48] → 1, 1, 3).
 */
function assignSharedRanks(
  sorted: SubstituteCandidateResult[],
): SubstituteCandidateResult[] {
  let rank = 1;
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && sorted[i].substituteScore !== sorted[i - 1].substituteScore) {
      rank = i + 1;
    }
    sorted[i].rank = rank;
  }
  return sorted;
}

/* ── main entry point ────────────────────────────────────────────────────── */

/**
 * Compute Substitute scores for the complete qualified population.
 *
 * @param candidates  The full statistically qualified substitute population
 *                    with prepared adjusted metrics and raw totals.
 */
export function computeSubstituteScores(
  candidates: SubstituteCandidate[],
): SubstituteScoringOutput {
  if (!Array.isArray(candidates) || candidates.length === 0) {
    return { kind: "unavailable", reason: "empty population" };
  }

  // Validate every candidate has all required numeric inputs.
  const required: (keyof SubstituteCandidate)[] = [
    "subGames",
    "goalsPerGame",
    "assistsPerGame",
    "savesPerGame",
    "scorePerGame",
    "shotsPerGame",
    "adjustedShooting",
    "adjustedImpactShare",
    "totalGoals",
    "totalAssists",
    "totalSaves",
    "totalShots",
    "totalScore",
  ];
  for (let i = 0; i < candidates.length; i++) {
    for (const k of required) {
      const v = candidates[i][k];
      if (typeof v !== "number" || !Number.isFinite(v) || v < 0) {
        return {
          kind: "unavailable",
          reason: `invalid input at index ${i}: ${String(k)} is not a finite non-negative number`,
        };
      }
    }
  }

  // ── Performance: normalize each of the 7 metrics, combine by relative weight. ──
  const perfKeys = Object.keys(
    SUBSTITUTE_PERFORMANCE_WEIGHTS,
  ) as PerfMetricKey[];
  type NormOk = Extract<HybridNormalizationResult, { kind: "ok" }>;
  const perfNorms = new Map<PerfMetricKey, NormOk>();
  for (const key of perfKeys) {
    const res = normalizePerf(candidates, key);
    if (res.kind !== "ok") {
      return {
        kind: "unavailable",
        reason: `performance normalization unavailable for ${key}: ${res.reason}`,
      };
    }
    perfNorms.set(key, res);
  }

  // ── TotalProduction: normalize each of the 5 raw totals. ──
  const prodKeys: ProdMetricKey[] = [
    "totalGoals",
    "totalAssists",
    "totalSaves",
    "totalShots",
    "totalScore",
  ];
  const prodNorms = new Map<ProdMetricKey, NormOk>();
  for (const key of prodKeys) {
    const values = candidates.map((c) => c[key] as number);
    const res = computeHybridNormalization(values, "higher");
    if (res.kind !== "ok") {
      return {
        kind: "unavailable",
        reason: `total-production normalization unavailable for ${key}: ${res.reason}`,
      };
    }
    prodNorms.set(key, res);
  }

  const results: SubstituteCandidateResult[] = candidates.map((c, idx) => {
    const components: SubstituteComponentBreakdown[] = [];

    // Performance component.
    let performance = 0;
    for (const key of perfKeys) {
      const norm = perfNorms.get(key)!;
      const member = norm.members[idx];
      const innerWeight =
        SUBSTITUTE_PERFORMANCE_WEIGHTS[key] / SUBSTITUTE_PERFORMANCE_TOTAL;
      const contribution = member.hybridScore * innerWeight;
      performance += contribution;
      components.push({
        key: `performance.${key}`,
        outerWeight: SUBSTITUTE_OUTER_WEIGHTS.performance,
        innerWeight,
        value: c[key] as number,
        hybridScore: member.hybridScore,
        weightedContribution:
          contribution * SUBSTITUTE_OUTER_WEIGHTS.performance,
        member,
      });
    }

    // TotalProduction component.
    let totalProduction = 0;
    for (const key of prodKeys) {
      const norm = prodNorms.get(key)!;
      const member = norm.members[idx];
      const innerWeight = PROD_KEY_TO_WEIGHT[key];
      const contribution = member.hybridScore * innerWeight;
      totalProduction += contribution;
      components.push({
        key: `totalProduction.${key}`,
        outerWeight: SUBSTITUTE_OUTER_WEIGHTS.totalProduction,
        innerWeight,
        value: c[key] as number,
        hybridScore: member.hybridScore,
        weightedContribution:
          contribution * SUBSTITUTE_OUTER_WEIGHTS.totalProduction,
        member,
      });
    }

    // Confidence component (applied directly, not normalized).
    const confidence =
      (100 * c.subGames) / (c.subGames + SUBSTITUTE_CONFIDENCE_PRIOR);

    components.push({
      key: "confidence",
      outerWeight: SUBSTITUTE_OUTER_WEIGHTS.confidence,
      innerWeight: 1,
      value: c.subGames,
      hybridScore: confidence,
      weightedContribution: confidence * SUBSTITUTE_OUTER_WEIGHTS.confidence,
    });

    const substituteScore =
      performance * SUBSTITUTE_OUTER_WEIGHTS.performance +
      totalProduction * SUBSTITUTE_OUTER_WEIGHTS.totalProduction +
      confidence * SUBSTITUTE_OUTER_WEIGHTS.confidence;

    return {
      playerId: c.playerId,
      substituteScore,
      rank: 0,
      performance,
      totalProduction,
      confidence,
      components,
      raw: c,
    };
  });

  // Deterministic full-precision ordering: score desc, then subGames desc
  // (sample size), then stable id asc.
  results.sort((a, b) => {
    if (a.substituteScore !== b.substituteScore)
      return b.substituteScore - a.substituteScore;
    if (a.raw.subGames !== b.raw.subGames)
      return b.raw.subGames - a.raw.subGames;
    return a.playerId.localeCompare(b.playerId);
  });

  assignSharedRanks(results);

  return {
    kind: "ok",
    candidates: results,
    ranking: results,
    populationSize: results.length,
  };
}
