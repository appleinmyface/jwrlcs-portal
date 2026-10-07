/**
 * Statistics data loader + computation engine for JWRLCS.
 *
 * Loads games.csv and player_game_stats.csv, validates every row, and derives
 * all player totals, team totals, leaderboards, and series summaries from the
 * raw records. Nothing is hard-coded — correcting one record updates every
 * affected calculation.
 *
 * Historical team attribution is preserved: a player's stats are summed per
 * the team_id recorded on each individual player_game_stats row, so if a
 * player changes teams later, older stats remain with the original team.
 */

import Papa from "papaparse";
import type { Player, Team, Match } from "./types";
import type {
  GameRecord,
  PlayerGameStat,
  PlayerStatTotals,
  TeamStatTotals,
  GameScoreboardRow,
  ResolvedGame,
  SeriesSummary,
  StatCategory,
  LeaderboardCategory,
  ValidationIssue,
  ValidationReport,
} from "./statsTypes";

const DATA_BASE = "/data";

const GAME_FIELDS = [
  "season_id",
  "match_id",
  "game_number",
  "played_at",
  "round_number",
  "stage",
  "group_name",
  "team_a_id",
  "team_b_id",
  "team_a_score",
  "team_b_score",
  "overtime",
  "map",
  "status",
] as const;

const STAT_FIELDS = [
  "season_id",
  "match_id",
  "game_number",
  "team_id",
  "player_id",
  "score",
  "goals",
  "assists",
  "saves",
  "shots",
] as const;

/* ── parsing helpers ── */

function toStr(v: unknown): string {
  if (v === null || v === undefined) return "";
  return String(v).trim();
}

function toInt(v: unknown): number | null {
  const s = toStr(v);
  if (s === "") return null;
  const n = Number(s);
  return Number.isFinite(n) && /^\d+$/.test(s) ? Math.trunc(n) : null;
}

function toBool(v: unknown): boolean {
  const s = toStr(v).toLowerCase();
  return s === "true" || s === "1" || s === "yes" || s === "y" || s === "ot";
}

