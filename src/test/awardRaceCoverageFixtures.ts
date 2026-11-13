/**
 * Shared fixture builders for the Best Playmaker / Defensive Player award
 * calculation + coverage tests. Pure snapshot construction — no assertions.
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
): PubMatch {
  return {
    id,
    season_id: "s1",
    match_code: id,
    phase: "regular",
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

export interface StatInput {
  player: string;
  team: string; // global team id ("T1"/"T2"); mapped to st-T1/st-T2
  goals: number;
  assists: number;
  saves: number;
  shots: number;
  score?: number;
  /** undefined = absent (treated as null); null = unknown; number = verified. */
  demos?: number | null;
}

export interface GameInput {
  id: string;
  matchId: string;
  blueTeam: string;
  orangeTeam: string;
  blueScore: number;
  orangeScore: number;
  stats: StatInput[];
}

export function fullGame(
  id: string,
  matchId: string,
  blueTeam: string,
  orangeTeam: string,
  blueScore: number,
  orangeScore: number,
  blue: StatInput[],
  orange: StatInput[],
): GameInput {
  return {
    id,
    matchId,
    blueTeam,
    orangeTeam,
    blueScore,
    orangeScore,
    stats: [...blue, ...orange],
  };
}

const stFor = (team: string) => `st-${team}`;

export function buildSnapshot(
  games: GameInput[],
  players: string[],
  teams: string[] = ["T1", "T2"],
): PublicSnapshot {
  const pubPlayers = players.map(mkPlayer);
  const pubTeams = teams.map(mkTeam);
  const seasonTeams = teams.map((t) => mkSeasonTeam(t));
  const members: PubMembership[] = [];
  players.forEach((p, i) => {
    const st = i < players.length / 2 ? stFor("T1") : stFor("T2");
    members.push(mkMembership(p, st));
  });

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
      const stat: PubStat = {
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
      };
      if (s.demos !== undefined) {
        stat.demolitions_inflicted = s.demos;
      }
      stats.push(stat);
    }
  }

  return {
    seasons: [{ id: "s1", name: "S8", season_number: 8, status: "active" }],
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

export interface QualifiedSpec {
  id: string;
  /** Number of appearances with verified demolition data. */
  demoGames: number;
  /** Demolitions inflicted in each verified game. */
  demosPerGame: number;
  /**
   * Optional per-appearance stat overrides for this player, used to give a
   * subject a clear core-performance edge so it stays inside the displayed top
   * five regardless of demolition volume. Defaults match the neutral baseline
   * (goals 1, assists 1, saves 1, shots 3).
   */
  goals?: number;
  assists?: number;
  saves?: number;
  shots?: number;
}

export interface FillerSpec {
  id: string;
  /** Number of appearances (below minGames keeps them ineligible). */
  games: number;
}

/**
 * Build a league where each `qualified` player has `series` appearances with
 * verified demolition data on `demoGames` of them. Up to 3 qualified players
 * are placed on T1 (blue), the rest on T2 (orange). Empty team slots are
 * filled with synthetic always-playing filler rows so each team has a
 * complete 3-row appearance. Core metrics are identical across qualified
 * players so the population is neutral except for demolition volume.
 */
export function buildCoverageFixture(opts: {
  games: number;
  series: number; // distinct matches
  qualified: QualifiedSpec[];
  fillers?: FillerSpec[];
}): PublicSnapshot {
  const games: GameInput[] = [];
  const allPlayers: string[] = [];
  for (const q of opts.qualified) allPlayers.push(q.id);
  for (const f of opts.fillers ?? []) allPlayers.push(f.id);

  for (let s = 0; s < opts.series; s++) {
    const mId = `m${s + 1}`;
    const gId = `g${s + 1}`;
    const blue: StatInput[] = [];
    const orange: StatInput[] = [];
    const blueQ = opts.qualified.slice(0, 3);
    const orangeQ = opts.qualified.slice(3, 6);
    for (const q of blueQ) {
      const hasDemo = s < q.demoGames;
      blue.push({
        player: q.id,
        team: "T1",
        goals: q.goals ?? 1,
        assists: q.assists ?? 1,
        saves: q.saves ?? 1,
        shots: q.shots ?? 3,
        score: 100,
        demos: hasDemo ? q.demosPerGame : null,
      });
    }
    for (const q of orangeQ) {
      const hasDemo = s < q.demoGames;
      orange.push({
        player: q.id,
        team: "T2",
        goals: q.goals ?? 1,
        assists: q.assists ?? 1,
        saves: q.saves ?? 1,
        shots: q.shots ?? 3,
        score: 100,
        demos: hasDemo ? q.demosPerGame : null,
      });
    }
    const fillers = opts.fillers ?? [];
    let fillerIdx = 0;
    // Always pad each team to a complete 3-row appearance so the opponent has
    // participating-player rows (and therefore a positive opponent-shot
    // denominator). A named filler plays its first `games` series. Otherwise a
    // synthetic row fills the slot; synthetic fillers use a per-game id so no
    // individual synthetic player accumulates enough appearances to qualify —
    // they remain valid opponent rows (zero-valued stats are real
    // observations, never treated as missing) without joining the qualified
    // population.
    while (blue.length < 3) {
      const f = fillerIdx < fillers.length ? fillers[fillerIdx] : null;
      fillerIdx++;
      const useFiller = f && s < f.games;
      blue.push({
        player: useFiller ? f!.id : `fillB${s}_${blue.length}`,
        team: "T1",
        goals: 0,
        assists: 0,
        saves: 0,
        shots: 2,
        score: 50,
      });
    }
    while (orange.length < 3) {
      const f = fillerIdx < fillers.length ? fillers[fillerIdx] : null;
      fillerIdx++;
      const useFiller = f && s < f.games;
      orange.push({
        player: useFiller ? f!.id : `fillO${s}_${orange.length}`,
        team: "T2",
        goals: 0,
        assists: 0,
        saves: 0,
        shots: 2,
        score: 50,
      });
    }
    for (const b of blue)
      if (!allPlayers.includes(b.player)) allPlayers.push(b.player);
    for (const o of orange)
      if (!allPlayers.includes(o.player)) allPlayers.push(o.player);

    games.push(fullGame(gId, mId, "T1", "T2", 3, 2, blue, orange));
  }

  return buildSnapshot(games, allPlayers);
}
