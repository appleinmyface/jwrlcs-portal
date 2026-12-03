/**
 * Batch rating leaderboard adapters for the Statistics page.
 *
 * The Stats page needs the top FIVE qualified players/teams for each rating
 * category — but the per-entity rating selectors compute the whole league each
 * call. These adapters compute the shared calculations ONCE per snapshot/scope
 * and project the full ranked output (NOT the award cards' five-candidate
 * slice) into a top-five leaderboard. They reuse the SAME authoritative
 * scoring as the player profile and the award cards — no second formula.
 *
 * The comparison population is built across the full league BEFORE the display
 * limit, so a player/team outside the displayed top five still receives a
 * rating that matches the corresponding award calculation under the same scope
 * and eligibility.
 *
 * Scope:
 *  - Player ratings use the SAME completed regular-season scope as the awards
 *    (eligibility is the award engine's own gates — the ten-game baseline plus
 *    each category's series, shot-volume, measured-data, and comparison-
 *    population requirements). They are evaluated independently per category.
 *  - Team ratings use the SAME team-rating requirements (≥6 games / ≥2 series
 *    / measured-game + coverage gates). The player ten-game rule is never
 *    applied to teams.
 *  - A specific competition week scopes the snapshot BEFORE the calculation
 *    (cumulative through that week); "All Weeks" uses the whole season.
 *
 * Unavailable / ineligible entries are filtered BEFORE the top-five selection,
 * preserving full-precision ordering, shared ranks, and deterministic tie
 * handling. A tie extending beyond the fifth displayed entry is disclosed
 * without expanding the list. Fewer than five qualify → fewer entries.
 * Developing states surface the shared engine's reason. Valid zero ratings
 * are preserved; unavailable ratings are never zeroed.
 */
