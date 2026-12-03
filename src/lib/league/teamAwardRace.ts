import type {
  PublicSnapshot,
  SnapshotIndexes,
} from "../supabase/publicSnapshotTypes";
import { computeTeamRatings, type TeamRatingKindResult } from "./teamRating";
import {
  WEIGHTS_BY_KIND,
  type TeamRatingKind,
  type TeamRatingWeight,
} from "./teamRatingConfig";
import { teamNameForSeasonTeam } from "./matchAndDisplay";
export {
  METRIC_LABELS,
  TEAM_RATING_MIN_GAMES,
  TEAM_RATING_MIN_SERIES,
  TEAM_RATING_MIN_MEASURED_GAMES,
  TEAM_RATING_MIN_COVERAGE_PCT,
} from "./teamRatingConfig";
export const TEAM_AWARD_DISPLAY_LIMIT = 5;
export const TEAM_AWARD_RACES = [
  {
    id: "offensiveTeamOfSeason",
    kind: "offensive",
    name: "Most Offensive Team",
    accent: "OFF",
    description:
      "Relative offensive performance rating across qualified teams, measuring scoring production, playmaking, offensive pressure, finishing efficiency, and physical disruption.",
  },
  {
    id: "defensiveTeamOfSeason",
    kind: "defensive",
    name: "Most Defensive Team",
    accent: "DEF",
    description:
      "Relative defensive performance rating across qualified teams, measuring goal prevention, shot prevention, saves relative to opponent pressure, and physical disruption.",
  },
] as const;
export interface TeamAwardCandidate extends TeamRatingKindResult {
  seasonTeamId: string;
  name: string;
  rank: number;
  rating: number;
}
export interface TeamAwardRaceResult {
  award: (typeof TEAM_AWARD_RACES)[number];
  status: "active" | "developing";
  candidates: TeamAwardCandidate[];
  ranking: TeamAwardCandidate[];
  excluded: { name: string; reason: string; stats: TeamRatingKindResult }[];
  qualifiedPopulation: number;
  tiedAtCutoff: number;
  reason: string | null;
  weights: readonly TeamRatingWeight[];
}
export function computeTeamAwardRaces(s: PublicSnapshot, ix: SnapshotIndexes) {
  const results = computeTeamRatings(s, ix);
  const out = new Map<string, TeamAwardRaceResult>();
  for (const award of TEAM_AWARD_RACES) {
    const kind: TeamRatingKind = award.kind;
    const ranking: TeamAwardCandidate[] = [],
      excluded: TeamAwardRaceResult["excluded"] = [];
    for (const [id, row] of results) {
      const r = row[kind],
        name = teamNameForSeasonTeam(id, ix);
      if (r.rank != null && r.rating != null)
        ranking.push({
          ...r,
          seasonTeamId: id,
          name,
          rank: r.rank,
          rating: r.rating,
        });
      else
        excluded.push({
          name,
          reason: r.reason ?? "Insufficient Data",
          stats: r,
        });
    }
    ranking.sort(
      (a, b) =>
        b.rating - a.rating || a.seasonTeamId.localeCompare(b.seasonTeamId),
    );
    const candidates = ranking.slice(0, TEAM_AWARD_DISPLAY_LIMIT);
    out.set(award.id, {
      award,
      status: ranking.length ? "active" : "developing",
      candidates,
      ranking,
      excluded,
      qualifiedPopulation:
        ranking.length ||
        Math.max(0, ...excluded.map((t) => t.stats.qualifiedPopulation)),
      tiedAtCutoff: ranking
        .slice(TEAM_AWARD_DISPLAY_LIMIT)
        .filter((r) => r.rating === candidates.at(-1)?.rating).length,
      weights:
        ranking[0]?.weights ??
        excluded[0]?.stats.weights ??
        WEIGHTS_BY_KIND[kind],
      reason: ranking.length
        ? null
        : (excluded.sort((a, b) => b.stats.gamesPlayed - a.stats.gamesPlayed)[0]
            ?.reason ?? "Insufficient Data"),
    });
  }
  return out;
}
