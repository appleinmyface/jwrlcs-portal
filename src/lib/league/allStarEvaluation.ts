/**
 * QA All-Star evaluation entry point (consolidated JWRLCS awards revision plan).
 *
 * QA-only: NOT connected to any live award scorer, player rating, Stats
 * leaderboard, winner selection, recognition tiers, or finalization. This is
 * a bounded, reusable primitive. Existing live scorers are unchanged.
 *
 * Snapshot-to-ranking path:
 *   1. Validate applicable input for conflicting duplicate records.
 *   2. Collect canonical participation records (awardEligibility.collectParticipation).
 *   3. Collect team-game denominators.
 *   4. Compute the league shooting baseline from ALL valid observations.
 *   5. For each player: assemble season metrics + per-series metrics.
 *   6. Apply revised statistical eligibility (12 games, 4 series, 60%).
 *   7. Build one complete qualified All-Star population.
 *   8. Pass to computeAllStarScores (normalization + consistency + ranking).
 *   9. Require >=3 qualified candidates for competitive scoring.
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
  computeAllStarScores,
  type AllStarCandidate,
  type AllStarCandidateResult,
} from "./allStarScoringCore";
import type { SeriesInput } from "./seriesConsistency";
import { isCompletedGame } from "./publicStatsHelpers";
import { isRegularSeasonMatch } from "./awardRaceHelpers";

/* ── types ───────────────────────────────────────────────────────────────── */

export interface AllStarCandidateEntry {
  playerId: string;
  eligibility: AwardEligibility;
  /** Season-level raw metrics. */
  raw: {
    appearances: number;
    seriesCount: number;
    goalsPerGame: number;
    assistsPerGame: number;
    savesPerGame: number;
    scorePerGame: number;
    shotsPerGame: number;
    adjustedShooting: number | null;
    teamImpactShare: number | null;
    teamSeriesWinPct: number;
    teamGameWinPct: number;
  };
}

export interface AllStarEvaluationResult {
  candidates: AllStarCandidateEntry[];
  /** Full qualified statistical ranking before any display limit. */
  ranking: AllStarCandidateResult[];
  qualifiedCount: number;
  raceSufficient: boolean;
  limitations: string[];
  inputConflicts: {
    gameId: string;
    playerId: string;
    conflictingFields: string[];
  }[];
  inputValid: boolean;
}

/* ── config ──────────────────────────────────────────────────────────────── */

export const DEFAULT_ALL_STAR_CONFIG: StandardRequirementsConfig = {
  minGames: 12,
  scheduledSeries: 5,
  minTeamGameFraction: 0.6,
};

export const DEFAULT_ALL_STAR_MODE: AssessmentMode = "provisional";

/* ── input conflict validation (shared with MVP) ────────────────────────── */

const ALL_STAR_INPUT_FIELDS = [
  "goals",
  "assists",
  "saves",
  "score",
  "shots",
  "season_team_id",
] as const;

function detectInputConflicts(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): { gameId: string; playerId: string; conflictingFields: string[] }[] {
  const matchesById = indexes.matchesById;
  const applicableGameIds = new Set<string>();
  for (const g of snap.games) {
    if (!isCompletedGame(g)) continue;
    const m = matchesById.get(g.match_id);
    if (!m || !isRegularSeasonMatch(m)) continue;
    if ((g.publication_state ?? "").toLowerCase() !== "published") continue;
    if ((m.publication_state ?? "").toLowerCase() !== "published") continue;
    applicableGameIds.add(g.id);
  }

  const SEP = "\u0000";
  const groups = new Map<string, PubStat[]>();
  for (const s of snap.stats) {
    if (!applicableGameIds.has(s.game_id)) continue;
    const key = `${s.game_id}${SEP}${s.player_id}`;
    const list = groups.get(key) ?? [];
    list.push(s);
    groups.set(key, list);
  }

  const conflicts: {
    gameId: string;
    playerId: string;
    conflictingFields: string[];
  }[] = [];
  for (const [key, rows] of groups) {
    if (rows.length < 2) continue;
    const [gameId, playerId] = key.split(SEP);
    const conflictingFields: string[] = [];
    for (const field of ALL_STAR_INPUT_FIELDS) {
      const seen = new Set<string>();
      for (const r of rows) {
        const v = (r as unknown as Record<string, unknown>)[field];
        seen.add(
          v === null
            ? "\u0001null"
            : v === undefined
              ? "\u0001undef"
              : String(v),
        );
      }
      if (seen.size > 1) conflictingFields.push(field);
    }
    if (conflictingFields.length > 0) {
      conflicts.push({ gameId, playerId, conflictingFields });
    }
  }
  return conflicts;
}