async function fetchCsv(file: string): Promise<Record<string, string>[]> {
  const url = `${DATA_BASE}/${file}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  if (!text.trim()) return [];
  const parsed = Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim(),
  });
  return parsed.data.map((row) => {
    const clean: Record<string, string> = {};
    for (const f of [...GAME_FIELDS, ...STAT_FIELDS]) clean[f] = toStr(row[f]);
    return clean;
  });
}

/* ── public loaders ── */

export async function loadGames(): Promise<GameRecord[]> {
  const rows = await fetchCsv("games.csv");
  const records: GameRecord[] = [];
  for (const r of rows) {
    const match_id = toStr(r.match_id);
    const game_number = toInt(r.game_number);
    const team_a_id = toStr(r.team_a_id);
    const team_b_id = toStr(r.team_b_id);
    if (!match_id || game_number === null || !team_a_id || !team_b_id) continue;
    records.push({
      season_id: toStr(r.season_id),
      match_id,
      game_number,
      played_at: toStr(r.played_at),
      round_number: toInt(r.round_number),
      stage: toStr(r.stage),
      group_name: toStr(r.group_name),
      team_a_id,
      team_b_id,
      team_a_score: toInt(r.team_a_score) ?? 0,
      team_b_score: toInt(r.team_b_score) ?? 0,
      overtime: toBool(r.overtime),
      map: toStr(r.map),
      status: toStr(r.status) || "Scheduled",
    });
  }
  return records;
}

export async function loadPlayerGameStats(): Promise<PlayerGameStat[]> {
  const rows = await fetchCsv("player_game_stats.csv");
  const records: PlayerGameStat[] = [];
  for (const r of rows) {
    const match_id = toStr(r.match_id);
    const game_number = toInt(r.game_number);
    const team_id = toStr(r.team_id);
    const player_id = toStr(r.player_id);
    if (!match_id || game_number === null || !team_id || !player_id) continue;
    records.push({
      season_id: toStr(r.season_id),
      match_id,
      game_number,
      team_id,
      player_id,
      score: toInt(r.score) ?? 0,
      goals: toInt(r.goals) ?? 0,
      assists: toInt(r.assists) ?? 0,
      saves: toInt(r.saves) ?? 0,
      shots: toInt(r.shots) ?? 0,
    });
  }
  return records;
}

/* ── validation ── */

export interface StatsValidationInput {
  games: GameRecord[];
  stats: PlayerGameStat[];
  players: Player[];
  teams: Team[];
  schedule: Match[];
}

export function validateStatsData(
  input: StatsValidationInput,
): ValidationReport {
  const issues: ValidationIssue[] = [];
  const playerIds = new Set(input.players.map((p) => p.discord_tag));
  const teamIds = new Set(input.teams.map((t) => t.team_id));
  const matchIds = new Set(input.schedule.map((m) => m.match_id));

  // Track valid (completed) games for stat matching
  const validGames = new Map<string, GameRecord>();
  const seenGameKeys = new Set<string>();

  for (const g of input.games) {
    const key = `${g.match_id}:${g.game_number}`;
    if (seenGameKeys.has(key)) {
      issues.push({
        severity: "error",
        source: "games",
        match_id: g.match_id,
        game_number: g.game_number,
        message: `Duplicate game record for ${key}`,
      });
      continue;
    }
    seenGameKeys.add(key);

    if (g.team_a_id === g.team_b_id) {
      issues.push({
        severity: "error",
        source: "games",
        match_id: g.match_id,
        game_number: g.game_number,
        message: "Team A and Team B cannot be the same",
      });
    }
    if (!teamIds.has(g.team_a_id)) {
      issues.push({
        severity: "error",
        source: "games",
        match_id: g.match_id,
        game_number: g.game_number,
        message: `Unknown team_a_id "${g.team_a_id}"`,
      });
    }
    if (!teamIds.has(g.team_b_id)) {
      issues.push({
        severity: "error",
        source: "games",
        match_id: g.match_id,
        game_number: g.game_number,
        message: `Unknown team_b_id "${g.team_b_id}"`,
      });
    }
    if (!matchIds.has(g.match_id)) {
      issues.push({
        severity: "warning",
        source: "games",
        match_id: g.match_id,
        game_number: g.game_number,
        message: `Match "${g.match_id}" not found in schedule`,
      });
    }

    const negatives = [g.team_a_score, g.team_b_score].filter((v) => v < 0);
    if (negatives.length) {
      issues.push({
        severity: "error",
        source: "games",
        match_id: g.match_id,
        game_number: g.game_number,
        message: "Game scores must be nonnegative",
      });
    }

    if (g.status.toLowerCase() === "completed") {
      validGames.set(key, g);
    }
  }

  // Validate player stat rows
  const seenStatKeys = new Set<string>();
  let validStatRows = 0;

  for (const s of input.stats) {
    const key = `${s.season_id}:${s.match_id}:${s.game_number}:${s.player_id}`;
    if (seenStatKeys.has(key)) {
      issues.push({
        severity: "error",
        source: "player_game_stats",
        match_id: s.match_id,
        game_number: s.game_number,
        player_id: s.player_id,
        message: `Duplicate player stat record for ${key}`,
      });
      continue;
    }
    seenStatKeys.add(key);

    if (!playerIds.has(s.player_id)) {
      issues.push({
        severity: "error",
        source: "player_game_stats",
        match_id: s.match_id,
        game_number: s.game_number,
        player_id: s.player_id,
        message: `Unknown player_id "${s.player_id}"`,
      });
      continue;
    }

    const gameKey = `${s.match_id}:${s.game_number}`;
    const game = validGames.get(gameKey);
    if (!game) {
      issues.push({
        severity: "warning",
        source: "player_game_stats",
        match_id: s.match_id,
        game_number: s.game_number,
        player_id: s.player_id,
        message: `No completed game record for ${gameKey}`,
      });
      continue;
    }

    if (s.team_id !== game.team_a_id && s.team_id !== game.team_b_id) {
      issues.push({
        severity: "error",
        source: "player_game_stats",
        match_id: s.match_id,
        game_number: s.game_number,
        player_id: s.player_id,
        message: `Player's team "${s.team_id}" is not in this game`,
      });
      continue;
    }

    const vals = [s.score, s.goals, s.assists, s.saves, s.shots];
    if (vals.some((v) => v < 0)) {
      issues.push({
        severity: "error",
        source: "player_game_stats",
        match_id: s.match_id,
        game_number: s.game_number,
        player_id: s.player_id,
        message: "Stat values must be nonnegative",
      });
      continue;
    }

    validStatRows++;

    // Check goals vs game score (warning, not auto-correct)
    const teamScore =
      s.team_id === game.team_a_id ? game.team_a_score : game.team_b_score;
    const teamGoals = input.stats
      .filter(
        (r) =>
          r.match_id === s.match_id &&
          r.game_number === s.game_number &&
          r.team_id === s.team_id,
      )
      .reduce((sum, r) => sum + r.goals, 0);
    if (teamGoals !== teamScore) {
      issues.push({
        severity: "warning",
        source: "player_game_stats",
        match_id: s.match_id,
        game_number: s.game_number,
        player_id: s.team_id,
        message: `Team goals (${teamGoals}) do not equal game score (${teamScore}) for ${s.team_id}`,
      });
    }
  }

  // Most recent played_at among completed games
  let last_updated: string | null = null;
  for (const g of input.games) {
    if (g.status.toLowerCase() === "completed" && g.played_at) {
      if (!last_updated || g.played_at.localeCompare(last_updated) > 0) {
        last_updated = g.played_at;
      }
    }
  }

  const error_count = issues.filter((i) => i.severity === "error").length;
  const warning_count = issues.filter((i) => i.severity === "warning").length;

  return {
    issues,
    error_count,
    warning_count,
    valid_games: validGames.size,
    valid_stat_rows: validStatRows,
    last_updated,
  };
}

