/**
 * Shared QA award selection layer (consolidated JWRLCS awards revision
 * plan).
 *
 * QA-only: NOT connected to any live award scorer, player rating, Stats
 * leaderboard, live page, or finalization. This is a bounded, reusable
 * primitive that consumes the completed QA evaluators and the MVP
 * playoff-qualification resolver.
 *
 * ── Purpose ──────────────────────────────────────────────────────────────
 *
 * Separate statistical results from award selection. Each evaluator's full
 * scored ranking and authoritative eligibility are preserved. Selection
 * restrictions (playoff qualification, MVP exclusivity) are applied
 * afterward and before any display limit.
 *
 * ── Playoff eligibility (shared) ──────────────────────────────────────────
 *
 * Reuses the established meanings from `mvpEvaluation`:
 *  - clinched / officially qualified → satisfies the playoff requirement.
 *  - still in contention → provisional; qualification pending.
 *  - eliminated / officially failed to qualify → cannot win.
 *  - missing evidence / unresolved historical team attribution →
 *    unavailable, with a reason.
 *
 * Current standings position alone is insufficient.
 *
 * For regular-season projections, statistically eligible candidates whose
 * teams are qualified or still in contention are included. Projections are
 * clearly marked provisional.
 *
 * Qualification restrictions NEVER change statistical normalization or
 * scores. Eliminated players retain their statistical scores and ranks in
 * the full ranking but are excluded from the winner-eligible view.
 *
 * ── MVP exclusivity ────────────────────────────────────────────────────────
 *
 * The projected MVP is resolved from the eligible projection pool first.
 * Then that player is excluded from winning Offensive Engine, Iron Wall, and
 * Playmaker. The MVP player is retained in every statistical ranking and
 * population. An explicit exclusion reason is returned.
 *
 * Non-MVP players may lead multiple specialist awards.
 *
 * ── Ties ──────────────────────────────────────────────────────────────────
 *
 * Full-precision scores are compared. Rounded display equality is not a
 * statistical tie. No individual-award competitive tiebreaker has been
 * approved. When eligible leaders are exactly tied, an unresolved selection
 * is returned with the tied player IDs. Alphabetical order, array order, and
 * database ID are never used to choose a winner.
 *
 * If MVP selection is unresolved, specialist rankings are preserved and
 * exclusivity-dependent projections remain pending. Tied MVP candidates are
 * not all excluded, nor is one arbitrarily chosen.
 */

import type { PlayoffOutlook } from "./playoffOutlook";
import type {
  MvpEvaluationResult,
  MvpCandidate,
  MvpPlayoffQualification,
} from "./mvpEvaluation";
import type { OffensiveEvaluationResult } from "./offensiveEvaluation";
import type { IronWallEvaluationResult } from "./ironWallEvaluation";
import type { PlaymakerEvaluationResult } from "./playmakerEvaluation";
import type { AwardEligibility } from "./awardEligibility";
import type { InputConflict } from "./awardInputConflicts";

/* ── shared playoff qualification ────────────────────────────────────────── */

/** Playoff qualification status for a single award candidate. */
export type AwardPlayoffQualification = MvpPlayoffQualification;

/**
 * Resolve a candidate's playoff qualification from the authoritative
 * playoff-outlook classification for their season team.
 *
 * Reuses the exact meanings from `mvpEvaluation.resolvePlayoffQualification`:
 *  - clinched → qualified
 *  - contention → provisional
 *  - eliminated → eliminated
 *  - unavailable / missing outlook / unresolved team attribution →
 *    unavailable
 *
 * A current top-four standings position alone does NOT establish
 * qualification.
 */
export function resolveAwardPlayoffQualification(
  outlookByTeam: Map<string, PlayoffOutlook>,
  seasonTeamId: string | null,
): AwardPlayoffQualification {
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
        reason:
          "team is mathematically eliminated from playoff qualification",
      };
    case "unavailable":
    default:
      return {
        status: "unavailable",
        reason: "playoff-outlook classification unavailable",
      };
  }
}

