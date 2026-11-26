/**
 * Substitute QA snapshot adapter (consolidated JWRLCS awards revision plan).
 *
 * QA-only: NOT connected to any live award scorer, player rating, Stats
 * leaderboard, winner selection, or finalization. Existing live scorers
 * (e.g. `substituteRace.ts`) are unchanged.
 *
 * Data flow:
 *  1. Validate consumed-field conflicts before deduplication.
 *  2. Calculate league priors from the FULL applicable league population.
 *  3. Resolve each player's verified substitute game IDs (typed role evidence).
 *  4. Collect substitute-only raw totals.
 *  5. Scoped Team Impact Share (complete teammate denominators retained).
 *  6. Assess Substitute-specific eligibility (≥ 2 sub games; complete inputs).
 *  7. Score the full qualified population through the saved core.
 *  8. Apply shared playoff winner restrictions after scoring.
 *
 * Boundaries: candidate totals use substitute appearances only; league
 * priors use the full season; starter appearances never enter candidate
 * totals, exposure, or impact; each prior/weight applied once; missing
 * data and conflicting records remain explicit failures; no MVP
 * exclusivity; multiple subs per team allowed; eliminated candidates stay
 * in normalization.
 */

import type {
  PublicSnapshot,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";
import { detectInputConflicts } from "./awardInputConflicts";
import { SHOOTING_PRIOR } from "./adjustedShooting";
import { computeTeamImpactShare } from "./teamImpactShare";
import {
  computeSubstituteScores,
  type SubstituteCandidate,
  type SubstituteScoringOutput,
} from "./substituteScoringCore";
import type { PlayoffOutlook } from "./playoffOutlook";
import {
  type SubstituteRoleEvidence,
  type SubstituteLeaguePriors,
  type SubstituteEligibility,
  type SubstituteCandidateDiagnostic,
  type SubstituteQualificationInfo,
  type SubstituteEvaluationResult,
  type SubstituteEvaluationSuccess,
  type SubstituteEvaluationInsufficient,
  type SubstituteEvaluationUnavailable,
  SUBSTITUTE_INPUT_FIELDS,
  SUBSTITUTE_MIN_GAMES,
  SUBSTITUTE_RATE_PRIOR,
  SUBSTITUTE_IMPACT_PRIOR,
} from "./substituteEvaluationTypes";
import {
  computeSubstituteLeaguePriors,
  collectSubstituteRaw,
  shrinkRate,
} from "./substituteEvaluationPriors";

export interface SubstituteEvaluationInput {
  snap: PublicSnapshot;
  indexes: SnapshotIndexes;
  roleEvidence: SubstituteRoleEvidence;
  outlookByTeam?: Map<string, PlayoffOutlook>;
  teamIdResolver?: (playerId: string) => string | null;
}

export function evaluateSubstitute(
  input: SubstituteEvaluationInput,
): SubstituteEvaluationResult {
  const { snap, indexes, roleEvidence } = input;
  const limitations: string[] = [];

  // 1. Validate consumed-field conflicts before deduplication.
  const conflicts = detectInputConflicts(
    snap,
    indexes,
    SUBSTITUTE_INPUT_FIELDS,
  );
  if (conflicts.length > 0) {
    const res: SubstituteEvaluationUnavailable = {
      kind: "unavailable",
      reason: `conflicting duplicate stat rows detected (${conflicts.length} conflict(s)); cannot resolve authority by array order`,
      conflicts,
      leaguePriors: null,
    };
    return res;
  }

  // 2. League priors from the full applicable season.
  const leaguePriors = computeSubstituteLeaguePriors(snap, indexes);
  if (leaguePriors.leagueAppearances === 0) {
    const res: SubstituteEvaluationUnavailable = {
      kind: "unavailable",
      reason: "no valid league appearances for priors",
      conflicts,
      leaguePriors,
    };
    return res;
  }

  // 3. Resolve substitute players from role evidence.
  const subPlayers = Array.from(roleEvidence.byPlayer.keys());
  if (subPlayers.length === 0) {
    limitations.push(
      "no historical substitute-role evidence provided; production role history is unavailable in the published snapshot",
    );
  }

  // 4-6. Collect raw totals, impact, and assess eligibility.
  const diagnostics: SubstituteCandidateDiagnostic[] = [];
  const qualifiedCandidates: SubstituteCandidate[] = [];

  for (const playerId of subPlayers) {
    const subGameIds = roleEvidence.byPlayer.get(playerId) ?? new Set<string>();
    const raw = collectSubstituteRaw(snap, indexes, playerId, subGameIds);
    const subGames = raw.completeAppearances;

    // Scoped Team Impact Share (complete teammate denominators retained).
    const impactResult = computeTeamImpactShare(
      snap,
      indexes,
      playerId,
      subGameIds,
    );
    const impactShare =
      impactResult.kind === "ok" ? impactResult.teamImpactShare : null;

    // Adjusted shooting from substitute-only goals/shots + fixed season baseline.
    let adjustedShooting: number | null = null;
    let shootingAvailable = false;
    if (leaguePriors.shootingRate !== null) {
      adjustedShooting =
        (raw.goals + SHOOTING_PRIOR * leaguePriors.shootingRate) /
        (raw.shots + SHOOTING_PRIOR);
      shootingAvailable = true;
    }

    // Adjusted impact share (shrink toward 1/3).
    let adjustedImpactShare: number | null = null;
    let impactAvailable = false;
    if (impactShare !== null) {
      adjustedImpactShare =
        (impactShare * subGames + SUBSTITUTE_IMPACT_PRIOR * (1 / 3)) /
        (subGames + SUBSTITUTE_IMPACT_PRIOR);
      impactAvailable = true;
    }

    // Eligibility assessment.
    const reasons: string[] = [];
    const meetsGameRequirement = subGames >= SUBSTITUTE_MIN_GAMES;
    if (!meetsGameRequirement) {
      reasons.push(
        `only ${subGames} substitute game(s) (requires ≥ ${SUBSTITUTE_MIN_GAMES})`,
      );
    }
    const metricsAvailable = subGames > 0;
    if (!metricsAvailable) {
      reasons.push("no complete substitute appearances with valid statistics");
    }
    if (!shootingAvailable) {
      reasons.push(
        "adjusted shooting unavailable (no league shooting baseline)",
      );
    }
    if (!impactAvailable) {
      reasons.push("Team Impact Share unavailable");
    }
    const eligible =
      meetsGameRequirement &&
      metricsAvailable &&
      shootingAvailable &&
      impactAvailable;

    const eligibility: SubstituteEligibility = {
      playerId,
      subGames,
      series: raw.seriesSet.size,
      meetsGameRequirement,
      metricsAvailable,
      impactAvailable,
      shootingAvailable,
      eligible,
      reasons,
    };

    diagnostics.push({
      playerId,
      eligibility,
      rawTotals:
        subGames > 0
          ? {
              goals: raw.goals,
              assists: raw.assists,
              saves: raw.saves,
              score: raw.score,
              shots: raw.shots,
              subGames,
              series: raw.seriesSet.size,
            }
          : null,
      teamImpactShare: impactShare,
      exclusionReasons: raw.exclusionReasons,
    });

    if (eligible) {
      const candidate: SubstituteCandidate = {
        playerId,
        subGames,
        goalsPerGame: shrinkRate(
          raw.goals,
          subGames,
          leaguePriors.goalsPerGame,
          SUBSTITUTE_RATE_PRIOR,
        ),
        assistsPerGame: shrinkRate(
          raw.assists,
          subGames,
          leaguePriors.assistsPerGame,
          SUBSTITUTE_RATE_PRIOR,
        ),
        savesPerGame: shrinkRate(
          raw.saves,
          subGames,
          leaguePriors.savesPerGame,
          SUBSTITUTE_RATE_PRIOR,
        ),
        scorePerGame: shrinkRate(
          raw.score,
          subGames,
          leaguePriors.scorePerGame,
          SUBSTITUTE_RATE_PRIOR,
        ),
        shotsPerGame: shrinkRate(
          raw.shots,
          subGames,
          leaguePriors.shotsPerGame,
          SUBSTITUTE_RATE_PRIOR,
        ),
        adjustedShooting: adjustedShooting as number,
        adjustedImpactShare: adjustedImpactShare as number,
        totalGoals: raw.goals,
        totalAssists: raw.assists,
        totalSaves: raw.saves,
        totalShots: raw.shots,
        totalScore: raw.score,
      };
      qualifiedCandidates.push(candidate);
    }
  }

  // 7. Two-candidate competitive gate.
  if (qualifiedCandidates.length < 2) {
    const res: SubstituteEvaluationInsufficient = {
      kind: "insufficient",
      populationSize: qualifiedCandidates.length,
      diagnostics,
      qualifications: resolveQualifications(
        diagnostics,
        input.outlookByTeam,
        input.teamIdResolver,
      ),
      leaguePriors,
      conflicts,
      limitations,
    };
    return res;
  }

  // Score the full qualified population.
  const scoringOutput: SubstituteScoringOutput =
    computeSubstituteScores(qualifiedCandidates);
  if (scoringOutput.kind !== "ok") {
    const res: SubstituteEvaluationUnavailable = {
      kind: "unavailable",
      reason: `scoring failed: ${scoringOutput.reason}`,
      conflicts,
      leaguePriors,
    };
    return res;
  }

  // 8. Playoff winner restrictions (after scoring).
  const qualifications = resolveQualifications(
    diagnostics,
    input.outlookByTeam,
    input.teamIdResolver,
  );
  const qualByPlayer = new Map(qualifications.map((q) => [q.playerId, q]));

  const projectionEligibleRanking = scoringOutput.ranking.filter((c) => {
    const q = qualByPlayer.get(c.playerId);
    return q?.projectionEligible ?? false;
  });
  const winnerEligibleRanking = scoringOutput.ranking.filter((c) => {
    const q = qualByPlayer.get(c.playerId);
    return q?.finalEligible ?? false;
  });

  const res: SubstituteEvaluationSuccess = {
    kind: "ok",
    ranking: scoringOutput.ranking,
    candidates: scoringOutput.ranking,
    populationSize: scoringOutput.populationSize,
    diagnostics,
    qualifications,
    projectionEligibleRanking,
    winnerEligibleRanking,
    leaguePriors,
    conflicts,
    raceSufficient: true,
    limitations,
  };
  return res;
}

function resolveQualifications(
  diagnostics: SubstituteCandidateDiagnostic[],
  outlookByTeam?: Map<string, PlayoffOutlook>,
  teamIdResolver?: (playerId: string) => string | null,
): SubstituteQualificationInfo[] {
  return diagnostics.map((d) => {
    const seasonTeamId = teamIdResolver ? teamIdResolver(d.playerId) : null;
    if (!outlookByTeam || seasonTeamId === null) {
      return {
        playerId: d.playerId,
        seasonTeamId,
        outlook: "unavailable",
        projectionEligible: false,
        finalEligible: false,
        reason: !outlookByTeam
          ? "playoff outlook not provided"
          : "historical team attribution unresolved",
      };
    }
    const outlook = outlookByTeam.get(seasonTeamId) ?? "unavailable";
    const projectionEligible =
      outlook === "clinched" || outlook === "contention";
    const finalEligible = outlook === "clinched";
    const reason =
      outlook === "unavailable" ? "playoff outlook unavailable for team" : null;
    return {
      playerId: d.playerId,
      seasonTeamId,
      outlook,
      projectionEligible,
      finalEligible,
      reason,
    };
  });
}

export type {
  SubstituteRoleEvidence,
  SubstituteLeaguePriors,
  SubstituteEligibility,
  SubstituteCandidateDiagnostic,
  SubstituteQualificationInfo,
  SubstituteEvaluationResult,
  SubstituteEvaluationSuccess,
  SubstituteEvaluationInsufficient,
  SubstituteEvaluationUnavailable,
};