/* ── computation ── */

export const LEADERBOARD_CATEGORIES: LeaderboardCategory[] = [
  { key: "score", label: "Total Score", per_game: false, is_percentage: false },
  {
    key: "points_per_game",
    label: "Points Per Game",
    per_game: true,
    is_percentage: false,
  },
  { key: "goals", label: "Goals", per_game: false, is_percentage: false },
  {
    key: "goals_per_game",
    label: "Goals Per Game",
    per_game: true,
    is_percentage: false,
  },
  { key: "assists", label: "Assists", per_game: false, is_percentage: false },
  {
    key: "assists_per_game",
    label: "Assists Per Game",
    per_game: true,
    is_percentage: false,
  },
  { key: "saves", label: "Saves", per_game: false, is_percentage: false },
  {
    key: "saves_per_game",
    label: "Saves Per Game",
    per_game: true,
    is_percentage: false,
  },
  { key: "shots", label: "Shots", per_game: false, is_percentage: false },
  {
    key: "shots_per_game",
    label: "Shots Per Game",
    per_game: true,
    is_percentage: false,
  },
  {
    key: "shooting_percentage",
    label: "Shooting Percentage",
    per_game: false,
    is_percentage: true,
  },
];

function safeDiv(n: number, d: number): number {
  return d > 0 ? n / d : 0;
}

function shootingPct(goals: number, shots: number): number | null {
  if (shots === 0) return null;
  return (goals / shots) * 100;
}

/**
 * Compute per-player totals from raw player-game stats.
 * Only stats attached to completed games count.
 * Team attribution follows the team_id on each stat row (historical preservation).
 */
