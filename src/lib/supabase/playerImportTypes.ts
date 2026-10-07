/**
 * Player bulk-import shared types. Extracted from playerImport.ts so the
 * matching/validation and execution logic can live in focused modules.
 */
import type { Platform } from "./playerShared";

export interface PlayerImportRow {
  /** Optional exported player UUID (stable identity, project-specific). */
  player_id: string;
  display_name: string;
  slug: string;
  discord_username: string;
  official_jwrl_rating: string;
  country_code: string;
  platform: string;
  platform_user_id: string;
  current_username: string;
  tracker_url: string;
}

export type RowClassification =
  | "new"
  | "confirmed"
  | "possible"
  | "conflict"
  | "in-file-duplicate"
  | "invalid";

export type RowAction = "create" | "update" | "skip";

export interface FieldChange {
  target: "player" | "account";
  field: string;
  label: string;
  current: string;
  imported: string;
  /** True when the imported value differs from the current value. */
  willChange: boolean;
  /** Admin-selectable; defaults to willChange. Deselecting omits the field. */
  selected: boolean;
}

export interface PlayerImportPreviewRow {
  /** Original spreadsheet row number (1-based, header = row 1). */
  rowNumber: number;
  raw: PlayerImportRow;
  /** Generated/supplied slug after normalization. */
  slug: string;
  /** Normalized lowercase platform. */
  platform: string;
  /** Normalized uppercase country code. */
  country_code: string;
  valid: boolean;
  errors: string[];
  classification: RowClassification;
  action: RowAction;
  /** Resolved existing player UUID for confirmed/possible matches. */
  resolvedPlayerId: string | null;
  /** Resolved primary game-account UUID (for account updates). */
  resolvedAccountId: string | null;
  matchReason: string | null;
  /** Manual confirmation gate for possible (name-only) matches. */
  matchConfirmed: boolean;
  changes: FieldChange[];
}

export interface PlayerImportPreview {
  rows: PlayerImportPreviewRow[];
  total: number;
  valid: number;
  invalid: number;
  newCount: number;
  confirmedCount: number;
  possibleCount: number;
  conflictCount: number;
  inFileDuplicateCount: number;
  toCreate: number;
  toUpdate: number;
  toSkip: number;
  unchanged: number;
  /** Unresolved possible matches + conflicts + in-file duplicates. */
  unresolved: number;
  /** toCreate + toUpdate. */
  readyToImport: number;
}

/** CSV template header for the player importer. */
export const PLAYER_IMPORT_TEMPLATE = [
  "display_name",
  "slug",
  "discord_username",
  "official_jwrl_rating",
  "country_code",
  "platform",
  "platform_user_id",
  "current_username",
  "tracker_url",
];

/** Existing player record used for matching + diffing. */
export interface ImportPlayerRef {
  id: string;
  display_name: string;
  slug: string;
  discord_username: string | null;
  official_jwrl_rating: number | null;
  country_code: string | null;
}

/** Existing game-account record used for matching + diffing. */
export interface ImportAccountRef {
  id: string;
  player_id: string;
  platform: Platform;
  platform_user_id: string;
  current_username: string;
  tracker_url: string | null;
  is_primary: boolean;
  is_active: boolean;
}

export interface ImportContext {
  players: ImportPlayerRef[];
  accounts: ImportAccountRef[];
  error: string | null;
}

export interface RowResult {
  rowNumber: number;
  display_name: string;
  playerId: string | null;
  action: RowAction | "no-change";
  outcome: "created" | "updated" | "skipped" | "unchanged" | "failed";
  changedFields: string[];
  error: string | null;
}

export interface PlayerImportResult {
  error: string | null;
  created: number;
  updated: number;
  skipped: number;
  unchanged: number;
  failed: number;
  /** Per-row outcomes for the result report. */
  rowResults: RowResult[];
  /** Player IDs inserted then rolled back (cleanup failed) — manual action. */
  orphanedPlayerIds?: string[];
}

/** True when at least one change is selected to apply. */
export function hasSelectedChanges(row: PlayerImportPreviewRow): boolean {
  return row.changes.some((c) => c.willChange && c.selected);
}
