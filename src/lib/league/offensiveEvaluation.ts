/**
 * QA Offensive Engine evaluation entry point (consolidated JWRLCS awards
 * revision plan).
 *
 * QA-only: NOT connected to any live award scorer, player rating, Stats
 * leaderboard, winner selection, recognition tiers, or finalization. This is
 * a bounded, reusable primitive. Existing live scorers are unchanged.
 *
 * Snapshot-to-ranking path:
 *   1. Validate applicable input for conflicting duplicate records (shared
 *      guard, Offensive Engine field set).
 *   2. Collect canonical participation records (awardEligibility).
 *   3. Collect team-game denominators.
 *   4. Compute the league shooting baseline from ALL valid observations.
 *   5. For each player: assemble season metrics (goals/game, assists/game,
 *      shots/game, adjusted shooting, share of team goals) + per-series metrics.
 *   6. Apply revised statistical eligibility (12 games, 4 series, 60%).
 *   7. Build one complete qualified Offensive Engine population.
 *   8. Pass to computeOffensiveScores (normalization + consistency + ranking).
 *   9. Require >=3 qualified candidates for competitive scoring.
 *
 * Offensive Engine requires its own weighted metrics and consistency inputs.
 * It does NOT require Team Impact Share, saves, score, demolitions, or
 * team-win percentage.
 *
 * Share of Team Goals = aggregate player goals / aggregate official team goals
 * during the player's appearances. The team is resolved per appearance from the
 * recorded season_team_id, and the official team score comes from the game's
 * authoritative final score (blue_score / orange_score). Missing official scores
 * remain unknown; a zero aggregate denominator makes the share unavailable.
 */

import type {
  PublicSnapshot,
  SnapshotIndexes,
  PubGame,
} from "@/lib/supabase/publicSnapshotTypes";
import {
  collectParticipation,
  collectTeamGameDenominators,
  resolveParticipationDenominator,
  assessAwardEligibility,
  isRacePopulationSufficient,
  STANDARD_AWARD_REQUIRED_METRICS,
  type PlayerParticipation,
  type ParticipationDenominator,
  type AwardEligibility,
  type RequiredMetricAvailability,
  type StandardRequirementsConfig,
  type AssessmentMode,
} from "./awardEligibility";
import {
  computeShootingBaseline,
  computeAdjustedShooting,
  type ShootingBaseline,
} from "./adjustedShooting";
import {
  computeOffensiveScores,
  type OffensiveCandidate,
  type OffensiveCandidateResult,
} from "./offensiveScoringCore";
import type { SeriesInput } from "./seriesConsistency";
import { isCompletedGame } from "./publicStatsHelpers";
import { isRegularSeasonMatch } from "./awardRaceHelpers";
import {
  detectInputConflicts,
  OFFENSIVE_INPUT_FIELDS,
  type InputConflict,
} from "./awardInputConflicts";

/* ── types ───────────────────────────────────────────────────────────────── */

export interface OffensiveCandidateEntry {
  playerId: string;
  eligibility: AwardEligibility;
  /** Season-level raw metrics. */
  raw: {
    appearances: number;
    seriesCount: number;
    goalsPerGame: number;
    assistsPerGame: number;
    shotsPerGame: number;
    adjustedShooting: number | null;
    /** Player goals / official team goals during appearances (0–1). */
    teamGoalShare: number | null;
  };
}

export interface OffensiveEvaluationResult {
  candidates: OffensiveCandidateEntry[];
  /** Full qualified statistical ranking before any display limit. */
  ranking: OffensiveCandidateResult[];
  qualifiedCount: number;
  raceSufficient: boolean;
  limitations: string[];
  inputConflicts: InputConflict[];
  inputValid: boolean;
}

/* ── config ──────────────────────────────────────────────────────────────── */

export const DEFAULT_OFFENSIVE_CONFIG: StandardRequirementsConfig = {
  minGames: 12,
  scheduledSeries: 5,
  minTeamGameFraction: 0.6,
};

export const DEFAULT_OFFENSIVE_MODE: AssessmentMode = "provisional";

/* ── share of team goals ─────────────────────────────────────────────────── */

/**
 * Compute Share of Team Goals for a player:
 *   aggregate player goals / aggregate official team goals during appearances.
 *
 * The team is resolved per appearance from the recorded season_team_id on the
 * stat row. The official team goals come from the game's authoritative final
 * score (blue_score / orange_score), mapped to the side the player's team
 * occupied in that game.
 *
 * Missing official scores exclude that game from the denominator. A zero
 * aggregate denominator makes the share unavailable (null).
 */
