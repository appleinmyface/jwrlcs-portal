/**
 * Shared adjusted demolitions per game (section 16 of the consolidated
 * JWRLCS awards revision plan).
 *
 * QA-only: NOT connected to any live award scorer, player rating, Stats
 * leaderboard, winner selection, or finalization. This is a bounded,
 * reusable primitive. The currently deployed demolition scoring behavior
 * (including the 80% coverage gate in `awardRaceCoverage.ts`) is unchanged;
 * this module deliberately does not modify it or its consumers.
 *
 * Contract
 * --------
 * Adjusted demolitions per game =
 *   (verifiedPlayerDemos + 6 × verifiedLeagueDemosPerGame) /
 *   (verifiedPlayerGames + 6)
 *
 * The league baseline uses verified demolition totals divided by verified
 * player-game appearances. It does NOT divide by unique league games or
 * include unmeasured appearances.
 *
 *  - 6-game prior (empirical Bayes shrinkage toward the league rate).
 *  - Verified zero demolitions count as a measured appearance.
 *  - Unknown or unverified values do NOT count as zero.
 *  - With zero verified individual appearances and an available verified
 *    league baseline, return that baseline and disclose the absent individual
 *    sample.
 *  - With no reliable league baseline, return unavailable.
 *  - The old 80% coverage gate is NOT applied in this helper.
 *  - Weights are never redistributed; no fallback formula is invented.
 *
 * Verification source
 * -------------------
 * A demolition value is "verified" when its `demolitions_inflicted_source`
 * field (per-stat-row provenance, migration
 * 20261021173607_mixed_series_and_demolition_corrections) is one of:
 *   "parser_verified", "manual", "admin_corrected".
 * A non-null numeric value alone is INSUFFICIENT proof — `source` must be
 * present and one of those three. `source` values of "unknown", null, or
 * undefined mean the value is NOT verified and is excluded from the
 * verified totals and exposure counts.
 *
 * Records are restricted to official, published, completed regular-season
 * observations via `collectEligibleGames` (completed game + regular-season
 * phase). Publication filtering is enforced by the snapshot loader
 * (`publication_state: "published"` on games and matches). Historical
 * appearance-team attribution is preserved through the recorded
 * `season_team_id`. Duplicate (game, player) rows are collapsed (first
 * occurrence kept), matching the existing `computePlayerAwardMetrics`
 * pattern.
 */

import type {
  PublicSnapshot,
  SnapshotIndexes,
  PubStat,
  PubGame,
} from "@/lib/supabase/publicSnapshotTypes";
import { collectEligibleGames } from "./awardRaceHelpers";

/** A published game has publication_state "published". collectEligibleGames
 *  checks completed + regular-season but NOT publication_state (that filter
 *  is enforced by the snapshot loader in production). We re-check here so the
 *  helper is correct even when given a raw/unfiltered snapshot. */
function isPublishedGame(g: PubGame): boolean {
  return (g.publication_state ?? "").toLowerCase() === "published";
}

/** Prior strength (games) for the empirical-Bayes adjustment. */
export const DEMOLITION_PRIOR = 6;

/** Provenance values that establish a verified demolition record. */
const VERIFIED_SOURCES = new Set([
  "parser_verified",
  "manual",
  "admin_corrected",
]);

/** A verified demolition value is a nonnegative integer with verified source. */
export function verifiedDemo(
  v: number | null | undefined,
  source: string | null | undefined,
): number | null {
  if (
    typeof v === "number" &&
    Number.isFinite(v) &&
    Number.isInteger(v) &&
    v >= 0 &&
    VERIFIED_SOURCES.has(source ?? "")
  ) {
    return v;
  }
  return null;
}

export interface DemolitionBaseline {
  /** Aggregate verified demolition totals across the league. */
  leagueDemos: number;
  /** Verified player-game appearances across the league. */
  leagueGames: number;
  /** leagueDemos / leagueGames, or null when no verified appearances exist. */
  leagueDemosPerGame: number | null;
}

