import { describe, it, expect } from "vitest";
import {
  collectParticipation,
  collectTeamGameDenominators,
  resolveParticipationDenominator,
} from "@/lib/league/awardEligibility";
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

/**
 * Shared synthetic fixture builders for awardEligibility tests. Snapshots are
 * synthetic and explicitly labeled as such; no production records are changed.
 */

const SEASON_ID = "s1";

export function mkSnapshot(opts: {
  games: PubGame[];
  stats: PubStat[];
  players?: PubPlayer[];
  teams?: PubTeam[];
  seasonTeams?: PubSeasonTeam[];
  memberships?: PubMembership[];
}): { snap: PublicSnapshot; indexes: SnapshotIndexes } {
  const seasons: PubSeason[] = [
    { id: SEASON_ID, name: "Season 8", season_number: 8, status: "active" },
  ];
  const seenMatch = new Set<string>();
  const matches: PubMatch[] = [];
  for (const g of opts.games) {
    if (seenMatch.has(g.match_id)) continue;
    seenMatch.add(g.match_id);
    matches.push({
      id: g.match_id,
      season_id: SEASON_ID,
      match_code: g.match_id,
      phase: "regular",
      group_code: "A",
      round_number: 1,
      round_name: null,
      bracket_side: null,
      bracket_position: null,
      home_season_team_id: null,
      away_season_team_id: null,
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
  const snap: PublicSnapshot = {
    seasons,
    selectedSeasonId: SEASON_ID,
    teams: opts.teams ?? [],
    seasonTeams: opts.seasonTeams ?? [],
    players: opts.players ?? [],
    accounts: [] as PubAccount[],
    memberships: opts.memberships ?? [],
    matches,
    games: opts.games,
    stats: opts.stats,
    transactions: [] as PubTransaction[],
  };
  return { snap, indexes: buildIndexes(snap) };
}

let _gid = 0;
export function resetGid() {
  _gid = 0;
}

export function mkGame(
  blueTeam: string,
  orangeTeam: string,
  matchId?: string,
  pub: string = "published",
): PubGame {
  _gid++;
  const id = `g${_gid}`;
  return {
    id,
    match_id: matchId ?? id,
    game_number: 1,
    blue_season_team_id: blueTeam,
    orange_season_team_id: orangeTeam,
    blue_score: 2,
    orange_score: 1,
    winner_season_team_id: blueTeam,
    status: "completed",
    played_at: null,
    duration_seconds: null,
    overtime_seconds: null,
    publication_state: pub,
    result_source: "replay",
  };
}

export function mkStat(
  gameId: string,
  playerId: string,
  teamId: string,
): PubStat {
  return {
    id: `${gameId}-${playerId}`,
    game_id: gameId,
    player_id: playerId,
    season_team_id: teamId,
    score: 100,
    goals: 1,
    assists: 0,
    saves: 0,
    shots: 2,
    is_mvp: false,
    demolitions_inflicted: null,
  };
}

export function players(ids: string[]): PubPlayer[] {
  return ids.map((id) => ({
    id,
    display_name: id,
    slug: id,
    discord_username: null,
    official_jwrl_rating: null,
    country_code: null,
  }));
}

export function seasonTeams(ids: string[]): PubSeasonTeam[] {
  return ids.map((id) => ({
    id,
    season_id: SEASON_ID,
    team_id: id,
    group_code: "A",
    group_seed: 1,
    playoff_seed: null,
  }));
}

export function teams(ids: string[]): PubTeam[] {
  return ids.map((id) => ({
    id,
    name: id,
    slug: id,
    abbreviation: id.toUpperCase().slice(0, 3),
    logo_url: null,
    primary_color: null,
    secondary_color: null,
  }));
}

/** Build a 3v3 fixture: `games` games for `team` vs `opp`, target player `pid`
 *  participating in `playerGames` of them across `series` distinct matches. */
export function buildFixture(opts: {
  team: string;
  opp: string;
  pid: string;
  playerGames: number;
  games: number;
  series: number;
  pub?: string;
}): { snap: PublicSnapshot; indexes: SnapshotIndexes } {
  const { team, opp, pid, playerGames, games, series } = opts;
  const gamesArr: PubGame[] = [];
  const statsArr: PubStat[] = [];
  const gamesPerSeries = Math.ceil(games / series);
  // Distribute the player's appearances across series so the series count
  // reflects participation spread, not consecutive front-loading.
  const perSeries = Array.from({ length: series }, () => 0);
  for (let i = 0; i < playerGames; i++) perSeries[i % series]++;
  let gi = 0;
  for (let s = 0; s < series; s++) {
    const matchId = `m${s + 1}`;
    let playedThisSeries = 0;
    for (let k = 0; k < gamesPerSeries && gi < games; k++, gi++) {
      const g = mkGame(team, opp, matchId, opts.pub ?? "published");
      gamesArr.push(g);
      if (playedThisSeries < perSeries[s]) {
        statsArr.push(mkStat(g.id, pid, team));
        playedThisSeries++;
      }
      statsArr.push(mkStat(g.id, `${team}-t1`, team));
      statsArr.push(mkStat(g.id, `${team}-t2`, team));
      statsArr.push(mkStat(g.id, `${opp}-o1`, opp));
      statsArr.push(mkStat(g.id, `${opp}-o2`, opp));
      statsArr.push(mkStat(g.id, `${opp}-o3`, opp));
    }
  }
  return mkSnapshot({
    games: gamesArr,
    stats: statsArr,
    players: players([
      pid,
      `${team}-t1`,
      `${team}-t2`,
      `${opp}-o1`,
      `${opp}-o2`,
      `${opp}-o3`,
    ]),
    teams: teams([team, opp]),
    seasonTeams: seasonTeams([team, opp]),
  });
}

export {
  collectParticipation,
  collectTeamGameDenominators,
  resolveParticipationDenominator,
};
