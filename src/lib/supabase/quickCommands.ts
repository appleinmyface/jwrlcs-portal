/**
 * Deterministic Quick Command parser — NO AI, NO external services.
 *
 * Parses pipe-delimited command lines into structured operations. Every line is
 * parsed deterministically; unknown/ambiguous records are flagged, never
 * guessed. Nothing is saved until the admin clicks Confirm.
 *
 * Supported commands:
 *   RESULT | season | round | date | home team | home score | away team | away score
 *   GAME   | match ID | game number | blue team | blue score | orange team | orange score | overtime
 *   STAT   | match ID | game number | player | team | score | goals | assists | saves | shots
 *   TRANSACTION | season | date | type | player | from team | to team | description
 *   ROSTER  | season | action | player | team | role | date
 *   RANKING | season | edition | week | author | published date | rank | team | record | commentary
 */
import type { Player, Team } from "../types";

export type CommandType =
  "RESULT" | "GAME" | "STAT" | "TRANSACTION" | "ROSTER" | "RANKING";

export interface ParsedResult {
  type: "RESULT";
  season: string;
  round: number;
  date: string;
  home_team: string;
  home_score: number;
  away_team: string;
  away_score: number;
}
export interface ParsedGame {
  type: "GAME";
  match_id: string;
  game_number: number;
  blue_team: string;
  blue_score: number;
  orange_team: string;
  orange_score: number;
  overtime: boolean;
}
export interface ParsedStat {
  type: "STAT";
  match_id: string;
  game_number: number;
  player: string;
  team: string;
  score: number;
  goals: number;
  assists: number;
  saves: number;
  shots: number;
}
export interface ParsedTransaction {
  type: "TRANSACTION";
  season: string;
  date: string;
  txn_type: string;
  player: string;
  from_team: string;
  to_team: string;
  description: string;
}
export interface ParsedRoster {
  type: "ROSTER";
  season: string;
  action: string;
  player: string;
  team: string;
  role: string;
  date: string;
}
export interface ParsedRanking {
  type: "RANKING";
  season: string;
  edition: string;
  week: string;
  author: string;
  published_date: string;
  rank: number;
  team: string;
  record: string;
  commentary: string;
}

export type ParsedCommand =
  | ParsedResult
  | ParsedGame
  | ParsedStat
  | ParsedTransaction
  | ParsedRoster
  | ParsedRanking;

export interface CommandError {
  line: number;
  raw: string;
  message: string;
}

export interface ParseResult {
  commands: ParsedCommand[];
  errors: CommandError[];
}

function splitPipe(line: string): string[] {
  return line.split("|").map((p) => p.trim());
}

function toNonNegInt(
  v: string,
  field: string,
  line: number,
  raw: string,
): number | null {
  if (!/^\d+$/.test(v)) {
    return null;
  }
  return Number(v);
}

function toIntStrict(v: string): number | null {
  if (!/^-?\d+$/.test(v)) return null;
  return Number(v);
}

