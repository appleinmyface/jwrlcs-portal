/**
 * QA Iron Wall evaluation entry point (consolidated JWRLCS awards revision
 * plan).
 *
 * QA-only: NOT connected to any live award scorer, player rating, Stats
 * leaderboard, winner selection, recognition tiers, or finalization. This is
 * a bounded, reusable primitive. Existing live scorers are unchanged.
 *
 * Snapshot-to-ranking path:
 *   1. Validate applicable input for conflicting duplicate records (shared
 *      guard, Iron Wall field set: saves, shots, season_team_id,
 *      demolitions_inflicted, demolitions_inflicted_source).
 *   2. Collect canonical participation records (awardEligibility).
 *   3. Collect team-game denominators.
 *   4. Compute the verified league demolition baseline from ALL applicable
 *      verified observations (before candidate filtering).
 *   5. For each player: assemble season metrics (saves/game, saves per 100
 *      opponent shots, team save share, team goals against/game, adjusted
 *      demolitions/game) + per-series metrics.
 *   6. Apply revised statistical eligibility (12 games, 4 series, 60%).
 *   7. Build one complete qualified Iron Wall population.
 *   8. Pass to computeIronWallScores (normalization + consistency + ranking).
 *   9. Require >=3 qualified candidates for competitive scoring.
 *
 * Iron Wall requires its own weighted metrics and consistency inputs. It does
 * NOT require goals, assists, score, adjusted shooting, or team-win
 * percentage. Shots ARE required where consumed as opponent exposure.
 *
 * Metric definitions:
 *  - Saves/Game = aggregate player saves / actual appearances.
 *  - Saves per 100 Opponent Shots = 100 × aggregate player saves / aggregate
 *    opponent shots (from the three actual opposing participants) during the
 *    player's appearances. A team-opportunity rate, not an individual GK save %.
 *  - Team Save Share = aggregate player saves / aggregate saves by the three
 *    actual participating teammates (including the player) during appearances.
 *  - Team Goals Against/Game = aggregate official opponent goals / actual
 *    appearances.
 *  - Adjusted Demolitions/Game from the verified-data helper (six-game prior).
 *
 * Denominators require complete three-player lineups. Genuine zeros are valid;
 * zero aggregate ratio denominators remain unavailable. Missing data is never
 * coerced to zero and weights are never redistributed.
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
  computeIronWallScores,
  type IronWallCandidate,
  type IronWallCandidateResult,
} from "./ironWallScoringCore";
import type { SeriesInput } from "./seriesConsistency";
import { isCompletedGame } from "./publicStatsHelpers";
import { isRegularSeasonMatch } from "./awardRaceHelpers";
import {
  detectInputConflicts,
  IRON_WALL_INPUT_FIELDS,
  type InputConflict,
} from "./awardInputConflicts";
import {
  finalizeIronWallEligibility,
  type IronWallFinalEligibility,
} from "./ironWallEligibility";

/* ── types ───────────────────────────────────────────────────────────────── */

export interface IronWallCandidateEntry {
  playerId: string;
  /** Standard participation + required-metric eligibility. */
  eligibility: AwardEligibility;
  /** Final Iron Wall eligibility (standard + ratio-metric assessment). */
  finalEligibility: IronWallFinalEligibility;
  /** Season-level raw metrics. */
  raw: {
    appearances: number;
    seriesCount: number;
    savesPerGame: number;
    savesPer100OpponentShots: number | null;
    teamSaveShare: number | null;
    teamGoalsAgainstPerGame: number | null;
    adjustedDemolitionsPerGame: number | null;
  };
}

export interface IronWallEvaluationResult {
  candidates: IronWallCandidateEntry[];
  /** Full qualified statistical ranking before any display limit. */
  ranking: IronWallCandidateResult[];
  qualifiedCount: number;
  raceSufficient: boolean;
  limitations: string[];
  inputConflicts: InputConflict[];
  inputValid: boolean;
}

