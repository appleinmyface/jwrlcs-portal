/**
 * Power Rankings supporting-statistics selector (pure, no network requests).
 *
 * The published `power_ranking_entries.metrics` jsonb is the backend's
 * per-team statistical breakdown. In practice that jsonb is frequently
 * empty or missing the expected keys while the authoritative `score`,
 * `previous_rank`, and `rationale` are populated — so the stored supporting
 * statistics are NOT a reliable display source. This module recomputes every
 * supporting metric for a ranked team from the authoritative public snapshot
 * (completed regular-season matches/games/player stats already loaded by
 * `usePublicSnapshot`), so the podium, table, expanded breakdown, automated
 * rationale, and coverage indicator all describe the SAME team and
 * statistical scope and can never drift independently.
 *
 * Scope (matches the rest of the public portal):
 *  - Regular-season only. Games whose match phase is playoff/exhibition/
 *    draft/spectator are excluded (reuses `collectEligibleRegularGames`).
 *  - Completed matches and completed games only.
 *  - Each series, game, and player contribution is counted once. Duplicate
 *    stat rows never inflate totals (per-game dedupe for player-derived sums;
 *    games are deduped by game id).
 *  - Substitute contributions remain in team totals (every stat row for the
 *    team counts for score/assists/saves/shots/player-goals).
 *  - Appearances are attributed to the team recorded on the stat row
 *    (`season_team_id`), so a traded player's previous-team rows never count
 *    for their new team.
 *  - Goals for/against come from authoritative game `blue_score`/`orange_score`
 *    (never summed player goals — own goals can differ).
 *
 * Zero vs. missing:
 *  - A team with completed matches but no completed games has a verified 0–0
 *    game record (rendered as 0%, not "—").
 *  - A percentage with no denominator (no completed series/games) is `null`
 *    and renders as an unavailable state ("—"), never 0% and never NaN.
 *  - `NaN`/`Infinity`/`undefined` are never produced.
 *
 * Coverage:
 *  - `statCoverage` is the fraction of a team's eligible completed games that
 *    have at least one player stat row (detailed-stat availability). A team
 *    with zero eligible games has `null` coverage (unavailable), never 1.
 *  - `resultCoverage` is the fraction of eligible completed series that have
 *    at least one completed game (match-result availability). The two are kept
 *    distinct so a verified series record can exist when detailed stats are
 *    incomplete.
 *
 * Strength of Schedule (SoS):
 *  - The mean series win percentage of the team's completed-series opponents
 *    (opponent win % excluding games against this team), over completed
 *    regular-season series. This is the existing definition used elsewhere in
 *    the portal; no replacement formula is invented here. `null` when the
 *    team has no completed regular-season series.
 *
 * This module does NOT recompute the Power Score, rank, previous rank,
 * rationale, or component scores — those remain the stored authoritative
 * ranking values. Only the supporting statistics are recomputed.
 */
import type {
  PublicSnapshot,
  SnapshotIndexes,
  PubGame,
  PubMatch,
} from "@/lib/supabase/publicSnapshotTypes";
import {
  isCompletedGame,
  isCompletedMatch,
  safeDiv,
  shootingPercentage,
} from "./publicStatsHelpers";
import { collectEligibleRegularGames } from "./awardRaceScoring";

/**
 * Recomputed supporting statistics for one ranked team. Field names mirror the
 * friendly `PowerRankingEntryRaw` model so the resolver can merge them
 * directly. `null` means "no denominator / unavailable"; a real `0` is a
 * verified zero.
 */
export interface PowerRankingSupportStats {
  series_played: number;
  series_wins: number;
  series_losses: number;
  /** Series win % (0–100); null when no completed series. */
  series_win_pct: number | null;
  games_played: number;
  games_wins: number;
  games_losses: number;
  /** Game win % (0–100); null when no completed games. */
  game_win_pct: number | null;
  goals_for: number;
  goals_against: number;
  goal_differential: number;
  goals_per_game: number | null;
  goals_against_per_game: number | null;
  goal_differential_per_game: number | null;
  /** Team scoreboard points per game over games with valid score coverage. */
  team_score_per_game: number | null;
  assists_per_game: number | null;
  saves_per_game: number | null;
  shots_per_game: number | null;
  /** Aggregate goals ÷ aggregate shots × 100; null when no shots. */
  shooting_percentage: number | null;
  /** Mean opponent series win %; null when no completed series. */
  strength_of_schedule: number | null;
  /** Detailed-stat availability (0–1); null when no eligible games. */
  stat_coverage: number | null;
  /** Match-result availability (0–1); null when no eligible series. */
  result_coverage: number | null;
}

function teamGoalsFor(game: PubGame, seasonTeamId: string): number {
  if (game.blue_season_team_id === seasonTeamId) return game.blue_score ?? 0;
  if (game.orange_season_team_id === seasonTeamId)
    return game.orange_score ?? 0;
  return 0;
}

