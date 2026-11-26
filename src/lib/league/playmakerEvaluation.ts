/**
 * QA Playmaker evaluation entry point (consolidated JWRLCS awards revision
 * plan).
 *
 * QA-only: NOT connected to any live award scorer, player rating, Stats
 * leaderboard, winner selection, or finalization. This is a bounded, reusable
 * primitive. Existing live scorers are unchanged.
 *
 * Snapshot-to-ranking path:
 *   1. Validate applicable input for conflicting duplicate records (shared
 *      guard, Playmaker field set: assists, season_team_id,
 *      demolitions_inflicted, demolitions_inflicted_source).
 *   2. Collect canonical participation records (awardEligibility).
 *   3. Collect team-game denominators.
 *   4. Compute the verified league demolition baseline from ALL applicable
 *      verified observations (before candidate filtering).
 *   5. For each player: assemble season metrics (assists/game, team goals
 *      assisted share, adjusted demolitions/game) + per-series assists/game.
 *   6. Apply revised statistical eligibility (12 games, 4 series, 60%).
 *   7. Build one complete qualified Playmaker population.
 *   8. Pass to computePlaymakerScores (normalization + consistency + ranking).
 *   9. Require >=3 qualified candidates for competitive scoring.
 *
 * Playmaker requires its own weighted metrics and consistency inputs. It does
 * NOT require goals, saves, score, shots, adjusted shooting, team impact
 * share, or team-win percentage.
 *
 * Metric definitions:
 *  - Assists/Game = aggregate player assists / actual appearances.
 *  - Team Goals Assisted Share = aggregate player assists / aggregate official
 *    own-team goals during the player's appearances. Uses the player's own
 *    team's authoritative final game score. Distinct from teammate assists,
 *    summed player goals, and goals-plus-assists share.
 *  - Adjusted Demolitions/Game from the verified-data helper (six-game prior).
 *
 * Genuine zeros are valid; zero aggregate official-team-goal denominators
 * remain unavailable. Missing data is never coerced to zero and weights are
 * never redistributed.
 */

import type {
  PublicSnapshot,
  SnapshotIndexes,
  PubGame,
  PubStat,
} from "@/lib/supabase/publicSnapshotTypes";
import {
  collectParticipation,
  collectTeamGameDenominators,
  resolveParticipationDenominator,
  assessAwardEligibility,
  isRacePopulationSufficient,
  STANDARD_AWARD_REQUIRED_METRICS,
  type PlayerParticipation,
  type AwardEligibility,
  type RequiredMetricAvailability,
  type StandardRequirementsConfig,
  type AssessmentMode,
} from "./awardEligibility";
import {
  computeDemolitionBaseline,
  computeAdjustedDemolitions,
  type DemolitionBaseline,
} from "./adjustedDemolitions";
import {
  computePlaymakerScores,
  type PlaymakerCandidate,
  type PlaymakerCandidateResult,
} from "./playmakerScoringCore";
import type { SeriesInput } from "./seriesConsistency";
import { isCompletedGame } from "./publicStatsHelpers";
import { isRegularSeasonMatch } from "./awardRaceHelpers";
import {
  detectInputConflicts,
  PLAYMAKER_INPUT_FIELDS,
  type InputConflict,
} from "./awardInputConflicts";
import {
  finalizePlaymakerEligibility,
  type PlaymakerFinalEligibility,
} from "./playmakerEligibility";

/* ── types ───────────────────────────────────────────────────────────────── */

export interface PlaymakerCandidateEntry {
  playerId: string;
  /** Standard participation + required-metric eligibility. */
  eligibility: AwardEligibility;
  /** Final Playmaker eligibility (standard + ratio-metric assessment). */
  finalEligibility: PlaymakerFinalEligibility;
  /** Season-level raw metrics. */
  raw: {
    appearances: number;
    seriesCount: number;
    assistsPerGame: number;
    teamGoalsAssisted: number | null;
    adjustedDemolitionsPerGame: number | null;
  };
}

export interface PlaymakerEvaluationResult {
  candidates: PlaymakerCandidateEntry[];
  /** Full qualified statistical ranking before any display limit. */
  ranking: PlaymakerCandidateResult[];
  qualifiedCount: number;
  raceSufficient: boolean;
  limitations: string[];
  inputConflicts: InputConflict[];
  inputValid: boolean;
}

/* ── config ──────────────────────────────────────────────────────────────── */

export const DEFAULT_PLAYMAKER_CONFIG: StandardRequirementsConfig = {
  minGames: 12,
  scheduledSeries: 5,
  minTeamGameFraction: 0.6,
};

export const DEFAULT_PLAYMAKER_MODE: AssessmentMode = "provisional";

/* ── applicable game helpers ─────────────────────────────────────────────── */

function isPublishedGame(g: PubGame): boolean {
  return (g.publication_state ?? "").toLowerCase() === "published";
}