/* ── team success ────────────────────────────────────────────────────────── */

function computeTeamSuccess(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
  seasonTeamId: string,
): {
  gameWinPct: number;
  seriesWinPct: number;
  teamGameCount: number;
  teamSeriesCount: number;
} {
  const matchesById = indexes.matchesById;
  let gameWins = 0;
  let gameTotal = 0;
  const seenGame = new Set<string>();
  const seriesResults = new Map<string, boolean>();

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
    gameTotal++;
    const won = g.winner_season_team_id === seasonTeamId;
    if (won) gameWins++;

    // Track series-level result: a series is "won" if the team won more games
    // than the opponent in that match. We accumulate per-match game wins.
    if (!seriesResults.has(g.match_id)) seriesResults.set(g.match_id, true);
    if (!won) seriesResults.set(g.match_id, false); // any loss → not a sweep
  }

  // Proper series-win: count matches where this team won the majority of games.
  const matchGameWins = new Map<string, number>();
  const matchGameTotal = new Map<string, number>();
  seenGame.clear();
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
    matchGameTotal.set(g.match_id, (matchGameTotal.get(g.match_id) ?? 0) + 1);
    if (g.winner_season_team_id === seasonTeamId) {
      matchGameWins.set(g.match_id, (matchGameWins.get(g.match_id) ?? 0) + 1);
    }
  }

  let seriesWins = 0;
  let seriesTotal = 0;
  for (const [matchId, total] of matchGameTotal) {
    seriesTotal++;
    const wins = matchGameWins.get(matchId) ?? 0;
    if (wins > total - wins) seriesWins++;
  }

  return {
    gameWinPct: gameTotal > 0 ? gameWins / gameTotal : 0,
    seriesWinPct: seriesTotal > 0 ? seriesWins / seriesTotal : 0,
    teamGameCount: gameTotal,
    teamSeriesCount: seriesTotal,
  };
}

/* ── per-series metric assembly ───────────────────────────────────────────── */

interface SeriesAccum {
  matchId: string;
  appearances: number;
  goals: number;
  assists: number;
  saves: number;
  score: number;
  shots: number;
}

