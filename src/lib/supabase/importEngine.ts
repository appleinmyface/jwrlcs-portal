/**
 * CSV / pasted-data import engine.
 *
 * Parses files locally (PapaParse), supports column mapping, row-level
 * validation, duplicate detection, and a parsed preview. Nothing is written
 * until the admin confirms. Supports CSV and tab-separated data.
 */
import Papa from "papaparse";
import { resolveTeam, resolvePlayer } from "./quickCommands";
import type { Player, Team } from "../types";

export type ImportDestination =
  | "seasons"
  | "teams"
  | "players"
  | "rosters"
  | "matches"
  | "games"
  | "player_game_stats"
  | "transactions"
  | "power_ranking_editions"
  | "power_ranking_entries";

export const DESTINATION_LABELS: Record<ImportDestination, string> = {
  seasons: "Seasons",
  teams: "Teams",
  players: "Players",
  rosters: "Rosters",
  matches: "Matches",
  games: "Games",
  player_game_stats: "Player Game Statistics",
  transactions: "Transactions",
  power_ranking_editions: "Power Ranking Editions",
  power_ranking_entries: "Power Ranking Entries",
};

/** Canonical columns per destination. */
export const DESTINATION_COLUMNS: Record<ImportDestination, string[]> = {
  seasons: [
    "season_number",
    "name",
    "status",
    "start_date",
    "end_date",
    "current_round",
    "is_active",
  ],
  teams: [
    "name",
    "slug",
    "abbreviation",
    "logo_url",
    "primary_color",
    "secondary_color",
    "is_active",
  ],
  players: [
    "first_name",
    "gamer_tag",
    "discord_tag",
    "platform",
    "game_username",
    "tracker_url",
    "mmr",
    "availability",
    "is_active",
  ],
  rosters: [
    "season_id",
    "team_id",
    "player_id",
    "role",
    "joined_at",
    "is_active",
  ],
  matches: [
    "season_id",
    "round_number",
    "week_label",
    "stage",
    "best_of",
    "home_team_id",
    "away_team_id",
    "scheduled_at",
    "status",
    "is_playoff",
  ],
  games: [
    "match_id",
    "game_number",
    "blue_team_id",
    "orange_team_id",
    "blue_score",
    "orange_score",
    "overtime",
    "duration_seconds",
    "played_at",
  ],
  player_game_stats: [
    "game_id",
    "player_id",
    "team_id",
    "score",
    "goals",
    "assists",
    "saves",
    "shots",
  ],
  transactions: [
    "season_id",
    "transaction_type",
    "player_id",
    "from_season_team_id",
    "to_season_team_id",
    "effective_at",
    "status",
    "public_description",
  ],
  power_ranking_editions: [
    "season_id",
    "edition_number",
    "title",
    "status",
    "ranking_date",
    "methodology",
    "published_at",
    "period_start",
    "period_end",
    "calculation_version",
    "generated_automatically",
    "source_match_count",
    "source_game_count",
  ],
  power_ranking_entries: [
    "season_id",
    "edition_id",
    "season_team_id",
    "rank",
    "previous_rank",
    "score",
    "previous_score",
    "rationale",
    "metrics",
    "data_coverage",
  ],
};

export interface ImportRow {
  index: number;
  raw: Record<string, string>;
  mapped: Record<string, string>;
  valid: boolean;
  errors: string[];
  warnings: string[];
  duplicate: boolean;
}

export interface ImportParseResult {
  headers: string[];
  rows: ImportRow[];
  /** Suggested mapping: destination column → source header. */
  suggestedMapping: Record<string, string>;
}

/** Parse raw text (CSV or TSV) into rows. */
export function parseImportText(
  text: string,
  delimiter?: string,
): Record<string, string>[] {
  const detected = delimiter ?? (text.includes("\t") ? "\t" : ",");
  const parsed = Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim(),
    delimiter: detected,
  });
  return parsed.data.map((row) => {
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(row))
      clean[k] = typeof v === "string" ? v.trim() : "";
    return clean;
  });
}

/** Suggest a mapping by fuzzy-matching source headers to destination columns. */
export function suggestMapping(
  headers: string[],
  destination: ImportDestination,
): Record<string, string> {
  const cols = DESTINATION_COLUMNS[destination];
  const mapping: Record<string, string> = {};
  const usedHeaders = new Set<string>();
  for (const col of cols) {
    // exact match
    const exact = headers.find((h) => h.toLowerCase() === col.toLowerCase());
    if (exact && !usedHeaders.has(exact)) {
      mapping[col] = exact;
      usedHeaders.add(exact);
      continue;
    }
    // contains match
    const partial = headers.find(
      (h) => !usedHeaders.has(h) && h.toLowerCase().includes(col.toLowerCase()),
    );
    if (partial) {
      mapping[col] = partial;
      usedHeaders.add(partial);
    }
  }
  return mapping;
}