import type {
  PublicSnapshot,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";
import {
  computeAllPlayerRatings,
  PLAYER_RATING_CATEGORIES,
  type PlayerRatingCategory,
  type PlayerRatingResult,
} from "@/lib/league/playerRating";
import {
  computeTeamRatings,
  type TeamRatingKindResult,
} from "@/lib/league/teamRating";
import type { TeamRatingKind } from "@/lib/league/teamRatingConfig";

/** A single ranked leaderboard entry (player). */
export interface PlayerRatingLeaderEntry {
  playerId: string;
  /** Rating /100 (0–100), or null when developing/unavailable. */
  rating: number | null;
  /** Shared league rank (1, 2, 2, 4…), or null when developing. */
  rank: number | null;
  /** Qualified-population count for this category. */
  qualifiedPopulation: number;
  /** Eligible game appearances sampled. */
  games: number;
  /** Developing reason, or null when rated. */
  reason: string | null;
}

/** A single ranked leaderboard entry (team). */
export interface TeamRatingLeaderEntry {
  seasonTeamId: string;
  rating: number | null;
  rank: number | null;
  qualifiedPopulation: number;
  gamesPlayed: number;
  reason: string | null;
}

/** A leaderboard result for one category/kind: the displayed top N + tie flag. */
export interface RatingLeaderResult<T> {
  entries: T[];
  /** True when additional entries tie the last displayed entry's rating. */
  tiedBeyondCutoff: boolean;
  /** Number of entries shown (≤ `limit`). */
  shown: number;
}

/** A developing-state summary for a category when nobody is rated. */
export interface RatingDevelopingSummary {
  /** True when at least one player/team has appearances but none are rated. */
  developing: boolean;
  /** The shared engine's developing reason, or null when there is no sample. */
  reason: string | null;
  /** The qualified-population count reported by the shared engine. */
  qualifiedPopulation: number;
}

export const RATING_LEADER_LIMIT = 5;

/**
 * Build the three player rating leaderboards from the shared award races.
 * Computes the league-wide races ONCE (`computeAllPlayerRatings`) and projects
 * the full ranked output into top-five lists per category.
 *
 * `playerIdOrder` is a stable tie-break order (e.g. display-name sort) so
 * identical-rating players receive a deterministic display order without
 * changing their shared ranks.
 */
export function buildPlayerRatingLeaderboards(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
  limit: number = RATING_LEADER_LIMIT,
  playerIdOrder?: Map<string, number>,
): Record<
  PlayerRatingCategory,
  RatingLeaderResult<PlayerRatingLeaderEntry> & RatingDevelopingSummary
> {
  const allByPlayer = computeAllPlayerRatings(snap, indexes);
  const out = {} as Record<
    PlayerRatingCategory,
    RatingLeaderResult<PlayerRatingLeaderEntry> & RatingDevelopingSummary
  >;
  for (const def of PLAYER_RATING_CATEGORIES) {
    const rated: PlayerRatingLeaderEntry[] = [];
    let developing = false;
    let reason: string | null = null;
    let qualifiedPopulation = 0;
    for (const [pid, results] of allByPlayer) {
      const r = results.find((x) => x.category === def.category);
      if (!r) continue;
      qualifiedPopulation = r.qualifiedPopulation;
      if (r.status === "rated" && r.rating != null) {
        rated.push({
          playerId: pid,
          rating: r.rating,
          rank: r.rank,
          qualifiedPopulation: r.qualifiedPopulation,
          games: r.games,
          reason: null,
        });
      } else {
        developing = true;
        if (reason == null) reason = r.reason;
        qualifiedPopulation = r.qualifiedPopulation;
      }
    }
    const sel = topN(rated, limit, (e) => e.playerId, playerIdOrder);
    out[def.category] = {
      ...sel,
      developing: developing && rated.length === 0,
      reason: rated.length === 0 ? reason : null,
      qualifiedPopulation,
    };
  }
  return out;
}

/**
 * Build the two team rating leaderboards (offensive + defensive) from the
 * shared team-rating engine. Computes the league-wide ratings ONCE per snapshot
 * and projects the full ranked output into top-five lists. Team eligibility
 * uses the team-rating requirements (NOT the player ten-game rule).
 */
export function buildTeamRatingLeaderboards(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
  limit: number = RATING_LEADER_LIMIT,
  seasonTeamIdOrder?: Map<string, number>,
): Record<
  TeamRatingKind,
  RatingLeaderResult<TeamRatingLeaderEntry> & RatingDevelopingSummary
> {
  const ratingsByTeam = computeTeamRatings(snap, indexes);
  const kinds: TeamRatingKind[] = ["offensive", "defensive"];
  const out = {} as Record<
    TeamRatingKind,
    RatingLeaderResult<TeamRatingLeaderEntry> & RatingDevelopingSummary
  >;
  for (const kind of kinds) {
    const rated: TeamRatingLeaderEntry[] = [];
    let developing = false;
    let reason: string | null = null;
    let qualifiedPopulation = 0;
    for (const [stId, out2] of ratingsByTeam) {
      const r: TeamRatingKindResult | undefined = out2[kind];
      if (!r) continue;
      qualifiedPopulation = r.qualifiedPopulation;
      if (r.status === "rated" && r.rating != null) {
        rated.push({
          seasonTeamId: stId,
          rating: r.rating,
          rank: r.rank,
          qualifiedPopulation: r.qualifiedPopulation,
          gamesPlayed: r.gamesPlayed,
          reason: null,
        });
      } else {
        developing = true;
        if (reason == null) reason = r.reason;
        qualifiedPopulation = r.qualifiedPopulation;
      }
    }
    const sel = topN(rated, limit, (e) => e.seasonTeamId, seasonTeamIdOrder);
    out[kind] = {
      ...sel,
      developing: developing && rated.length === 0,
      reason: rated.length === 0 ? reason : null,
      qualifiedPopulation,
    };
  }
  return out;
}

/**
 * Select the top `limit` entries by rating (descending), preserving full-
 * precision ordering and shared ranks, with a deterministic name/id tie-break.
 * Discloses a tie extending beyond the displayed cutoff without expanding the
 * list. Returns fewer entries when fewer qualify.
 */
function topN<T extends { rating: number | null; rank: number | null }>(
  rated: T[],
  limit: number,
  keyOf: (e: T) => string,
  order?: Map<string, number>,
): RatingLeaderResult<T> {
  const sorted = [...rated].sort((a, b) => {
    const av = a.rating ?? -Infinity;
    const bv = b.rating ?? -Infinity;
    if (bv !== av) return bv - av;
    const ao = order?.get(keyOf(a)) ?? Infinity;
    const bo = order?.get(keyOf(b)) ?? Infinity;
    if (ao !== bo) return ao - bo;
    return keyOf(a).localeCompare(keyOf(b));
  });
  const shown = Math.min(limit, sorted.length);
  const entries = sorted.slice(0, shown);
  const cutoff =
    shown === limit && entries.length > 0 ? entries[shown - 1].rating : null;
  let tiedBeyondCutoff = false;
  if (cutoff != null) {
    for (let i = shown; i < sorted.length; i++) {
      if (sorted[i].rating === cutoff) {
        tiedBeyondCutoff = true;
        break;
      }
    }
  }
  return { entries, tiedBeyondCutoff, shown };
}