/** Whether a playoff qualification status allows provisional projection. */
export function isProjectionEligible(q: AwardPlayoffQualification): boolean {
  return q.status === "qualified" || q.status === "contention";
}

/** Whether a playoff qualification status confirms a final playoff berth. */
export function isConfirmedQualified(q: AwardPlayoffQualification): boolean {
  return q.status === "qualified";
}

/* ── generic ranked candidate ────────────────────────────────────────────── */

/** A generic ranked candidate with a score and shared rank. */
export interface RankedCandidate {
  playerId: string;
  score: number;
  rank: number | null;
}

/** Extract a generic ranked candidate from an evaluator result's ranking. */
export type RankingExtractor<T> = (result: {
  ranking: T[];
}) => RankedCandidate[];

/* ── award selection result ────────────────────────────────────────────────── */

/** The four specialist awards subject to MVP exclusivity. */
export type SpecialistAward = "offensiveEngine" | "ironWall" | "playmaker";

/** Result of selecting a single award winner (or reporting an unresolved state). */
export type AwardSelectionResult =
  | { kind: "selected"; playerId: string; score: number; rank: number | null }
  | {
      kind: "tie";
      tiedPlayerIds: string[];
      score: number;
      reason: string;
    }
  | { kind: "noEligible"; reason: string }
  | { kind: "unavailable"; reason: string };

/* ── MVP exclusivity projection ────────────────────────────────────────────── */

/** Projection result for the four MVP-exclusivity-affected awards. */
export interface MvpExclusivityProjection {
  /** Projected MVP winner (or unresolved state). */
  mvp: AwardSelectionResult;
  /** Offensive Engine winner after MVP exclusion (or unresolved state). */
  offensiveEngine: AwardSelectionResult;
  /** Iron Wall winner after MVP exclusion (or unresolved state). */
  ironWall: AwardSelectionResult;
  /** Playmaker winner after MVP exclusion (or unresolved state). */
  playmaker: AwardSelectionResult;
  /** If MVP selection is unresolved, specialist projections are pending. */
  mvpUnresolved: boolean;
  /** The excluded MVP player ID, when MVP is resolved. */
  excludedPlayerId: string | null;
  /** Qualification limitations or notes. */
  limitations: string[];
}

/* ── helpers ─────────────────────────────────────────────────────────────── */

/**
 * Select the highest-scoring candidate from a projection-eligible pool.
 * Returns an unresolved tie result when two or more candidates share the
 * same full-precision top score.
 */
function selectHighestScore(
  eligible: RankedCandidate[],
): AwardSelectionResult {
  if (eligible.length === 0) {
    return { kind: "noEligible", reason: "no projection-eligible candidate" };
  }

  // Find the top full-precision score.
  let topScore = -Infinity;
  for (const c of eligible) {
    if (c.score > topScore) topScore = c.score;
  }

  const tied = eligible.filter((c) => c.score === topScore);

  if (tied.length > 1) {
    return {
      kind: "tie",
      tiedPlayerIds: tied.map((c) => c.playerId),
      score: topScore,
      reason: `unresolved tie at score ${topScore}: ${tied.map((c) => c.playerId).join(", ")}`,
    };
  }

  const winner = tied[0];
  return {
    kind: "selected",
    playerId: winner.playerId,
    score: winner.score,
    rank: winner.rank,
  };
}

/**
 * Filter the MVP full ranking to projection-eligible candidates using the
 * shared playoff-qualification resolver. Eliminated or unavailable players
 * are excluded from the projection pool but retained in the statistical
 * ranking.
 */
function filterProjectionEligibleMvp(
  mvpResult: MvpEvaluationResult,
  outlookByTeam: Map<string, PlayoffOutlook>,
): RankedCandidate[] {
  const candidateByPlayer = new Map<string, MvpCandidate>();
  for (const c of mvpResult.candidates) {
    candidateByPlayer.set(c.playerId, c);
  }

  const out: RankedCandidate[] = [];
  for (const r of mvpResult.ranking) {
    const c = candidateByPlayer.get(r.playerId);
    if (!c) continue;
    if (c.mvpScore === null) continue;
    const teamId =
      c.eligibility.gameCount > 0
        ? // Resolve team from the candidate's eligibility; MVP candidates carry
          // playoff qualification in winnerEligibility.
          null
        : null;
    // Use the candidate's already-resolved playoff qualification.
    const playoff = c.winnerEligibility.playoff;
    if (playoff.status === "qualified" || playoff.status === "contention") {
      out.push({
        playerId: r.playerId,
        score: c.mvpScore,
        rank: r.rank,
      });
    }
  }
  // Use teamId to avoid unused warning; the actual qualification is on the
  // candidate's winnerEligibility, resolved by the evaluator using its own
  // outlookByTeam.
  void teamId;
  return out;
}

