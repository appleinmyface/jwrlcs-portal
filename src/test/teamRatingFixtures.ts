/**
 * Fixture builders for the team offensive/defensive rating tests.
 * Pure snapshot construction — no assertions.
 */
import type {
  PublicSnapshot,
  PubMatch,
  PubGame,
  PubStat,
  PubPlayer,
  PubTeam,
  PubSeasonTeam,
  PubMembership,
} from "@/lib/supabase/publicSnapshotTypes";

function mkPlayer(id: string): PubPlayer {
  return {
    id,
    display_name: id,
    slug: id.toLowerCase(),
    discord_username: null,
    official_jwrl_rating: null,
    country_code: null,
  };
}
function mkTeam(id: string): PubTeam {
  return {
    id,
    name: id,
    slug: id.toLowerCase(),
    abbreviation: id.slice(0, 3),
    logo_url: null,
    primary_color: "#365B9C",
    secondary_color: null,
  };
}
function mkSeasonTeam(teamId: string): PubSeasonTeam {
  return {
    id: `st-${teamId}`,
    season_id: "s1",
    team_id: teamId,
    group_code: "A",
    group_seed: 1,
    playoff_seed: null,
  };
}
function mkMembership(playerId: string, st: string): PubMembership {
  return {
    id: `mem-${playerId}-${st}`,
    season_id: "s1",
    season_team_id: st,
    player_id: playerId,
    membership_role: "starter",
    membership_status: "active",
    is_captain: false,
    joined_at: "2026-01-01",
    ended_at: null,
  };
}
function mkMatch(
  id: string,
  homeSt: string,
  awaySt: string,
  winnerSt: string | null,
  phase = "regular",
): PubMatch {
  return {
    id,
    season_id: "s1",
    match_code: id,
    phase,
    group_code: "A",
    round_number: 1,
    round_name: null,
    bracket_side: null,
    bracket_position: null,
    home_season_team_id: homeSt,
    away_season_team_id: awaySt,
    home_source_match_id: null,
    away_source_match_id: null,
    home_source_outcome: null,
    away_source_outcome: null,
    is_bracket_reset: false,
    best_of: 5,
    scheduled_at: null,
    status: "completed",
    home_series_wins: null,
    away_series_wins: null,
    winner_season_team_id: winnerSt,
    completed_at: null,
    publication_state: "published",
    notes: null,
  };
}

export interface TeamStatInput {
  player: string;
  team: string;
  goals: number;
  assists: number;
  saves: number;
  shots: number;
  score?: number;
}
export interface TeamGameInput {
  id: string;
  matchId: string;
  blueTeam: string;
  orangeTeam: string;
  blueScore: number;
  orangeScore: number;
  stats: TeamStatInput[];
}

const stFor = (team: string) => `st-${team}`;

export function line(
  player: string,
  team: string,
  goals: number,
  assists: number,
  saves: number,
  shots: number,
  score = 100,
): TeamStatInput {
  return { player, team, goals, assists, saves, shots, score };
}

export function buildSnapshot(
  games: TeamGameInput[],
  players: string[],
  teams: string[],
  memberships?: Record<string, string>,
): PublicSnapshot {
  const pubPlayers = players.map(mkPlayer);
  const pubTeams = teams.map(mkTeam);
  const seasonTeams = teams.map(mkSeasonTeam);
  const members: PubMembership[] = [];
  for (const p of players) {
    const st = memberships?.[p] ?? stFor(teams[0]);
    members.push(mkMembership(p, st));
  }
  const matches: PubMatch[] = [];
  const pubGames: PubGame[] = [];
  const stats: PubStat[] = [];
  const seenMatches = new Set<string>();
  for (const g of games) {
    if (!seenMatches.has(g.matchId)) {
      seenMatches.add(g.matchId);
      const blueSt = stFor(g.blueTeam);
      const orangeSt = stFor(g.orangeTeam);
      const winner =
        g.blueScore > g.orangeScore
          ? blueSt
          : g.orangeScore > g.blueScore
            ? orangeSt
            : null;
      matches.push(mkMatch(g.matchId, blueSt, orangeSt, winner));
    }
    const blueSt = stFor(g.blueTeam);
    const orangeSt = stFor(g.orangeTeam);
    const winner =
      g.blueScore > g.orangeScore
        ? blueSt
        : g.orangeScore > g.blueScore
          ? orangeSt
          : null;
    pubGames.push({
      id: g.id,
      match_id: g.matchId,
      game_number: Number(g.id.replace(/\D/g, "")) || 1,
      blue_season_team_id: blueSt,
      orange_season_team_id: orangeSt,
      blue_score: g.blueScore,
      orange_score: g.orangeScore,
      winner_season_team_id: winner,
      status: "completed",
      played_at: "2026-01-01",
      duration_seconds: 300,
      overtime_seconds: null,
      publication_state: "published",
      result_source: "manual",
    });
    for (const s of g.stats) {
      stats.push({
        id: `${g.id}-${s.player}`,
        game_id: g.id,
        player_id: s.player,
        season_team_id: stFor(s.team),
        score: s.score ?? 100,
        goals: s.goals,
        assists: s.assists,
        saves: s.saves,
        shots: s.shots,
        is_mvp: s.goals > 0,
      });
    }
  }
  return {
    seasons: [{ id: "s1", name: "Season 7", season_number: 7, status: "active" }],
    selectedSeasonId: "s1",
    teams: pubTeams,
    seasonTeams,
    players: pubPlayers,
    accounts: [],
    memberships: members,
    matches,
    games: pubGames,
    stats,
    transactions: [],
  };
}

