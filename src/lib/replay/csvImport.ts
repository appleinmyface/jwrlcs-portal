/**
 * Scoreboard CSV parser, template generator, and manual-game mapper.
 *
 * Accepts UTF-8 .csv files with header:
 * game_number,team,player,team_score,opponent_score,score,goals,assists,saves,shots,demolitions_inflicted,demolitions_taken,played_at
 *
 * Uses PapaParse to support quoted values, escaped quotes, CRLF, and UTF-8 BOM.
 * Groups rows by game_number and maps team/player display names to stable season_team_id
 * and player_id using eligible-player and team-option data.
 */
import Papa from "papaparse";
import type { ManualGameEntry, ManualPlayerEntry } from "./mixedSeries";
import type { SeasonTeamOption } from "@/lib/supabase/schedule";
import type { EligiblePlayer } from "@/lib/supabase/statistics";

export const CSV_HEADER = [
  "game_number",
  "team",
  "player",
  "team_score",
  "opponent_score",
  "score",
  "goals",
  "assists",
  "saves",
  "shots",
  "demolitions_inflicted",
  "demolitions_taken",
  "played_at",
] as const;

export interface CsvRow {
  game_number: number;
  team: string;
  player: string;
  team_score: number;
  opponent_score: number;
  score: number;
  goals: number;
  assists: number;
  saves: number;
  shots: number;
  demolitions_inflicted: number | null;
  demolitions_taken: number | null;
  played_at: string;
  rawLineNumber: number;
}

export interface ParseCsvResult {
  rows: CsvRow[];
  /**
   * Per-row field problems that can be corrected during review (missing
   * required stats, fractional/negative numbers, blank final scores, etc.).
   * These never reject the whole upload — the rows still reach review as
   * editable manual games, and the review form's own validation enforces
   * completion before final submission.
   */
  errors: string[];
  /**
   * Fatal file-reading errors that prevent understanding the CSV at all
   * (missing required header columns, unrecoverable syntax). When non-empty,
   * `rows` is empty and the upload cannot be loaded into review.
   */
  fatalErrors: string[];
}

/** Generate a sample CSV string for administrators to download as a template. */
export function generateCsvTemplate(
  homeTeamName = "Eternity",
  awayTeamName = "NBD",
): string {
  const p = (name: string) => (name.includes(",") ? `"${name}"` : name);
  const nowIso = getLocalIsoTimezoneString();
  const headerLine = CSV_HEADER.join(",");
  const sampleRows = [
    // Game 1 - Home team (3 players)
    `1,${p(homeTeamName)},PlayerOne,3,1,450,2,0,1,5,1,0,${nowIso}`,
    `1,${p(homeTeamName)},PlayerTwo,3,1,320,1,1,1,3,0,1,${nowIso}`,
    `1,${p(homeTeamName)},PlayerThree,3,1,280,0,2,2,2,,0,${nowIso}`, // demo inflicted blank
    // Game 1 - Away team (3 players)
    `1,${p(awayTeamName)},RivalAlpha,1,3,380,1,0,2,4,1,1,${nowIso}`,
    `1,${p(awayTeamName)},RivalBeta,1,3,210,0,1,1,2,0,0,${nowIso}`,
    `1,${p(awayTeamName)},RivalGamma,1,3,190,0,0,3,1,0,0,${nowIso}`,
  ];

  return [headerLine, ...sampleRows].join("\n");
}

