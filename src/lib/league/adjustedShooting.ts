/**
 * Shared adjusted shooting percentage (section 15 of the consolidated
 * JWRLCS awards revision plan).
 *
 * QA-only: NOT connected to any live award scorer, player rating, Stats
 * leaderboard, winner selection, or finalization. This is a bounded,
 * reusable primitive. Existing live scorers (e.g. `computePlayerAwardMetrics`)
 * are unchanged; this module deliberately does not modify them or their
 * consumers.
 *
 * Contract
 * --------
 * Adjusted shooting rate =
 *   (playerGoals + 20 × leagueShootingRate) / (playerShots + 20)
 *
 * The league shooting baseline is computed from aggregate valid official
 * regular-season player goals divided by aggregate player shots within the
 * applicable season/scope. It is NOT the average of player or game shooting
 * percentages, and it is NOT restricted to displayed or award-qualified
 * candidates.
 *
 *  - 20-shot prior (empirical Bayes shrinkage toward the league rate).
 *  - Verified zero goals and zero shots receive the available league baseline
 *    (the prior dominates when the player has no observed shots).
 *  - Missing goals or shots remain unknown (the player's adjusted rate is
 *    unavailable, never coerced to zero).
 *  - A missing baseline or zero aggregate league-shot denominator makes the
 *    adjustment unavailable.
 *  - No separate minimum-shot eligibility gate is applied here.
 *  - Unusual goals/shots relationships are flagged, preserving the original
 *    values. Official statistics are never silently clamped or modified.
 *  - A flagged data-quality concern is distinguished from a calculated value;
 *    flagged inputs are NOT automatically treated as approved award inputs.
 *
 * Scope note
 * ----------
 * Records are restricted to official, published, completed regular-season
 * observations via `collectEligibleGames` (completed game + regular-season
 * phase). Publication filtering is enforced by the snapshot loader
 * (`publication_state: "published"` on games and matches). Historical
 * appearance-team attribution is preserved through the recorded
 * `season_team_id` on each stat row. Duplicate (game, player) rows are
 * collapsed (first occurrence kept), matching the existing
 * `computePlayerAwardMetrics` pattern.
 */

import type {
  PublicSnapshot,
  SnapshotIndexes,
  PubStat,
  PubGame,
} from "@/lib/supabase/publicSnapshotTypes";
import { collectEligibleGames } from "./awardRaceHelpers";

/** A valid stat value is a finite, non-negative number. */
function validStat(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v) && v >= 0;
}

/** Prior strength (shots) for the empirical-Bayes adjustment. */
export const SHOOTING_PRIOR = 20;

export interface ShootingBaseline {
  /** Aggregate league goals across all valid regular-season observations. */
  leagueGoals: number;
  /** Aggregate league shots across all valid regular-season observations. */
  leagueShots: number;
  /** leagueGoals / leagueShots as a fraction (0–1), or null when the
   *  aggregate league-shot denominator is zero. */
  leagueShootingRate: number | null;
}

export interface AdjustedShootingResult {
  kind: "ok";
  /** Player's aggregate goals across their valid appearances. */
  playerGoals: number;
  /** Player's aggregate shots across their valid appearances. */
  playerShots: number;
  /** Distinct valid appearances used for the player's totals. */
  playerAppearances: number;
  /** League baseline totals and rate. */
  baseline: ShootingBaseline;
  /** Prior strength (shots). */
  prior: number;
  /** (playerGoals + prior × leagueShootingRate) / (playerShots + prior),
   *  as a fraction (0–1). */
  adjustedRate: number;
  /** Data-quality flags (never modify the underlying values). */
  flags: string[];
}

export type AdjustedShootingOutput =
  AdjustedShootingResult | { kind: "unavailable"; reason: string };

/**
 * Compute the league shooting baseline from aggregate valid official
 * regular-season player goals and shots. Not restricted to displayed or
 * award-qualified candidates.
 */