function toInt(v: string): number | null {
  if (!/^-?\d+$/.test(v)) return null;
  return Number(v);
}

function toBool(v: string): boolean {
  return ["true", "1", "yes", "y"].includes(v.toLowerCase());
}

/** Validate a single mapped row against destination rules. */
export function validateRow(
  mapped: Record<string, string>,
  destination: ImportDestination,
  ctx: { players: Player[]; teams: Team[] },
): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];

  const g = (k: string) => (mapped[k] ?? "").trim();

  if (destination === "teams") {
    if (!g("name")) errors.push("Missing team name");
  } else if (destination === "players") {
    if (!g("first_name")) errors.push("Missing first name");
    if (!g("discord_tag")) errors.push("Missing discord tag");
    if (!g("gamer_tag")) errors.push("Missing gamer tag");
    if (g("mmr") && toInt(g("mmr")) === null)
      errors.push("MMR must be a whole number");
  } else if (destination === "matches") {
    if (!g("home_team_id")) errors.push("Missing home team");
    if (!g("away_team_id")) errors.push("Missing away team");
    if (
      g("home_team_id") &&
      g("away_team_id") &&
      g("home_team_id") === g("away_team_id")
    )
      errors.push("A team cannot play itself");
    if (g("best_of") && toInt(g("best_of")) === null)
      errors.push("Best-of must be a number");
  } else if (destination === "games") {
    const gn = toInt(g("game_number"));
    if (gn === null || gn < 1) errors.push("Invalid game number");
    const bs = toInt(g("blue_score"));
    const os = toInt(g("orange_score"));
    if (bs === null || bs < 0) errors.push("Invalid blue score");
    if (os === null || os < 0) errors.push("Invalid orange score");
  } else if (destination === "player_game_stats") {
    for (const f of ["score", "goals", "assists", "saves", "shots"]) {
      const v = toInt(g(f));
      if (v === null || v < 0)
        errors.push(`${f} must be a nonnegative whole number`);
    }
    const goals = toInt(g("goals")) ?? 0;
    const shots = toInt(g("shots")) ?? 0;
    if (shots < goals) errors.push("Shots cannot be lower than goals");
    if (g("player_id")) {
      const r = resolvePlayer(g("player_id"), ctx.players);
      if (r.error) warnings.push(r.error);
    }
    if (g("team_id")) {
      const r = resolveTeam(g("team_id"), ctx.teams);
      if (r.error) warnings.push(r.error);
    }
  } else if (destination === "transactions") {
    if (!g("transaction_type")) errors.push("Missing transaction type");
  } else if (destination === "power_ranking_entries") {
    const rank = toInt(g("rank"));
    if (rank === null || rank < 1)
      errors.push("Rank must be a positive whole number");
  }

  return { errors, warnings };
}

/** Full parse + map + validate pipeline. */
export function buildImportPreview(
  text: string,
  destination: ImportDestination,
  mapping: Record<string, string>,
  ctx: { players: Player[]; teams: Team[] },
): ImportParseResult {
  const rawRows = parseImportText(text);
  const headers = rawRows.length > 0 ? Object.keys(rawRows[0]) : [];
  const rows: ImportRow[] = [];
  const seenKeys = new Set<string>();

  rawRows.forEach((raw, i) => {
    const mapped: Record<string, string> = {};
    for (const [destCol, srcHeader] of Object.entries(mapping)) {
      mapped[destCol] = raw[srcHeader] ?? "";
    }
    const { errors, warnings } = validateRow(mapped, destination, ctx);

    // Duplicate detection on a canonical key of mapped values
    const key = JSON.stringify(mapped);
    const duplicate = seenKeys.has(key);
    seenKeys.add(key);

    rows.push({
      index: i,
      raw,
      mapped,
      valid: errors.length === 0,
      errors,
      warnings,
      duplicate,
    });
  });

  return {
    headers,
    rows,
    suggestedMapping: suggestMapping(headers, destination),
  };
}

/** Serialize an array of records to CSV for export. */
export function toCsv(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return "";
  return Papa.unparse(rows);
}
