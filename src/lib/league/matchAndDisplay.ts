/**
 * Match resolution, player leaderboard, team history, and display helpers
 * for the public portal (pure, no network requests).
 */
import type {
  PublicSnapshot,
  SnapshotIndexes,
  PubMatch,
  PubPlayer,
  PubTeam,
  PubAccount,
} from "@/lib/supabase/publicSnapshotTypes";
import {
  shootingPercentage,
  isCompletedGame,
  completedGameWinner,
  isCompletedMatch,
} from "./publicStatsHelpers";
import { computePlayerSeasonStats } from "./playerStats";

/* ── match resolution ── */

export interface MatchGameStatRow {
  playerId: string;
  seasonTeamId: string | null;
  score: number;
  goals: number;
  assists: number;
  saves: number;
  shots: number;
  isMvp: boolean;
  /**
   * Verified demolitions inflicted in this game (0.3.0 / migration 004).
   * `null` = unavailable/unsupported/unknown/absent (never 0); `0` = a verified
   * real zero. A game-level "partial" status does not erase a player's own
   * verified value — each stat row carries its own verified/non-null value.
   */
  demolitionsInflicted: number | null;
  /** Verified demolitions taken in this game. Same null/zero semantics. */
  demolitionsTaken: number | null;
}

export interface ResolvedMatchGame {
  gameId: string;
  gameNumber: number;
  blueSeasonTeamId: string | null;
  orangeSeasonTeamId: string | null;
  blueScore: number | null;
  orangeScore: number | null;
  winnerSeasonTeamId: string | null;
  overtime: boolean;
  durationSeconds: number | null;
  playedAt: string | null;
  blueStats: MatchGameStatRow[];
  orangeStats: MatchGameStatRow[];
  hasStats: boolean;
}

export interface ResolvedMatch {
  match: PubMatch | null;
  games: ResolvedMatchGame[];
  homeSeriesWins: number;
  awaySeriesWins: number;
  winnerSeasonTeamId: string | null;
}

export function resolveMatch(
  matchId: string,
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): ResolvedMatch {
  const match = indexes.matchesById.get(matchId) ?? null;
  const games = (indexes.gamesByMatchId.get(matchId) ?? [])
    .filter(isCompletedGame)
    .sort((a, b) => a.game_number - b.game_number)
    .map<ResolvedMatchGame>((g) => {
      const stats = indexes.statisticsByGameId.get(g.id) ?? [];
      const blueStats: MatchGameStatRow[] = [];
      const orangeStats: MatchGameStatRow[] = [];
      for (const s of stats) {
        const row: MatchGameStatRow = {
          playerId: s.player_id,
          seasonTeamId: s.season_team_id,
          score: s.score,
          goals: s.goals,
          assists: s.assists,
          saves: s.saves,
          shots: s.shots,
          isMvp: s.is_mvp,
          // Verified demolitions from the nullable columns. undefined (absent
          // pre-migration) is normalized to null so the UI shows "—".
          demolitionsInflicted: s.demolitions_inflicted ?? null,
          demolitionsTaken: s.demolitions_taken ?? null,
        };
        if (s.season_team_id === g.blue_season_team_id) blueStats.push(row);
        else if (s.season_team_id === g.orange_season_team_id)
          orangeStats.push(row);
      }
      blueStats.sort((a, b) => b.score - a.score);
      orangeStats.sort((a, b) => b.score - a.score);
      return {
        gameId: g.id,
        gameNumber: g.game_number,
        blueSeasonTeamId: g.blue_season_team_id,
        orangeSeasonTeamId: g.orange_season_team_id,
        blueScore: g.blue_score,
        orangeScore: g.orange_score,
        winnerSeasonTeamId: completedGameWinner(g),
        overtime: (g.overtime_seconds ?? 0) > 0,
        durationSeconds: g.duration_seconds,
        playedAt: g.played_at,
        blueStats,
        orangeStats,
        hasStats: blueStats.length > 0 || orangeStats.length > 0,
      };
    });

  return {
    match,
    games,
    homeSeriesWins: match?.home_series_wins ?? 0,
    awaySeriesWins: match?.away_series_wins ?? 0,
    winnerSeasonTeamId: match?.winner_season_team_id ?? null,
  };
}

/* ── player leaderboard ── */