export function parseCommands(input: string): ParseResult {
  const commands: ParsedCommand[] = [];
  const errors: CommandError[] = [];
  const lines = input.split(/\r?\n/);

  lines.forEach((rawLine, idx) => {
    const lineNo = idx + 1;
    const line = rawLine.trim();
    if (!line || line.startsWith("#") || line.startsWith("//")) return;

    const parts = splitPipe(line);
    const cmd = parts[0]?.toUpperCase();

    try {
      switch (cmd) {
        case "RESULT": {
          if (parts.length !== 8)
            throw new Error(
              "RESULT requires 7 fields: season | round | date | home team | home score | away team | away score",
            );
          const round = toIntStrict(parts[2]);
          if (round === null) throw new Error(`Invalid round "${parts[2]}"`);
          const home_score = toNonNegInt(parts[5], "", lineNo, rawLine);
          const away_score = toNonNegInt(parts[7], "", lineNo, rawLine);
          if (home_score === null)
            throw new Error(`Invalid home score "${parts[5]}"`);
          if (away_score === null)
            throw new Error(`Invalid away score "${parts[7]}"`);
          commands.push({
            type: "RESULT",
            season: parts[1],
            round,
            date: parts[3],
            home_team: parts[4],
            home_score,
            away_team: parts[6],
            away_score,
          });
          break;
        }
        case "GAME": {
          if (parts.length !== 8)
            throw new Error(
              "GAME requires 7 fields: match ID | game number | blue team | blue score | orange team | orange score | overtime",
            );
          const game_number = toIntStrict(parts[2]);
          if (game_number === null || game_number < 1)
            throw new Error(`Invalid game number "${parts[2]}"`);
          const blue_score = toNonNegInt(parts[4], "", lineNo, rawLine);
          const orange_score = toNonNegInt(parts[6], "", lineNo, rawLine);
          if (blue_score === null)
            throw new Error(`Invalid blue score "${parts[4]}"`);
          if (orange_score === null)
            throw new Error(`Invalid orange score "${parts[6]}"`);
          commands.push({
            type: "GAME",
            match_id: parts[1],
            game_number,
            blue_team: parts[3],
            blue_score,
            orange_team: parts[5],
            orange_score,
            overtime: ["ot", "true", "1", "yes", "y"].includes(
              parts[7].toLowerCase(),
            ),
          });
          break;
        }
        case "STAT": {
          if (parts.length !== 10)
            throw new Error(
              "STAT requires 9 fields: match ID | game number | player | team | score | goals | assists | saves | shots",
            );
          const game_number = toIntStrict(parts[2]);
          if (game_number === null || game_number < 1)
            throw new Error(`Invalid game number "${parts[2]}"`);
          const score = toNonNegInt(parts[5], "", lineNo, rawLine);
          const goals = toNonNegInt(parts[6], "", lineNo, rawLine);
          const assists = toNonNegInt(parts[7], "", lineNo, rawLine);
          const saves = toNonNegInt(parts[8], "", lineNo, rawLine);
          const shots = toNonNegInt(parts[9], "", lineNo, rawLine);
          if ([score, goals, assists, saves, shots].some((v) => v === null))
            throw new Error(
              "All stat values must be nonnegative whole numbers",
            );
          if (shots! < goals!)
            throw new Error("Shots cannot be lower than goals");
          commands.push({
            type: "STAT",
            match_id: parts[1],
            game_number,
            player: parts[3],
            team: parts[4],
            score: score!,
            goals: goals!,
            assists: assists!,
            saves: saves!,
            shots: shots!,
          });
          break;
        }
        case "TRANSACTION": {
          if (parts.length !== 8)
            throw new Error(
              "TRANSACTION requires 7 fields: season | date | type | player | from team | to team | description",
            );
          commands.push({
            type: "TRANSACTION",
            season: parts[1],
            date: parts[2],
            txn_type: parts[3],
            player: parts[4],
            from_team: parts[5],
            to_team: parts[6],
            description: parts[7],
          });
          break;
        }
        case "ROSTER": {
          if (parts.length !== 7)
            throw new Error(
              "ROSTER requires 6 fields: season | action | player | team | role | date",
            );
          commands.push({
            type: "ROSTER",
            season: parts[1],
            action: parts[2],
            player: parts[3],
            team: parts[4],
            role: parts[5],
            date: parts[6],
          });
          break;
        }
        case "RANKING": {
          if (parts.length !== 11)
            throw new Error(
              "RANKING requires 10 fields: season | edition | week | author | published date | rank | team | record | commentary",
            );
          const rank = toIntStrict(parts[6]);
          if (rank === null || rank < 1)
            throw new Error(`Invalid rank "${parts[6]}"`);
          commands.push({
            type: "RANKING",
            season: parts[1],
            edition: parts[2],
            week: parts[3],
            author: parts[4],
            published_date: parts[5],
            rank,
            team: parts[7],
            record: parts[8],
            commentary: parts[9],
          });
          break;
        }
        default:
          throw new Error(`Unknown command "${parts[0]}"`);
      }
    } catch (e) {
      errors.push({
        line: lineNo,
        raw: rawLine,
        message: (e as Error).message,
      });
    }
  });

  return { commands, errors };
}

/* ── Identity resolution against stable records ── */

export interface ResolveContext {
  players: Player[];
  teams: Team[];
}

export interface ResolvedCommand {
  command: ParsedCommand;
  warnings: string[];
  errors: string[];
}

/** Match a team name/abbreviation/id case-insensitively; flag ambiguity. */
export function resolveTeam(
  name: string,
  teams: Team[],
): { team?: Team; error?: string; warning?: string } {
  if (!name) return { error: "Empty team reference" };
  const lower = name.toLowerCase();
  const byId = teams.filter((t) => t.team_id.toLowerCase() === lower);
  if (byId.length === 1) return { team: byId[0] };
  const byAbbr = teams.filter((t) => t.abbreviation.toLowerCase() === lower);
  if (byAbbr.length === 1) return { team: byAbbr[0] };
  const byName = teams.filter((t) => t.team_name.toLowerCase() === lower);
  if (byName.length === 1) return { team: byName[0] };
  const partial = teams.filter((t) =>
    t.team_name.toLowerCase().includes(lower),
  );
  if (partial.length === 1) return { team: partial[0] };
  if (partial.length > 1)
    return {
      warning: `Ambiguous team "${name}": ${partial.map((t) => t.team_name).join(", ")}`,
    };
  return { error: `Unknown team "${name}"` };
}