/** A published game has publication_state "published". collectEligibleGames
 *  checks completed + regular-season but NOT publication_state (that filter
 *  is enforced by the snapshot loader in production). We re-check here so the
 *  helper is correct even when given a raw/unfiltered snapshot. */
function isPublishedGame(g: PubGame): boolean {
  return (g.publication_state ?? "").toLowerCase() === "published";
}

export function computeShootingBaseline(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): ShootingBaseline {
  const eligibleGames = collectEligibleGames(snap, indexes);
  const statsByGame = indexes.statisticsByGameId;

  let leagueGoals = 0;
  let leagueShots = 0;

  for (const [, game] of eligibleGames) {
    if (!isPublishedGame(game)) continue;
    const rows = statsByGame.get(game.id) ?? [];
    // Collapse duplicate (game, player) rows (first occurrence kept).
    const seen = new Set<string>();
    for (const r of rows) {
      if (seen.has(r.player_id)) continue;
      seen.add(r.player_id);
      if (validStat(r.goals)) leagueGoals += r.goals;
      if (validStat(r.shots)) leagueShots += r.shots;
    }
  }

  const leagueShootingRate = leagueShots > 0 ? leagueGoals / leagueShots : null;

  return { leagueGoals, leagueShots, leagueShootingRate };
}

/**
 * Compute the adjusted shooting rate for one player.
 *
 * @param snap       Normalized public snapshot for the selected season.
 * @param indexes     Prebuilt snapshot indexes.
 * @param playerId    Stable player UUID.
 * @param baseline    Optional precomputed league baseline. When omitted, the
 *                    baseline is computed from the same snapshot.
 */
export function computeAdjustedShooting(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
  playerId: string,
  baseline?: ShootingBaseline,
): AdjustedShootingOutput {
  const base = baseline ?? computeShootingBaseline(snap, indexes);
  if (base.leagueShootingRate === null) {
    return {
      kind: "unavailable",
      reason: "league shooting baseline unavailable (zero aggregate shots)",
    };
  }

  const eligibleGames = collectEligibleGames(snap, indexes);
  const statsByGame = indexes.statisticsByGameId;

  let playerGoals = 0;
  let playerShots = 0;
  let appearances = 0;
  const flags: string[] = [];

  for (const [, game] of eligibleGames) {
    if (!isPublishedGame(game)) continue;
    const rows = statsByGame.get(game.id) ?? [];
    // Collapse duplicate (game, player) rows (first occurrence kept).
    const byPlayer = new Map<string, PubStat>();
    for (const r of rows) {
      if (r.season_team_id == null) continue;
      if (!byPlayer.has(r.player_id)) byPlayer.set(r.player_id, r);
    }
    const row = byPlayer.get(playerId);
    if (!row) continue; // player did not participate — not an appearance

    const g = row.goals;
    const s = row.shots;
    const gValid = validStat(g);
    const sValid = validStat(s);

    if (!gValid || !sValid) {
      // Missing goals or shots remain unknown — this appearance cannot
      // contribute to the player's adjusted rate.
      flags.push(
        `game ${game.id}: missing ${!gValid ? "goals" : ""}${!gValid && !sValid ? "/" : ""}${!sValid ? "shots" : ""}`,
      );
      continue;
    }

    appearances++;
    playerGoals += g;
    playerShots += s;

    // Flag unusual goals/shots relationships without modifying the values.
    if (g > s && s > 0) {
      flags.push(`game ${game.id}: goals (${g}) exceed shots (${s})`);
    }
  }

  // Verified zero goals and zero shots receive the league baseline (the prior
  // dominates). The adjusted rate is well-defined as long as the baseline
  // exists, which it does here.
  const adjustedRate =
    (playerGoals + SHOOTING_PRIOR * base.leagueShootingRate) /
    (playerShots + SHOOTING_PRIOR);

  return {
    kind: "ok",
    playerGoals,
    playerShots,
    playerAppearances: appearances,
    baseline: base,
    prior: SHOOTING_PRIOR,
    adjustedRate,
    flags,
  };
}