interface ApplicableGame {
  game: PubGame;
  /** Deduplicated stat rows keyed by player_id (first occurrence kept). */
  rowsByPlayer: Map<string, PubStat>;
  /** Stat rows grouped by season_team_id. */
  rowsByTeam: Map<string, PubStat[]>;
}

/**
 * Collect applicable published, completed regular-season games with their
 * deduplicated stat rows. Each game's rows are grouped by player and by team.
 */
function collectApplicableGames(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): Map<string, ApplicableGame> {
  const matchesById = indexes.matchesById;
  const statsByGame = indexes.statisticsByGameId;
  const out = new Map<string, ApplicableGame>();

  for (const g of snap.games) {
    if (!isCompletedGame(g)) continue;
    const m = matchesById.get(g.match_id);
    if (!m || !isRegularSeasonMatch(m)) continue;
    if (!isPublishedGame(g)) continue;
    if ((m.publication_state ?? "").toLowerCase() !== "published") continue;

    const rows = statsByGame.get(g.id) ?? [];
    const rowsByPlayer = new Map<string, PubStat>();
    const rowsByTeam = new Map<string, PubStat[]>();
    for (const r of rows) {
      if (r.season_team_id == null) continue;
      if (!rowsByPlayer.has(r.player_id)) rowsByPlayer.set(r.player_id, r);
      const byT = rowsByTeam.get(r.season_team_id) ?? [];
      byT.push(r);
      rowsByTeam.set(r.season_team_id, byT);
    }
    out.set(g.id, { game: g, rowsByPlayer, rowsByTeam });
  }
  return out;
}

/* ── official score mapping ───────────────────────────────────────────────── */

/** Official score for a team in a game (authoritative final game score). */
function teamScore(game: PubGame, teamId: string): number | null {
  if (game.blue_season_team_id === teamId) return game.blue_score;
  if (game.orange_season_team_id === teamId) return game.orange_score;
  return null;
}

/**
 * A numeric stat field is "known" when it is a finite number. Missing/null is
 * not equivalent to zero.
 */
function knownNum(v: number | null | undefined): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

/* ── season metric assembly ───────────────────────────────────────────────── */

interface SeasonMetrics {
  assistsPerGame: number;
  teamGoalsAssisted: number | null;
  adjustedDemolitionsPerGame: number | null;
}

function assembleSeasonMetrics(
  playerId: string,
  participation: PlayerParticipation,
  applicableGames: Map<string, ApplicableGame>,
  demoBaseline: DemolitionBaseline,
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): SeasonMetrics {
  const apps = participation.appearances;
  const appearances = apps.length;

  let totalAssists = 0;
  let totalOfficialTeamGoals: number | null = 0;
  let officialGoalsComplete = true;

  for (const a of apps) {
    const ag = applicableGames.get(a.gameId);
    if (!ag) continue;
    const game = ag.game;
    const teamId = a.seasonTeamId;

    // Player assists (numerator).
    totalAssists += a.row.assists;

    // Official own-team goals (denominator): authoritative final game score.
    const ownScore = teamScore(game, teamId);
    if (knownNum(ownScore)) {
      totalOfficialTeamGoals += ownScore;
    } else {
      officialGoalsComplete = false;
    }
  }

  const assistsPerGame = appearances > 0 ? totalAssists / appearances : 0;

  const teamGoalsAssisted =
    officialGoalsComplete &&
    totalOfficialTeamGoals !== null &&
    totalOfficialTeamGoals > 0
      ? totalAssists / totalOfficialTeamGoals
      : officialGoalsComplete && totalOfficialTeamGoals === 0
        ? null // zero aggregate denominator → unavailable
        : null; // incomplete official score data → unavailable

  // Adjusted demolitions from the verified-data helper (one league baseline).
  let adjustedDemolitionsPerGame: number | null = null;
  if (demoBaseline.leagueDemosPerGame !== null) {
    const adj = computeAdjustedDemolitions(
      snap,
      indexes,
      playerId,
      demoBaseline,
    );
    if (adj.kind === "ok") adjustedDemolitionsPerGame = adj.adjustedRate;
  }

  return {
    assistsPerGame,
    teamGoalsAssisted,
    adjustedDemolitionsPerGame,
  };
}

/* ── per-series metric assembly ───────────────────────────────────────────── */

interface SeriesAccum {
  matchId: string;
  appearances: number;
  assists: number;
}

function assembleSeriesInputs(
  participation: PlayerParticipation,
): SeriesInput[] {
  const byMatch = new Map<string, SeriesAccum>();
  for (const a of participation.appearances) {
    let acc = byMatch.get(a.matchId);
    if (!acc) {
      acc = { matchId: a.matchId, appearances: 0, assists: 0 };
      byMatch.set(a.matchId, acc);
    }
    acc.appearances++;
    acc.assists += a.row.assists;
  }

  const series: SeriesInput[] = [];
  for (const acc of byMatch.values()) {
    const apps = acc.appearances;
    if (apps === 0) continue;
    const assistsPerGame = acc.assists / apps;
    series.push({
      seriesId: acc.matchId,
      metrics: [
        { key: "assistsPerGame", value: assistsPerGame, appearances: apps },
      ],
    });
  }
  return series;
}

