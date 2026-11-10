/**
 * Shared Star Player test fixture builders.
 *
 * Extracted from starPlayer.test.tsx so the test module stays within the
 * per-file size limit. Two teams (T1, T2); each spec player is rostered as a
 * starter and generates `games` stat rows. Opponent fillers keep each game's
 * team stat set complete. A stat row's season_team_id governs team attribution
 * (the trade test uses tradeRows to place a player's rows under a different
 * season_team_id). No real league results.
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

export function mkPlayer(id: string, mmr = 1500): PubPlayer {
  return {
    id,
    display_name: id,
    slug: id.toLowerCase(),
    discord_username: null,
    official_jwrl_rating: mmr,
    country_code: null,
  };
}
export function mkTeam(id: string): PubTeam {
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
export function mkSeasonTeam(teamId: string, groupCode = "A"): PubSeasonTeam {
  return {
    id: `st-${teamId}`,
    season_id: "s1",
    team_id: teamId,
    group_code: groupCode,
    group_seed: 1,
    playoff_seed: null,
  };
}
export function mkMatch(
  id: string,
  homeSt: string,
  awaySt: string,
  winnerSt: string | null = homeSt,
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
export function mkGame(
  id: string,
  matchId: string,
  blueSt: string,
  orangeSt: string,
  blueScore = 3,
  orangeScore = 2,
): PubGame {
  return {
    id,
    match_id: matchId,
    game_number: Number(id.replace(/\D/g, "")) || 1,
    blue_season_team_id: blueSt,
    orange_season_team_id: orangeSt,
    blue_score: blueScore,
    orange_score: orangeScore,
    winner_season_team_id: blueScore > orangeScore ? blueSt : orangeSt,
    status: "completed",
    played_at: "2026-01-01",
    duration_seconds: 300,
    overtime_seconds: null,
    publication_state: "published",
    result_source: "manual",
  };
}
export function mkStat(
  gameId: string,
  playerId: string,
  teamSt: string,
  goals: number,
  assists: number,
  saves: number,
  shots: number,
  score: number,
  opts?: { demInf?: number | null; demTak?: number | null },
): PubStat {
  return {
    id: `${gameId}-${playerId}`,
    game_id: gameId,
    player_id: playerId,
    season_team_id: teamSt,
    score,
    goals,
    assists,
    saves,
    shots,
    is_mvp: goals > 0,
    demolitions_inflicted: opts?.demInf,
    demolitions_taken: opts?.demTak,
  };
}
export function mkMembership(
  playerId: string,
  st: string,
  role: "starter" | "substitute" = "starter",
  opts?: { ended?: boolean; captain?: boolean },
): PubMembership {
  return {
    id: `mem-${playerId}-${st}`,
    season_id: "s1",
    season_team_id: st,
    player_id: playerId,
    membership_role: role,
    membership_status: "active",
    is_captain: opts?.captain ?? false,
    joined_at: "2026-01-01",
    ended_at: opts?.ended ? "2026-02-01" : null,
  };
}

export interface StarPlayerSpec {
  id: string;
  goals?: number;
  assists?: number;
  saves?: number;
  shots?: number;
  score?: number;
  games: number;
  mmr?: number;
  captain?: boolean;
  demInf?: number | null;
  demTak?: number | null;
}

export interface StarBuildOpts {
  t1?: StarPlayerSpec[];
  t2?: StarPlayerSpec[];
  tradeRows?: Array<{
    playerId: string;
    fromTeamSt: string;
    games: number;
    goals?: number;
    assists?: number;
    saves?: number;
    shots?: number;
    score?: number;
  }>;
  phase?: string;
}

export function buildStarSnapshot(opts: StarBuildOpts = {}): PublicSnapshot {
  const teams = [mkTeam("T1"), mkTeam("T2")];
  const seasonTeams = [mkSeasonTeam("T1"), mkSeasonTeam("T2")];
  const stA = "st-T1";
  const stB = "st-T2";
  const members: PubMembership[] = [];
  const matches: PubMatch[] = [];
  const games: PubGame[] = [];
  const stats: PubStat[] = [];

  const t1Specs = opts.t1 ?? [];
  const t2Specs = opts.t2 ?? [];
  const maxGames = Math.max(
    1,
    ...t1Specs.map((s) => s.games),
    ...t2Specs.map((s) => s.games),
    ...(opts.tradeRows ?? []).map((s) => s.games),
    0,
  );

  const t1Fillers = ["F1", "F2", "F3"];
  const t2Fillers = ["F4", "F5", "F6"];
  t1Fillers.forEach((p) => members.push(mkMembership(p, stA, "starter")));
  t2Fillers.forEach((p) => members.push(mkMembership(p, stB, "starter")));

  for (const s of t1Specs)
    members.push(mkMembership(s.id, stA, "starter", { captain: s.captain }));
  for (const s of t2Specs)
    members.push(mkMembership(s.id, stB, "starter", { captain: s.captain }));

  const gameSpecs: { gameId: string; matchId: string }[] = [];
  for (let g = 0; g < maxGames; g++)
    gameSpecs.push({ gameId: `g${g + 1}`, matchId: `M${g + 1}` });
  const seenMatch = new Set<string>();
  for (const { matchId } of gameSpecs) {
    if (seenMatch.has(matchId)) continue;
    seenMatch.add(matchId);
    matches.push(mkMatch(matchId, stA, stB, stA, opts.phase));
  }
  for (const { gameId, matchId } of gameSpecs)
    games.push(mkGame(gameId, matchId, stA, stB));

  for (const { gameId } of gameSpecs) {
    t1Fillers.forEach((p, i) =>
      stats.push(mkStat(gameId, p, stA, 1, 1, 1, 6, 100 + i)),
    );
    t2Fillers.forEach((p, i) =>
      stats.push(mkStat(gameId, p, stB, 0, 1, 2, 6, 90 + i)),
    );
  }

  const addSpec = (s: StarPlayerSpec, teamSt: string) => {
    for (let g = 0; g < s.games; g++) {
      const { gameId } = gameSpecs[g];
      stats.push(
        mkStat(
          gameId,
          s.id,
          teamSt,
          s.goals ?? 0,
          s.assists ?? 0,
          s.saves ?? 0,
          s.shots ?? 6,
          s.score ?? 100,
          { demInf: s.demInf, demTak: s.demTak },
        ),
      );
    }
  };
  for (const s of t1Specs) addSpec(s, stA);
  for (const s of t2Specs) addSpec(s, stB);

  for (const tr of opts.tradeRows ?? []) {
    for (let g = 0; g < tr.games; g++) {
      const { gameId } = gameSpecs[g];
      stats.push(
        mkStat(
          gameId,
          tr.playerId,
          tr.fromTeamSt,
          tr.goals ?? 0,
          tr.assists ?? 0,
          tr.saves ?? 0,
          tr.shots ?? 6,
          tr.score ?? 100,
        ),
      );
    }
  }

  const allIds = new Set<string>([
    ...t1Fillers,
    ...t2Fillers,
    ...t1Specs.map((s) => s.id),
    ...t2Specs.map((s) => s.id),
    ...(opts.tradeRows ?? []).map((s) => s.playerId),
  ]);

  return {
    seasons: [
      { id: "s1", name: "Season 8", season_number: 8, status: "active" },
    ],
    selectedSeasonId: "s1",
    teams,
    seasonTeams,
    players: Array.from(allIds).map((id) => {
      const spec = [...t1Specs, ...t2Specs].find((s) => s.id === id);
      return mkPlayer(id, spec?.mmr ?? 1500);
    }),
    accounts: [],
    memberships: members,
    matches,
    games,
    stats,
    transactions: [],
  };
}
