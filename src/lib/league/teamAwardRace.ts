/**
 * Team award race selector — "Most Offensive Team" and "Most Defensive Team".
 *
 * Reuses the shared `computeTeamRatings` production calculation and
 * `teamRatingConfig` configuration for the selected season. The Awards page and
 * TeamProfile consume the SAME ratings for the same team/season/snapshot, so a
 * team's award-race rating is identical to its profile rating — no second
 * scoring formula here.
 *
 * Selection rules (per race, evaluated independently per kind):
 *  - Ratings are computed against the FULL league population (both groups)
 *    BEFORE the display limit is applied, so the number shown never changes a
 *    score. We do NOT normalize against only the top five or individual groups.
 *  - Only teams with an available comparative rating (status "rated") enter the
 *    race. Higher is better for both categories; defensive metric directions are
 *    already handled by the rating engine, so the resulting Defensive Rating is
 *    NOT inverted again here.
 *  - Fewer than two qualified teams → developing state with the engine's
 *    developing explanation (no fabricated ranking).
 *  - Two to four qualified teams → show those teams and note fewer than five
 *    currently qualify.
 *  - Five or more → display five.
 *  - Full-precision ordering with shared ranks and the existing deterministic
 *    tie order (rating desc, then season_team id asc). A tie extending past the
 *    fifth entry is disclosed without expanding the list or implying different
 *    scores.
 *
 * Pure functions over the normalized public snapshot — no network requests.
 */