/* ── main entry point ─────────────────────────────────────────────────────── */

export function evaluatePlaymaker(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
  config: StandardRequirementsConfig = DEFAULT_PLAYMAKER_CONFIG,
  mode: AssessmentMode = DEFAULT_PLAYMAKER_MODE,
): PlaymakerEvaluationResult {
  const limitations: string[] = [];

  // 1. Validate input for conflicting duplicates (Playmaker field set).
  const inputConflicts = detectInputConflicts(
    snap,
    indexes,
    PLAYMAKER_INPUT_FIELDS,
  );
  if (inputConflicts.length > 0) {
    limitations.push(
      `${inputConflicts.length} conflicting duplicate record(s) detected; Playmaker evaluation unavailable`,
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

  // 4. Verified league demolition baseline (before candidate filtering).
  const demoBaseline = computeDemolitionBaseline(snap, indexes);
  if (demoBaseline.leagueDemosPerGame === null) {
    limitations.push("verified league demolition baseline unavailable");
  }

  // Applicable games map for official-score lookups.
  const applicableGames = collectApplicableGames(snap, indexes);

  // 5. Assemble metrics + eligibility for each player.
  const entries: PlaymakerCandidateEntry[] = [];

  for (const [playerId, p] of participation) {
    const denominator = resolveParticipationDenominator(p, teamDenominators);
    const seasonMetrics = assembleSeasonMetrics(
      playerId,
      p,
      applicableGames,
      demoBaseline,
      snap,
      indexes,
    );

    const metricAvail: RequiredMetricAvailability = {
      teamImpactShare: null,
      teamGoalShare: null,
      adjustedShootingAvailable: false,
      demolitionBaselineAvailable: demoBaseline.leagueDemosPerGame !== null,
      hasIndividualDemolitionSample: false,
    };

    const eligibility = assessAwardEligibility(
      playerId,
      "playmaker",
      p,
      denominator,
      STANDARD_AWARD_REQUIRED_METRICS.playmaker,
      metricAvail,
      config,
      mode,
    );

    // Final Playmaker eligibility: layer ratio-metric availability on top of
    // the standard assessment. A player who passes participation but has an
    // unavailable ratio metric (teamGoalsAssisted or adjustedDemolitionsPerGame)
    // receives a final state of "unavailable".
    const finalEligibility = finalizePlaymakerEligibility(eligibility, {
      teamGoalsAssisted: seasonMetrics.teamGoalsAssisted,
      adjustedDemolitionsPerGame: seasonMetrics.adjustedDemolitionsPerGame,
    });

    entries.push({
      playerId,
      eligibility,
      finalEligibility,
      raw: {
        appearances: p.gameCount,
        seriesCount: p.seriesCount,
        assistsPerGame: seasonMetrics.assistsPerGame,
        teamGoalsAssisted: seasonMetrics.teamGoalsAssisted,
        adjustedDemolitionsPerGame: seasonMetrics.adjustedDemolitionsPerGame,
      },
    });
  }

  // 6. Build qualified population using the final Playmaker eligibility.
  const qualifiedEntries = entries.filter((e) => {
    if (e.finalEligibility.state !== "eligible") {
      if (e.eligibility.state === "eligible") {
        limitations.push(
          `required Playmaker metric unavailable for ${e.playerId}: ${e.finalEligibility.reason}`,
        );
      }
      return false;
    }
    return true;
  });

  // 7. Assemble PlaymakerCandidate objects for qualified players.
  const candidates: PlaymakerCandidate[] = [];
  for (const e of qualifiedEntries) {
    const r = e.raw;
    // Explicit type narrowing — all required metrics are non-null here.
    if (
      r.teamGoalsAssisted === null ||
      r.adjustedDemolitionsPerGame === null
    ) {
      continue;
    }
    const p = participation.get(e.playerId);
    if (!p) continue;
    const series = assembleSeriesInputs(p);
    if (series.length === 0) {
      limitations.push(`series inputs unavailable for ${e.playerId}`);
      continue;
    }
    candidates.push({
      playerId: e.playerId,
      assistsPerGame: r.assistsPerGame,
      teamGoalsAssisted: r.teamGoalsAssisted,
      adjustedDemolitionsPerGame: r.adjustedDemolitionsPerGame,
      series,
    });
  }

  // 8. Score.
  const raceSufficient = isRacePopulationSufficient(candidates.length);
  let ranking: PlaymakerCandidateResult[] = [];

  if (candidates.length >= 3) {
    const result = computePlaymakerScores(candidates);
    if (result.kind === "ok") {
      ranking = result.ranking;
    } else {
      limitations.push(`scoring unavailable: ${result.reason}`);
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
