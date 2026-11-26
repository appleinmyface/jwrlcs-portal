/**
 * League priors and substitute-only raw collection for the Substitute QA
 * adapter. QA-only: not connected to live scorers.
 */

import type {
  PublicSnapshot,
  SnapshotIndexes,
  PubStat,
} from "@/lib/supabase/publicSnapshotTypes";
import { collectEligibleGames } from "./awardRaceHelpers";
import type { SubstituteLeaguePriors } from "./substituteEvaluationTypes";

function validStat(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v) && v >= 0;
}

/**
 * Compute league priors from the FULL applicable regular-season population
 * (all valid official observations, not restricted to substitutes). Priors
 * are aggregate totals divided by aggregate appearances — never an average
 * of player averages.
 */
export function computeSubstituteLeaguePriors(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): SubstituteLeaguePriors {
  const eligibleGames = collectEligibleGames(snap, indexes);
  const statsByGame = indexes.statisticsByGameId;

  let goals = 0;
  let assists = 0;
  let saves = 0;
  let score = 0;
  let shots = 0;
  let appearances = 0;

  for (const [, game] of eligibleGames) {
    if ((game.publication_state ?? "").toLowerCase() !== "published") continue;
    const rows = statsByGame.get(game.id) ?? [];
    const seen = new Set<string>();
    for (const r of rows) {
      if (seen.has(r.player_id)) continue;
      seen.add(r.player_id);
      if (
        validStat(r.goals) &&
        validStat(r.assists) &&
        validStat(r.saves) &&
        validStat(r.score) &&
        validStat(r.shots)
      ) {
        goals += r.goals;
        assists += r.assists;
        saves += r.saves;
        score += r.score;
        shots += r.shots;
        appearances++;
      }
    }
  }

  return {
    goalsPerGame: appearances > 0 ? goals / appearances : 0,
    assistsPerGame: appearances > 0 ? assists / appearances : 0,
    savesPerGame: appearances > 0 ? saves / appearances : 0,
    scorePerGame: appearances > 0 ? score / appearances : 0,
    shotsPerGame: appearances > 0 ? shots / appearances : 0,
    shootingRate: shots > 0 ? goals / shots : null,
    leagueGoals: goals,
    leagueShots: shots,
    leagueAppearances: appearances,
  };
}

export interface SubstituteRawAccumulator {
  playerId: string;
  /** Distinct substitute game IDs. */
  gameIds: Set<string>;
  /** Distinct series (match IDs). */
  seriesSet: Set<string>;
  goals: number;
  assists: number;
  saves: number;
  score: number;
  shots: number;
  /** Number of substitute appearances with complete required stats. */
  completeAppearances: number;
  /** Exclusion reasons for incomplete substitute appearances. */
  exclusionReasons: string[];
}

/**
 * Collect a player's substitute-only raw totals from their verified
 * substitute game IDs. Starter appearances are never included. Duplicate
 * (game, player) rows are collapsed (first occurrence kept). An appearance
 * with missing required statistics is excluded and reported.
 */
export function collectSubstituteRaw(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
  playerId: string,
  subGameIds: Set<string>,
): SubstituteRawAccumulator {
  const acc: SubstituteRawAccumulator = {
    playerId,
    gameIds: new Set<string>(),
    seriesSet: new Set<string>(),
    goals: 0,
    assists: 0,
    saves: 0,
    score: 0,
    shots: 0,
    completeAppearances: 0,
    exclusionReasons: [],
  };

  if (subGameIds.size === 0) return acc;

  const eligibleGames = collectEligibleGames(snap, indexes);
  const statsByGame = indexes.statisticsByGameId;

  for (const gameId of subGameIds) {
    const game = eligibleGames.get(gameId);
    if (!game) {
      acc.exclusionReasons.push(
        `game ${gameId}: not an eligible completed regular-season game`,
      );
      continue;
    }
    const rows = statsByGame.get(gameId) ?? [];
    const byPlayer = new Map<string, PubStat>();
    for (const r of rows) {
      if (r.season_team_id == null) continue;
      if (!byPlayer.has(r.player_id)) byPlayer.set(r.player_id, r);
    }
    const row = byPlayer.get(playerId);
    if (!row) {
      acc.exclusionReasons.push(`game ${gameId}: player did not participate`);
      continue;
    }
    if (
      !validStat(row.goals) ||
      !validStat(row.assists) ||
      !validStat(row.saves) ||
      !validStat(row.score) ||
      !validStat(row.shots)
    ) {
      acc.exclusionReasons.push(
        `game ${gameId}: missing or invalid required statistic`,
      );
      continue;
    }
    acc.gameIds.add(gameId);
    acc.seriesSet.add(game.match_id);
    acc.completeAppearances++;
    acc.goals += row.goals;
    acc.assists += row.assists;
    acc.saves += row.saves;
    acc.score += row.score;
    acc.shots += row.shots;
  }

  return acc;
}

/** Shrink a per-game rate toward the league prior:
 *  (observedTotal + prior × leagueRate) / (observedGames + prior). */
export function shrinkRate(
  observedTotal: number,
  observedGames: number,
  leagueRate: number,
  prior: number,
): number {
  if (observedGames + prior <= 0) return leagueRate;
  return (observedTotal + prior * leagueRate) / (observedGames + prior);
}
