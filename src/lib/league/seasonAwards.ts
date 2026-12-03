import type {
  PublicSnapshot,
  SnapshotIndexes,
  PubSeason,
} from "../supabase/publicSnapshotTypes";
import type { GroupStandingsResponse } from "../supabase/playoffTypes";
import { seasonAwardEvidence } from "./awardEvidence";
import { regularAwardsFinal } from "./seasonHonors";
import { seasonReadiness } from "./seasonReadiness";
import { evaluateMvp } from "./mvpEvaluation";
import { evaluateOffensive } from "./offensiveEvaluation";
import { evaluateIronWall } from "./ironWallEvaluation";
import { evaluatePlaymaker } from "./playmakerEvaluation";
import { evaluateAllStar } from "./allStarEvaluation";
import { selectAllStarRecognition } from "./allStarSelection";
import { selectSecondMan } from "./secondManSelection";
import { evaluateSubstitute } from "./substituteEvaluation";
import {
  projectMvpExclusivityAwards,
  selectHighestScore,
  type AwardSelectionResult,
} from "./awardSelection";

export const SEASON_8_AWARD_RULES = {
  version: "s8-hybrid-v1",
  minGames: 12,
  scheduledSeries: 5,
  minTeamGameFraction: 0.6,
} as const;
export function seasonAwardView(season?: PubSeason) {
  if (season?.season_number !== 8) return "legacy";
  return ["active", "regular_season", "playoffs"].includes(season.status ?? "")
    ? "projections"
    : "closed";
}

export function evaluateSeasonAwards(
  snap: PublicSnapshot,
  ix: SnapshotIndexes,
  standings: GroupStandingsResponse | null,
) {
  const readiness = seasonReadiness(snap, ix, standings);
  const { outlook } = readiness;
  const evidence = seasonAwardEvidence(snap, ix);
  const team = (id: string) => evidence.teamIds.get(id) ?? null;
  const final = regularAwardsFinal(snap);
  const mode = final ? "final" : "provisional";
  const season = snap.seasons.find((s) => s.id === snap.selectedSeasonId);
  const count = season?.award_settings?.scheduled_series;
  const rules = (season?.season_number ?? 0) > 8 && Number.isInteger(count) && count! > 0
    ? { ...SEASON_8_AWARD_RULES, scheduledSeries: count! }
    : SEASON_8_AWARD_RULES;
  const mvp = evaluateMvp(snap, ix, rules, mode, outlook);
  const offensive = evaluateOffensive(snap, ix, rules, mode);
  const iron = evaluateIronWall(snap, ix, rules, mode);
  const playmaker = evaluatePlaymaker(snap, ix, rules, mode);
  const allStar = evaluateAllStar(snap, ix, rules, mode);
  const groups = new Map<string, "A" | "B">();
  for (const [id, st] of evidence.teamIds) {
    const g = ix.seasonTeamsById.get(st)?.group_code;
    if (g === "A" || g === "B") groups.set(id, g);
  }
  const honors = selectAllStarRecognition(allStar, groups);
  const projection = projectMvpExclusivityAwards({
    mvpResult: mvp,
    offensiveResult: offensive,
    ironWallResult: iron,
    playmakerResult: playmaker,
    outlookByTeam: outlook,
    offensiveTeamIdResolver: team,
    ironWallTeamIdResolver: team,
    playmakerTeamIdResolver: team,
  });
  const second = selectSecondMan({
    mvpResult: mvp,
    rosters: evidence.rosters,
    outlookByTeam: outlook,
    teamIdResolver: team,
  });
  const sub = evaluateSubstitute({
    snap,
    indexes: ix,
    roleEvidence: evidence.roleEvidence,
    outlookByTeam: outlook,
    teamIdResolver: team,
  });
  const unknownSubGames = Array.from(evidence.unknownRoles.values()).reduce(
    (n, ids) => n + ids.size,
    0,
  );
  const subEvidencePending = Array.from(evidence.unknownRoles).some(
    ([id, ids]) =>
      ids.size + (evidence.roleEvidence.byPlayer.get(id)?.size ?? 0) >= 2,
  );
  const subProjection: AwardSelectionResult =
    sub.kind !== "ok"
      ? {
          kind: "unavailable",
          reason:
            sub.kind === "unavailable"
              ? sub.reason
              : "Two statistically qualified substitutes are needed.",
        }
      : subEvidencePending
        ? {
            kind: "unavailable",
            reason:
              "Some historical roles could change the ranking. Scores cover verified substitute games only.",
          }
        : selectHighestScore(
            sub.projectionEligibleRanking.map((r) => ({
              playerId: r.playerId,
              score: r.substituteScore,
              rank: r.rank,
            })),
          );
  return {
    final,
    readiness,
    evidence,
    mvp,
    offensive,
    iron,
    playmaker,
    allStar,
    honors,
    projection,
    second,
    sub,
    subProjection,
    unknownSubGames,
  };
}
export type SeasonAwards = ReturnType<typeof evaluateSeasonAwards>;