function teamGoalsAgainst(game: PubGame, seasonTeamId: string): number {
  if (game.blue_season_team_id === seasonTeamId) return game.orange_score ?? 0;
  if (game.orange_season_team_id === seasonTeamId) return game.blue_score ?? 0;
  return 0;
}

/**
 * Derive the cutoff timestamp for a published edition. The supporting
 * statistics for a historical publication must describe the SAME scope the
 * stored Power Score was calculated over, so later matches never alter an
 * earlier publication's records or explanation. The cutoff is, in priority
 * order:
 *   1. `period_end` — the explicit end of the calculation window, when stored.
 *   2. `ranking_date` — the publication date (matches completed on or before
 *      this date were eligible for the calculation).
 *   3. `null` — no cutoff (the latest/current edition: use all completed
 *      regular-season results).
 *
 * `completed_at` (matches) and `played_at` (games) are compared against this
 * cutoff. A match/game with a null timestamp is treated as in-scope only when
 * no cutoff is set; with a cutoff it is excluded because its completion time
 * cannot be established reliably (per the missing-data policy).
 */
export function editionCutoff(
  edition: { period_end?: string | null; ranking_date?: string | null } | null,
): string | null {
  if (!edition) return null;
  const pe = (edition.period_end ?? "").trim();
  if (pe) return pe;
  const rd = (edition.ranking_date ?? "").trim();
  if (rd) return rd;
  return null;
}

/** True when `ts` is on or before `cutoff` (inclusive, date-only tolerant). */
function onOrBefore(ts: string | null, cutoff: string): boolean {
  if (!ts) return false; // unknown completion time → excluded under a cutoff
  // Compare as ISO strings; both are UTC ISO-8601 so lexical compare is valid.
  // Tolerate a date-only cutoff (e.g. "2026-09-01") by treating it as the start
  // of that day's results through end of day.
  const a = ts;
  const b = cutoff.length === 10 ? `${cutoff}T23:59:59Z` : cutoff;
  return a <= b;
}

/**
 * Compute the supporting statistics for one season team from the authoritative
 * snapshot. Pure; no network requests. Returns verified zeros for a team with
 * completed matches but no completed games, and `null` percentages only when
 * the relevant denominator is genuinely zero.
 *
 * `cutoffIso` (from `editionCutoff`) restricts the scope to matches/games
 * completed on or before the published edition's cutoff, so a historical
 * publication's supporting statistics are not contaminated by later matches.
 * Omit it for the latest/current edition to use all completed results.
 */