/* ── config ──────────────────────────────────────────────────────────────── */

export const DEFAULT_IRON_WALL_CONFIG: StandardRequirementsConfig = {
  minGames: 12,
  scheduledSeries: 5,
  minTeamGameFraction: 0.6,
};

export const DEFAULT_IRON_WALL_MODE: AssessmentMode = "provisional";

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

/* ── opponent / teammate completeness ─────────────────────────────────────── */

/**
 * The three distinct participating players on a team in a game. Returns null
 * when the lineup is not exactly three distinct participants (incomplete data).
 */
function threeParticipants(
  rowsByTeam: Map<string, PubStat[]>,
  teamId: string,
): PubStat[] | null {
  const rows = rowsByTeam.get(teamId);
  if (!rows) return null;
  const byPlayer = new Map<string, PubStat>();
  for (const r of rows) {
    if (!byPlayer.has(r.player_id)) byPlayer.set(r.player_id, r);
  }
  if (byPlayer.size !== 3) return null;
  return [...byPlayer.values()];
}

/** Opponent team id for a game given one team's id. */
function opponentTeamId(game: PubGame, teamId: string): string | null {
  if (game.blue_season_team_id === teamId) return game.orange_season_team_id;
  if (game.orange_season_team_id === teamId) return game.blue_season_team_id;
  return null;
}

/** Official score for a team in a game. */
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
  savesPerGame: number;
  savesPer100OpponentShots: number | null;
  teamSaveShare: number | null;
  teamGoalsAgainstPerGame: number | null;
  adjustedDemolitionsPerGame: number | null;
}

function assembleSeasonMetrics(
  playerId: string,
  participation: PlayerParticipation,
  applicableGames: Map<string, ApplicableGame>,
  gamesById: Map<string, PubGame>,
  demoBaseline: DemolitionBaseline,
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): SeasonMetrics {
  const apps = participation.appearances;
  const appearances = apps.length;

  let totalSaves = 0;
  let totalOpponentShots: number | null = 0;
  let totalTeamSaves: number | null = 0;
  let totalGoalsAgainst: number | null = 0;
  let opponentShotsComplete = true;
  let teamSavesComplete = true;
  let goalsAgainstComplete = true;

  for (const a of apps) {
    const ag = applicableGames.get(a.gameId);
    if (!ag) continue;
    const game = ag.game;
    const teamId = a.seasonTeamId;

    // Player saves (numerator).
    totalSaves += a.row.saves;

    // Opponent shots: require exactly three distinct opposing participants
    // with known shot values.
    const oppId = opponentTeamId(game, teamId);
    if (oppId) {
      const oppRows = threeParticipants(ag.rowsByTeam, oppId);
      if (oppRows) {
        let oppShots = 0;
        let allKnown = true;
        for (const r of oppRows) {
          if (knownNum(r.shots)) {
            oppShots += r.shots;
          } else {
            allKnown = false;
            break;
          }
        }
        if (allKnown) {
          totalOpponentShots += oppShots;
        } else {
          opponentShotsComplete = false;
        }
      } else {
        opponentShotsComplete = false;
      }
    } else {
      opponentShotsComplete = false;
    }

    // Team saves: require exactly three distinct participating teammates
    // (including the player) with known save values.
    const teamRows = threeParticipants(ag.rowsByTeam, teamId);
    if (teamRows) {
      let teamSaves = 0;
      let allKnown = true;
      for (const r of teamRows) {
        if (knownNum(r.saves)) {
          teamSaves += r.saves;
        } else {
          allKnown = false;
          break;
        }
      }
      if (allKnown) {
        totalTeamSaves += teamSaves;
      } else {
        teamSavesComplete = false;
      }
    } else {
      teamSavesComplete = false;
    }

    // Team goals against: official opponent score.
    const oppScore = oppId ? teamScore(game, oppId) : null;
    if (knownNum(oppScore)) {
      totalGoalsAgainst += oppScore;
    } else {
      goalsAgainstComplete = false;
    }
  }

  const savesPerGame = appearances > 0 ? totalSaves / appearances : 0;

  const savesPer100OpponentShots =
    opponentShotsComplete &&
    totalOpponentShots !== null &&
    totalOpponentShots > 0
      ? (100 * totalSaves) / totalOpponentShots
      : opponentShotsComplete && totalOpponentShots === 0
        ? null // zero aggregate denominator → unavailable
        : null; // incomplete opponent data → unavailable

  const teamSaveShare =
    teamSavesComplete && totalTeamSaves !== null && totalTeamSaves > 0
      ? totalSaves / totalTeamSaves
      : teamSavesComplete && totalTeamSaves === 0
        ? null
        : null;

  const teamGoalsAgainstPerGame =
    goalsAgainstComplete && totalGoalsAgainst !== null
      ? totalGoalsAgainst / appearances
      : null;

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
    savesPerGame,
    savesPer100OpponentShots,
    teamSaveShare,
    teamGoalsAgainstPerGame,
    adjustedDemolitionsPerGame,
  };
}