export function computePlayerStats(
  games: GameRecord[],
  stats: PlayerGameStat[],
  players: Player[],
  teams: Team[],
): PlayerStatTotals[] {
  const playerMap = new Map(players.map((p) => [p.discord_tag, p]));
  const teamMap = new Map(teams.map((t) => [t.team_id, t]));

  // completed game lookup
  const completedGameKeys = new Set(
    games
      .filter((g) => g.status.toLowerCase() === "completed")
      .map((g) => `${g.match_id}:${g.game_number}`),
  );

  // Aggregate per (player_id, team_id)
  interface Acc {
    player_id: string;
    team_id: string;
    games_played: number;
    score: number;
    goals: number;
    assists: number;
    saves: number;
    shots: number;
  }
  const accMap = new Map<string, Acc>();

  for (const s of stats) {
    const key = `${s.match_id}:${s.game_number}`;
    if (!completedGameKeys.has(key)) continue;
    if (!playerMap.has(s.player_id)) continue;

    const accKey = `${s.player_id}::${s.team_id}`;
    let acc = accMap.get(accKey);
    if (!acc) {
      acc = {
        player_id: s.player_id,
        team_id: s.team_id,
        games_played: 0,
        score: 0,
        goals: 0,
        assists: 0,
        saves: 0,
        shots: 0,
      };
      accMap.set(accKey, acc);
    }
    acc.games_played++;
    acc.score += s.score;
    acc.goals += s.goals;
    acc.assists += s.assists;
    acc.saves += s.saves;
    acc.shots += s.shots;
  }

  // If a player has stats for multiple teams, pick the one with the most games
  // (the "applicable" team). Ties broken alphabetically.
  const byPlayer = new Map<string, Acc[]>();
  for (const acc of accMap.values()) {
    let list = byPlayer.get(acc.player_id);
    if (!list) {
      list = [];
      byPlayer.set(acc.player_id, list);
    }
    list.push(acc);
  }

  const result: PlayerStatTotals[] = [];
  for (const [player_id, list] of byPlayer) {
    list.sort(
      (a, b) =>
        b.games_played - a.games_played || a.team_id.localeCompare(b.team_id),
    );
    const acc = list[0];
    const player = playerMap.get(player_id)!;
    const team = teamMap.get(acc.team_id);
    const gp = acc.games_played;
    result.push({
      player_id,
      gamer_tag: player.gamer_tag,
      team_id: acc.team_id,
      team_name: team?.team_name ?? acc.team_id,
      team_abbreviation: team?.abbreviation ?? acc.team_id,
      games_played: gp,
      score: acc.score,
      goals: acc.goals,
      assists: acc.assists,
      saves: acc.saves,
      shots: acc.shots,
      points_per_game: safeDiv(acc.score, gp),
      goals_per_game: safeDiv(acc.goals, gp),
      assists_per_game: safeDiv(acc.assists, gp),
      saves_per_game: safeDiv(acc.saves, gp),
      shots_per_game: safeDiv(acc.shots, gp),
      shooting_percentage: shootingPct(acc.goals, acc.shots),
    });
  }

  return result;
}

/**
 * Compute team totals by summing player-game stats per team.
 * Goals against come from the opposing team's goals in each completed game.
 */
