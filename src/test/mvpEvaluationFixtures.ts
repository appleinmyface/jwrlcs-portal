/**
 * Shared synthetic fixture builders for the QA MVP evaluation end-to-end tests.
 *
 * These fixtures are SYNTHETIC and explicitly labeled as such. No production
 * records are changed. Values are hand-calculated to exercise the MVP
 * statistical ranking path.
 */

import {
  buildIndexes,
  type PublicSnapshot,
  type SnapshotIndexes,
  type PubGame,
  type PubStat,
  type PubMatch,
  type PubSeasonTeam,
  type PubPlayer,
  type PubTeam,
  type PubSeason,
  type PubMembership,
  type PubAccount,
  type PubTransaction,
} from "@/lib/supabase/publicSnapshotTypes";

const SEASON_ID = "s1";

/** A single player's stat profile for one game. */
export interface PlayerStatSpec {
  playerId: string;
  /** goals, assists, saves, score, shots */
  goals: number;
  assists: number;
  saves: number;
  score: number;
  shots: number;
  /** Optional verified demolition count for this appearance. */
  demolitions_inflicted?: number;
  /** Optional demolition provenance source for this appearance. */
  demolitions_inflicted_source?: string;
}

/** A team's three-player stat spec for one game. */
export interface TeamGameSpec {
  team: string;
  stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec];
}

/** A single game: two teams, each with three players, plus the winner. */
export interface GameSpec {
  blue: TeamGameSpec;
  orange: TeamGameSpec;
  matchId: string;
  /** Which team won this game: "blue" | "orange" | null (no winner). */
  winner: "blue" | "orange" | null;
  /** Override publication state (default "published"). */
  pub?: string;
  /** Official blue team goals (authoritative game score). Default 0. */
  blueScore?: number;
  /** Official orange team goals (authoritative game score). Default 0. */
  orangeScore?: number;
}

let _gid = 0;

export function resetGid() {
  _gid = 0;
}

function mkGame(spec: GameSpec): PubGame {
  _gid++;
  const id = `g${_gid}`;
  const winnerTeam =
    spec.winner === "blue"
      ? spec.blue.team
      : spec.winner === "orange"
        ? spec.orange.team
        : null;
  return {
    id,
    match_id: spec.matchId,
    game_number: 1,
    blue_season_team_id: spec.blue.team,
    orange_season_team_id: spec.orange.team,
    blue_score: spec.blueScore ?? 0,
    orange_score: spec.orangeScore ?? 0,
    winner_season_team_id: winnerTeam,
    status: "completed",
    played_at: null,
    duration_seconds: null,
    overtime_seconds: null,
    publication_state: spec.pub ?? "published",
    result_source: "replay",
  };
}

function mkStat(gameId: string, s: PlayerStatSpec, teamId: string): PubStat {
  return {
    id: `${gameId}-${s.playerId}`,
    game_id: gameId,
    player_id: s.playerId,
    season_team_id: teamId,
    score: s.score,
    goals: s.goals,
    assists: s.assists,
    saves: s.saves,
    shots: s.shots,
    is_mvp: false,
    demolitions_inflicted: s.demolitions_inflicted ?? null,
    demolitions_inflicted_source: s.demolitions_inflicted_source ?? null,
  };
}

/**
 * Build a snapshot from an explicit list of game specs. Each game must have
 * exactly 3 players per team (complete 3v3). This gives full control over
 * which players participate in which games and their exact statistics.
 */
