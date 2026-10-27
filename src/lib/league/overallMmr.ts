/**
 * Official-MMR context for the JWRL Overall rating.
 *
 * Uses the authoritative official_jwrl_rating only — never a guessed rank or
 * an unrelated rating. The snapshot does not carry a separate historical
 * season MMR baseline, so the baseline is labelled "current" (authoritative
 * current value). We never reconstruct historical MMR from current ratings.
 *
 * MMR contributes only 20% of the Overall and never dictates play style. A
 * lower-rated player who leads scoring can still receive a scoring archetype.
 * Missing MMR → neutral 50 for the component with a missing-baseline label.
 * The team-relative position is explanatory only and does NOT imply rotation
 * order (first/second/third man).
 *
 * Pure functions over the normalized snapshot. No network requests.
 */
import type {
  PublicSnapshot,
  SnapshotIndexes,
  PubPlayer,
} from "@/lib/supabase/publicSnapshotTypes";
import type { MmrBaseline } from "./overallRatingConfig";

export interface MmrResult {
  rating: number | null;
  baseline: MmrBaseline;
  /** Tie-aware percentile (0–100) of the rating vs the eligible rated population. */
  percentile: number;
  /** Number of rated eligible players. */
  qualifiedCount: number;
  /** Position among rated current-season teammates (null when no rated teammates). */
  position: "highest" | "joint-highest" | "middle" | "lowest" | null;
  /** Number of rated teammates compared against (including the player). */
  ratedTeammates: number;
  note: string;
}

/** Tie-aware percentile of a value in a population (ascending). Neutral 50 when empty. */
export function mmrPercentile(value: number, population: number[]): number {
  if (population.length === 0) return 50;
  let less = 0;
  let equal = 0;
  for (const v of population) {
    if (v < value) less++;
    else if (v === value) equal++;
  }
  if (equal === population.length) return 50;
  const rank = less + (equal - 1) / 2;
  return (rank / (population.length - 1)) * 100;
}

/**
 * Build MMR context for one player. `mmrRatings` is the full eligible rated
 * population (precomputed by the league context). The team-relative position
 * uses the player's current-season active membership.
 */
export function buildMmrResult(
  playerId: string,
  rating: number | null,
  mmrRatings: number[],
  snapshot: PublicSnapshot,
  indexes: SnapshotIndexes,
): MmrResult {
  if (rating == null || !Number.isFinite(rating)) {
    return {
      rating: null,
      baseline: "missing",
      percentile: 50,
      qualifiedCount: mmrRatings.length,
      position: null,
      ratedTeammates: 0,
      note: "No official JWRL rating on record; MMR component is neutral (50).",
    };
  }
  const percentile = mmrPercentile(rating, mmrRatings);

  let position: MmrResult["position"] = null;
  let ratedTeammates = 0;
  const mems = indexes.membershipsByPlayerId.get(playerId) ?? [];
  const active = mems
    .filter(
      (m) =>
        (m.membership_status ?? "").toLowerCase() === "active" &&
        m.ended_at === null,
    )
    .sort((a, b) => (b.joined_at ?? "").localeCompare(a.joined_at ?? ""));
  const seasonTeamId = active[0]?.season_team_id ?? null;
  if (seasonTeamId) {
    const teamMems = indexes.membershipsBySeasonTeamId.get(seasonTeamId) ?? [];
    const teammateIds = teamMems
      .filter(
        (m) =>
          (m.membership_status ?? "").toLowerCase() === "active" &&
          m.ended_at === null &&
          m.player_id !== playerId,
      )
      .map((m) => m.player_id);
    const ratings = [rating];
    for (const tid of teammateIds) {
      const tp = indexes.playersById.get(tid) as PubPlayer | undefined;
      const r = tp?.official_jwrl_rating;
      if (r != null && Number.isFinite(r)) ratings.push(r);
    }
    if (ratings.length >= 2) {
      ratedTeammates = ratings.length;
      const maxR = Math.max(...ratings);
      const minR = Math.min(...ratings);
      if (rating === maxR && rating === minR) {
        position = "joint-highest";
      } else if (rating === maxR) {
        position =
          ratings.filter((r) => r === maxR).length > 1
            ? "joint-highest"
            : "highest";
      } else if (rating === minR) {
        position = "lowest";
      } else {
        position = "middle";
      }
    }
  }

  return {
    rating,
    baseline: "current",
    percentile,
    qualifiedCount: mmrRatings.length,
    position,
    ratedTeammates,
    note: "Current MMR baseline (authoritative JWRL rating). Position is among rated teammates and does not imply rotation order.",
  };
}
