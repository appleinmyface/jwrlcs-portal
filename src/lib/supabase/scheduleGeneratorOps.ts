/**
 * Season 8 schedule generator — preview, classification, save, and bulk
 * publication operations. Uses the authenticated Supabase client and
 * existing RLS. No service-role key, no Edge Function. Audit entries are
 * created by existing database triggers — none are inserted manually.
 */
import { getSupabaseClient } from "./client";
import { isSupabaseConfigured } from "./config";
import type { SeasonTeamOption } from "./schedule";
import {
  buildGeneratedMatches,
  pairKey,
  validateGeneratedSchedule,
  validateSeason8Groups,
  type GeneratedMatchWithStatus,
  type GenerationPreview,
  type MatchStatus,
  type ScheduleValidationResult,
} from "./scheduleGenerator";

// Re-export the types this module's public functions return so callers can
// import them from a single entry point.
export type {
  GeneratedMatchWithStatus,
  GenerationPreview,
  MatchStatus,
  ScheduleValidationResult,
};

/**
 * Load existing group-stage matches for the season and classify each
 * generated match as new / exists / conflict.
 */
async function classifyAgainstExisting(
  seasonId: string,
  generated: GeneratedMatchWithStatus[],
): Promise<{ matches: GeneratedMatchWithStatus[]; error: string | null }> {
  if (!isSupabaseConfigured)
    return { matches: generated, error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase)
    return { matches: generated, error: "Database is not configured." };

  const { data, error } = await supabase
    .from("matches")
    .select(
      "match_code, home_season_team_id, away_season_team_id, group_code, phase",
    )
    .eq("season_id", seasonId)
    .eq("phase", "group");
  if (error) return { matches: generated, error: error.message };

  const existing = (data ?? []) as Array<{
    match_code: string;
    home_season_team_id: string | null;
    away_season_team_id: string | null;
    group_code: string | null;
  }>;

  const existingPairings = new Set<string>();
  const existingCodes = new Map<string, string>();
  for (const e of existing) {
    if (!e.home_season_team_id || !e.away_season_team_id) continue;
    const key = pairKey(e.home_season_team_id, e.away_season_team_id);
    existingPairings.add(key);
    existingCodes.set(e.match_code, key);
  }

  const classified = generated.map((m) => {
    const key = pairKey(m.home_season_team_id, m.away_season_team_id);
    const codeOwner = existingCodes.get(m.match_code);
    let genStatus: MatchStatus = "new";
    if (existingPairings.has(key)) genStatus = "exists";
    if (codeOwner && codeOwner !== key) genStatus = "conflict";
    return { ...m, genStatus };
  });

  return { matches: classified, error: null };
}

/**
 * Produce a full generation preview: validate groups, generate matches,
 * validate structure, classify against existing matches.
 */
export async function previewSchedule(
  seasonId: string,
  seasonTeams: SeasonTeamOption[],
): Promise<GenerationPreview> {
  const validation: ScheduleValidationResult =
    validateSeason8Groups(seasonTeams);
  if (!validation.valid) {
    return {
      validation,
      matches: [],
      newCount: 0,
      existsCount: 0,
      conflictCount: 0,
      alreadyComplete: false,
      error: null,
    };
  }

  const generated = buildGeneratedMatches(seasonId, seasonTeams);
  const structuralProblems = validateGeneratedSchedule(generated);
  if (structuralProblems.length > 0) {
    return {
      validation: { ...validation, problems: structuralProblems },
      matches: [],
      newCount: 0,
      existsCount: 0,
      conflictCount: 0,
      alreadyComplete: false,
      error: structuralProblems.join(" "),
    };
  }

  const { matches, error } = await classifyAgainstExisting(seasonId, generated);
  if (error) {
    return {
      validation,
      matches: [],
      newCount: 0,
      existsCount: 0,
      conflictCount: 0,
      alreadyComplete: false,
      error,
    };
  }

  const newCount = matches.filter((m) => m.genStatus === "new").length;
  const existsCount = matches.filter((m) => m.genStatus === "exists").length;
  const conflictCount = matches.filter(
    (m) => m.genStatus === "conflict",
  ).length;

  return {
    validation,
    matches,
    newCount,
    existsCount,
    conflictCount,
    alreadyComplete: newCount === 0 && conflictCount === 0,
    error: null,
  };
}

export interface SaveResult {
  created: number;
  error: string | null;
}

/**
 * Insert all missing (status === "new") matches in one bulk insert.
 * Re-classifies against existing matches immediately before writing to
 * prevent duplicates from concurrent runs. Verifies the returned row count.
 */
export async function saveMissingMatches(
  seasonId: string,
  seasonTeams: SeasonTeamOption[],
): Promise<SaveResult> {
  if (!isSupabaseConfigured)
    return { created: 0, error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase) return { created: 0, error: "Database is not configured." };

  const preview = await previewSchedule(seasonId, seasonTeams);
  if (preview.error) return { created: 0, error: preview.error };

  const toInsert = preview.matches.filter((m) => m.genStatus === "new");
  if (toInsert.length === 0) return { created: 0, error: null };

  const rows = toInsert.map((m) => ({
    season_id: m.season_id,
    match_code: m.match_code,
    phase: m.phase,
    group_code: m.group_code,
    round_number: m.round_number,
    round_name: m.round_name,
    home_season_team_id: m.home_season_team_id,
    away_season_team_id: m.away_season_team_id,
    best_of: m.best_of,
    scheduled_at: null,
    completed_at: null,
    status: "scheduled",
    home_series_wins: 0,
    away_series_wins: 0,
    winner_season_team_id: null,
    notes: null,
    publication_state: "draft",
    published_at: null,
  }));

  const { data, error } = await supabase
    .from("matches")
    .insert(rows)
    .select("id");
  if (error) return { created: 0, error: error.message };

  const inserted = (data ?? []) as Array<{ id: string }>;
  if (inserted.length !== toInsert.length) {
    return {
      created: inserted.length,
      error: `Expected ${toInsert.length} inserted rows but Supabase returned ${inserted.length}.`,
    };
  }

  return { created: inserted.length, error: null };
}

/**
 * Bulk publish or unpublish all group-stage matches for a season.
 * Verifies the returned affected-row count.
 */
export async function bulkSetGroupMatchPublication(
  seasonId: string,
  state: "published" | "unpublished",
): Promise<{ affected: number; error: string | null }> {
  if (!isSupabaseConfigured)
    return { affected: 0, error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase) return { affected: 0, error: "Database is not configured." };

  const now = new Date().toISOString();
  const patch: Record<string, unknown> = {
    publication_state: state,
    published_at: state === "published" ? now : null,
  };

  const { data, error } = await supabase
    .from("matches")
    .update(patch)
    .eq("season_id", seasonId)
    .eq("phase", "group")
    .select("id");
  if (error) return { affected: 0, error: error.message };

  const updated = (data ?? []) as Array<{ id: string }>;
  return { affected: updated.length, error: null };
}

/** Count existing group-stage matches for a season (for bulk button labels). */
export async function countGroupMatches(
  seasonId: string,
): Promise<{ count: number; error: string | null }> {
  if (!isSupabaseConfigured)
    return { count: 0, error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase) return { count: 0, error: "Database is not configured." };

  const { count, error } = await supabase
    .from("matches")
    .select("id", { count: "exact", head: true })
    .eq("season_id", seasonId)
    .eq("phase", "group");
  if (error) return { count: 0, error: error.message };
  return { count: count ?? 0, error: null };
}
