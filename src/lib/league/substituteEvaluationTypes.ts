/**
 * Shared types for the Substitute QA evaluation adapter.
 *
 * QA-only: NOT connected to any live award scorer, player rating, Stats
 * leaderboard, winner selection, or finalization.
 */

import type { InputConflict, AwardInputField } from "./awardInputConflicts";
import type { SubstituteCandidateResult } from "./substituteScoringCore";
import type { PlayoffOutlook } from "./playoffOutlook";

/* ── role evidence ─────────────────────────────────────────────────────── */

/**
 * Typed historical substitute-role evidence for one player appearance.
 *
 * Production role history is not part of the published snapshot data model
 * (current roster role is the only substitute designation available). This
 * typed input lets the QA adapter resolve verified substitute appearances
 * without fabricating history or backfilling records. When production
 * evidence is unavailable, callers pass an empty map and the adapter reports
 * the limitation.
 */
export interface SubstituteRoleEvidence {
  /** Map of playerId → set of game IDs where the player appeared as a
   *  verified substitute (authoritative historical role evidence). */
  byPlayer: Map<string, Set<string>>;
}

/* ── league priors ────────────────────────────────────────────────────── */

export interface SubstituteLeaguePriors {
  goalsPerGame: number;
  assistsPerGame: number;
  savesPerGame: number;
  scorePerGame: number;
  shotsPerGame: number;
  /** League shooting rate (fraction 0–1), or null when zero aggregate shots. */
  shootingRate: number | null;
  /** Aggregate league goals (for the 20-shot shooting prior). */
  leagueGoals: number;
  /** Aggregate league shots. */
  leagueShots: number;
  /** Total valid player-game appearances across the league. */
  leagueAppearances: number;
}

/* ── eligibility ──────────────────────────────────────────────────────── */

/** Minimum distinct substitute games to qualify. */
export const SUBSTITUTE_MIN_GAMES = 2;

/** Prior strength (games) for per-game rate shrinkage. */
export const SUBSTITUTE_RATE_PRIOR = 6;
/** Prior strength (games) for Team Impact Share shrinkage toward 1/3. */
export const SUBSTITUTE_IMPACT_PRIOR = 6;

export interface SubstituteEligibility {
  playerId: string;
  /** Distinct substitute games (complete appearances). */
  subGames: number;
  /** Distinct series spanned. */
  series: number;
  /** True when the player meets the ≥ 2 substitute-game requirement. */
  meetsGameRequirement: boolean;
  /** True when all required statistics are available. */
  metricsAvailable: boolean;
  /** True when Team Impact Share is available (scoped, non-null). */
  impactAvailable: boolean;
  /** True when adjusted shooting is available. */
  shootingAvailable: boolean;
  /** Final statistical eligibility for the Substitute race. */
  eligible: boolean;
  /** Reasons for ineligibility (empty when eligible). */
  reasons: string[];
}

/* ── candidate diagnostics (non-qualified) ────────────────────────────── */

export interface SubstituteCandidateDiagnostic {
  playerId: string;
  eligibility: SubstituteEligibility;
  /** Raw substitute-only totals (when collectable). */
  rawTotals: {
    goals: number;
    assists: number;
    saves: number;
    score: number;
    shots: number;
    subGames: number;
    series: number;
  } | null;
  /** Scoped Team Impact Share fraction, or null. */
  teamImpactShare: number | null;
  /** Exclusion reasons from raw collection. */
  exclusionReasons: string[];
}

/* ── playoff qualification ─────────────────────────────────────────────── */

export interface SubstituteQualificationInfo {
  playerId: string;
  /** Resolved season-team id for playoff qualification (historical). */
  seasonTeamId: string | null;
  /** Playoff outlook for that team. */
  outlook: PlayoffOutlook;
  /** True when qualified or in contention (provisional projection eligible). */
  projectionEligible: boolean;
  /** True when confirmed qualified (clinched) — final eligibility. */
  finalEligible: boolean;
  /** Reason when qualification cannot be established. */
  reason: string | null;
}

/* ── result types ─────────────────────────────────────────────────────── */

export interface SubstituteEvaluationSuccess {
  kind: "ok";
  /** Full statistical ranking (all qualified candidates, no display limit). */
  ranking: SubstituteCandidateResult[];
  /** Same as ranking (alias for compatibility). */
  candidates: SubstituteCandidateResult[];
  /** Qualified population size. */
  populationSize: number;
  /** Per-player diagnostics (qualified and non-qualified). */
  diagnostics: SubstituteCandidateDiagnostic[];
  /** Playoff qualification per evaluated player. */
  qualifications: SubstituteQualificationInfo[];
  /** Ranking filtered to projection-eligible (qualified + contention) players. */
  projectionEligibleRanking: SubstituteCandidateResult[];
  /** Ranking filtered to final-eligible (qualified + clinched) players. */
  winnerEligibleRanking: SubstituteCandidateResult[];
  /** League priors used. */
  leaguePriors: SubstituteLeaguePriors;
  /** Detected input conflicts (consumed fields). */
  conflicts: InputConflict[];
  /** Race sufficiency: ≥ 2 qualified candidates. */
  raceSufficient: boolean;
  /** Limitations / notes. */
  limitations: string[];
}

export interface SubstituteEvaluationInsufficient {
  kind: "insufficient";
  /** Fewer than 2 qualified candidates. */
  populationSize: number;
  /** Per-player diagnostics preserving individual eligibility. */
  diagnostics: SubstituteCandidateDiagnostic[];
  /** Playoff qualification per evaluated player. */
  qualifications: SubstituteQualificationInfo[];
  /** League priors used. */
  leaguePriors: SubstituteLeaguePriors;
  /** Detected input conflicts. */
  conflicts: InputConflict[];
  /** Limitations / notes. */
  limitations: string[];
}

export interface SubstituteEvaluationUnavailable {
  kind: "unavailable";
  reason: string;
  /** Detected input conflicts (when applicable). */
  conflicts: InputConflict[];
  /** League priors (when computed). */
  leaguePriors: SubstituteLeaguePriors | null;
}

export type SubstituteEvaluationResult =
  | SubstituteEvaluationSuccess
  | SubstituteEvaluationInsufficient
  | SubstituteEvaluationUnavailable;

/* ── field selection ─────────────────────────────────────────────────── */

/** Substitute consumes all five base counting stats plus team affiliation.
 *  Demolitions are NOT consumed by the revised Substitute formula. */
export const SUBSTITUTE_INPUT_FIELDS: AwardInputField[] = [
  "goals",
  "assists",
  "saves",
  "score",
  "shots",
  "season_team_id",
];
