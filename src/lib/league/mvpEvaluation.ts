/**
 * QA MVP evaluation entry point (consolidated JWRLCS awards revision plan).
 *
 * QA-only: NOT connected to any live award scorer, player rating, Stats
 * leaderboard, winner selection, or finalization. This is a bounded,
 * reusable primitive. Existing live scorers are unchanged.
 *
 * Snapshot-to-ranking path:
 *   1. Collect canonical participation records (awardEligibility.collectParticipation).
 *   2. Collect team-game denominators (awardEligibility.collectTeamGameDenominators).
 *   3. Compute the league shooting baseline (adjustedShooting.computeShootingBaseline).
 *   4. For each player: assemble raw metrics (goals/game, assists/game, saves/game,
 *      score/game, shots/game, adjusted shooting, team impact share, team
 *      game-win percentage).
 *   5. Apply revised statistical eligibility (12 games, 4 series, 60%
 *      participation, required-metric availability).
 *   6. Build one complete qualified MVP population.
 *   7. Normalize each metric through the shared hybrid normalization utility.
 *   8. Apply configured weights and sum at full precision.
 *   9. Return the complete statistical ranking before any display limit.
 */

import type {
  PublicSnapshot,
  SnapshotIndexes,
  PubStat,
} from "@/lib/supabase/publicSnapshotTypes";
import {
  collectParticipation,
  collectTeamGameDenominators,
  resolveParticipationDenominator,
  assessAwardEligibility,
  evaluateMetricAvailability,
  STANDARD_AWARD_REQUIRED_METRICS,
  isRacePopulationSufficient,
  type PlayerParticipation,
  type ParticipationDenominator,
  type AwardEligibility,
  type StandardRequirementsConfig,
  type AssessmentMode,
} from "./awardEligibility";
import {
  computeShootingBaseline,
  computeAdjustedShooting,
  type ShootingBaseline,
} from "./adjustedShooting";
import { computeTeamImpactShare } from "./teamImpactShare";
import {
  computeHybridNormalization,
  type HybridDirection,
} from "./hybridNormalization";
import { isCompletedGame } from "./publicStatsHelpers";
import { isRegularSeasonMatch } from "./awardRaceHelpers";
import type { PlayoffOutlook } from "./playoffOutlook";

/* ── MVP metric weights ──────────────────────────────────────────────────── */

export type MvpMetricKey =
  | "goalsPerGame"
  | "assistsPerGame"
  | "savesPerGame"
  | "scorePerGame"
  | "shotsPerGame"
  | "adjustedShooting"
  | "teamImpactShare";

export const MVP_WEIGHTS: Record<MvpMetricKey, number> = {
  goalsPerGame: 0.2,
  assistsPerGame: 0.15,
  savesPerGame: 0.15,
  scorePerGame: 0.2,
  shotsPerGame: 0.075,
  adjustedShooting: 0.05,
  teamImpactShare: 0.175,
};

/**
 * Playoff winner eligibility for an MVP candidate. Statistical scoring and
 * ranks are computed against the entire qualified population (including
 * eliminated-team players); playoff qualification is a SEPARATE, typed
 * restriction applied afterward without rescoring or renormalizing.
 */
export type MvpPlayoffQualification =
  | { status: "qualified"; reason: string }
  | { status: "contention"; reason: string }
  | { status: "eliminated"; reason: string }
  | { status: "unavailable"; reason: string };

/** Whether a candidate is eligible to win the MVP award (stats + playoffs). */
export interface MvpWinnerEligibility {
  /** Statistical eligibility (participation + required metrics). */
  statistical: AwardEligibility;
  /** Playoff qualification restriction (separate from statistical scoring). */
  playoff: MvpPlayoffQualification;
  /** True only when statistical AND playoff eligibility both pass. */
  winnerEligible: boolean;
}

/* ── raw metric assembly ────────────────────────────────────────────────── */

export interface MvpRawMetrics {
  playerId: string;
  appearances: number;
  seriesCount: number;
  goalsPerGame: number;
  assistsPerGame: number;
  savesPerGame: number;
  scorePerGame: number;
  shotsPerGame: number;
  adjustedShooting: number | null;
  teamImpactShare: number | null;
  teamGameWinPct: number;
  teamGameCount: number;
  teamWins: number;
}

