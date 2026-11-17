/**
 * Player ratings — Offensive / Defensive / Playmaker ratings (/100) for the
 * player profile.
 *
 * These are NOT a new scoring formula. Each rating maps to an existing award
 * calculation and reuses its metric definitions, weights, eligibility,
 * tie-aware percentiles, and demolition-coverage resolution:
 *  - Offensive Rating  → Offensive Engine award (offensiveEngine).
 *  - Defensive Rating  → Defensive Player of the Season award (defensivePlayer).
 *  - Playmaker Rating  → Best Playmaker award (bestPlaymaker).
 *
 * The award cards display only five candidates. Player ratings must remain
 * available for qualified players OUTSIDE that display slice, so this selector
 * reads the existing scorer's FULL ranked output (`fullRanked`) before the
 * display limit is applied — one authoritative scoring implementation.
 *
 * Ratings compare players across the selected season's league-wide eligible
 * population (both groups). The team-relative Star Player score is a separate
 * calculation and never supplies these ratings. A profile never percentiles
 * against only itself, its roster, its group, or the five displayed candidates.
 *
 * The three ratings are evaluated INDEPENDENTLY: a player can qualify for one
 * while another stays developing. Each category's ten-game baseline plus its
 * additional series, shot-volume, measured-data, and comparison-population
 * requirements are preserved exactly (they come from the shared award config
 * and `qualifiesForAward`).
 *
 * Pure functions over the normalized snapshot — no network requests. Full
 * precision is kept until display; rounding happens in the UI only.
 */
import type {
  PublicSnapshot,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";
import {
  computeAwardRaces,
  computePlayerAwardMetrics,
  developingReasonForAward,
  getMetricValue,
  qualifiesForAward,
  resolveRaceMetrics,
  type ActiveRaceResult,
  type AwardCandidate,
  type AwardMetricKey,
} from "./awardRace";
import {
  getActiveAward,
  type ActiveAwardDef,
  type AwardId,
  type AwardMetric,
} from "./awardRaceConfig";
import type { PlayerAwardMetrics } from "./awardRaceHelpers";

/** The three player-rating categories and the award they reuse. */
export type PlayerRatingCategory = "offensive" | "defensive" | "playmaker";

export interface PlayerRatingCategoryDef {
  category: PlayerRatingCategory;
  /** The award whose scoring this rating reuses. */
  awardId: AwardId;
  /** Display title for the card. */
  title: string;
  /** Short accent badge. */
  accent: string;
  /** One-line descriptor. */
  description: string;
}

/** The three player-rating definitions (display order). */
export const PLAYER_RATING_CATEGORIES: PlayerRatingCategoryDef[] = [
  {
    category: "offensive",
    awardId: "offensiveEngine",
    title: "Offensive Rating",
    accent: "OFF",
    description:
      "High-volume attacking output: goals, shots, and shooting efficiency relative to the league's qualified players.",
  },
  {
    category: "defensive",
    awardId: "defensivePlayer",
    title: "Defensive Rating",
    accent: "DEF",
    description:
      "Saves volume and save conversion relative to opponent shots, plus team defensive results. Saves and team defensive stats are statistical indicators — they do not isolate individual defensive quality.",
  },
  {
    category: "playmaker",
    awardId: "bestPlaymaker",
    title: "Playmaker Rating",
    accent: "PLAY",
    description:
      "Assist creation and the percentage of team goals the player assisted, plus the team's attacking output during the player's appearances.",
  },
];

export type PlayerRatingStatus = "rated" | "developing";

/** A readable supporting statistic for a rating card. */
export interface PlayerRatingSupportStat {
  /** Display label from the shared award config. */
  label: string;
  /** Weight (%) from the effective metric set actually used. */
  weight: number;
  /** Direction label ("higher is better" / "lower is better"). */
  direction: "higher" | "lower";
  /** Full-precision value (null = unavailable). */
  value: number | null;
}

/**
 * A typed rating result for one player + category, keyed by player identity and
 * rating category. Contains the rating and shared rank (when available), the
 * qualified-population count, the developing reason, supporting metrics, sample
 * counts, and the effective weights + demolition mode.
 */
export interface PlayerRatingResult {
  category: PlayerRatingCategory;
  status: PlayerRatingStatus;
  /** 0–100 rating (the shared award race score), or null when developing. */
  rating: number | null;
  /** Shared rank (1, 2, 2, 4…) within the qualified population, or null. */
  rank: number | null;
  /** Number of players qualified for this category's award. */
  qualifiedPopulation: number;
  /** Games (appearances) sampled. */
  games: number;
  /** Distinct series sampled. */
  series: number;
  /** Readable supporting statistics (from the effective metric set). */
  supportStats: PlayerRatingSupportStat[];
  /** Effective weights actually used (the metric set the scorer selected). */
  effectiveMetrics: AwardMetric[];
  /** Whether the 5% demolition component was included in this category's score. */
  includesDemos: boolean;
  /** Specific reason the rating is developing, or null when rated. */
  reason: string | null;
}

/**
 * Build the readable supporting-stat list for a player from the effective metric
 * set and the player's raw metrics. Values keep their actual units; unavailable
 * metrics stay null (never zero). Up to three highest-weight metrics are shown.
 */
function buildSupportStats(
  metrics: PlayerAwardMetrics,
  effectiveMetrics: AwardMetric[],
): PlayerRatingSupportStat[] {
  return [...effectiveMetrics]
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 3)
    .map((m) => ({
      label: m.label,
      weight: m.weight,
      direction: m.direction === "lower" ? "lower" : "higher",
      value: getMetricValue(metrics, m.key),
    }));
}

