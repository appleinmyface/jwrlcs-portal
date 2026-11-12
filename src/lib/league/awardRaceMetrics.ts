/**
 * Per-player raw award-metric accumulation over eligible regular-season games.
 *
 * Extracted from ./awardRace so the accumulator stays focused and testable.
 * Pure functions over the normalized snapshot — no network requests.
 *
 * Coverage rules for the appearance-matched ratios:
 *  - Team Goals Assisted %  = 100 × (player assists) / (team final score),
 *    aggregated over appearance games with a positive team-score denominator.
 *  - Saves per 100 Opponent Shots = 100 × (player saves) / (opposing team
 *    shots), aggregated over appearance games with a positive opponent-shot
 *    denominator. Opponent shots come from complete participating-player shot
 *    totals (deduped by player; spectators excluded by construction).
 *  - Numerator and denominator are aggregated BEFORE division (never average
 *    per-game percentages). Games the player missed never enter either side.
 *  - A known zero numerator with a positive denominator is a valid zero; a
 *    zero aggregate denominator makes the ratio unavailable (null, never 0).
 *  - Demolitions inflicted per game uses only games with verified demolition
 *    data. Demolition availability never excludes an otherwise qualified
 *    candidate.
 */
import type {
  PublicSnapshot,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";
import { isCompletedGame } from "./publicStatsHelpers";
import {
  collectEligibleGames,
  isCompleteTeamAppearance,
  type PlayerAwardMetrics,
} from "./awardRaceHelpers";

export { collectEligibleGames, isCompleteTeamAppearance };
export type { PlayerAwardMetrics };

/** Compute per-player raw award metrics over eligible regular-season games. */
export function computePlayerAwardMetrics(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): Map<string, PlayerAwardMetrics> {
  const eligibleGames = collectEligibleGames(snap, indexes);
  const statsByGame = indexes.statisticsByGameId;

  interface Acc {
    m: PlayerAwardMetrics;
    seriesSet: Set<string>;
    playerGA: number;
    teamGA: number;
    playerA: number;
    teamA: number;
    playerSv: number;
    teamSv: number;
    assistedGoalsNumerator: number;
    assistedGoalsDenominator: number;
    savesOppShotsNumerator: number;
    savesOppShotsDenominator: number;
    demolitionsInflicted: number | null;
    demolitionsInflictedGames: number;
  }
  const byPlayer = new Map<string, Acc>();

  const ensure = (playerId: string): Acc => {
    let acc = byPlayer.get(playerId);
    if (!acc) {
      acc = {
        m: {
          playerId,
          appearances: 0,
          seriesCount: 0,
          goalsPerGame: 0,
          assistsPerGame: 0,
          savesPerGame: 0,
          shotsPerGame: 0,
          scorePerGame: 0,
          totalShots: 0,
          totalGoals: 0,
          shootingPct: null,
          shareTeamGoalsAssists: null,
          shareTeamAssists: null,
          shareTeamSaves: null,
          teamWinPct: 0,
          teamGoalsConcededPerGame: 0,
          teamGoalsPerGame: 0,
          completeShareAppearances: 0,
          teamGoalsAssistedPct: null,
          teamGoalsAssistedGames: 0,
          savesPer100OpponentShots: null,
          savesPer100OpponentShotsGames: 0,
          demolitionsInflictedPerGame: null,
          demolitionsInflictedGames: 0,
        },
        seriesSet: new Set<string>(),
        playerGA: 0,
        teamGA: 0,
        playerA: 0,
        teamA: 0,
        playerSv: 0,
        teamSv: 0,
        assistedGoalsNumerator: 0,
        assistedGoalsDenominator: 0,
        savesOppShotsNumerator: 0,
        savesOppShotsDenominator: 0,
        demolitionsInflicted: null,
        demolitionsInflictedGames: 0,
      };
      byPlayer.set(playerId, acc);
    }
    return acc;
  };

  for (const [, game] of eligibleGames) {
    const rows = statsByGame.get(game.id) ?? [];
    const teamRowCount = new Map<string, number>();
    for (const s of rows) {
      if (s.season_team_id == null) continue;
      teamRowCount.set(
        s.season_team_id,
        (teamRowCount.get(s.season_team_id) ?? 0) + 1,
      );
    }

    // Per-team summed shots (opponent-shot denominator). Dedupe by player so
    // duplicate stat rows never inflate the denominator; spectators (no row)
    // are excluded by construction.
    const teamShots = new Map<string, number>();
    {
      const seenShots = new Set<string>();
      for (const r of rows) {
        if (r.season_team_id == null) continue;
        if (seenShots.has(r.player_id)) continue;
        seenShots.add(r.player_id);
        teamShots.set(
          r.season_team_id,
          (teamShots.get(r.season_team_id) ?? 0) + r.shots,
        );
      }
    }

    const seenPlayer = new Set<string>();
    for (const s of rows) {
      if (seenPlayer.has(s.player_id)) continue;
      seenPlayer.add(s.player_id);
      const teamId = s.season_team_id;
      if (teamId == null) continue;
      const isBlue = teamId === game.blue_season_team_id;
      const isOrange = teamId === game.orange_season_team_id;
      if (!isBlue && !isOrange) continue;

      const acc = ensure(s.player_id);
      acc.m.appearances++;
      acc.seriesSet.add(game.match_id);

      const teamScore = isBlue
        ? (game.blue_score ?? 0)
        : (game.orange_score ?? 0);
      const oppScore = isBlue
        ? (game.orange_score ?? 0)
        : (game.blue_score ?? 0);
      const oppTeamId = isBlue
        ? game.orange_season_team_id
        : game.blue_season_team_id;
      acc.m.teamGoalsConcededPerGame += oppScore;
      acc.m.teamGoalsPerGame += teamScore;
      if (game.winner_season_team_id === teamId) acc.m.teamWinPct += 1;

      acc.m.goalsPerGame += s.goals;
      acc.m.assistsPerGame += s.assists;
      acc.m.savesPerGame += s.saves;
      acc.m.shotsPerGame += s.shots;
      acc.m.scorePerGame += s.score;
      acc.m.totalShots += s.shots;
      acc.m.totalGoals += s.goals;

      // Team Goals Assisted %: aggregate player assists / team final score
      // over appearance games with a positive team-score denominator.
      if (teamScore > 0) {
        acc.assistedGoalsNumerator += s.assists;
        acc.assistedGoalsDenominator += teamScore;
        acc.m.teamGoalsAssistedGames++;
      }
      // Saves per 100 Opponent Shots: aggregate player saves / opposing team
      // shots over appearance games with a positive opponent-shot denominator.
      const oppShots = oppTeamId ? (teamShots.get(oppTeamId) ?? 0) : 0;
      if (oppShots > 0) {
        acc.savesOppShotsNumerator += s.saves;
        acc.savesOppShotsDenominator += oppShots;
        acc.m.savesPer100OpponentShotsGames++;
      }
      // Demolitions inflicted (verified data only); null = unavailable.
      const demos = s.demolitions_inflicted;
      if (demos !== undefined && demos !== null) {
        if (acc.demolitionsInflicted === null) acc.demolitionsInflicted = 0;
        (acc.demolitionsInflicted as number) += demos;
        acc.demolitionsInflictedGames++;
      }

      if (isCompleteTeamAppearance(rows, teamId)) {
        acc.m.completeShareAppearances++;
        let tGA = 0;
        let tA = 0;
        let tSv = 0;
        for (const r of rows) {
          if (r.season_team_id !== teamId) continue;
          tGA += r.goals + r.assists;
          tA += r.assists;
          tSv += r.saves;
        }
        acc.playerGA += s.goals + s.assists;
        acc.teamGA += tGA;
        acc.playerA += s.assists;
        acc.teamA += tA;
        acc.playerSv += s.saves;
        acc.teamSv += tSv;
      }
    }
  }

  const out = new Map<string, PlayerAwardMetrics>();
  for (const acc of byPlayer.values()) {
    const m = acc.m;
    const ap = m.appearances;
    m.seriesCount = acc.seriesSet.size;
    if (ap > 0) {
      m.goalsPerGame = m.goalsPerGame / ap;
      m.assistsPerGame = m.assistsPerGame / ap;
      m.savesPerGame = m.savesPerGame / ap;
      m.shotsPerGame = m.shotsPerGame / ap;
      m.scorePerGame = m.scorePerGame / ap;
      m.teamGoalsConcededPerGame = m.teamGoalsConcededPerGame / ap;
      m.teamGoalsPerGame = m.teamGoalsPerGame / ap;
      m.teamWinPct = (m.teamWinPct / ap) * 100;
    }
    m.shootingPct =
      m.totalShots > 0 ? (m.totalGoals / m.totalShots) * 100 : null;
    m.shareTeamGoalsAssists =
      acc.teamGA > 0 ? (acc.playerGA / acc.teamGA) * 100 : null;
    m.shareTeamAssists = acc.teamA > 0 ? (acc.playerA / acc.teamA) * 100 : null;
    m.shareTeamSaves =
      acc.teamSv > 0 ? (acc.playerSv / acc.teamSv) * 100 : null;
    // Aggregate-then-divide (never average per-game percentages). A zero
    // aggregate denominator → unavailable (null), never 0.
    m.teamGoalsAssistedPct =
      acc.assistedGoalsDenominator > 0
        ? (acc.assistedGoalsNumerator / acc.assistedGoalsDenominator) * 100
        : null;
    m.savesPer100OpponentShots =
      acc.savesOppShotsDenominator > 0
        ? (acc.savesOppShotsNumerator / acc.savesOppShotsDenominator) * 100
        : null;
    // Copy the measured demolition-game count from the accumulator so the
    // coverage gate (which checks m.demolitionsInflictedGames) sees the real
    // number of appearances with verified demolition data, not the init 0.
    m.demolitionsInflictedGames = acc.demolitionsInflictedGames;
    m.demolitionsInflictedPerGame =
      acc.demolitionsInflicted !== null && acc.demolitionsInflictedGames > 0
        ? acc.demolitionsInflicted / acc.demolitionsInflictedGames
        : null;
    out.set(m.playerId, m);
  }

  return out;
}

// Keep isCompletedGame re-exported for callers that imported it from here.
export { isCompletedGame };