export interface PlayerLeaderRow {
  playerId: string;
  displayName: string;
  slug: string | null;
  gamerTag: string | null;
  platform: string | null;
  teamId: string | null;
  role: string | null;
  gamesPlayed: number;
  totalScore: number;
  avgScore: number;
  goals: number;
  avgGoals: number;
  assists: number;
  avgAssists: number;
  saves: number;
  avgSaves: number;
  shots: number;
  avgShots: number;
  shootingPercentage: number;
  mvps: number;
  /**
   * Verified demolitions (parser 0.3.0 / migration 004) for leaderboard cards &
   * the All Player Stats table. `null` = no verified sample (unavailable);
   * `0` = a verified real zero. Averages divide by verified-sample games for
   * that metric. Eligibility for demolition leaderboards uses covered games.
   */
  demolitionsInflicted: number | null;
  demolitionsTaken: number | null;
  avgDemosInflicted: number | null;
  avgDemosTaken: number | null;
  demosGamesWithVerified: number;
}

export function computePlayerLeaderboard(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): PlayerLeaderRow[] {
  const accountByPlayer = new Map<
    string,
    { username: string; platform: string }
  >();
  for (const a of snap.accounts) {
    if (!accountByPlayer.has(a.player_id)) {
      accountByPlayer.set(a.player_id, {
        username: a.current_username,
        platform: a.platform,
      });
    }
  }

  const rows: PlayerLeaderRow[] = [];
  for (const p of snap.players) {
    const stats = computePlayerSeasonStats(p.id, snap, indexes);
    const acct = accountByPlayer.get(p.id);
    rows.push({
      playerId: p.id,
      displayName: p.display_name,
      slug: p.slug,
      gamerTag: acct?.username ?? null,
      platform: acct?.platform ?? null,
      teamId: stats.currentSeasonTeamId,
      role: stats.role,
      gamesPlayed: stats.gamesPlayed,
      totalScore: stats.totalScore,
      avgScore: stats.avgScore,
      goals: stats.goals,
      avgGoals: stats.avgGoals,
      assists: stats.assists,
      avgAssists: stats.avgAssists,
      saves: stats.saves,
      avgSaves: stats.avgSaves,
      shots: stats.shots,
      avgShots: stats.avgShots,
      shootingPercentage: stats.shootingPercentage,
      mvps: stats.mvps,
      demolitionsInflicted: stats.demolitionsInflicted,
      demolitionsTaken: stats.demolitionsTaken,
      avgDemosInflicted: stats.avgDemosInflicted,
      avgDemosTaken: stats.avgDemosTaken,
      demosGamesWithVerified: stats.demosGamesWithVerified,
    });
  }
  return rows;
}

/* ── team history ── */

export interface TeamHistoryEntry {
  seasonTeamId: string | null;
  role: string | null;
  isCaptain: boolean;
  joinedAt: string | null;
  endedAt: string | null;
  isActive: boolean;
  source: "membership" | "transaction";
  transactionType: string | null;
}

export function computePlayerTeamHistory(
  playerId: string,
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): TeamHistoryEntry[] {
  const entries: TeamHistoryEntry[] = [];
  const mems = indexes.membershipsByPlayerId.get(playerId) ?? [];
  for (const m of mems) {
    entries.push({
      seasonTeamId: m.season_team_id,
      role: m.membership_role,
      isCaptain: m.is_captain,
      joinedAt: m.joined_at,
      endedAt: m.ended_at,
      isActive:
        (m.membership_status ?? "").toLowerCase() === "active" &&
        m.ended_at === null,
      source: "membership",
      transactionType: null,
    });
  }
  for (const t of snap.transactions) {
    if (t.player_id !== playerId) continue;
    entries.push({
      // Transactions store season_team ids (from_season_team_id /
      // to_season_team_id), not global team ids.
      seasonTeamId: t.to_season_team_id,
      role: null,
      isCaptain: false,
      joinedAt: t.effective_at,
      endedAt: null,
      isActive: false,
      source: "transaction",
      transactionType: t.transaction_type,
    });
  }
  entries.sort((a, b) => (b.joinedAt ?? "").localeCompare(a.joinedAt ?? ""));
  return entries;
}

/* ── display helpers ── */

/**
 * Resolve display values from a *global* team id (teams.id). Distinct from
 * the season_team helpers below, which take a season_team UUID. Falls back
 * gracefully when the team is not in the snapshot.
 */
export function teamNameForTeamId(
  teamId: string | null | undefined,
  indexes: SnapshotIndexes,
): string {
  if (!teamId) return "—";
  return indexes.teamsById.get(teamId)?.name ?? "—";
}

export function teamAbbrevForTeamId(
  teamId: string | null | undefined,
  indexes: SnapshotIndexes,
): string {
  if (!teamId) return "—";
  return indexes.teamsById.get(teamId)?.abbreviation ?? "—";
}