export function computePowerRankingSupport(
  seasonTeamId: string,
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
  cutoffIso?: string | null,
): PowerRankingSupportStats {
  const cutoff = cutoffIso ? cutoffIso.trim() || null : null;

  // Eligible regular-season completed games involving this team.
  const eligibleGames = collectEligibleRegularGames(snap, indexes);
  const teamGames: PubGame[] = [];
  for (const g of eligibleGames.values()) {
    if (
      g.blue_season_team_id === seasonTeamId ||
      g.orange_season_team_id === seasonTeamId
    ) {
      if (cutoff && !onOrBefore(g.played_at, cutoff)) continue;
      teamGames.push(g);
    }
  }

  // Completed regular-season series involving this team.
  const teamMatches = (indexes.matchesBySeasonTeamId.get(seasonTeamId) ?? [])
    .filter(isCompletedMatch)
    .filter((m) => {
      const phase = (m.phase ?? "").trim().toLowerCase();
      return !EXCLUDED_PHASES.has(phase);
    })
    .filter((m) => {
      if (!cutoff) return true;
      return onOrBefore(m.completed_at, cutoff);
    });

  let seriesWins = 0;
  let seriesLosses = 0;
  for (const m of teamMatches) {
    if (m.winner_season_team_id === seasonTeamId) seriesWins++;
    else seriesLosses++;
  }
  const seriesPlayed = teamMatches.length;

  let gameWins = 0;
  let gameLosses = 0;
  let goalsFor = 0;
  let goalsAgainst = 0;
  for (const g of teamGames) {
    goalsFor += teamGoalsFor(g, seasonTeamId);
    goalsAgainst += teamGoalsAgainst(g, seasonTeamId);
    if (g.winner_season_team_id === seasonTeamId) gameWins++;
    else if (g.winner_season_team_id) gameLosses++;
  }
  const gamesPlayed = teamGames.length;
  const goalDifferential = goalsFor - goalsAgainst;

  // Player-derived totals over covered games (games with ≥1 stat row for this
  // team). Substitute rows count; duplicate rows are deduped per player per
  // game so a duplicated stat row never inflates a total.
  const statsByGame = indexes.statisticsByGameId;
  let coveredGames = 0;
  let playerScore = 0;
  let assists = 0;
  let saves = 0;
  let shots = 0;
  let playerGoals = 0;
  for (const g of teamGames) {
    const rows = statsByGame.get(g.id) ?? [];
    const teamRows = rows.filter((r) => r.season_team_id === seasonTeamId);
    if (teamRows.length === 0) continue; // no detailed stats for this game
    coveredGames++;
    const seen = new Set<string>();
    for (const r of teamRows) {
      if (seen.has(r.player_id)) continue; // dedupe duplicate rows
      seen.add(r.player_id);
      playerScore += r.score;
      assists += r.assists;
      saves += r.saves;
      shots += r.shots;
      playerGoals += r.goals;
    }
  }

  // Strength of schedule: mean opponent series win % over completed
  // regular-season series (opponent win % excludes games vs. this team).
  // Opponent records are computed through the SAME cutoff so a historical
  // publication's SoS reflects opponents' records at that time, not later.
  const oppWinPcts: number[] = [];
  for (const m of teamMatches) {
    const oppId =
      m.home_season_team_id === seasonTeamId
        ? m.away_season_team_id
        : m.home_season_team_id;
    if (!oppId) continue;
    const oppStats = opponentSeriesRecord(
      oppId,
      seasonTeamId,
      snap,
      indexes,
      cutoff,
    );
    if (oppStats.played > 0) oppWinPcts.push(oppStats.winPct);
  }
  const strengthOfSchedule =
    oppWinPcts.length > 0
      ? oppWinPcts.reduce((a, b) => a + b, 0) / oppWinPcts.length
      : null;

  // Coverage: detailed-stat availability over eligible completed games.
  const statCoverage = gamesPlayed > 0 ? coveredGames / gamesPlayed : null;
  // Result availability: fraction of completed series with ≥1 completed game.
  const seriesWithGames = teamMatches.filter((m) =>
    (indexes.gamesByMatchId.get(m.id) ?? []).some(isCompletedGame),
  ).length;
  const resultCoverage =
    seriesPlayed > 0 ? seriesWithGames / seriesPlayed : null;

  return {
    series_played: seriesPlayed,
    series_wins: seriesWins,
    series_losses: seriesLosses,
    series_win_pct: seriesPlayed > 0 ? (seriesWins / seriesPlayed) * 100 : null,
    games_played: gamesPlayed,
    games_wins: gameWins,
    games_losses: gameLosses,
    game_win_pct: gamesPlayed > 0 ? (gameWins / gamesPlayed) * 100 : null,
    goals_for: goalsFor,
    goals_against: goalsAgainst,
    goal_differential: goalDifferential,
    goals_per_game: gamesPlayed > 0 ? goalsFor / gamesPlayed : null,
    goals_against_per_game: gamesPlayed > 0 ? goalsAgainst / gamesPlayed : null,
    goal_differential_per_game:
      gamesPlayed > 0 ? goalDifferential / gamesPlayed : null,
    team_score_per_game: coveredGames > 0 ? playerScore / coveredGames : null,
    assists_per_game: coveredGames > 0 ? assists / coveredGames : null,
    saves_per_game: coveredGames > 0 ? saves / coveredGames : null,
    shots_per_game: coveredGames > 0 ? shots / coveredGames : null,
    shooting_percentage:
      shots > 0 ? shootingPercentage(playerGoals, shots) : null,
    strength_of_schedule: strengthOfSchedule,
    stat_coverage: statCoverage,
    result_coverage: resultCoverage,
  };
}

/** Phase set mirroring `collectEligibleRegularGames` exclusions. */
const EXCLUDED_PHASES = new Set([
  "playoff",
  "playoffs",
  "exhibition",
  "exhibitions",
  "draft",
  "spectator",
  "spectators",
]);

/**
 * Compute an opponent's series record over completed regular-season series,
 * EXCLUDING series against `excludeTeamId` (so the head-to-head does not
 * contaminate the opponent's strength). Returns a win % in 0–100. When
 * `cutoff` is set, only series completed on or before the cutoff are counted,
 * so a historical publication's SoS reflects opponents' records at that time.
 */
function opponentSeriesRecord(
  oppId: string,
  excludeTeamId: string,
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
  cutoff?: string | null,
): { played: number; winPct: number } {
  const oppMatches = (indexes.matchesBySeasonTeamId.get(oppId) ?? [])
    .filter(isCompletedMatch)
    .filter((m) => {
      const phase = (m.phase ?? "").trim().toLowerCase();
      return !EXCLUDED_PHASES.has(phase);
    })
    .filter((m) => {
      // Exclude the head-to-head with this team.
      const other =
        m.home_season_team_id === oppId
          ? m.away_season_team_id
          : m.home_season_team_id;
      return other !== excludeTeamId;
    })
    .filter((m) => {
      if (!cutoff) return true;
      return onOrBefore(m.completed_at, cutoff);
    });
  let wins = 0;
  for (const m of oppMatches) {
    if (m.winner_season_team_id === oppId) wins++;
  }
  const played = oppMatches.length;
  return {
    played,
    winPct: played > 0 ? (wins / played) * 100 : 0,
  };
}

// Re-export for callers that build fixtures from raw snapshot pieces.
export { collectEligibleRegularGames, safeDiv };
export type { PubMatch };