/* ── per-series metric assembly ───────────────────────────────────────────── */

interface SeriesAccum {
  matchId: string;
  appearances: number;
  saves: number;
  // opponent shots across this series's appearances
  opponentShots: number;
  opponentShotsComplete: boolean;
}

function assembleSeriesInputs(
  participation: PlayerParticipation,
  applicableGames: Map<string, ApplicableGame>,
): SeriesInput[] {
  const byMatch = new Map<string, SeriesAccum>();
  for (const a of participation.appearances) {
    let acc = byMatch.get(a.matchId);
    if (!acc) {
      acc = {
        matchId: a.matchId,
        appearances: 0,
        saves: 0,
        opponentShots: 0,
        opponentShotsComplete: true,
      };
      byMatch.set(a.matchId, acc);
    }
    acc.appearances++;
    acc.saves += a.row.saves;

    const ag = applicableGames.get(a.gameId);
    if (!ag) {
      acc.opponentShotsComplete = false;
      continue;
    }
    const oppId = opponentTeamId(ag.game, a.seasonTeamId);
    if (!oppId) {
      acc.opponentShotsComplete = false;
      continue;
    }
    const oppRows = threeParticipants(ag.rowsByTeam, oppId);
    if (!oppRows) {
      acc.opponentShotsComplete = false;
      continue;
    }
    let oppShots = 0;
    let allKnown = true;
    for (const r of oppRows) {
      if (knownNum(r.shots)) {
        oppShots += r.shots;
      } else {
        allKnown = false;
        break;
      }
    }
    if (allKnown) {
      acc.opponentShots += oppShots;
    } else {
      acc.opponentShotsComplete = false;
    }
  }

  const series: SeriesInput[] = [];
  for (const acc of byMatch.values()) {
    const apps = acc.appearances;
    if (apps === 0) continue;
    const savesPerGame = acc.saves / apps;
    const savesPer100 =
      acc.opponentShotsComplete && acc.opponentShots > 0
        ? (100 * acc.saves) / acc.opponentShots
        : null;
    series.push({
      seriesId: acc.matchId,
      metrics: [
        { key: "savesPerGame", value: savesPerGame, appearances: apps },
        {
          key: "savesPer100OpponentShots",
          value: savesPer100,
          appearances: apps,
        },
      ],
    });
  }
  return series;
}

/* ── main entry point ─────────────────────────────────────────────────────── */