import type {
  PublicSnapshot,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";
import { computeTeamRatings, type TeamRatingOutput } from "./teamRating";
import {
  WEIGHTS_BY_KIND,
  METRIC_LABELS,
  TEAM_RATING_MIN_GAMES,
  TEAM_RATING_MIN_SERIES,
  TEAM_RATING_MIN_MEASURED_GAMES,
  TEAM_RATING_MIN_COVERAGE_PCT,
  type TeamRatingKind,
  type TeamRatingMetric,
  type TeamRatingWeight,
} from "./teamRatingConfig";
import type { AwardId } from "./awardRaceConfig";

export interface TeamAwardCandidate {
  seasonTeamId: string;
  /** Shared rank (1, 2, 2, 4…) within the rated population. */
  rank: number;
  /** Full-precision 0–100 rating (rounded only for display). */
  rating: number;
  gamesPlayed: number;
  seriesPlayed: number;
  /** Per-metric supporting values (null = unavailable). */
  values: Record<TeamRatingMetric, number | null>;
  /** Per-metric measured-game counts. */
  measuredGames: Record<TeamRatingMetric, number>;
  /** Per-metric coverage as a % of eligible games. */
  coveragePct: Record<TeamRatingMetric, number>;
}

export type TeamRaceStatus = "active" | "developing";

export interface TeamAwardRaceDef {
  id: AwardId;
  kind: TeamRatingKind;
  name: string;
  description: string;
  accent: string;
}

export interface TeamAwardRaceResult {
  award: TeamAwardRaceDef;
  status: TeamRaceStatus;
  candidates: TeamAwardCandidate[];
  /** Number of teams with an available comparative rating (the race field). */
  qualifiedPopulation: number;
  /** Teams beyond the display limit tied with the last shown team. */
  tiedAtCutoff: number;
  /** Developing-state explanation, or null when active. */
  reason: string | null;
  /** Weights actually used (read from the shared config). */
  weights: readonly TeamRatingWeight[];
}

/** The two team award race definitions (display order). */
export const TEAM_AWARD_RACES: TeamAwardRaceDef[] = [
  {
    id: "offensiveTeamOfSeason",
    kind: "offensive",
    name: "Most Offensive Team",
    accent: "OFF",
    description:
      "Relative offensive statistical rating across qualified teams — goals, shots, and shooting efficiency. The leading team is the current race leader; this is not an official season winner.",
  },
  {
    id: "defensiveTeamOfSeason",
    kind: "defensive",
    name: "Most Defensive Team",
    accent: "DEF",
    description:
      "Relative defensive statistical rating across qualified teams — goals conceded, opponent shots, and opponent shooting efficiency. The leading team is the current race leader; this is not an official season winner.",
  },
];

/** Maximum teams displayed per team award race. */
export const TEAM_AWARD_DISPLAY_LIMIT = 5;

/** Assign shared ranks (1, 2, 2, 4…) by descending rating. */
function assignSharedRanks<T extends { rating: number; seasonTeamId: string }>(
  sorted: T[],
): (T & { rank: number })[] {
  let prevScore: number | null = null;
  let prevRank = 0;
  return sorted.map((row, i) => {
    if (prevScore === null || Math.abs(row.rating - prevScore) > 1e-12) {
      prevRank = i + 1;
      prevScore = row.rating;
    }
    return { ...row, rank: prevRank };
  });
}

function buildTeamRace(
  def: TeamAwardRaceDef,
  ratings: Map<string, TeamRatingOutput>,
): TeamAwardRaceResult {
  const weights = WEIGHTS_BY_KIND[def.kind];

  // Collect rated teams (available comparative rating). These are exactly the
  // qualified teams when the league-wide qualified population is ≥ 2.
  const rated: TeamAwardCandidate[] = [];
  let leagueQualified = 0;
  let bestDevelopingReason: string | null = null;
  let bestDevelopingGames = -1;

  for (const out of ratings.values()) {
    const kr = out[def.kind];
    if (kr.qualifiedPopulation > leagueQualified)
      leagueQualified = kr.qualifiedPopulation;
    if (kr.status === "rated" && kr.rating != null) {
      rated.push({
        seasonTeamId: out.seasonTeamId,
        rank: 0,
        rating: kr.rating,
        gamesPlayed: kr.gamesPlayed,
        seriesPlayed: kr.seriesPlayed,
        values: kr.values,
        measuredGames: kr.measuredGames,
        coveragePct: kr.coveragePct,
      });
    } else if (kr.reason) {
      // Track the most-played team's developing reason for the race notice.
      if (kr.gamesPlayed > bestDevelopingGames) {
        bestDevelopingGames = kr.gamesPlayed;
        bestDevelopingReason = kr.reason;
      }
    }
  }

  // Fewer than two qualified teams → developing. Surface the engine's
  // developing explanation rather than a fabricated ranking.
  if (leagueQualified < 2) {
    const reason =
      leagueQualified === 1
        ? "Rating developing — awaiting another qualified team."
        : (bestDevelopingReason ??
          "Race developing — awaiting qualified teams.");
    return {
      award: def,
      status: "developing",
      candidates: [],
      qualifiedPopulation: leagueQualified,
      tiedAtCutoff: 0,
      reason,
      weights,
    };
  }

  // Full-precision ordering: rating desc, then season_team id asc (the existing
  // deterministic tie order used by the rating engine).
  rated.sort((a, b) => {
    if (Math.abs(b.rating - a.rating) > 1e-12) return b.rating - a.rating;
    return a.seasonTeamId.localeCompare(b.seasonTeamId);
  });
  const ranked = assignSharedRanks(rated);

  const top = ranked.slice(0, TEAM_AWARD_DISPLAY_LIMIT);
  const cutoffScore =
    top.length === TEAM_AWARD_DISPLAY_LIMIT
      ? top[TEAM_AWARD_DISPLAY_LIMIT - 1].rating
      : null;
  const tiedAtCutoff =
    cutoffScore == null
      ? 0
      : ranked
          .slice(TEAM_AWARD_DISPLAY_LIMIT)
          .filter((r) => Math.abs(r.rating - cutoffScore) < 1e-12).length;

  return {
    award: def,
    status: "active",
    candidates: top,
    qualifiedPopulation: ranked.length,
    tiedAtCutoff,
    reason: null,
    weights,
  };
}

/**
 * Compute both team award races from the shared team-rating result. Computes the
 * league-wide ratings once and derives each race from the same pass, so the
 * Awards page and TeamProfile show identical ratings.
 */
export function computeTeamAwardRaces(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): Map<AwardId, TeamAwardRaceResult> {
  const ratings = computeTeamRatings(snap, indexes);
  const out = new Map<AwardId, TeamAwardRaceResult>();
  for (const def of TEAM_AWARD_RACES) {
    out.set(def.id, buildTeamRace(def, ratings));
  }
  return out;
}

// Re-export the shared config constants the card's disclosure reads, so the
// explanation text always matches the calculation.
export {
  METRIC_LABELS,
  TEAM_RATING_MIN_GAMES,
  TEAM_RATING_MIN_SERIES,
  TEAM_RATING_MIN_MEASURED_GAMES,
  TEAM_RATING_MIN_COVERAGE_PCT,
};