function computeTeamGoalShare(
  participation: PlayerParticipation,
  gamesById: Map<string, PubGame>,
): { share: number | null; playerGoals: number; teamGoals: number } {
  let playerGoals = 0;
  let teamGoals = 0;

  for (const a of participation.appearances) {
    const game = gamesById.get(a.gameId);
    if (!game) continue;

    const teamId = a.seasonTeamId;
    const isBlue = game.blue_season_team_id === teamId;
    const isOrange = game.orange_season_team_id === teamId;
    if (!isBlue && !isOrange) continue;

    const officialScore = isBlue ? game.blue_score : game.orange_score;
    if (officialScore == null || !Number.isFinite(officialScore)) continue;

    playerGoals += a.row.goals;
    teamGoals += officialScore;
  }

  if (teamGoals === 0) {
    return { share: null, playerGoals, teamGoals };
  }
  return { share: playerGoals / teamGoals, playerGoals, teamGoals };
}

/* ── per-series metric assembly ───────────────────────────────────────────── */

interface SeriesAccum {
  matchId: string;
  appearances: number;
  goals: number;
  assists: number;
  shots: number;
}

function assembleSeriesInputs(
  participation: PlayerParticipation,
): SeriesInput[] {
  const byMatch = new Map<string, SeriesAccum>();
  for (const a of participation.appearances) {
    let acc = byMatch.get(a.matchId);
    if (!acc) {
      acc = {
        matchId: a.matchId,
        appearances: 0,
        goals: 0,
        assists: 0,
        shots: 0,
      };
      byMatch.set(a.matchId, acc);
    }
    acc.appearances++;
    acc.goals += a.row.goals;
    acc.assists += a.row.assists;
    acc.shots += a.row.shots;
  }

  const series: SeriesInput[] = [];
  for (const acc of byMatch.values()) {
    const apps = acc.appearances;
    if (apps === 0) continue;
    series.push({
      seriesId: acc.matchId,
      metrics: [
        { key: "goalsPerGame", value: acc.goals / apps, appearances: apps },
        { key: "assistsPerGame", value: acc.assists / apps, appearances: apps },
        { key: "shotsPerGame", value: acc.shots / apps, appearances: apps },
      ],
    });
  }
  return series;
}

/* ── season metric assembly ───────────────────────────────────────────────── */

function assembleSeasonMetrics(
  playerId: string,
  participation: PlayerParticipation,
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
  shootingBaseline: ShootingBaseline,
  gamesById: Map<string, PubGame>,
): {
  goalsPerGame: number;
  assistsPerGame: number;
  shotsPerGame: number;
  adjustedShooting: number | null;
  teamGoalShare: number | null;
} {
  const apps = participation.appearances;
  const appearances = apps.length;
  let totalGoals = 0;
  let totalAssists = 0;
  let totalShots = 0;
  for (const a of apps) {
    totalGoals += a.row.goals;
    totalAssists += a.row.assists;
    totalShots += a.row.shots;
  }

  let adjustedShooting: number | null = null;
  if (shootingBaseline.leagueShootingRate !== null) {
    const adj = computeAdjustedShooting(
      snap,
      indexes,
      playerId,
      shootingBaseline,
    );
    if (adj.kind === "ok") adjustedShooting = adj.adjustedRate;
  }

  const { share: teamGoalShare } = computeTeamGoalShare(
    participation,
    gamesById,
  );

  return {
    goalsPerGame: appearances > 0 ? totalGoals / appearances : 0,
    assistsPerGame: appearances > 0 ? totalAssists / appearances : 0,
    shotsPerGame: appearances > 0 ? totalShots / appearances : 0,
    adjustedShooting,
    teamGoalShare,
  };
}

/* ── main entry point ─────────────────────────────────────────────────────── */