/** Match a player by discord_tag or gamer_tag case-insensitively. */
export function resolvePlayer(
  name: string,
  players: Player[],
): { player?: Player; error?: string; warning?: string } {
  if (!name) return { error: "Empty player reference" };
  const lower = name.toLowerCase();
  const byDiscord = players.filter(
    (p) => p.discord_tag.toLowerCase() === lower,
  );
  if (byDiscord.length === 1) return { player: byDiscord[0] };
  const byGamer = players.filter((p) => p.gamer_tag.toLowerCase() === lower);
  if (byGamer.length === 1) return { player: byGamer[0] };
  const partial = players.filter(
    (p) =>
      p.discord_tag.toLowerCase().includes(lower) ||
      p.gamer_tag.toLowerCase().includes(lower),
  );
  if (partial.length === 1) return { player: partial[0] };
  if (partial.length > 1)
    return {
      warning: `Ambiguous player "${name}": ${partial.map((p) => p.gamer_tag).join(", ")}`,
    };
  return { error: `Unknown player "${name}"` };
}

/** Resolve identities across all parsed commands and collect per-command issues. */
export function resolveCommands(
  parsed: ParseResult,
  ctx: ResolveContext,
): { resolved: ResolvedCommand[]; duplicateCount: number } {
  const resolved: ResolvedCommand[] = [];
  const seenKeys = new Set<string>();
  let duplicateCount = 0;

  for (const command of parsed.commands) {
    const warnings: string[] = [];
    const errors: string[] = [];

    // Duplicate detection
    const key = JSON.stringify(command);
    if (seenKeys.has(key)) {
      duplicateCount++;
      warnings.push("Duplicate command");
    }
    seenKeys.add(key);

    if (command.type === "RESULT") {
      const home = resolveTeam(command.home_team, ctx.teams);
      if (home.error) errors.push(home.error);
      if (home.warning) warnings.push(home.warning);
      const away = resolveTeam(command.away_team, ctx.teams);
      if (away.error) errors.push(away.error);
      if (away.warning) warnings.push(away.warning);
      if (home.team && away.team && home.team.team_id === away.team.team_id)
        errors.push("A team cannot play itself");
    } else if (command.type === "GAME") {
      const blue = resolveTeam(command.blue_team, ctx.teams);
      if (blue.error) errors.push(blue.error);
      if (blue.warning) warnings.push(blue.warning);
      const orange = resolveTeam(command.orange_team, ctx.teams);
      if (orange.error) errors.push(orange.error);
      if (orange.warning) warnings.push(orange.warning);
    } else if (command.type === "STAT") {
      const player = resolvePlayer(command.player, ctx.players);
      if (player.error) errors.push(player.error);
      if (player.warning) warnings.push(player.warning);
      const team = resolveTeam(command.team, ctx.teams);
      if (team.error) errors.push(team.error);
      if (team.warning) warnings.push(team.warning);
    } else if (command.type === "TRANSACTION") {
      const player = resolvePlayer(command.player, ctx.players);
      if (player.error) errors.push(player.error);
      if (player.warning) warnings.push(player.warning);
      if (command.from_team) {
        const from = resolveTeam(command.from_team, ctx.teams);
        if (from.error) errors.push(from.error);
      }
      if (command.to_team) {
        const to = resolveTeam(command.to_team, ctx.teams);
        if (to.error) errors.push(to.error);
      }
    } else if (command.type === "ROSTER") {
      const player = resolvePlayer(command.player, ctx.players);
      if (player.error) errors.push(player.error);
      if (player.warning) warnings.push(player.warning);
      const team = resolveTeam(command.team, ctx.teams);
      if (team.error) errors.push(team.error);
      if (team.warning) warnings.push(team.warning);
    } else if (command.type === "RANKING") {
      const team = resolveTeam(command.team, ctx.teams);
      if (team.error) errors.push(team.error);
      if (team.warning) warnings.push(team.warning);
    }

    resolved.push({ command, warnings, errors });
  }

  return { resolved, duplicateCount };
}
