/**
 * Team-contribution context for the JWRL Overall rating.
 *
 * Computes a player's share of team goals/assists/saves/demos and goal
 * involvement from the player's actual shared games (games where the player
 * and at least one teammate both have stat rows). A transferred player's old
 * games use the season_team_id on those stat rows, so they are only compared
 * against that team's teammates in those games — never against a new team's
 * roster. A zero team denominator means unavailable (null), not zero impact.
 *
 * Pure functions over the normalized snapshot. No network requests.
 */
import type {
  PublicSnapshot,
  SnapshotIndexes,
  PubGame,
} from "@/lib/supabase/publicSnapshotTypes";

export interface ContributionContext {
  goalInvolvement: number | null;
  goalShare: number | null;
  assistShare: number | null;
  saveShare: number | null;
  demoShare: number | null;
  /**
   * Teammate goals across the player's shared games = team goals − player
   * goals. Zero means an unavailable assist opportunity (null), not 0%
   * playmaking. Used as the denominator for the sample-adjusted assist share.
   */
  teammateGoals: number | null;
  /** Player assists across shared games (raw count). */
  playerAssists: number;
  leadsOffense: boolean;
  leadsDefense: boolean;
  leadsPhysical: boolean;
  sharedGames: number;
}

function verifiedDemo(v: number | null | undefined): number | null {
  if (
    typeof v === "number" &&
    Number.isFinite(v) &&
    Number.isInteger(v) &&
    v >= 0
  )
    return v;
  return null;
}

/**
 * Compute team-contribution context from the player's actual shared games.
 * Shares are summed across shared games; a zero team denominator = unavailable.
 */
export function buildContributionContext(
  playerId: string,
  snapshot: PublicSnapshot,
  indexes: SnapshotIndexes,
): ContributionContext | null {
  const playerStats = indexes.statisticsByPlayerId.get(playerId) ?? [];
  const gameById = indexes.gamesById;
  const isCompleted = (g: PubGame | undefined) =>
    !!g && (g.status ?? "").toLowerCase() === "completed";

  // Group the player's completed-game rows by game → season_team_id.
  const playerGameTeam = new Map<string, string | null>();
  for (const s of playerStats) {
    const g = gameById.get(s.game_id);
    if (isCompleted(g)) playerGameTeam.set(s.game_id, s.season_team_id ?? null);
  }

  let sharedGames = 0;
  let pGoals = 0,
    pAssists = 0,
    pSaves = 0,
    pDemosInf = 0,
    pDemosInfGames = 0,
    tGoals = 0,
    tAssists = 0,
    tSaves = 0,
    tDemosInf = 0;
  const teammateGoalTotals = new Map<string, number>();
  const teammateSaveTotals = new Map<string, number>();
  const teammateDemoInfTotals = new Map<string, number>();

  for (const [gameId, teamId] of playerGameTeam) {
    if (!teamId) continue;
    const gameRows = indexes.statisticsByGameId.get(gameId) ?? [];
    const teammates = gameRows.filter((r) => {
      if (r.player_id === playerId) return false;
      if (r.season_team_id !== teamId) return false;
      return isCompleted(gameById.get(r.game_id));
    });
    if (teammates.length === 0) continue;
    sharedGames++;

    const pRow = playerStats.find(
      (r) => r.game_id === gameId && r.season_team_id === teamId,
    );
    if (pRow) {
      pGoals += pRow.goals;
      pAssists += pRow.assists;
      pSaves += pRow.saves;
      const inf = verifiedDemo(pRow.demolitions_inflicted);
      if (inf != null) {
        pDemosInf += inf;
        pDemosInfGames++;
      }
    }
    for (const r of teammates) {
      tGoals += r.goals;
      tAssists += r.assists;
      tSaves += r.saves;
      const inf = verifiedDemo(r.demolitions_inflicted);
      if (inf != null) {
        tDemosInf += inf;
        teammateDemoInfTotals.set(
          r.player_id,
          (teammateDemoInfTotals.get(r.player_id) ?? 0) + inf,
        );
      }
      teammateGoalTotals.set(
        r.player_id,
        (teammateGoalTotals.get(r.player_id) ?? 0) + r.goals,
      );
      teammateSaveTotals.set(
        r.player_id,
        (teammateSaveTotals.get(r.player_id) ?? 0) + r.saves,
      );
    }
  }

  if (sharedGames === 0) return null;

  const teamGoals = pGoals + tGoals;
  const teamAssists = pAssists + tAssists;
  const teamSaves = pSaves + tSaves;
  const teammateGoals = tGoals; // team goals − player goals
  const maxTeammateGoals =
    teammateGoalTotals.size > 0 ? Math.max(...teammateGoalTotals.values()) : -1;
  const maxTeammateSaves =
    teammateSaveTotals.size > 0 ? Math.max(...teammateSaveTotals.values()) : -1;
  const maxTeammateDemoInf =
    teammateDemoInfTotals.size > 0
      ? Math.max(...teammateDemoInfTotals.values())
      : -1;

  return {
    goalInvolvement: teamGoals > 0 ? (pGoals + pAssists) / teamGoals : null,
    goalShare: teamGoals > 0 ? pGoals / teamGoals : null,
    assistShare: teamAssists > 0 ? pAssists / teamAssists : null,
    saveShare: teamSaves > 0 ? pSaves / teamSaves : null,
    demoShare:
      pDemosInfGames > 0 && pDemosInf + tDemosInf > 0
        ? pDemosInf / (pDemosInf + tDemosInf)
        : null,
    // Teammate goals = team goals − player goals. Zero teammate goals means an
    // unavailable assist opportunity (null), not 0% playmaking.
    teammateGoals,
    playerAssists: pAssists,
    leadsOffense: pGoals > 0 && pGoals > maxTeammateGoals,
    leadsDefense: pSaves > 0 && pSaves > maxTeammateSaves,
    leadsPhysical:
      pDemosInfGames > 0 &&
      pDemosInf > maxTeammateDemoInf &&
      maxTeammateDemoInf >= 0,
    sharedGames,
  };
}