/**
 * Filter a specialist evaluator's full ranking to projection-eligible
 * candidates. Each candidate's season-team identity is resolved from the
 * evaluator's entry-level eligibility when available, and the shared
 * playoff-qualification resolver is applied.
 */
function filterProjectionEligibleSpecialist<T extends { playerId: string }>(
  ranking: T[],
  outlookByTeam: Map<string, PlayoffOutlook>,
  teamIdResolver: (playerId: string) => string | null,
  scoreExtractor: (candidate: T) => { score: number; rank: number | null },
): RankedCandidate[] {
  const out: RankedCandidate[] = [];
  for (const r of ranking) {
    const teamId = teamIdResolver(r.playerId);
    const q = resolveAwardPlayoffQualification(outlookByTeam, teamId);
    if (isProjectionEligible(q)) {
      const { score, rank } = scoreExtractor(r);
      out.push({ playerId: r.playerId, score, rank });
    }
  }
  return out;
}

/* ── main projection entry point ────────────────────────────────────────── */

export interface MvpExclusivityProjectionInput {
  mvpResult: MvpEvaluationResult;
  offensiveResult: OffensiveEvaluationResult;
  ironWallResult: IronWallEvaluationResult;
  playmakerResult: PlaymakerEvaluationResult;
  /** Playoff outlook by season-team-id. */
  outlookByTeam: Map<string, PlayoffOutlook>;
  /** Resolve a specialist candidate's season-team-id for playoff qualification. */
  offensiveTeamIdResolver?: (playerId: string) => string | null;
  ironWallTeamIdResolver?: (playerId: string) => string | null;
  playmakerTeamIdResolver?: (playerId: string) => string | null;
}

/**
 * Project the four MVP-exclusivity-affected awards from the completed QA
 * evaluator outputs.
 *
 * 1. Resolve the projected MVP from the eligible projection pool.
 * 2. If MVP is unresolved, specialist projections remain pending
 *    (rankings preserved, no exclusion applied).
 * 3. If MVP is resolved, exclude that player from the three specialist
 *    projection pools and select each specialist winner.
 *
 * Statistical scores and ranks are never changed. Eliminated players are
 * excluded from projection pools but retained in statistical rankings.
 */