export function teamColorForTeamId(
  teamId: string | null | undefined,
  indexes: SnapshotIndexes,
): string {
  if (!teamId) return "#365B9C";
  return indexes.teamsById.get(teamId)?.primary_color ?? "#365B9C";
}

export function teamLogoForTeamId(
  teamId: string | null | undefined,
  indexes: SnapshotIndexes,
): string | undefined {
  if (!teamId) return undefined;
  return indexes.teamsById.get(teamId)?.logo_url ?? undefined;
}

/**
 * Resolve display values from a *season_team* id (season_teams.id). The live
 * transactions table stores from_season_team_id / to_season_team_id, so
 * transaction history must resolve through season_teams → teams.
 */
export function teamNameForSeasonTeam(
  seasonTeamId: string | null | undefined,
  indexes: SnapshotIndexes,
): string {
  if (!seasonTeamId) return "—";
  const st = indexes.seasonTeamsById.get(seasonTeamId);
  const team = st ? indexes.teamsById.get(st.team_id) : undefined;
  return team?.name ?? "—";
}

export function teamAbbrevForSeasonTeam(
  seasonTeamId: string | null | undefined,
  indexes: SnapshotIndexes,
): string {
  if (!seasonTeamId) return "—";
  const st = indexes.seasonTeamsById.get(seasonTeamId);
  const team = st ? indexes.teamsById.get(st.team_id) : undefined;
  return team?.abbreviation ?? "—";
}

export function teamColorForSeasonTeam(
  seasonTeamId: string | null | undefined,
  indexes: SnapshotIndexes,
): string {
  if (!seasonTeamId) return "#365B9C";
  const st = indexes.seasonTeamsById.get(seasonTeamId);
  const team = st ? indexes.teamsById.get(st.team_id) : undefined;
  return team?.primary_color ?? "#365B9C";
}

export function teamLogoForSeasonTeam(
  seasonTeamId: string | null | undefined,
  indexes: SnapshotIndexes,
): string | undefined {
  if (!seasonTeamId) return undefined;
  const st = indexes.seasonTeamsById.get(seasonTeamId);
  const team = st ? indexes.teamsById.get(st.team_id) : undefined;
  return team?.logo_url ?? undefined;
}

export function teamSlugForSeasonTeam(
  seasonTeamId: string | null | undefined,
  indexes: SnapshotIndexes,
): string | null {
  if (!seasonTeamId) return null;
  const st = indexes.seasonTeamsById.get(seasonTeamId);
  const team = st ? indexes.teamsById.get(st.team_id) : undefined;
  return team?.slug ?? null;
}

export function playerDisplayName(
  playerId: string | null | undefined,
  indexes: SnapshotIndexes,
): string {
  if (!playerId) return "—";
  return indexes.playersById.get(playerId)?.display_name ?? "—";
}

export function playerSlug(
  playerId: string | null | undefined,
  indexes: SnapshotIndexes,
): string | null {
  if (!playerId) return null;
  return indexes.playersById.get(playerId)?.slug ?? null;
}

export function playerBySlug(
  slug: string,
  snap: PublicSnapshot,
): PubPlayer | null {
  return snap.players.find((p) => p.slug === slug) ?? null;
}

export function teamBySlug(slug: string, snap: PublicSnapshot): PubTeam | null {
  return snap.teams.find((t) => t.slug === slug) ?? null;
}

export function seasonTeamIdForTeam(
  teamId: string,
  snap: PublicSnapshot,
): string | null {
  const st = snap.seasonTeams.find((s) => s.team_id === teamId);
  return st?.id ?? null;
}

export function publicAccountForPlayer(
  playerId: string,
  snap: PublicSnapshot,
): PubAccount | null {
  const list = snap.accounts.filter((a) => a.player_id === playerId);
  if (list.length === 0) return null;
  return (
    list.find((a) => a.is_primary && a.verified_at) ??
    list.find((a) => a.is_primary) ??
    list.find((a) => a.verified_at) ??
    list[0]
  );
}

export function playerTeamInMatch(
  playerId: string,
  matchId: string,
  indexes: SnapshotIndexes,
): string | null {
  const stats = indexes.statisticsByPlayerId.get(playerId) ?? [];
  const games = indexes.gamesByMatchId.get(matchId) ?? [];
  const gameIds = new Set(games.map((g) => g.id));
  for (const s of stats) {
    if (gameIds.has(s.game_id) && s.season_team_id) return s.season_team_id;
  }
  return null;
}

export { shootingPercentage, isCompletedMatch };