/* ── per-metric normalization result ─────────────────────────────────────── */

export interface MvpMetricScore {
  /** Raw metric value. */
  rawValue: number;
  /** Population size N. */
  populationSize: number;
  /** Population mean. */
  populationMean: number;
  /** Tie-aware percentile (0–100). */
  percentile: number;
  /** Magnitude score (0–100). */
  magnitude: number;
  /** 0.25 × percentile + 0.75 × magnitude. */
  hybridScore: number;
  /** Configured weight (0–1). */
  weight: number;
  /** weight × hybridScore. */
  weightedContribution: number;
}

/* ── candidate result ────────────────────────────────────────────────────── */

export interface MvpCandidate {
  playerId: string;
  eligibility: AwardEligibility;
  raw: MvpRawMetrics;
  /** Per-metric normalization results (null for unavailable metrics). */
  metrics: Record<MvpMetricKey, MvpMetricScore | null>;
  /** Final MVP statistical score (null when not qualified). */
  mvpScore: number | null;
  /** Shared rank (1-based; null when not qualified). */
  rank: number | null;
  /** Playoff winner eligibility (separate from statistical scoring). */
  winnerEligibility: MvpWinnerEligibility;
}

export interface MvpEvaluationResult {
  candidates: MvpCandidate[];
  /** Full qualified statistical ranking before any display limit. */
  ranking: MvpCandidate[];
  /**
   * Winner-eligible ranking: statistically qualified AND playoff-eligible.
   * Eliminated players are excluded without rescoring or renormalizing.
   * Applied before any display limit.
   */
  winnerEligibleRanking: MvpCandidate[];
  /** Number of qualified candidates. */
  qualifiedCount: number;
  /** Whether the race has enough qualified candidates to score competitively. */
  raceSufficient: boolean;
  /** Population sizes and means per metric. */
  populationInfo: Partial<Record<MvpMetricKey, { size: number; mean: number }>>;
  /** Data-quality and coverage limitations. */
  limitations: string[];
  /**
   * Conflicting duplicate records detected in applicable input, before any
   * first-occurrence deduplication. Empty when input is valid.
   */
  inputConflicts: InputConflict[];
  /**
   * False when conflicting applicable records make the evaluation
   * unavailable. True when the input is valid (or has only exact duplicates).
   */
  inputValid: boolean;
}

/* ── default config ──────────────────────────────────────────────────────── */

export const DEFAULT_MVP_CONFIG: StandardRequirementsConfig = {
  minGames: 12,
  scheduledSeries: 5,
  minTeamGameFraction: 0.6,
};

export const DEFAULT_MVP_MODE: AssessmentMode = "provisional";

/* ── input validation: conflicting duplicate records ────────────────────── */

// Re-export the shared conflict type for backward compatibility and import it
// for local use in the result interface below.
import type { InputConflict } from "./awardInputConflicts";
export type { InputConflict } from "./awardInputConflicts";
import { detectInputConflicts } from "./awardInputConflicts";

/* ── implementation ──────────────────────────────────────────────────────── */

/**
 * Resolve a candidate's playoff winner-eligibility from the authoritative
 * playoff-outlook classification for their season team.
 *
 * Statistical scoring and ranks are computed against the ENTIRE qualified
 * population (including eliminated-team players). Playoff qualification is a
 * SEPARATE, typed restriction applied afterward — it never rescoring,
 * renormalizes, or overwrites statistical ranks.
 *
 * - clinched → qualified (mathematically guaranteed a top-four finish).
 * - contention → provisional; qualification remains pending.
 * - eliminated → cannot win MVP.
 * - unavailable / missing outlook / unresolved team attribution →
 *   unavailable, with a reason. Otherwise-valid statistical results are
 *   retained; winner eligibility is marked unavailable.
 *
 * A current top-four standings position alone does NOT establish
 * qualification — only the outlook classification (or official qualification)
 * does.
 */
