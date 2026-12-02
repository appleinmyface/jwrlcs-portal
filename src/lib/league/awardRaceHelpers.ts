/**
 * Shared award-race helpers extracted to avoid circular imports between
 * ./awardRace (the public selector barrel) and ./awardRaceMetrics (the
 * per-player accumulator). Pure, no network requests.
 */
import type {
  PublicSnapshot,
  SnapshotIndexes,
  PubGame,
  PubMatch,
} from "@/lib/supabase/publicSnapshotTypes";
import { isCompletedGame } from "./publicStatsHelpers";

/** Standard 3v3 — a team's stat rows are "complete" when all 3 are present. */
export const AWARD_TEAM_SIZE = 3;

/** Phases excluded from regular-season award races. */
const EXCLUDED_PHASES = new Set([
  "playoff",
  "playoffs",
  "exhibition",
  "exhibitions",
  "draft",
  "spectator",
  "spectators",
]);

/** Is this match a regular-season match (per the authoritative phase field)? */
export function isRegularSeasonMatch(m: PubMatch): boolean {
  if (
    ["cancelled", "canceled", "void", "overturned", "invalidated"].includes(
      (m.status ?? "").toLowerCase(),
    )
  )
    return false;
  const phase = (m.phase ?? "").trim().toLowerCase();
  if (!phase) return true; // existing convention: non-playoff = regular
  return !EXCLUDED_PHASES.has(phase);
}

/** Is a game's stat row set complete for one team (all 3 players present)? */
export function isCompleteTeamAppearance(
  rows: { season_team_id: string | null }[],
  teamId: string,
): boolean {
  return (
    rows.filter((r) => r.season_team_id === teamId).length === AWARD_TEAM_SIZE
  );
}

/** Completed regular-season games in the snapshot, keyed by id. */
export function collectEligibleGames(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): Map<string, PubGame> {
  const out = new Map<string, PubGame>();
  for (const g of snap.games) {
    if (!isCompletedGame(g)) continue;
    const m = indexes.matchesById.get(g.match_id);
    if (
      !m ||
      !isRegularSeasonMatch(m) ||
      m.publication_state !== "published" ||
      g.publication_state !== "published"
    )
      continue;
    out.set(g.id, g);
  }
  return out;
}

/**
 * Per-player raw award metrics over eligible regular-season games.
 *
 * Coverage fields:
 *  - teamGoalsAssistedPct / teamGoalsAssistedGames: 100 × player assists ÷
 *    team final score, aggregated over appearance games with a positive
 *    team-score denominator. The denominator follows the team represented in
 *    each appearance (a transferred player's denominator follows that team).
 *  - savesPer100OpponentShots / savesPer100OpponentShotsGames: 100 × player
 *    saves ÷ opposing team shots, aggregated over appearance games with a
 *    positive opponent-shot denominator. A team-opportunity measure, not an
 *    individual goalkeeper save %.
 *  - demolitionsInflictedPerGame / demolitionsInflictedGames: demolitions
 *    inflicted per appearance game with verified demolition data. null when
 *    no appearance carried verified demolition data.
 */
export interface PlayerAwardMetrics {
  playerId: string;
  appearances: number;
  seriesCount: number;
  goalsPerGame: number;
  assistsPerGame: number;
  savesPerGame: number;
  shotsPerGame: number;
  scorePerGame: number;
  totalShots: number;
  totalGoals: number;
  shootingPct: number | null;
  shareTeamGoalsAssists: number | null;
  shareTeamAssists: number | null;
  shareTeamSaves: number | null;
  teamWinPct: number;
  teamGoalsConcededPerGame: number;
  teamGoalsPerGame: number;
  completeShareAppearances: number;
  teamGoalsAssistedPct: number | null;
  teamGoalsAssistedGames: number;
  savesPer100OpponentShots: number | null;
  savesPer100OpponentShotsGames: number;
  demolitionsInflictedPerGame: number | null;
  demolitionsInflictedGames: number;
}

export { isCompletedGame };