export function computeTeamStats(
  games: GameRecord[],
  stats: PlayerGameStat[],
  teams: Team[],
): TeamStatTotals[] {
  const teamMap = new Map(teams.map((t) => [t.team_id, t]));

  interface TeamAcc {
    team_id: string;
    games_played: number;
    game_wins: number;
    game_losses: number;
    score: number;
    goals: number;
    goals_against: number;
    assists: number;
    saves: number;
    shots: number;
  }
  const accMap = new Map<string, TeamAcc>();
  for (const t of teams) {
    if (t.is_open_slot) continue;
    accMap.set(t.team_id, {
      team_id: t.team_id,
      games_played: 0,
      game_wins: 0,
      game_losses: 0,
      score: 0,
      goals: 0,
      goals_against: 0,
      assists: 0,
      saves: 0,
      shots: 0,
    });
  }

  // completed games only
  const completed = games.filter((g) => g.status.toLowerCase() === "completed");
  const completedKeys = new Set(
    completed.map((g) => `${g.match_id}:${g.game_number}`),
  );

  // game-level results
  for (const g of completed) {
    const a = accMap.get(g.team_a_id);
    const b = accMap.get(g.team_b_id);
    if (a) {
      a.games_played++;
      a.goals_against += g.team_b_score;
      if (g.team_a_score > g.team_b_score) a.game_wins++;
      else if (g.team_a_score < g.team_b_score) a.game_losses++;
    }
    if (b) {
      b.games_played++;
      b.goals_against += g.team_a_score;
      if (g.team_b_score > g.team_a_score) b.game_wins++;
      else if (g.team_b_score < g.team_a_score) b.game_losses++;
    }
  }

  // player-stat sums per team
  for (const s of stats) {
    const key = `${s.match_id}:${s.game_number}`;
    if (!completedKeys.has(key)) continue;
    const acc = accMap.get(s.team_id);
    if (!acc) continue;
    acc.score += s.score;
    acc.goals += s.goals;
    acc.assists += s.assists;
    acc.saves += s.saves;
    acc.shots += s.shots;
  }

  const result: TeamStatTotals[] = [];
  for (const acc of accMap.values()) {
    const team = teamMap.get(acc.team_id);
    const gp = acc.games_played;
    result.push({
      team_id: acc.team_id,
      team_name: team?.team_name ?? acc.team_id,
      team_abbreviation: team?.abbreviation ?? acc.team_id,
      games_played: gp,
      game_wins: acc.game_wins,
      game_losses: acc.game_losses,
      score: acc.score,
      goals: acc.goals,
      goals_against: acc.goals_against,
      goal_differential: acc.goals - acc.goals_against,
      assists: acc.assists,
      saves: acc.saves,
      shots: acc.shots,
      points_per_game: safeDiv(acc.score, gp),
      goals_per_game: safeDiv(acc.goals, gp),
      assists_per_game: safeDiv(acc.assists, gp),
      saves_per_game: safeDiv(acc.saves, gp),
      shots_per_game: safeDiv(acc.shots, gp),
      shooting_percentage: shootingPct(acc.goals, acc.shots),
    });
  }

  return result;
}

/** Deterministic sort for leaderboards. */
export function sortLeaderboard(
  rows: PlayerStatTotals[],
  category: StatCategory,
): PlayerStatTotals[] {
  const getValue = (r: PlayerStatTotals): number =>
    category === "shooting_percentage"
      ? (r.shooting_percentage ?? -1)
      : (r as unknown as Record<string, number>)[category];

  return [...rows].sort((a, b) => {
    const av = getValue(a);
    const bv = getValue(b);
    if (bv !== av) return bv - av; // stat, highest first
    if (b.games_played !== a.games_played)
      return b.games_played - a.games_played; // games played
    return a.gamer_tag.localeCompare(b.gamer_tag); // gamer tag A→Z
  });
}

/* ── match / series resolution ── */