function resolvePlayoffQualification(
  outlookByTeam: Map<string, PlayoffOutlook>,
  seasonTeamId: string | null,
): MvpPlayoffQualification {
  if (seasonTeamId === null) {
    return {
      status: "unavailable",
      reason:
        "unresolved team attribution; cannot inherit qualification from current roster",
    };
  }
  const outlook = outlookByTeam.get(seasonTeamId);
  if (outlook === undefined) {
    return {
      status: "unavailable",
      reason: `no playoff-outlook evidence for season team ${seasonTeamId}`,
    };
  }
  switch (outlook) {
    case "clinched":
      return {
        status: "qualified",
        reason: "team has mathematically clinched a playoff position",
      };
    case "contention":
      return {
        status: "contention",
        reason: "team remains in playoff contention; qualification pending",
      };
    case "eliminated":
      return {
        status: "eliminated",
        reason: "team is mathematically eliminated from playoff qualification",
      };
    case "unavailable":
    default:
      return {
        status: "unavailable",
        reason: "playoff-outlook classification unavailable",
      };
  }
}

/**
 * Compute team game-win percentage for a single-team candidate.
 *
 * Uses authoritative game `winner_season_team_id` values. The denominator is
 * the team's completed applicable regular-season games (including games the
 * player missed). Missing winner information does not become a loss — games
 * with a null winner are excluded from the win count but remain in the
 * denominator.
 *
 * NOTE: team game-win percentage is retained as RAW context only. It is no
 * longer a weighted MVP scoring component (the consolidated revision removes
 * team-success scoring from MVP). Wins, series record, standings, playoff
 * qualification, and seed contribute no points.
 */
function computeTeamGameWinPct(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
  seasonTeamId: string,
): { winPct: number; teamGameCount: number; wins: number } {
  const matchesById = indexes.matchesById;
  let wins = 0;
  let total = 0;

  const seenGame = new Set<string>();
  for (const g of snap.games) {
    if (!isCompletedGame(g)) continue;
    const m = matchesById.get(g.match_id);
    if (!m || !isRegularSeasonMatch(m)) continue;
    if ((g.publication_state ?? "").toLowerCase() !== "published") continue;
    if ((m.publication_state ?? "").toLowerCase() !== "published") continue;
    if (seenGame.has(g.id)) continue;
    seenGame.add(g.id);

    const isBlue = g.blue_season_team_id === seasonTeamId;
    const isOrange = g.orange_season_team_id === seasonTeamId;
    if (!isBlue && !isOrange) continue;
    total++;
    if (g.winner_season_team_id === seasonTeamId) wins++;
  }

  const winPct = total > 0 ? wins / total : 0;
  return { winPct, teamGameCount: total, wins };
}

/**
 * Assemble raw per-game metrics for one player from their canonical
 * appearances. Counting rates use valid player totals divided by the player's
 * appearance count.
 */
function assembleRawMetrics(
  playerId: string,
  participation: PlayerParticipation,
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
  shootingBaseline: ShootingBaseline,
): MvpRawMetrics {
  const apps = participation.appearances;
  const appearances = apps.length;

  let totalGoals = 0;
  let totalAssists = 0;
  let totalSaves = 0;
  let totalScore = 0;
  let totalShots = 0;

  for (const a of apps) {
    const r = a.row;
    totalGoals += r.goals;
    totalAssists += r.assists;
    totalSaves += r.saves;
    totalScore += r.score;
    totalShots += r.shots;
  }

  // Adjusted shooting: uses the league baseline (computed from ALL valid
  // observations, not just the qualified population).
  let adjustedShooting: number | null = null;
  if (shootingBaseline.leagueShootingRate !== null) {
    const adj = computeAdjustedShooting(
      snap,
      indexes,
      playerId,
      shootingBaseline,
    );
    if (adj.kind === "ok") {
      adjustedShooting = adj.adjustedRate;
    }
  }

  // Team Impact Share.
  const tisResult = computeTeamImpactShare(snap, indexes, playerId);
  let teamImpactShare: number | null = null;
  if (tisResult.kind === "ok" && tisResult.teamImpactShare !== null) {
    teamImpactShare = tisResult.teamImpactShare;
  }

  // Team game-win percentage (single-team only; ambiguous handled by eligibility).
  const teamId =
    participation.seasonTeamIds.length === 1
      ? participation.seasonTeamIds[0]
      : (participation.seasonTeamIds[0] ?? "");
  const { winPct, teamGameCount, wins } = computeTeamGameWinPct(
    snap,
    indexes,
    teamId,
  );

  return {
    playerId,
    appearances,
    seriesCount: participation.seriesCount,
    goalsPerGame: appearances > 0 ? totalGoals / appearances : 0,
    assistsPerGame: appearances > 0 ? totalAssists / appearances : 0,
    savesPerGame: appearances > 0 ? totalSaves / appearances : 0,
    scorePerGame: appearances > 0 ? totalScore / appearances : 0,
    shotsPerGame: appearances > 0 ? totalShots / appearances : 0,
    adjustedShooting,
    teamImpactShare,
    teamGameWinPct: winPct,
    teamGameCount,
    teamWins: wins,
  };
}