export { mkMatch, stFor };
export type { PubMatch, PubGame, PubStat };

/**
 * Build a league of `teamCount` teams in a round-robin: every pair of teams
 * plays `gamesPerMatchup` games in one distinct series (matchId per pair). Each
 * team therefore plays (teamCount−1) distinct series and (teamCount−1)×
 * gamesPerMatchup games. Every game is a complete 3v3 (3 distinct players per
 * team), so team + opponent shots are always measured.
 *
 * In a game between team i (blue) and team j (orange): i scores teamGoals[i],
 * j scores teamGoals[j]; i's shots = teamShots[i], j's shots = teamShots[j].
 * So goalsConcededPerGame[i] = mean of teamGoals[opponents], and
 * opponentShotsPerGame[i] = mean of teamShots[opponents].
 */
export function buildLeague(opts: {
  teamCount: number;
  gamesPerMatchup?: number;
  gamesPerTeam?: number;
  seriesPerTeam?: number;
  teamGoals?: number[];
  oppGoals?: number[];
  teamShots?: number[];
  oppShots?: number[];
}): PublicSnapshot {
  const teams = Array.from({ length: opts.teamCount }, (_, i) => `T${i + 1}`);
  const players: string[] = [];
  const memberships: Record<string, string> = {};
  for (const t of teams) {
    for (let p = 0; p < 3; p++) {
      const pid = `${t}P${p + 1}`;
      players.push(pid);
      memberships[pid] = stFor(t);
    }
  }

  const hasOppStats =
    opts.oppGoals !== undefined || opts.oppShots !== undefined;

  // Determine games-per-matchup: explicit value, or derive from
  // gamesPerTeam / seriesPerTeam so each team gets the requested total.
  const gamesPerMatchup =
    opts.gamesPerMatchup ??
    Math.max(
      1,
      Math.ceil(
        (opts.gamesPerTeam ?? 6) / Math.max(1, opts.seriesPerTeam ?? 1),
      ),
    );

  // For the "seriesPerTeam" variant, schedule only seriesPerTeam opponents per
  // team (first N opponents) so the per-team series count matches. When omitted
  // (or >= teamCount-1) fall back to full round-robin.
  const maxOpp =
    opts.seriesPerTeam != null && opts.seriesPerTeam < teams.length - 1
      ? opts.seriesPerTeam
      : teams.length - 1;

  const games: TeamGameInput[] = [];
  let gc = 0;
  for (let i = 0; i < teams.length; i++) {
    let seriesPlayed = 0;
    for (let j = i + 1; j < teams.length && seriesPlayed < maxOpp; j++) {
      const blue = teams[i];
      const orange = teams[j];
      const blueGoals = opts.teamGoals?.[i] ?? 2;
      // Opponent score = what team i concedes (oppGoals[i]) when provided;
      // otherwise the opponent's own scoring rate (teamGoals[j]).
      const orangeGoals = hasOppStats
        ? (opts.oppGoals?.[i] ?? 2)
        : (opts.teamGoals?.[j] ?? 2);
      const blueShots = opts.teamShots?.[i] ?? 6;
      // Opponent shots = what team i faces (oppShots[i]) when provided;
      // otherwise the opponent's own shot volume (teamShots[j]).
      const orangeShots = hasOppStats
        ? (opts.oppShots?.[i] ?? 6)
        : (opts.teamShots?.[j] ?? 6);
      for (let g = 0; g < gamesPerMatchup; g++) {
        games.push({
          id: `g${++gc}`,
          matchId: `m-${i}-${j}`,
          blueTeam: blue,
          orangeTeam: orange,
          blueScore: blueGoals,
          orangeScore: orangeGoals,
          stats: [
            line(`${blue}P1`, blue, blueGoals, 0, 0, blueShots),
            line(`${blue}P2`, blue, 0, 0, 0, 0),
            line(`${blue}P3`, blue, 0, 0, 0, 0),
            line(`${orange}P1`, orange, orangeGoals, 0, 0, orangeShots),
            line(`${orange}P2`, orange, 0, 0, 0, 0),
            line(`${orange}P3`, orange, 0, 0, 0, 0),
          ],
        });
      }
      seriesPlayed++;
    }
  }
  return buildSnapshot(games, players, teams, memberships);
}