export function evaluateOffensive(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
  config: StandardRequirementsConfig = DEFAULT_OFFENSIVE_CONFIG,
  mode: AssessmentMode = DEFAULT_OFFENSIVE_MODE,
): OffensiveEvaluationResult {
  const limitations: string[] = [];

  // 1. Validate input for conflicting duplicates.
  const inputConflicts = detectInputConflicts(
    snap,
    indexes,
    OFFENSIVE_INPUT_FIELDS,
  );
  if (inputConflicts.length > 0) {
    limitations.push(
      `${inputConflicts.length} conflicting duplicate record(s) detected; Offensive Engine evaluation unavailable`,
    );
    return {
      candidates: [],
      ranking: [],
      qualifiedCount: 0,
      raceSufficient: false,
      limitations,
      inputConflicts,
      inputValid: false,
    };
  }

  // 2. Collect participation.
  const participation = collectParticipation(snap, indexes);

  // 3. Team denominators.
  const teamDenominators = collectTeamGameDenominators(snap, indexes);

  // 4. League shooting baseline.
  const shootingBaseline = computeShootingBaseline(snap, indexes);
  if (shootingBaseline.leagueShootingRate === null) {
    limitations.push("league shooting baseline unavailable");
  }

  // Build a games-by-id map for official score lookups.
  const gamesById = new Map<string, PubGame>();
  for (const g of snap.games) gamesById.set(g.id, g);

  // 5. Assemble metrics + eligibility for each player.
  const entries: OffensiveCandidateEntry[] = [];

  for (const [playerId, p] of participation) {
    const denominator = resolveParticipationDenominator(p, teamDenominators);
    const seasonMetrics = assembleSeasonMetrics(
      playerId,
      p,
      snap,
      indexes,
      shootingBaseline,
      gamesById,
    );

    const metricAvail: RequiredMetricAvailability = {
      teamImpactShare: null,
      teamGoalShare: seasonMetrics.teamGoalShare,
      adjustedShootingAvailable: seasonMetrics.adjustedShooting !== null,
      demolitionBaselineAvailable: true,
      hasIndividualDemolitionSample: false,
    };

    const eligibility = assessAwardEligibility(
      playerId,
      "offensiveEngine",
      p,
      denominator,
      STANDARD_AWARD_REQUIRED_METRICS.offensiveEngine,
      metricAvail,
      config,
      mode,
    );

    entries.push({
      playerId,
      eligibility,
      raw: {
        appearances: p.gameCount,
        seriesCount: p.seriesCount,
        ...seasonMetrics,
      },
    });
  }

  // 6. Build qualified population.
  const qualifiedEntries = entries.filter(
    (e) => e.eligibility.state === "eligible",
  );

  // 7. Assemble OffensiveCandidate objects for qualified players.
  const candidates: OffensiveCandidate[] = [];
  for (const e of qualifiedEntries) {
    // Explicit type narrowing: teamGoalShare and adjustedShooting must be
    // available for an eligible candidate. The eligibility gate rejects
    // candidates whose teamGoalShare is null (zero official denominator or
    // missing official scores) or whose adjusted shooting is unavailable.
    if (e.raw.teamGoalShare === null || e.raw.adjustedShooting === null) {
      // This should not happen for an eligible candidate, but guard against
      // any future regression that admits a null metric.
      limitations.push(
        `required metric unavailable for eligible candidate ${e.playerId}`,
      );
      continue;
    }
    const p = participation.get(e.playerId)!;
    const series = assembleSeriesInputs(p);
    if (series.length === 0) {
      limitations.push(`series inputs unavailable for ${e.playerId}`);
      continue;
    }
    candidates.push({
      playerId: e.playerId,
      goalsPerGame: e.raw.goalsPerGame,
      teamGoalShare: e.raw.teamGoalShare,
      assistsPerGame: e.raw.assistsPerGame,
      shotsPerGame: e.raw.shotsPerGame,
      adjustedShooting: e.raw.adjustedShooting,
      series,
    });
  }

  // 8. Score.
  const raceSufficient = isRacePopulationSufficient(candidates.length);
  let ranking: OffensiveCandidateResult[] = [];

  if (candidates.length >= 3) {
    const result = computeOffensiveScores(candidates);
    if ("kind" in result) {
      limitations.push(`scoring unavailable: ${result.reason}`);
    } else {
      ranking = result.ranking;
    }
  } else if (candidates.length > 0) {
    limitations.push(
      `insufficient qualified candidates (${candidates.length}); need >=3 for competitive scoring`,
    );
  }

  return {
    candidates: entries,
    ranking,
    qualifiedCount: candidates.length,
    raceSufficient,
    limitations,
    inputConflicts: [],
    inputValid: true,
  };
}