/**
 * Evaluate the QA MVP statistical ranking from a normalized season snapshot.
 *
 * @param snap             The public snapshot for the selected season.
 * @param indexes          Pre-built snapshot indexes.
 * @param config           Standard participation requirements (optional).
 * @param mode             Assessment mode: "provisional" (default) or "final".
 * @param playoffOutlooks  Optional map of season-team-id → authoritative
 *   playoff-outlook classification (clinched/contention/eliminated/unavailable)
 *   used to resolve winner eligibility WITHOUT changing statistical scoring.
 *   When omitted, winner eligibility is unavailable for every candidate;
 *   statistical scores and ranks remain valid.
 */
export function evaluateMvp(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
  config: StandardRequirementsConfig = DEFAULT_MVP_CONFIG,
  mode: AssessmentMode = DEFAULT_MVP_MODE,
  playoffOutlooks: Map<string, PlayoffOutlook> = new Map(),
): MvpEvaluationResult {
  const limitations: string[] = [];

  // 0. Validate applicable input for conflicting duplicate records BEFORE any
  //    first-occurrence deduplication can hide conflicts. Conflicting records
  //    make the evaluation unavailable — array order is never authoritative.
  const inputConflicts = detectInputConflicts(snap, indexes);
  if (inputConflicts.length > 0) {
    limitations.push(
      `${inputConflicts.length} conflicting duplicate record(s) detected in ` +
        `applicable input; MVP evaluation unavailable for ambiguous snapshot`,
    );
    return {
      candidates: [],
      ranking: [],
      winnerEligibleRanking: [],
      qualifiedCount: 0,
      raceSufficient: false,
      populationInfo: {},
      limitations,
      inputConflicts,
      inputValid: false,
    };
  }

  // 1. Collect canonical participation records.
  const participation = collectParticipation(snap, indexes);

  // 2. Collect team-game denominators.
  const teamDenominators = collectTeamGameDenominators(snap, indexes);

  // 3. Compute the league shooting baseline from ALL valid observations.
  const shootingBaseline = computeShootingBaseline(snap, indexes);
  const baselineAvailable = shootingBaseline.leagueShootingRate !== null;
  if (!baselineAvailable) {
    limitations.push("league shooting baseline unavailable");
  }

  // 4. Assemble raw metrics and assess eligibility for each player.
  const requiredMetrics = STANDARD_AWARD_REQUIRED_METRICS.mvp;
  const candidates: MvpCandidate[] = [];

  for (const [playerId, p] of participation) {
    const denominator = resolveParticipationDenominator(p, teamDenominators);
    const raw = assembleRawMetrics(
      playerId,
      p,
      snap,
      indexes,
      shootingBaseline,
    );

    // Required-metric availability.
    const metricAvail = {
      teamImpactShare: raw.teamImpactShare,
      teamGoalShare: null as number | null,
      adjustedShootingAvailable: raw.adjustedShooting !== null,
      demolitionBaselineAvailable: true, // MVP does not require demolitions.
      hasIndividualDemolitionSample: false,
    };

    const eligibility = assessAwardEligibility(
      playerId,
      "mvp",
      p,
      denominator,
      requiredMetrics,
      metricAvail,
      config,
      mode,
    );

    // Resolve playoff winner-eligibility from the authoritative outlook for
    // the player's historical season-team attribution. A transfer/ambiguous
    // attribution (multiple season-team ids) yields an explicit unavailable
    // result rather than inheriting qualification from a current assignment.
    const teamId = p.seasonTeamIds.length === 1 ? p.seasonTeamIds[0] : null;
    const playoff = resolvePlayoffQualification(playoffOutlooks, teamId);

    candidates.push({
      playerId,
      eligibility,
      raw,
      metrics: {
        goalsPerGame: null,
        assistsPerGame: null,
        savesPerGame: null,
        scorePerGame: null,
        shotsPerGame: null,
        adjustedShooting: null,
        teamImpactShare: null,
      },
      mvpScore: null,
      rank: null,
      winnerEligibility: {
        statistical: eligibility,
        playoff,
        winnerEligible:
          eligibility.state === "eligible" &&
          (playoff.status === "qualified" || playoff.status === "contention"),
      },
    });
  }

  // 5. Build the qualified population (statistical eligibility only).
  const qualified = candidates.filter(
    (c) => c.eligibility.state === "eligible",
  );

  // 6. Normalize each metric across the qualified population.
  const metricDirections: Record<MvpMetricKey, HybridDirection> = {
    goalsPerGame: "higher",
    assistsPerGame: "higher",
    savesPerGame: "higher",
    scorePerGame: "higher",
    shotsPerGame: "higher",
    adjustedShooting: "higher",
    teamImpactShare: "higher",
  };

  const populationInfo: MvpEvaluationResult["populationInfo"] = {};

  for (const key of Object.keys(MVP_WEIGHTS) as MvpMetricKey[]) {
    const direction = metricDirections[key];
    const values = qualified.map((c) => {
      const v = c.raw[key];
      return v === null ? null : v;
    });

    // If any qualified candidate has a null required metric, that shouldn't
    // happen (eligibility filters them). But guard anyway.
    if (values.some((v) => v === null)) {
      limitations.push(`metric ${key} has null values in qualified population`);
      continue;
    }

    const norm = computeHybridNormalization(values as number[], direction);
    if (norm.kind !== "ok") {
      limitations.push(`normalization unavailable for ${key}: ${norm.reason}`);
      continue;
    }

    populationInfo[key] = {
      size: norm.populationSize,
      mean: norm.populationMean,
    };

    for (let i = 0; i < qualified.length; i++) {
      const member = norm.members[i];
      qualified[i].metrics[key] = {
        rawValue: member.value,
        populationSize: member.populationSize,
        populationMean: member.populationMean,
        percentile: member.percentile,
        magnitude: member.magnitude,
        hybridScore: member.hybridScore,
        weight: MVP_WEIGHTS[key],
        weightedContribution: MVP_WEIGHTS[key] * member.hybridScore,
      };
    }
  }

  // 7. Compute final MVP scores.
  for (const c of qualified) {
    let score = 0;
    for (const key of Object.keys(MVP_WEIGHTS) as MvpMetricKey[]) {
      const m = c.metrics[key];
      if (m) score += m.weightedContribution;
    }
    c.mvpScore = score;
  }

  // 8. Rank with shared ranks for ties (full precision). The full statistical
  //    ranking includes eliminated-team players — playoff qualification does
  //    NOT remove anyone from the normalization population or ranking.
  const sorted = [...qualified].sort(
    (a, b) => (b.mvpScore ?? 0) - (a.mvpScore ?? 0),
  );
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && sorted[i].mvpScore === sorted[i - 1].mvpScore) {
      sorted[i].rank = sorted[i - 1].rank;
    } else {
      sorted[i].rank = i + 1;
    }
  }

  // 9. Winner-eligible ranking: filter AFTER scoring/ranking, without
  //    rescoring or renormalizing. Eliminated players are excluded from the
  //    winner-eligible view but retain their statistical scores and ranks in
  //    the full ranking. Applied before any display limit.
  const winnerEligibleRanking = sorted.filter(
    (c) => c.winnerEligibility.winnerEligible,
  );

  // 10. Race sufficiency (based on the full qualified population).
  const raceSufficient = isRacePopulationSufficient(qualified.length);

  return {
    candidates,
    ranking: sorted,
    winnerEligibleRanking,
    qualifiedCount: qualified.length,
    raceSufficient,
    populationInfo,
    limitations,
    inputConflicts: [],
    inputValid: true,
  };
}