export interface AdjustedDemolitionsResult {
  kind: "ok";
  /** Player's aggregate verified demolitions. */
  verifiedDemos: number;
  /** Player's verified appearances (games with verified demolition data). */
  verifiedGames: number;
  /** Player's total eligible appearances (with a stat row), regardless of
   *  demolition verification. */
  applicableAppearances: number;
  /** Fraction of applicable appearances with verified demolition data. */
  coverage: number;
  /** League baseline totals and rate. */
  baseline: DemolitionBaseline;
  /** Prior strength (games). */
  prior: number;
  /** (verifiedDemos + prior × leagueDemosPerGame) / (verifiedGames + prior). */
  adjustedRate: number;
  /** Whether the individual sample was absent (zero verified appearances). */
  absentIndividualSample: boolean;
  /** Availability / data-quality notes. */
  notes: string[];
}

export type AdjustedDemolitionsOutput =
  AdjustedDemolitionsResult | { kind: "unavailable"; reason: string };

/**
 * Compute the league demolition baseline from verified demolition totals
 * divided by verified player-game appearances. Does not divide by unique
 * league games or include unmeasured appearances.
 */
export function computeDemolitionBaseline(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): DemolitionBaseline {
  const eligibleGames = collectEligibleGames(snap, indexes);
  const statsByGame = indexes.statisticsByGameId;

  let leagueDemos = 0;
  let leagueGames = 0;

  for (const [, game] of eligibleGames) {
    if (!isPublishedGame(game)) continue;
    const rows = statsByGame.get(game.id) ?? [];
    // Collapse duplicate (game, player) rows (first occurrence kept).
    const seen = new Set<string>();
    for (const r of rows) {
      if (seen.has(r.player_id)) continue;
      seen.add(r.player_id);
      const d = verifiedDemo(
        r.demolitions_inflicted,
        r.demolitions_inflicted_source,
      );
      if (d !== null) {
        leagueDemos += d;
        leagueGames++;
      }
    }
  }

  const leagueDemosPerGame = leagueGames > 0 ? leagueDemos / leagueGames : null;

  return { leagueDemos, leagueGames, leagueDemosPerGame };
}

/**
 * Compute the adjusted demolitions per game for one player.
 *
 * @param snap       Normalized public snapshot for the selected season.
 * @param indexes     Prebuilt snapshot indexes.
 * @param playerId    Stable player UUID.
 * @param baseline    Optional precomputed league baseline. When omitted, the
 *                    baseline is computed from the same snapshot.
 */
export function computeAdjustedDemolitions(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
  playerId: string,
  baseline?: DemolitionBaseline,
): AdjustedDemolitionsOutput {
  const base = baseline ?? computeDemolitionBaseline(snap, indexes);
  if (base.leagueDemosPerGame === null) {
    return {
      kind: "unavailable",
      reason:
        "league demolition baseline unavailable (no verified appearances)",
    };
  }

  const eligibleGames = collectEligibleGames(snap, indexes);
  const statsByGame = indexes.statisticsByGameId;

  let verifiedDemos = 0;
  let verifiedGames = 0;
  let applicableAppearances = 0;
  const notes: string[] = [];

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

    applicableAppearances++;
    const d = verifiedDemo(
      row.demolitions_inflicted,
      row.demolitions_inflicted_source,
    );
    if (d !== null) {
      verifiedDemos += d;
      verifiedGames++;
    }
  }

  const coverage =
    applicableAppearances > 0 ? verifiedGames / applicableAppearances : 0;
  const absentIndividualSample = verifiedGames === 0;

  if (absentIndividualSample) {
    notes.push(
      "no verified individual demolition sample; returning league baseline",
    );
  }

  // With zero verified individual appearances and an available verified
  // league baseline, return that baseline (the prior dominates).
  const adjustedRate =
    (verifiedDemos + DEMOLITION_PRIOR * base.leagueDemosPerGame) /
    (verifiedGames + DEMOLITION_PRIOR);

  return {
    kind: "ok",
    verifiedDemos,
    verifiedGames,
    applicableAppearances,
    coverage,
    baseline: base,
    prior: DEMOLITION_PRIOR,
    adjustedRate,
    absentIndividualSample,
    notes,
  };
}