/** Resolve all games + scoreboards for a single match. */
export function resolveMatch(
  match_id: string,
  games: GameRecord[],
  stats: PlayerGameStat[],
  players: Player[],
  teams: Team[],
): {
  games: ResolvedGame[];
  summary: SeriesSummary | null;
  matchMeta: {
    round: string;
    date: string;
    stage: string;
    group: string;
  } | null;
} {
  const playerMap = new Map(players.map((p) => [p.discord_tag, p]));
  const teamMap = new Map(teams.map((t) => [t.team_id, t]));

  const matchGames = games
    .filter((g) => g.match_id === match_id)
    .sort((a, b) => a.game_number - b.game_number);

  if (matchGames.length === 0) {
    return { games: [], summary: null, matchMeta: null };
  }

  const first = matchGames[0];
  const matchMeta = {
    round: first.round_number ? `Round ${first.round_number}` : "",
    date: first.played_at,
    stage: first.stage,
    group: first.group_name,
  };

  const resolvedGames: ResolvedGame[] = matchGames.map((g) => {
    const gameStats = stats.filter(
      (s) => s.match_id === g.match_id && s.game_number === g.game_number,
    );
    const has_stats = gameStats.length > 0;

    const buildBoard = (team_id: string): GameScoreboardRow[] => {
      return gameStats
        .filter((s) => s.team_id === team_id)
        .map((s) => ({
          player_id: s.player_id,
          gamer_tag: playerMap.get(s.player_id)?.gamer_tag ?? s.player_id,
          score: s.score,
          goals: s.goals,
          assists: s.assists,
          saves: s.saves,
          shots: s.shots,
        }));
    };

    const buildTotals = (team_id: string): GameScoreboardRow => {
      const board = buildBoard(team_id);
      return {
        player_id: "",
        gamer_tag: "Team Total",
        score: board.reduce((s, r) => s + r.score, 0),
        goals: board.reduce((s, r) => s + r.goals, 0),
        assists: board.reduce((s, r) => s + r.assists, 0),
        saves: board.reduce((s, r) => s + r.saves, 0),
        shots: board.reduce((s, r) => s + r.shots, 0),
      };
    };

    const winner_id =
      g.team_a_score > g.team_b_score
        ? g.team_a_id
        : g.team_b_score > g.team_a_score
          ? g.team_b_id
          : null;

    return {
      game_number: g.game_number,
      team_a_id: g.team_a_id,
      team_b_id: g.team_b_id,
      team_a_name: teamMap.get(g.team_a_id)?.team_name ?? g.team_a_id,
      team_b_name: teamMap.get(g.team_b_id)?.team_name ?? g.team_b_id,
      team_a_score: g.team_a_score,
      team_b_score: g.team_b_score,
      winner_id,
      overtime: g.overtime,
      map: g.map,
      status: g.status,
      team_a_board: buildBoard(g.team_a_id),
      team_b_board: buildBoard(g.team_b_id),
      team_a_totals: buildTotals(g.team_a_id),
      team_b_totals: buildTotals(g.team_b_id),
      has_stats,
    };
  });

  // Series summary
  const team_a_id = first.team_a_id;
  const team_b_id = first.team_b_id;
  let aWins = 0;
  let bWins = 0;
  const aTotals = {
    player_id: "",
    gamer_tag: "Team Total",
    score: 0,
    goals: 0,
    assists: 0,
    saves: 0,
    shots: 0,
  };
  const bTotals = {
    player_id: "",
    gamer_tag: "Team Total",
    score: 0,
    goals: 0,
    assists: 0,
    saves: 0,
    shots: 0,
  };

  for (const rg of resolvedGames) {
    if (rg.winner_id === team_a_id) aWins++;
    else if (rg.winner_id === team_b_id) bWins++;
    if (rg.has_stats) {
      aTotals.score += rg.team_a_totals.score;
      aTotals.goals += rg.team_a_totals.goals;
      aTotals.assists += rg.team_a_totals.assists;
      aTotals.saves += rg.team_a_totals.saves;
      aTotals.shots += rg.team_a_totals.shots;
      bTotals.score += rg.team_b_totals.score;
      bTotals.goals += rg.team_b_totals.goals;
      bTotals.assists += rg.team_b_totals.assists;
      bTotals.saves += rg.team_b_totals.saves;
      bTotals.shots += rg.team_b_totals.shots;
    }
  }

  const summary: SeriesSummary = {
    match_id,
    team_a_id,
    team_b_id,
    team_a_name: teamMap.get(team_a_id)?.team_name ?? team_a_id,
    team_b_name: teamMap.get(team_b_id)?.team_name ?? team_b_id,
    team_a_series_score: aWins,
    team_b_series_score: bWins,
    team_a_totals: aTotals,
    team_b_totals: bTotals,
    games_played: resolvedGames.length,
  };

  return { games: resolvedGames, summary, matchMeta };
}

/** Get the set of completed match IDs that have game records. */
export function getCompletedMatchIds(games: GameRecord[]): Set<string> {
  return new Set(
    games
      .filter((g) => g.status.toLowerCase() === "completed")
      .map((g) => g.match_id),
  );
}

/** Extract available filter option values from game records. */
export function getFilterOptions(games: GameRecord[]) {
  const stages = new Set<string>();
  const rounds = new Set<number>();
  const groups = new Set<string>();
  for (const g of games) {
    if (g.stage) stages.add(g.stage);
    if (g.round_number !== null) rounds.add(g.round_number);
    if (g.group_name) groups.add(g.group_name);
  }
  return {
    stages: Array.from(stages).sort(),
    rounds: Array.from(rounds).sort((a, b) => a - b),
    groups: Array.from(groups).sort(),
  };
}