export function buildMvpFixture(opts: {
  games: GameSpec[];
  players: string[];
  teams: string[];
}): { snap: PublicSnapshot; indexes: SnapshotIndexes } {
  const games: PubGame[] = [];
  const stats: PubStat[] = [];
  const seenMatch = new Set<string>();
  const matches: PubMatch[] = [];

  for (const spec of opts.games) {
    const g = mkGame(spec);
    games.push(g);
    stats.push(mkStat(g.id, spec.blue.stats[0], spec.blue.team));
    stats.push(mkStat(g.id, spec.blue.stats[1], spec.blue.team));
    stats.push(mkStat(g.id, spec.blue.stats[2], spec.blue.team));
    stats.push(mkStat(g.id, spec.orange.stats[0], spec.orange.team));
    stats.push(mkStat(g.id, spec.orange.stats[1], spec.orange.team));
    stats.push(mkStat(g.id, spec.orange.stats[2], spec.orange.team));

    if (!seenMatch.has(spec.matchId)) {
      seenMatch.add(spec.matchId);
      matches.push({
        id: spec.matchId,
        season_id: SEASON_ID,
        match_code: spec.matchId,
        phase: "regular",
        group_code: "A",
        round_number: 1,
        round_name: null,
        bracket_side: null,
        bracket_position: null,
        home_season_team_id: spec.blue.team,
        away_season_team_id: spec.orange.team,
        home_source_match_id: null,
        away_source_match_id: null,
        home_source_outcome: null,
        away_source_outcome: null,
        is_bracket_reset: false,
        best_of: 7,
        scheduled_at: null,
        status: "completed",
        home_series_wins: null,
        away_series_wins: null,
        winner_season_team_id: null,
        completed_at: null,
        publication_state: "published",
        notes: null,
      });
    }
  }

  for (const m of matches) {
    const played = games.filter((g) => g.match_id === m.id);
    const home = played.filter(
      (g) => g.winner_season_team_id === m.home_season_team_id,
    ).length;
    m.home_series_wins = home;
    m.away_series_wins = played.length - home;
    m.winner_season_team_id =
      home === m.away_series_wins
        ? null
        : home > m.away_series_wins
          ? m.home_season_team_id
          : m.away_season_team_id;
  }

  const seasons: PubSeason[] = [
    { id: SEASON_ID, name: "Season 8", season_number: 8, status: "active" },
  ];
  const playerArr: PubPlayer[] = opts.players.map((id) => ({
    id,
    display_name: id,
    slug: id,
    discord_username: null,
    official_jwrl_rating: null,
    country_code: null,
  }));
  const teamArr: PubTeam[] = opts.teams.map((id) => ({
    id,
    name: id,
    slug: id,
    abbreviation: id.toUpperCase().slice(0, 3),
    logo_url: null,
    primary_color: null,
    secondary_color: null,
  }));
  const seasonTeamArr: PubSeasonTeam[] = opts.teams.map((id) => ({
    id,
    season_id: SEASON_ID,
    team_id: id,
    group_code: "A",
    group_seed: 1,
    playoff_seed: null,
  }));

  const snap: PublicSnapshot = {
    seasons,
    selectedSeasonId: SEASON_ID,
    teams: teamArr,
    seasonTeams: seasonTeamArr,
    players: playerArr,
    accounts: [] as PubAccount[],
    memberships: [] as PubMembership[],
    matches,
    games,
    stats,
    transactions: [] as PubTransaction[],
  };
  return { snap, indexes: buildIndexes(snap) };
}

/** A uniform stat spec (same values every game) for convenience. */
export function uniform(
  playerId: string,
  goals: number,
  assists: number,
  saves: number,
  score: number,
  shots: number,
  demolitions?: number,
  demolitionSource?: string,
): PlayerStatSpec {
  return {
    playerId,
    goals,
    assists,
    saves,
    score,
    shots,
    demolitions_inflicted: demolitions,
    demolitions_inflicted_source: demolitionSource,
  };
}

/**
 * Build N games for a team across `series` distinct matches, with each game
 * using the provided 3-player stat specs for both teams. The target team plays
 * `opp` in every game. Returns the game specs.
 */
export function buildSeriesGames(opts: {
  team: string;
  opp: string;
  teamStats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec];
  oppStats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec];
  games: number;
  series: number;
  /** Which team wins each game. */
  winner: "blue" | "orange";
  /** Optional: skip the target player in specific game indices (0-based). */
  skipPlayerInGames?: Set<number>;
  /** The target player's playerId (for skip logic). */
  targetPlayer?: string;
}): GameSpec[] {
  const { team, opp, teamStats, oppStats, games, series, winner } = opts;
  const gamesPerSeries = Math.ceil(games / series);
  const out: GameSpec[] = [];
  let gi = 0;
  for (let s = 0; s < series; s++) {
    const matchId = `m${s + 1}`;
    for (let k = 0; k < gamesPerSeries && gi < games; k++, gi++) {
      let blueStats = teamStats;
      if (opts.skipPlayerInGames?.has(gi) && opts.targetPlayer) {
        // Replace the target player with a substitute who has the same stats
        // but a different ID, so the target misses this game.
        blueStats = teamStats.map((st) =>
          st.playerId === opts.targetPlayer
            ? { ...st, playerId: `${opts.targetPlayer}-sub` }
            : st,
        ) as [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec];
      }
      out.push({
        blue: { team, stats: blueStats },
        orange: { team: opp, stats: oppStats },
        matchId,
        winner,
      });
    }
  }
  return out;
}