function assembleSeriesInputs(
  participation: PlayerParticipation,
  shootingBaseline: ShootingBaseline,
): SeriesInput[] | null {
  if (shootingBaseline.leagueShootingRate === null) return null;

  // Group appearances by matchId.
  const byMatch = new Map<string, SeriesAccum>();
  for (const a of participation.appearances) {
    let acc = byMatch.get(a.matchId);
    if (!acc) {
      acc = {
        matchId: a.matchId,
        appearances: 0,
        goals: 0,
        assists: 0,
        saves: 0,
        score: 0,
        shots: 0,
      };
      byMatch.set(a.matchId, acc);
    }
    acc.appearances++;
    acc.goals += a.row.goals;
    acc.assists += a.row.assists;
    acc.saves += a.row.saves;
    acc.score += a.row.score;
    acc.shots += a.row.shots;
  }

  const series: SeriesInput[] = [];
  for (const acc of byMatch.values()) {
    const apps = acc.appearances;
    if (apps === 0) continue;
    const goalsPerGame = acc.goals / apps;
    const assistsPerGame = acc.assists / apps;
    const savesPerGame = acc.saves / apps;
    const scorePerGame = acc.score / apps;
    const shotsPerGame = acc.shots / apps;
    // Series adjusted shooting: (seriesGoals + 20 × baseline) / (seriesShots + 20)
    const seriesAdjShooting =
      (acc.goals + 20 * shootingBaseline.leagueShootingRate) / (acc.shots + 20);

    series.push({
      seriesId: acc.matchId,
      metrics: [
        { key: "goalsPerGame", value: goalsPerGame, appearances: apps },
        { key: "assistsPerGame", value: assistsPerGame, appearances: apps },
        { key: "savesPerGame", value: savesPerGame, appearances: apps },
        { key: "scorePerGame", value: scorePerGame, appearances: apps },
        { key: "shotsPerGame", value: shotsPerGame, appearances: apps },
        {
          key: "adjustedShooting",
          value: seriesAdjShooting,
          appearances: apps,
        },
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
): {
  goalsPerGame: number;
  assistsPerGame: number;
  savesPerGame: number;
  scorePerGame: number;
  shotsPerGame: number;
  adjustedShooting: number | null;
  teamImpactShare: number | null;
  teamSeriesWinPct: number;
  teamGameWinPct: number;
} {
  const apps = participation.appearances;
  const appearances = apps.length;
  let totalGoals = 0;
  let totalAssists = 0;
  let totalSaves = 0;
  let totalScore = 0;
  let totalShots = 0;
  for (const a of apps) {
    totalGoals += a.row.goals;
    totalAssists += a.row.assists;
    totalSaves += a.row.saves;
    totalScore += a.row.score;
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

  const tisResult = computeTeamImpactShare(snap, indexes, playerId);
  let teamImpactShare: number | null = null;
  if (tisResult.kind === "ok" && tisResult.teamImpactShare !== null) {
    teamImpactShare = tisResult.teamImpactShare;
  }

  const teamId =
    participation.seasonTeamIds.length === 1
      ? participation.seasonTeamIds[0]
      : (participation.seasonTeamIds[0] ?? "");
  const teamSuccess = computeTeamSuccess(snap, indexes, teamId);

  return {
    goalsPerGame: appearances > 0 ? totalGoals / appearances : 0,
    assistsPerGame: appearances > 0 ? totalAssists / appearances : 0,
    savesPerGame: appearances > 0 ? totalSaves / appearances : 0,
    scorePerGame: appearances > 0 ? totalScore / appearances : 0,
    shotsPerGame: appearances > 0 ? totalShots / appearances : 0,
    adjustedShooting,
    teamImpactShare,
    teamSeriesWinPct: teamSuccess.seriesWinPct,
    teamGameWinPct: teamSuccess.gameWinPct,
  };
}

/* ── main entry point ─────────────────────────────────────────────────────── */

export function evaluateAllStar(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
  config: StandardRequirementsConfig = DEFAULT_ALL_STAR_CONFIG,
  mode: AssessmentMode = DEFAULT_ALL_STAR_MODE,
): AllStarEvaluationResult {
  const limitations: string[] = [];

  // 1. Validate input for conflicting duplicates.
  const inputConflicts = detectInputConflicts(snap, indexes);
  if (inputConflicts.length > 0) {
    limitations.push(
      `${inputConflicts.length} conflicting duplicate record(s) detected; All-Star evaluation unavailable`,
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

  // 5. Assemble metrics + eligibility for each player.
  const entries: AllStarCandidateEntry[] = [];

  for (const [playerId, p] of participation) {
    const denominator = resolveParticipationDenominator(p, teamDenominators);
    const seasonMetrics = assembleSeasonMetrics(
      playerId,
      p,
      snap,
      indexes,
      shootingBaseline,
    );

    const metricAvail = {
      teamImpactShare: seasonMetrics.teamImpactShare,
      teamGoalShare: null as number | null,
      adjustedShootingAvailable: seasonMetrics.adjustedShooting !== null,
      demolitionBaselineAvailable: true, // All-Star does not require demolitions.
      hasIndividualDemolitionSample: false,
    };

    const eligibility = assessAwardEligibility(
      playerId,
      "allStar",
      p,
      denominator,
      {
        teamImpactShare: true,
        teamGoalShare: false,
        adjustedShooting: true,
        demolitions: false,
      },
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

  // 7. Assemble AllStarCandidate objects for qualified players.
  const candidates: AllStarCandidate[] = [];
  for (const e of qualifiedEntries) {
    const p = participation.get(e.playerId)!;
    const series = assembleSeriesInputs(p, shootingBaseline);
    if (series === null || series.length === 0) {
      limitations.push(`series inputs unavailable for ${e.playerId}`);
      continue;
    }
    candidates.push({
      playerId: e.playerId,
      goalsPerGame: e.raw.goalsPerGame,
      assistsPerGame: e.raw.assistsPerGame,
      savesPerGame: e.raw.savesPerGame,
      scorePerGame: e.raw.scorePerGame,
      shotsPerGame: e.raw.shotsPerGame,
      adjustedShooting: e.raw.adjustedShooting!,
      teamImpactShare: e.raw.teamImpactShare!,
      teamSeriesWinPct: e.raw.teamSeriesWinPct,
      teamGameWinPct: e.raw.teamGameWinPct,
      series,
    });
  }

  // 8. Score.
  const raceSufficient = isRacePopulationSufficient(candidates.length);
  let ranking: AllStarCandidateResult[] = [];

  if (candidates.length >= 3) {
    const result = computeAllStarScores(candidates);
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