/** Get current ISO timestamp string with explicit timezone offset (e.g. 2026-11-06T14:30-05:00). */
export function getLocalIsoTimezoneString(date: Date = new Date()): string {
  const off = -date.getTimezoneOffset();
  const sign = off >= 0 ? "+" : "-";
  const hh = String(Math.floor(Math.abs(off) / 60)).padStart(2, "0");
  const mm = String(Math.abs(off) % 60).padStart(2, "0");
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}${sign}${hh}:${mm}`;
}

/**
 * Parse and validate CSV text into structured CsvRow objects.
 *
 * Fatal file-reading errors (missing required header columns, unrecoverable
 * syntax) are returned as `fatalErrors` and empty the rows so the upload
 * cannot be loaded. Per-row field problems (blank required stats, fractional or
 * negative numbers, blank final scores, missing player/team) are returned as
 * `errors` but the rows are STILL produced so an incomplete-but-readable CSV
 * reaches review as editable manual games. Blank required stats become NaN,
 * which the review form's `validateManualGame` rejects until the admin enters
 * a value; nothing is silently coerced to zero or fabricated.
 */
export function parseScoreboardCsv(csvText: string): ParseCsvResult {
  const errors: string[] = [];
  const fatalErrors: string[] = [];
  const rows: CsvRow[] = [];

  // Remove UTF-8 BOM if present
  const cleaned = csvText.replace(/^\uFEFF/, "");

  const parsed = Papa.parse<Record<string, string>>(cleaned, {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.trim().toLowerCase(),
  });

  if (parsed.errors && parsed.errors.length > 0) {
    for (const err of parsed.errors) {
      fatalErrors.push(
        `CSV Syntax Error (line ${err.row ?? "?"}): ${err.message}`,
      );
    }
  }

  const fields = parsed.meta.fields ?? [];
  const missingHeaders = CSV_HEADER.filter(
    (h) =>
      !["demolitions_inflicted", "demolitions_taken", "played_at"].includes(
        h,
      ) && !fields.includes(h),
  );

  if (missingHeaders.length > 0) {
    fatalErrors.push(
      `Missing required CSV header columns: ${missingHeaders.join(", ")}`,
    );
  }
  if (fatalErrors.length > 0) {
    return { rows: [], errors: [], fatalErrors };
  }

  parsed.data.forEach((row, idx) => {
    const lineNumber = idx + 2; // header is line 1

    const gameNumStr = row.game_number?.trim();
    const teamStr = row.team?.trim();
    const playerStr = row.player?.trim();
    const teamScoreStr = row.team_score?.trim();
    const oppScoreStr = row.opponent_score?.trim();

    if (!gameNumStr && !teamStr && !playerStr) return; // skip empty row

    const gameNumber = Number(gameNumStr);
    if (!gameNumStr || !Number.isInteger(gameNumber) || gameNumber <= 0) {
      errors.push(
        `Row ${lineNumber}: game_number must be a positive integer (got "${gameNumStr ?? ""}")`,
      );
    }

    if (!teamStr) {
      errors.push(`Row ${lineNumber}: team is required`);
    }
    if (!playerStr) {
      errors.push(`Row ${lineNumber}: player name is required`);
    }

    // Final game scores: blank or invalid -> NaN (correctable in review).
    // Never silently coerce a blank final score to 0.
    const teamScore = teamScoreStr === "" ? NaN : Number(teamScoreStr);
    if (
      teamScoreStr !== "" &&
      (!Number.isInteger(teamScore) || teamScore < 0)
    ) {
      errors.push(
        `Row ${lineNumber}: team_score must be a whole non-negative number (got "${teamScoreStr}")`,
      );
    }

    const oppScore = oppScoreStr === "" ? NaN : Number(oppScoreStr);
    if (oppScoreStr !== "" && (!Number.isInteger(oppScore) || oppScore < 0)) {
      errors.push(
        `Row ${lineNumber}: opponent_score must be a whole non-negative number (got "${oppScoreStr}")`,
      );
    }

    const requiredStats = [
      "score",
      "goals",
      "assists",
      "saves",
      "shots",
    ] as const;
    const statValues: Record<string, number> = {};
    for (const f of requiredStats) {
      const raw = row[f]?.trim();
      if (raw === undefined || raw === "") {
        // Blank required stat -> NaN; the review form rejects it until a
        // value is entered. Never coerce blank to 0 or fabricate a value.
        errors.push(`Row ${lineNumber}: ${f} is required (enter 0 explicitly)`);
        statValues[f] = NaN;
      } else {
        const val = Number(raw);
        if (!Number.isInteger(val) || val < 0) {
          errors.push(
            `Row ${lineNumber}: ${f} must be a whole non-negative number (got "${raw}")`,
          );
          statValues[f] = NaN;
        } else {
          statValues[f] = val;
        }
      }
    }

    // Optional demolitions: blank -> null (unknown), "0" -> 0 (recorded zero).
    const parseOptionalDemo = (field: string): number | null => {
      const raw = row[field]?.trim();
      if (raw === undefined || raw === "") return null;
      const val = Number(raw);
      if (!Number.isInteger(val) || val < 0) {
        errors.push(
          `Row ${lineNumber}: ${field} must be a whole non-negative number or left blank (got "${raw}")`,
        );
        return null;
      }
      return val;
    };

    const demolitions_inflicted = parseOptionalDemo("demolitions_inflicted");
    const demolitions_taken = parseOptionalDemo("demolitions_taken");
    const played_at = row.played_at?.trim() ?? "";

    rows.push({
      game_number: Number.isInteger(gameNumber) ? gameNumber : NaN,
      team: teamStr || "",
      player: playerStr || "",
      team_score: Number.isFinite(teamScore) ? teamScore : NaN,
      opponent_score: Number.isFinite(oppScore) ? oppScore : NaN,
      score: statValues.score,
      goals: statValues.goals,
      assists: statValues.assists,
      saves: statValues.saves,
      shots: statValues.shots,
      demolitions_inflicted,
      demolitions_taken,
      played_at,
      rawLineNumber: lineNumber,
    });
  });

  return { rows, errors, fatalErrors };
}

export interface CsvMappingResult {
  manualGames: Omit<ManualGameEntry, "stableId">[];
  unresolvedTeams: string[];
  unresolvedPlayers: Array<{
    gameNumber: number;
    teamName: string;
    rawPlayerName: string;
  }>;
  validationErrors: string[];
}

/**
 * Group CSV rows by game_number and map team & player names to season_team_id and player_id.
 */
export function mapCsvRowsToManualGames({
  rows,
  teamOptions,
  eligiblePlayers,
  defaultPlayedAt,
  defaultReason = "Replay unavailable; entered from postgame scoreboard screenshots.",
  manualPlayerMappings = {},
}: {
  rows: CsvRow[];
  teamOptions: SeasonTeamOption[];
  eligiblePlayers: EligiblePlayer[];
  defaultPlayedAt?: string;
  defaultReason?: string;
  /** Explicit manual overrides for player names: rawPlayerName -> player_id */
  manualPlayerMappings?: Record<string, string>;
}): CsvMappingResult {
  const validationErrors: string[] = [];
  const unresolvedTeamsSet = new Set<string>();
  const unresolvedPlayersMap = new Map<
    string,
    { gameNumber: number; teamName: string; rawPlayerName: string }
  >();

  // A shared default played_at may be supplied by the modal; it is used ONLY
  // when a game's CSV rows have no played_at at all (blank), so an explicitly
  // entered shared timestamp is honored and the card is still editable. Never
  // auto-fills upload time — the modal's shared field starts blank.
  const fallbackPlayedAt = defaultPlayedAt ?? "";

  // Helper: Find season_team_id from readable team name or abbreviation
  const findTeamId = (teamName: string): string | null => {
    const clean = teamName.trim().toLowerCase();
    const opt = teamOptions.find(
      (t) =>
        t.team.name.toLowerCase() === clean ||
        t.team.abbreviation.toLowerCase() === clean,
    );
    return opt ? opt.id : null;
  };

  // Helper: Find player_id from player display_name
  const findPlayerId = (
    rawName: string,
    seasonTeamId?: string,
  ): EligiblePlayer | null => {
    const clean = rawName.trim().toLowerCase();
    const explicitId = manualPlayerMappings[rawName];
    if (explicitId) {
      const match = eligiblePlayers.find((p) => p.player_id === explicitId);
      if (match) return match;
    }

    // Try exact match on display_name within team
    if (seasonTeamId) {
      const matchInTeam = eligiblePlayers.find(
        (p) =>
          p.season_team_id === seasonTeamId &&
          p.display_name.toLowerCase() === clean,
      );
      if (matchInTeam) return matchInTeam;
    }

    // Try exact match across all eligible players
    const matchGlobal = eligiblePlayers.filter(
      (p) => p.display_name.toLowerCase() === clean,
    );
    if (matchGlobal.length === 1) return matchGlobal[0];

    return null;
  };

  // Group rows by game_number
  const rowsByGame = new Map<number, CsvRow[]>();
  for (const r of rows) {
    const list = rowsByGame.get(r.game_number) ?? [];
    list.push(r);
    rowsByGame.set(r.game_number, list);
  }

  const sortedGameNumbers = Array.from(rowsByGame.keys()).sort((a, b) => a - b);
  const manualGames: Omit<ManualGameEntry, "stableId">[] = [];

  for (const gameNum of sortedGameNumbers) {
    const gameRows = rowsByGame.get(gameNum)!;

    if (gameRows.length !== 6) {
      validationErrors.push(
        `Game ${gameNum}: expected exactly 6 player rows (3 per team), but found ${gameRows.length} row(s).`,
      );
    }

    // Group rows in this game by team string
    const teamGroups = new Map<string, CsvRow[]>();
    for (const r of gameRows) {
      const list = teamGroups.get(r.team) ?? [];
      list.push(r);
      teamGroups.set(r.team, list);
    }

    const uniqueTeamNames = Array.from(teamGroups.keys());

    if (uniqueTeamNames.length !== 2) {
      validationErrors.push(
        `Game ${gameNum}: expected 2 distinct teams, but found ${uniqueTeamNames.length} (${uniqueTeamNames.join(", ") || "none"}).`,
      );
    }

    const blueTeamName = uniqueTeamNames[0] || "";
    const orangeTeamName = uniqueTeamNames[1] || "";

    const blueTeamId = findTeamId(blueTeamName);
    const orangeTeamId = findTeamId(orangeTeamName);

    if (blueTeamName && !blueTeamId) unresolvedTeamsSet.add(blueTeamName);
    if (orangeTeamName && !orangeTeamId) unresolvedTeamsSet.add(orangeTeamName);

    const blueRows = teamGroups.get(blueTeamName) ?? [];
    const orangeRows = teamGroups.get(orangeTeamName) ?? [];

    if (blueRows.length !== 3) {
      validationErrors.push(
        `Game ${gameNum}: team "${blueTeamName}" has ${blueRows.length} players (3 required).`,
      );
    }
    if (orangeRows.length !== 3) {
      validationErrors.push(
        `Game ${gameNum}: team "${orangeTeamName}" has ${orangeRows.length} players (3 required).`,
      );
    }

    // Validate score consistency within each team. Skip blank/NaN final
    // scores — they are correctable in review and never fabricated here. Only
    // flag a real conflict when both values are finite and differ.
    const blueScore = blueRows[0]?.team_score ?? NaN;
    const orangeScore = orangeRows[0]?.team_score ?? NaN;

    for (const r of blueRows) {
      if (
        Number.isFinite(blueScore) &&
        Number.isFinite(r.team_score) &&
        r.team_score !== blueScore
      ) {
        validationErrors.push(
          `Game ${gameNum}: inconsistent team_score for "${blueTeamName}" (${blueScore} vs ${r.team_score}).`,
        );
      }
      if (
        Number.isFinite(orangeScore) &&
        Number.isFinite(r.opponent_score) &&
        r.opponent_score !== orangeScore
      ) {
        validationErrors.push(
          `Game ${gameNum}: inconsistent opponent_score for "${blueTeamName}" (${orangeScore} vs ${r.opponent_score}).`,
        );
      }
    }
    for (const r of orangeRows) {
      if (
        Number.isFinite(orangeScore) &&
        Number.isFinite(r.team_score) &&
        r.team_score !== orangeScore
      ) {
        validationErrors.push(
          `Game ${gameNum}: inconsistent team_score for "${orangeTeamName}" (${orangeScore} vs ${r.team_score}).`,
        );
      }
      if (
        Number.isFinite(blueScore) &&
        Number.isFinite(r.opponent_score) &&
        r.opponent_score !== blueScore
      ) {
        validationErrors.push(
          `Game ${gameNum}: inconsistent opponent_score for "${orangeTeamName}" (${blueScore} vs ${r.opponent_score}).`,
        );
      }
    }

    // Determine played_at for this game. Use the CSV value when present; a
    // blank played_at falls back to the shared default supplied by the modal
    // (only when the admin entered one there) so the timestamp stays
    // user-confirmed and editable. Never silently assigns upload/template time.
    const gamePlayedAt =
      gameRows.find((r) => r.played_at?.trim())?.played_at ??
      fallbackPlayedAt;

    // Build manual players. raw_name carries the original CSV `player` name so
    // the review card can show it even before a website player is mapped.
    const manualPlayers: ManualPlayerEntry[] = [];
    const seenPlayerIds = new Set<string>();

    const processPlayerRows = (rows: CsvRow[], teamId: string | null) => {
      for (const r of rows) {
        const playerObj = findPlayerId(r.player, teamId ?? undefined);
        const pid =
          playerObj?.player_id || manualPlayerMappings[r.player] || "";

        if (!pid) {
          unresolvedPlayersMap.set(`${gameNum}:${r.player}`, {
            gameNumber: gameNum,
            teamName: r.team,
            rawPlayerName: r.player,
          });
        } else {
          if (seenPlayerIds.has(pid)) {
            validationErrors.push(
              `Game ${gameNum}: duplicate player "${r.player}" selected multiple times.`,
            );
          }
          seenPlayerIds.add(pid);
        }

        manualPlayers.push({
          player_id: pid,
          season_team_id: teamId || playerObj?.season_team_id || "",
          raw_name: r.player,
          score: r.score,
          goals: r.goals,
          assists: r.assists,
          saves: r.saves,
          shots: r.shots,
          demolitions_inflicted: r.demolitions_inflicted,
          demolitions_taken: r.demolitions_taken,
        });
      }
    };

    processPlayerRows(blueRows, blueTeamId);
    processPlayerRows(orangeRows, orangeTeamId);

    manualGames.push({
      blue_season_team_id: blueTeamId || "",
      orange_season_team_id: orangeTeamId || "",
      blue_score: blueScore,
      orange_score: orangeScore,
      played_at: gamePlayedAt,
      reason: defaultReason,
      players: manualPlayers,
    });
  }

  return {
    manualGames,
    unresolvedTeams: Array.from(unresolvedTeamsSet),
    unresolvedPlayers: Array.from(unresolvedPlayersMap.values()),
    validationErrors,
  };
}