/**
 * Resolve a single player's rating for one category from the shared award race
 * result. Reads the FULL ranked output so a player outside the displayed top
 * five still receives a rating. Returns a developing result when the player is
 * not qualified or the comparison population is too small.
 */
function resolveRating(
  category: PlayerRatingCategoryDef,
  playerMetrics: PlayerAwardMetrics | undefined,
  race: ActiveRaceResult,
): PlayerRatingResult {
  const award = race.award;
  const effectiveMetrics = race.raceMetrics;
  const includesDemos = race.includesDemos;

  // No appearances at all → developing with the engine's reason.
  if (!playerMetrics || playerMetrics.appearances === 0) {
    return {
      category: category.category,
      status: "developing",
      rating: null,
      rank: null,
      qualifiedPopulation: race.qualifiedCount,
      games: 0,
      series: 0,
      supportStats: [],
      effectiveMetrics,
      includesDemos,
      reason: "No eligible regular-season appearances yet.",
    };
  }

  // The player is qualified only when they pass the SAME eligibility gates the
  // award engine uses. The comparison population (≥3 qualified) is already
  // encoded in the race status: a developing race has an empty fullRanked.
  const qualified = qualifiesForAward(playerMetrics, award);

  if (!qualified || race.status !== "active") {
    return {
      category: category.category,
      status: "developing",
      rating: null,
      rank: null,
      qualifiedPopulation: race.qualifiedCount,
      games: playerMetrics.appearances,
      series: playerMetrics.seriesCount,
      // Supporting statistics remain visible (with real units) even while the
      // comparative rating is developing — never a fabricated numerical rating.
      supportStats: buildSupportStats(playerMetrics, effectiveMetrics),
      effectiveMetrics,
      includesDemos,
      reason:
        developingReasonForAward(playerMetrics, award) ??
        (race.status !== "active"
          ? "Rating developing — awaiting a larger qualified population."
          : "Rating developing."),
    };
  }

  // Read the player's rating + shared rank from the full ranked output (the
  // authoritative scoring, before the display limit). This is the SAME score
  // the award card shows for a top-five candidate — no recalculation here.
  const fullRanked: AwardCandidate[] = race.fullRanked ?? [];
  const entry = fullRanked.find((c) => c.playerId === playerMetrics.playerId);

  if (!entry) {
    // Qualified per the gates but missing from the ranked list (defensive
    // against an unexpected state) — treat as developing rather than fabricate.
    return {
      category: category.category,
      status: "developing",
      rating: null,
      rank: null,
      qualifiedPopulation: race.qualifiedCount,
      games: playerMetrics.appearances,
      series: playerMetrics.seriesCount,
      supportStats: buildSupportStats(playerMetrics, effectiveMetrics),
      effectiveMetrics,
      includesDemos,
      reason: "Rating developing — awaiting a larger qualified population.",
    };
  }

  return {
    category: category.category,
    status: "rated",
    rating: entry.raceScore,
    rank: entry.rank,
    qualifiedPopulation: race.qualifiedCount,
    games: playerMetrics.appearances,
    series: playerMetrics.seriesCount,
    supportStats: buildSupportStats(playerMetrics, effectiveMetrics),
    effectiveMetrics,
    includesDemos,
    reason: null,
  };
}

