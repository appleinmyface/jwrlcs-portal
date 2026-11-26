/**
 * Shared test helpers for the awardSelection test suite.
 *
 * SYNTHETIC fixtures — no production records changed.
 */

import type { PlayoffOutlook } from "@/lib/league/playoffOutlook";
import type {
  MvpEvaluationResult,
  MvpCandidate,
  MvpPlayoffQualification,
} from "@/lib/league/mvpEvaluation";
import type { OffensiveEvaluationResult } from "@/lib/league/offensiveEvaluation";
import type { IronWallEvaluationResult } from "@/lib/league/ironWallEvaluation";
import type { PlaymakerEvaluationResult } from "@/lib/league/playmakerEvaluation";
import type { AwardEligibility } from "@/lib/league/awardEligibility";
import type {
  OffensiveCandidateResult,
} from "@/lib/league/offensiveScoringCore";
import type {
  IronWallCandidateResult,
} from "@/lib/league/ironWallScoringCore";
import type {
  PlaymakerCandidateResult,
} from "@/lib/league/playmakerScoringCore";

export function mkEligibility(
  playerId: string,
  state: AwardEligibility["state"] = "eligible",
): AwardEligibility {
  return {
    playerId,
    category: "mvp",
    state,
    gameCount: 16,
    seriesCount: 4,
    minGames: 12,
    minSeries: 4,
    participationFraction: 1,
    minTeamGameFraction: 0.6,
    denominatorResolved: true,
    missingMetrics: [],
    checks: { games: true, series: true, participation: true, metrics: true },
    reason: "",
  };
}

export function mkPlayoff(
  status: MvpPlayoffQualification["status"],
  reason = "reason",
): MvpPlayoffQualification {
  return { status, reason } as MvpPlayoffQualification;
}

export function mkMvpCandidate(
  playerId: string,
  mvpScore: number,
  playoffStatus: MvpPlayoffQualification["status"] = "qualified",
  statState: AwardEligibility["state"] = "eligible",
): MvpCandidate {
  return {
    playerId,
    eligibility: mkEligibility(playerId, statState),
    raw: {
      playerId,
      appearances: 16,
      seriesCount: 4,
      goalsPerGame: 0,
      assistsPerGame: 0,
      savesPerGame: 0,
      scorePerGame: 0,
      shotsPerGame: 0,
      adjustedShooting: 0,
      teamImpactShare: 0,
      teamGameWinPct: 0,
      teamGameCount: 16,
      teamWins: 8,
    },
    metrics: {
      goalsPerGame: null,
      assistsPerGame: null,
      savesPerGame: null,
      scorePerGame: null,
      shotsPerGame: null,
      adjustedShooting: null,
      teamImpactShare: null,
    },
    mvpScore,
    rank: null,
    winnerEligibility: {
      statistical: mkEligibility(playerId, statState),
      playoff: mkPlayoff(playoffStatus),
      winnerEligible:
        statState === "eligible" &&
        (playoffStatus === "qualified" || playoffStatus === "contention"),
    },
  };
}

export function mkMvpResult(candidates: MvpCandidate[]): MvpEvaluationResult {
  const sorted = [...candidates]
    .filter((c) => c.mvpScore !== null)
    .sort((a, b) => (b.mvpScore ?? 0) - (a.mvpScore ?? 0));
  for (let i = 0; i < sorted.length; i++) {
    sorted[i].rank =
      i > 0 && sorted[i].mvpScore === sorted[i - 1].mvpScore
        ? sorted[i - 1].rank
        : i + 1;
  }
  return {
    candidates,
    ranking: sorted,
    winnerEligibleRanking: sorted.filter(
      (c) => c.winnerEligibility.winnerEligible,
    ),
    qualifiedCount: sorted.length,
    raceSufficient: sorted.length >= 3,
    populationInfo: {},
    limitations: [],
    inputConflicts: [],
    inputValid: true,
  };
}

type SimpleRanking = { playerId: string; score: number; rank: number | null }[];

export function mkOffensiveResult(ranking: SimpleRanking): OffensiveEvaluationResult {
  const full: OffensiveCandidateResult[] = ranking.map((r) => ({
    playerId: r.playerId,
    components: [],
    offensiveScore: r.score,
    rank: r.rank,
    consistency: { kind: "ok", consistencyScore: 0, contribution: 0, series: [] } as never,
  }));
  return {
    candidates: [],
    ranking: full,
    qualifiedCount: full.length,
    raceSufficient: full.length >= 3,
    limitations: [],
    inputConflicts: [],
    inputValid: true,
  };
}

export function mkIronWallResult(ranking: SimpleRanking): IronWallEvaluationResult {
  const full: IronWallCandidateResult[] = ranking.map((r) => ({
    playerId: r.playerId,
    components: [],
    ironWallScore: r.score,
    rank: r.rank,
    consistency: { kind: "ok", consistencyScore: 0, contribution: 0, series: [] } as never,
  }));
  return {
    candidates: [],
    ranking: full,
    qualifiedCount: full.length,
    raceSufficient: full.length >= 3,
    limitations: [],
    inputConflicts: [],
    inputValid: true,
  };
}

export function mkPlaymakerResult(ranking: SimpleRanking): PlaymakerEvaluationResult {
  const full: PlaymakerCandidateResult[] = ranking.map((r) => ({
    playerId: r.playerId,
    playmakerScore: r.score,
    rank: (r.rank ?? 0) as number,
    components: [],
    consistency: { kind: "ok", consistencyScore: 0, contribution: 0, series: [] } as never,
    raw: { assistsPerGame: 0, teamGoalsAssisted: 0, adjustedDemolitionsPerGame: 0 },
  }));
  return {
    candidates: [],
    ranking: full,
    qualifiedCount: full.length,
    raceSufficient: full.length >= 3,
    limitations: [],
    inputConflicts: [],
    inputValid: true,
  };
}

import type { MvpExclusivityProjectionInput } from "@/lib/league/awardSelection";

export function mkInput(
  overrides: Partial<MvpExclusivityProjectionInput>,
): MvpExclusivityProjectionInput {
  return {
    mvpResult: mkMvpResult([]),
    offensiveResult: mkOffensiveResult([]),
    ironWallResult: mkIronWallResult([]),
    playmakerResult: mkPlaymakerResult([]),
    outlookByTeam: new Map<string, PlayoffOutlook>(),
    ...overrides,
  };
}
