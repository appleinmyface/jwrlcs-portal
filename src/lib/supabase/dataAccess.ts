/**
 * Centralized data-access layer for JWRLCS.
 *
 * Read behavior (per data type):
 *   1. Query Supabase for published records.
 *   2. If the query succeeds and returns one or more valid records, use Supabase.
 *   3. If the query returns zero records (Season 8 not imported yet), use CSV.
 *   4. If Supabase is unavailable or returns an error, use CSV.
 *   5. Never combine duplicate Supabase and CSV rows.
 *   6. Never insert CSV records into Supabase automatically.
 *   7. Never fabricate placeholder league data.
 *
 * Mappers live in ./dataAccessMappers; readers live in ./dataAccessReaders.
 * This module orchestrates the Supabase-first / CSV-fallback merge.
 */
import { loadLeagueDataWithErrors } from "../dataLoader";
import type { LeagueData } from "../types";
import { getSupabaseClient, isSupabaseConfigured } from "./client";
import {
  loadSupabasePlayers,
  loadSupabaseTeams,
  buildGenericReaders,
} from "./dataAccessReaders";

export type DataSource = "supabase" | "csv";

export interface DataAccessResult {
  data: LeagueData;
  errors: Record<string, string | null>;
  source: DataSource;
  /** True when Supabase was configured but a read failed, so we fell back. */
  degraded: boolean;
}

// Re-export mappers for callers/tests that need them.
export {
  mapCsvPlayer,
  mapCsvTeam,
  mapSupabasePlayer,
  mapSupabaseTeam,
  pickAccount,
} from "./dataAccessMappers";

/**
 * Load all league data. When Supabase is configured, attempt to read live
 * published records per table; on any failure or empty result, fall back to
 * the corresponding CSV slice. The public site never goes blank.
 */
export async function loadLeagueData(): Promise<DataAccessResult> {
  // CSV is always available as the fallback. Load it once.
  const csv = await loadLeagueDataWithErrors();

  if (!isSupabaseConfigured) {
    return {
      data: csv.data,
      errors: csv.errors,
      source: "csv",
      degraded: false,
    };
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      data: csv.data,
      errors: csv.errors,
      source: "csv",
      degraded: false,
    };
  }

  const degradedRef = { degraded: false };

  const [playersRes, teamsRes, generic] = await Promise.all([
    loadSupabasePlayers(supabase, degradedRef),
    loadSupabaseTeams(supabase, degradedRef),
    buildGenericReaders(supabase, degradedRef),
  ]);
  const [
    scheduleRes,
    standingsRes,
    playoffsRes,
    announcementsRes,
    transactionsRes,
    powerRankingsRes,
  ] = await Promise.all([
    generic.schedule,
    generic.standings,
    generic.playoffs,
    generic.announcements,
    generic.transactions,
    generic.powerRankings,
  ]);

  const results = [
    playersRes,
    teamsRes,
    scheduleRes,
    standingsRes,
    playoffsRes,
    announcementsRes,
    transactionsRes,
    powerRankingsRes,
  ];

  // If every Supabase read failed (e.g. tables don't exist yet), use full CSV.
  const allFailed = results.every((r) => r.rows === null);
  if (allFailed) {
    return {
      data: csv.data,
      errors: csv.errors,
      source: "csv",
      degraded: true,
    };
  }

  // Merge: prefer Supabase rows per table, fall back to CSV slice otherwise.
  // Never combine the two for the same table (no duplicate records).
  const data: LeagueData = {
    players: playersRes.rows ?? csv.data.players,
    teams: teamsRes.rows ?? csv.data.teams,
    schedule: scheduleRes.rows ?? csv.data.schedule,
    standings: standingsRes.rows ?? csv.data.standings,
    playoffs: playoffsRes.rows ?? csv.data.playoffs,
    announcements: announcementsRes.rows ?? csv.data.announcements,
    transactions: transactionsRes.rows ?? csv.data.transactions,
    powerRankings: powerRankingsRes.rows ?? csv.data.powerRankings,
    config: csv.data.config,
  };

  // Source is "supabase" only if at least one table came from Supabase.
  const anySupabase = results.some((r) => r.rows !== null);

  return {
    data,
    errors: csv.errors,
    source: anySupabase ? "supabase" : "csv",
    degraded: degradedRef.degraded,
  };
}