/**
 * Compute the three player ratings for one player from the selected season's
 * snapshot. Computes the league-wide award races once (the shared scoring) and
 * looks up the displayed player in each — so switching seasons updates all three
 * cards without retaining the previous season's scores.
 *
 * Returns one result per category in `PLAYER_RATING_CATEGORIES` order. Each
 * category is evaluated independently.
 */
export function computePlayerRatings(
  playerId: string,
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): PlayerRatingResult[] {
  const { byId } = computeAwardRaces(snap, indexes);
  const metricsByPlayer = computePlayerAwardMetrics(snap, indexes);
  const playerMetrics = metricsByPlayer.get(playerId);

  const out: PlayerRatingResult[] = [];
  for (const def of PLAYER_RATING_CATEGORIES) {
    const award: ActiveAwardDef | undefined = getActiveAward(def.awardId);
    // The three categories are always active awards; guard for safety.
    const race = award ? byId.get(def.awardId) : undefined;
    if (!award || !race || race.kind !== "active") {
      out.push({
        category: def.category,
        status: "developing",
        rating: null,
        rank: null,
        qualifiedPopulation: 0,
        games: playerMetrics?.appearances ?? 0,
        series: playerMetrics?.seriesCount ?? 0,
        supportStats: [],
        effectiveMetrics: award ? award.metrics : [],
        includesDemos: false,
        reason: "Rating developing.",
      });
      continue;
    }
    out.push(resolveRating(def, playerMetrics, race));
  }
  return out;
}

/**
 * Compute the three player ratings for EVERY player in the snapshot in one
 * league-wide pass (the shared award races run ONCE; each player is looked up
 * in the same authoritative `fullRanked` output). Returns a Map keyed by
 * player id so the Statistics page's rating leaderboards can build a top-five
 * per category without re-running the whole league calculation per player.
 *
 * Each category is still evaluated independently — a player can be rated for
 * one category while another stays developing. Ratings match the corresponding
 * award scores under the same scope and eligibility; the team-relative Star
 * Player score never supplies these ratings.
 */
export function computeAllPlayerRatings(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): Map<string, PlayerRatingResult[]> {
  const { byId } = computeAwardRaces(snap, indexes);
  const metricsByPlayer = computePlayerAwardMetrics(snap, indexes);

  const out = new Map<string, PlayerRatingResult[]>();
  for (const player of snap.players) {
    const playerMetrics = metricsByPlayer.get(player.id);
    const results: PlayerRatingResult[] = [];
    for (const def of PLAYER_RATING_CATEGORIES) {
      const award: ActiveAwardDef | undefined = getActiveAward(def.awardId);
      const race = award ? byId.get(def.awardId) : undefined;
      if (!award || !race || race.kind !== "active") {
        results.push({
          category: def.category,
          status: "developing",
          rating: null,
          rank: null,
          qualifiedPopulation: 0,
          games: playerMetrics?.appearances ?? 0,
          series: playerMetrics?.seriesCount ?? 0,
          supportStats: [],
          effectiveMetrics: award ? award.metrics : [],
          includesDemos: false,
          reason: "Rating developing.",
        });
        continue;
      }
      results.push(resolveRating(def, playerMetrics, race));
    }
    out.set(player.id, results);
  }
  return out;
}

// Re-export shared helpers the card's disclosure reads, so the explanation text
// always matches the calculation.
export {
  getMetricValue,
  resolveRaceMetrics,
  qualifiesForAward,
  developingReasonForAward,
};
export { getActiveAward };
export type {
  AwardMetric,
  AwardMetricKey,
  ActiveAwardDef,
  AwardId,
  ActiveRaceResult,
  AwardCandidate,
};
export type { PlayerAwardMetrics };