export function evaluateIronWall(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
  config: StandardRequirementsConfig = DEFAULT_IRON_WALL_CONFIG,
  mode: AssessmentMode = DEFAULT_IRON_WALL_MODE,
): IronWallEvaluationResult {
  const limitations: string[] = [];

  // 1. Validate input for conflicting duplicates (Iron Wall field set).
  const inputConflicts = detectInputConflicts(
    snap,
    indexes,
    IRON_WALL_INPUT_FIELDS,
  );
  if (inputConflicts.length > 0) {
    limitations.push(
      `${inputConflicts.length} conflicting duplicate record(s) detected; Iron Wall evaluation unavailable`,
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

  // Applicable games map for opponent/teammate lookups.
  const applicableGames = collectApplicableGames(snap, indexes);
  const gamesById = new Map<string, PubGame>();
  for (const g of snap.games) gamesById.set(g.id, g);

  // 5. Assemble metrics + eligibility for each player.
  const entries: IronWallCandidateEntry[] = [];

  for (const [playerId, p] of participation) {
    const denominator = resolveParticipationDenominator(p, teamDenominators);
    const seasonMetrics = assembleSeasonMetrics(
      playerId,
      p,
      applicableGames,
      gamesById,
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
      "ironWall",
      p,
      denominator,
      STANDARD_AWARD_REQUIRED_METRICS.ironWall,
      metricAvail,
      config,
      mode,
    );

    // Final Iron Wall eligibility: layer ratio-metric availability on top of
    // the standard assessment. A player who passes participation but has an
    // unavailable ratio metric (savesPer100OpponentShots, teamSaveShare, or
    // teamGoalsAgainstPerGame) receives a final state of "unavailable".
    const finalEligibility = finalizeIronWallEligibility(eligibility, {
      savesPer100OpponentShots: seasonMetrics.savesPer100OpponentShots,
      teamSaveShare: seasonMetrics.teamSaveShare,
      teamGoalsAgainstPerGame: seasonMetrics.teamGoalsAgainstPerGame,
      adjustedDemolitionsPerGame: seasonMetrics.adjustedDemolitionsPerGame,
    });

    entries.push({
      playerId,
      eligibility,
      finalEligibility,
      raw: {
        appearances: p.gameCount,
        seriesCount: p.seriesCount,
        ...seasonMetrics,
      },
    });
  }

  // 6. Build qualified population using the final Iron Wall eligibility.
  //    The standard gate only checks demolition baseline; the final assessment
  //    layers ratio-metric availability (savesPer100OpponentShots,
  //    teamSaveShare, teamGoalsAgainstPerGame) plus adjusted demolitions.
  //    Only players with finalEligibility.state "eligible" enter the qualified
  //    population.
  const qualifiedEntries = entries.filter((e) => {
    if (e.finalEligibility.state !== "eligible") {
      if (e.eligibility.state === "eligible") {
        limitations.push(
          `required Iron Wall metric unavailable for ${e.playerId}: ${e.finalEligibility.reason}`,
        );
      }
      return false;
    }
    return true;
  });

  // 7. Assemble IronWallCandidate objects for qualified players.
  const candidates: IronWallCandidate[] = [];
  for (const e of qualifiedEntries) {
    const r = e.raw;
    // Explicit type narrowing — all required metrics are non-null here.
    if (
      r.savesPer100OpponentShots === null ||
      r.teamSaveShare === null ||
      r.teamGoalsAgainstPerGame === null ||
      r.adjustedDemolitionsPerGame === null
    ) {
      continue;
    }
    const p = participation.get(e.playerId);
    if (!p) continue;
    const series = assembleSeriesInputs(p, applicableGames);
    if (series.length === 0) {
      limitations.push(`series inputs unavailable for ${e.playerId}`);
      continue;
    }
    candidates.push({
      playerId: e.playerId,
      savesPerGame: r.savesPerGame,
      savesPer100OpponentShots: r.savesPer100OpponentShots,
      teamSaveShare: r.teamSaveShare,
      teamGoalsAgainstPerGame: r.teamGoalsAgainstPerGame,
      adjustedDemolitionsPerGame: r.adjustedDemolitionsPerGame,
      series,
    });
  }

  // 8. Score.
  const raceSufficient = isRacePopulationSufficient(candidates.length);
  let ranking: IronWallCandidateResult[] = [];

  if (candidates.length >= 3) {
    const result = computeIronWallScores(candidates);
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