export function projectMvpExclusivityAwards(
  input: MvpExclusivityProjectionInput,
): MvpExclusivityProjection {
  const limitations: string[] = [];
  const {
    mvpResult,
    offensiveResult,
    ironWallResult,
    playmakerResult,
    outlookByTeam,
  } = input;

  // ── 1. MVP projection ──────────────────────────────────────────────────
  // The MVP evaluator already resolved playoff qualification onto each
  // candidate's winnerEligibility. Use the winnerEligibleRanking (filtered
  // for qualified+contention) to build the MVP projection pool.
  const mvpProjectionPool: RankedCandidate[] = mvpResult.winnerEligibleRanking
    .filter((c) => c.mvpScore !== null)
    .map((c) => ({
      playerId: c.playerId,
      score: c.mvpScore as number,
      rank: c.rank,
    }));

  const mvpSelection = selectHighestScore(mvpProjectionPool);

  // ── 2. Unresolved MVP → specialists pending ─────────────────────────────
  if (mvpSelection.kind === "tie") {
    limitations.push(
      `MVP selection unresolved: ${mvpSelection.reason}; specialist exclusivity-dependent projections remain pending`,
    );
    return {
      mvp: mvpSelection,
      offensiveEngine: {
        kind: "unavailable",
        reason:
          "MVP selection unresolved; exclusivity-dependent projection pending",
      },
      ironWall: {
        kind: "unavailable",
        reason:
          "MVP selection unresolved; exclusivity-dependent projection pending",
      },
      playmaker: {
        kind: "unavailable",
        reason:
          "MVP selection unresolved; exclusivity-dependent projection pending",
      },
      mvpUnresolved: true,
      excludedPlayerId: null,
      limitations,
    };
  }

  if (mvpSelection.kind === "noEligible") {
    limitations.push(`MVP projection: ${mvpSelection.reason}`);
    return {
      mvp: mvpSelection,
      offensiveEngine: {
        kind: "noEligible",
        reason: "no MVP-eligible candidate; specialist projections not applicable",
      },
      ironWall: {
        kind: "noEligible",
        reason: "no MVP-eligible candidate; specialist projections not applicable",
      },
      playmaker: {
        kind: "noEligible",
        reason: "no MVP-eligible candidate; specialist projections not applicable",
      },
      mvpUnresolved: false,
      excludedPlayerId: null,
      limitations,
    };
  }

  if (mvpSelection.kind === "unavailable") {
    limitations.push(`MVP projection unavailable: ${mvpSelection.reason}`);
    return {
      mvp: mvpSelection,
      offensiveEngine: {
        kind: "unavailable",
        reason: "MVP projection unavailable; specialist projections pending",
      },
      ironWall: {
        kind: "unavailable",
        reason: "MVP projection unavailable; specialist projections pending",
      },
      playmaker: {
        kind: "unavailable",
        reason: "MVP projection unavailable; specialist projections pending",
      },
      mvpUnresolved: false,
      excludedPlayerId: null,
      limitations,
    };
  }

  // ── 3. MVP resolved → exclude from specialist pools ──────────────────────
  const excludedPlayerId = mvpSelection.playerId;

  // Build specialist projection pools. If a team-id resolver is not
  // provided, the candidate is treated as unresolved (unavailable) — this
  // prevents inheriting qualification from current roster.
  const offensivePool = filterProjectionEligibleSpecialist(
    offensiveResult.ranking,
    outlookByTeam,
    input.offensiveTeamIdResolver ?? (() => null),
    (c) => ({ score: c.offensiveScore, rank: c.rank }),
  ).filter((c) => c.playerId !== excludedPlayerId);

  const ironWallPool = filterProjectionEligibleSpecialist(
    ironWallResult.ranking,
    outlookByTeam,
    input.ironWallTeamIdResolver ?? (() => null),
    (c) => ({ score: c.ironWallScore, rank: c.rank }),
  ).filter((c) => c.playerId !== excludedPlayerId);

  const playmakerPool = filterProjectionEligibleSpecialist(
    playmakerResult.ranking,
    outlookByTeam,
    input.playmakerTeamIdResolver ?? (() => null),
    (c) => ({ score: c.playmakerScore, rank: c.rank }),
  ).filter((c) => c.playerId !== excludedPlayerId);

  const offensiveSelection = selectHighestScore(offensivePool);
  const ironWallSelection = selectHighestScore(ironWallPool);
  const playmakerSelection = selectHighestScore(playmakerPool);

  if (offensiveSelection.kind === "noEligible") {
    limitations.push(`Offensive Engine: ${offensiveSelection.reason}`);
  }
  if (ironWallSelection.kind === "noEligible") {
    limitations.push(`Iron Wall: ${ironWallSelection.reason}`);
  }
  if (playmakerSelection.kind === "noEligible") {
    limitations.push(`Playmaker: ${playmakerSelection.reason}`);
  }

  return {
    mvp: mvpSelection,
    offensiveEngine: offensiveSelection,
    ironWall: ironWallSelection,
    playmaker: playmakerSelection,
    mvpUnresolved: false,
    excludedPlayerId,
    limitations,
  };
}

/* ── re-exports for convenience ──────────────────────────────────────────── */

export type {
  MvpEvaluationResult,
  MvpCandidate,
  AwardEligibility,
  InputConflict,
} from "./mvpEvaluation";