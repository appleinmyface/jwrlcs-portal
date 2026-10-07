/**
 * Preseason power-ranking generation, draft retrieval, and publication —
 * deployed QA backend contract.
 *
 * DEPLOYED CONTRACT (QA staging project only — Production has none of these):
 *
 * All three RPCs accept a single JSON argument named `payload` and return a
 * single JSON object (the supabase-js client wraps it; we read the first
 * element if an array is returned).
 *
 * 1. Generate a saved draft:
 *    supabase.rpc("generate_preseason_power_rankings", {
 *      payload: {
 *        season_id: <string>,
 *        request_id: <uuid>,            // created once per intentional generation; preserved on retry
 *        ranking_date: "YYYY-MM-DD"     // OPTIONAL — omit to use server America/New_York date
 *      }
 *    })
 *    A blocked generation (incomplete rosters / missing ratings / cap issues)
 *    can STILL successfully save a draft. The response carries `blockers`.
 *
 * 2. Retrieve a saved draft (NOT published editions):
 *    supabase.rpc("get_preseason_power_ranking_draft", {
 *      payload: { season_id: <string> }   // OR { edition_id: <string> }
 *    })
 *    Pass exactly one identifier. Returns the saved draft/preview edition and
 *    its ordered entries. The handoff does not specify the no-draft response;
 *    a null/empty response is treated as "no draft" (not an error).
 *
 * 3. Publish:
 *    supabase.rpc("publish_preseason_power_rankings", {
 *      payload: {
 *        edition_id: <string>,
 *        input_fingerprint: <string>,    // from the saved draft — never reconstructed
 *        confirmation: <string>,        // must exactly match draft.required_confirmation
 *        request_id: <uuid>             // distinct from the generation request_id
 *      }
 *    })
 *    Successful publication returns publication_state: "published" and
 *    can_publish: false. That combination is SUCCESS, not a blocked publication.
 *
 * Response fields used: publication_state, can_publish, blockers,
 * required_confirmation, input_fingerprint, edition_id, ranking_type,
 * ranking_date, entries (each with rank, tie_position, is_tied,
 * combined_starter_mmr, score, season_team_id, team name/logo/abbrev,
 * starter details, eligibility).
 *
 * Safety:
 *  - Generate and Publish are separate actions (never auto-publish).
 *  - The authenticated browser client is used; no service-role key.
 *  - A timeout is treated as an uncertain outcome — the caller reconciles
 *    by re-reading the saved draft (and, for publish, the published-edition
 *    reader) before retrying the identical idempotent request.
 *  - Drafts are never faked with localStorage or frontend-only arrays.
 *  - Stale-draft error 40001 requires regeneration.
 */
import { getSupabaseClient } from "./client";
import { isSupabaseConfigured } from "./config";
import type { PowerRankingEditionWithEntries } from "./powerRankingTypes";

/** A single starter's contribution to a preseason draft entry. */
export interface PreseasonStarterDetail {
  player_id: string | null;
  player_name: string | null;
  mmr: number | null;
  role: string | null;
}

/**
 * A structured validation blocker returned by the backend. The contract
 * returns blocker OBJECTS (with message/code/team fields), not plain strings.
 * This typed shape is rendered explicitly so an object is never stringified
 * into the UI as "[object Object]".
 */
export interface PreseasonBlocker {
  /** Readable human-facing message. */
  message: string;
  /** Stable machine code for error handling / corrective-action mapping. */
  code: string | null;
  /** Affected team name when available. */
  team_name: string | null;
  /** Affected season_team_id when available. */
  season_team_id: string | null;
  /** Affected player name when available (e.g. missing rating). */
  player_name: string | null;
  /** Raw object for diagnostics. */
  raw: unknown;
}

/** A preseason draft entry as returned by the backend (already server-sorted). */
export interface PreseasonDraftEntry {
  season_team_id: string | null;
  team_name: string | null;
  team_slug: string | null;
  team_abbreviation: string | null;
  team_logo_url: string | null;
  team_color: string | null;
  /** Server-assigned rank (1-based). */
  rank: number | null;
  /** Shared position for tied teams (server tie handling). */
  tie_position: number | null;
  is_tied: boolean | null;
  /** Combined official MMR of active starters — the ranking metric. */
  combined_starter_mmr: number | null;
  /** Percentage of the season cap (NOT raw MMR). */
  score: number | null;
  /** Eligibility/blocker reason for this team, if any. */
  blocker: string | null;
  /** Structured entry-level blockers (when the backend returns objects). */
  blockers: PreseasonBlocker[];
  starters: PreseasonStarterDetail[];
}

/** The saved preseason draft edition returned by generate / get-draft. */
export interface PreseasonDraftEdition {
  edition_id: string | null;
  season_id: string | null;
  ranking_type: string | null;
  ranking_date: string | null;
  /** "draft" | "preview" | "published" | … */
  publication_state: string | null;
  can_publish: boolean | null;
  /** Exact text the admin must retype to publish. Never reconstructed. */
  required_confirmation: string | null;
  /** Server fingerprint of the inputs used to generate this draft. */
  input_fingerprint: string | null;
  /** Structured edition-level validation blockers. */
  blockers: PreseasonBlocker[];
  entries: PreseasonDraftEntry[];
  raw: unknown;
}

export interface PreseasonGenerateInput {
  seasonId: string;
  /** Created once per intentional generation; preserved on retry. */
  requestId: string;
  /** Optional YYYY-MM-DD; omit to use the server's America/New_York date. */
  rankingDate?: string;
}

export interface PreseasonGenerateResult {
  draft: PreseasonDraftEdition | null;
}

export interface PreseasonPublishInput {
  editionId: string;
  /** From the saved draft — never reconstructed. */
  inputFingerprint: string;
  /** Must exactly match draft.required_confirmation. */
  confirmation: string;
  /** Distinct from the generation request_id; preserved on retry. */
  requestId: string;
}

export interface PreseasonPublishResult {
  draft: PreseasonDraftEdition | null;
  /** True when the server confirmed publication_state === "published". */
  published: boolean;
}

/** A typed error from the preseason RPCs. */
export interface PreseasonRpcError {
  message: string;
  /** PostgREST/Postgres SQLSTATE code when available (e.g. "40001"). */
  code: string | null;
  /** True when the error is a timeout / network uncertainty (not a failure). */
  uncertain: boolean;
}

function asRecord(data: unknown): Record<string, unknown> | null {
  if (data == null) return null;
  const r = Array.isArray(data) ? data[0] : data;
  if (r && typeof r === "object") return r as Record<string, unknown>;
  return null;
}

function asStr(v: unknown): string | null {
  if (v == null) return null;
  const s = String(v);
  return s === "" ? null : s;
}

function asNum(v: unknown): number | null {
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function asBool(v: unknown): boolean | null {
  if (v == null) return null;
  if (typeof v === "boolean") return v;
  const s = String(v).toLowerCase();
  return s === "true" || s === "1" || s === "yes";
}

/**
 * Parse a list of blockers that may arrive as OBJECTS (the deployed contract)
 * or as plain strings (a legacy/fallback shape). Each object is rendered
 * explicitly via its `message` field so an object is never stringified into
 * the UI as "[object Object]".
 *
 * Recognized object fields: message, code, team_name / team, season_team_id,
 * player_name / player. Unknown shapes fall back to a readable string but
 * never to a raw object dump.
 */
function parseBlockers(v: unknown): PreseasonBlocker[] {
  if (!Array.isArray(v)) return [];
  const out: PreseasonBlocker[] = [];
  for (const item of v) {
    if (item == null) continue;
    if (typeof item === "string") {
      const s = item.trim();
      if (s.length > 0)
        out.push({
          message: s,
          code: null,
          team_name: null,
          season_team_id: null,
          player_name: null,
          raw: item,
        });
      continue;
    }
    if (typeof item === "object") {
      const r = item as Record<string, unknown>;
      const message =
        asStr(r.message ?? r.reason ?? r.detail ?? r.description) ??
        asStr(r.msg) ??
        null;
      const code = asStr(r.code ?? r.error_code ?? r.type);
      const teamName = asStr(r.team_name ?? r.team ?? r.teamname);
      const seasonTeamId = asStr(r.season_team_id ?? r.team_id);
      const playerName = asStr(r.player_name ?? r.player ?? r.playername);
      // Never stringify an object into the UI. If no readable message field is
      // present, use a readable fallback rather than "[object Object]".
      out.push({
        message: message ?? "Unrecognized validation blocker.",
        code,
        team_name: teamName,
        season_team_id: seasonTeamId,
        player_name: playerName,
        raw: item,
      });
    }
  }
  return out;
}

function parseStarters(v: unknown): PreseasonStarterDetail[] {
  if (!Array.isArray(v)) return [];
  return v.map((s) => {
    const r = (s ?? null) as Record<string, unknown> | null;
    return {
      player_id: r ? asStr(r.player_id ?? r.id) : null,
      player_name: r ? asStr(r.player_name ?? r.name) : null,
      mmr: r ? asNum(r.mmr ?? r.rating ?? r.official_jwrl_rating) : null,
      role: r ? asStr(r.role ?? r.membership_role) : null,
    };
  });
}

function parseEntries(v: unknown): PreseasonDraftEntry[] {
  if (!Array.isArray(v)) return [];
  return v.map((e) => {
    const r = (e ?? null) as Record<string, unknown> | null;
    if (!r) {
      return {
        season_team_id: null,
        team_name: null,
        team_slug: null,
        team_abbreviation: null,
        team_logo_url: null,
        team_color: null,
        rank: null,
        tie_position: null,
        is_tied: null,
        combined_starter_mmr: null,
        score: null,
        blocker: null,
        blockers: [],
        starters: [],
      };
    }
    return {
      season_team_id: asStr(r.season_team_id ?? r.team_id),
      team_name: asStr(r.team_name ?? r.name),
      team_slug: asStr(r.team_slug ?? r.slug),
      team_abbreviation: asStr(
        r.team_abbreviation ?? r.abbreviation ?? r.abbrev,
      ),
      team_logo_url: asStr(r.team_logo_url ?? r.logo_url),
      team_color: asStr(r.team_color ?? r.primary_color ?? r.color),
      rank: asNum(r.rank),
      tie_position: asNum(r.tie_position ?? r.tied_position),
      is_tied: asBool(r.is_tied ?? r.tied),
      combined_starter_mmr: asNum(r.combined_starter_mmr ?? r.combined_mmr),
      score: asNum(r.score),
      blocker: asStr(r.blocker ?? r.blocker_message ?? r.reason),
      blockers: parseBlockers(r.blockers ?? r.blocker_list ?? r.entry_blockers),
      starters: parseStarters(r.starters ?? r.starter_details),
    };
  });
}

/** Parse the common draft-edition shape returned by generate / get-draft / publish. */
function parseDraftEdition(data: unknown): PreseasonDraftEdition {
  const r = asRecord(data);
  if (!r) {
    return {
      edition_id: null,
      season_id: null,
      ranking_type: null,
      ranking_date: null,
      publication_state: null,
      can_publish: null,
      required_confirmation: null,
      input_fingerprint: null,
      blockers: [],
      entries: [],
      raw: data,
    };
  }
  return {
    edition_id: asStr(r.edition_id ?? r.id),
    season_id: asStr(r.season_id),
    ranking_type: asStr(r.ranking_type),
    ranking_date: asStr(r.ranking_date),
    publication_state: asStr(r.publication_state ?? r.status),
    can_publish: asBool(r.can_publish),
    required_confirmation: asStr(r.required_confirmation),
    input_fingerprint: asStr(r.input_fingerprint),
    blockers: parseBlockers(
      r.blockers ?? r.validation_errors ?? r.validation_blockers,
    ),
    entries: parseEntries(r.entries ?? r.teams ?? r.ranking),
    raw: data,
  };
}

/**
 * Classify a supabase-rpc error into a typed PreseasonRpcError. Distinguishes
 * unauthorized (42501), stale draft (40001), timeout/uncertain, and column-
 * missing (Production) cases.
 */
function classifyError(err: {
  code?: string;
  message: string;
  details?: unknown;
}): PreseasonRpcError {
  const code = (err.code ?? "").toUpperCase();
  const msg = err.message ?? "";
  const uncertain = /timeout|timed out|network|fetch|aborted|lock/i.test(msg);
  return { message: msg, code: code || null, uncertain };
}

/**
 * Generate (and save) a preseason draft edition via the deployed RPC. The
 * database computes combined starter MMR server-side using the authoritative
 * roster and persists a draft edition. A completed match is NOT required.
 *
 * A blocked generation (incomplete rosters / missing ratings / cap issues) can
 * still successfully save a draft — the returned draft carries `blockers`.
 * Does NOT publish.
 */
export async function generatePreseasonDraft(
  input: PreseasonGenerateInput,
): Promise<{
  data: PreseasonGenerateResult | null;
  error: PreseasonRpcError | null;
}> {
  if (!isSupabaseConfigured)
    return {
      data: null,
      error: {
        message: "Database is not configured.",
        code: null,
        uncertain: false,
      },
    };
  const supabase = getSupabaseClient();
  if (!supabase)
    return {
      data: null,
      error: {
        message: "Database is not configured.",
        code: null,
        uncertain: false,
      },
    };

  const payload: Record<string, unknown> = {
    season_id: input.seasonId,
    request_id: input.requestId,
  };
  if (input.rankingDate) payload.ranking_date = input.rankingDate;

  try {
    const { data, error } = await supabase.rpc(
      "generate_preseason_power_rankings",
      { payload },
    );
    if (error)
      return {
        data: null,
        error: classifyError({ code: error.code, message: error.message }),
      };
    const draft = parseDraftEdition(data);
    return { data: { draft }, error: null };
  } catch (e) {
    const err = e as { code?: string; message?: string };
    return {
      data: null,
      error: classifyError({
        code: err.code,
        message: err.message ?? String(e),
      }),
    };
  }
}

/**
 * Retrieve a saved preseason draft (draft/preview editions only — NOT
 * published editions) via the deployed RPC. Pass exactly one identifier:
 * seasonId OR editionId.
 *
 * A null/empty response is treated as "no draft" (returns draft: null, no
 * error) — the handoff does not specify the no-draft shape, so we do not
 * treat a missing draft as an error.
 */
export async function getPreseasonDraft(input: {
  seasonId?: string;
  editionId?: string;
}): Promise<{
  data: { draft: PreseasonDraftEdition | null } | null;
  error: PreseasonRpcError | null;
}> {
  if (!isSupabaseConfigured)
    return {
      data: null,
      error: {
        message: "Database is not configured.",
        code: null,
        uncertain: false,
      },
    };
  const supabase = getSupabaseClient();
  if (!supabase)
    return {
      data: null,
      error: {
        message: "Database is not configured.",
        code: null,
        uncertain: false,
      },
    };

  const payload: Record<string, unknown> = {};
  if (input.editionId) payload.edition_id = input.editionId;
  else if (input.seasonId) payload.season_id = input.seasonId;
  else
    return {
      data: null,
      error: {
        message: "Exactly one of seasonId or editionId is required.",
        code: null,
        uncertain: false,
      },
    };

  try {
    const { data, error } = await supabase.rpc(
      "get_preseason_power_ranking_draft",
      { payload },
    );
    if (error)
      return {
        data: null,
        error: classifyError({ code: error.code, message: error.message }),
      };
    // No-draft response: a null/empty payload is "no draft", not an error.
    if (data == null) return { data: { draft: null }, error: null };
    const r = asRecord(data);
    if (
      !r ||
      (r.edition_id == null &&
        r.id == null &&
        !Array.isArray((data as { entries?: unknown }).entries))
    )
      return { data: { draft: null }, error: null };
    const draft = parseDraftEdition(data);
    return { data: { draft }, error: null };
  } catch (e) {
    const err = e as { code?: string; message?: string };
    return {
      data: null,
      error: classifyError({
        code: err.code,
        message: err.message ?? String(e),
      }),
    };
  }
}

/**
 * Publish a saved preseason draft edition via the deployed authorized RPC.
 * Requires the edition_id, the draft's input_fingerprint (never
 * reconstructed), an exact confirmation match, and a distinct publication
 * request_id (preserved on retry).
 *
 * Successful publication returns publication_state: "published" and
 * can_publish: false — that combination is SUCCESS.
 */
export async function publishPreseasonEdition(
  input: PreseasonPublishInput,
): Promise<{
  data: PreseasonPublishResult | null;
  error: PreseasonRpcError | null;
}> {
  if (!isSupabaseConfigured)
    return {
      data: null,
      error: {
        message: "Database is not configured.",
        code: null,
        uncertain: false,
      },
    };
  const supabase = getSupabaseClient();
  if (!supabase)
    return {
      data: null,
      error: {
        message: "Database is not configured.",
        code: null,
        uncertain: false,
      },
    };

  try {
    const { data, error } = await supabase.rpc(
      "publish_preseason_power_rankings",
      {
        payload: {
          edition_id: input.editionId,
          input_fingerprint: input.inputFingerprint,
          confirmation: input.confirmation,
          request_id: input.requestId,
        },
      },
    );
    if (error)
      return {
        data: null,
        error: classifyError({ code: error.code, message: error.message }),
      };
    const draft = parseDraftEdition(data);
    const published =
      (draft.publication_state ?? "").toLowerCase() === "published" &&
      draft.can_publish === false;
    return { data: { draft, published }, error: null };
  } catch (e) {
    const err = e as { code?: string; message?: string };
    return {
      data: null,
      error: classifyError({
        code: err.code,
        message: err.message ?? String(e),
      }),
    };
  }
}

/** Translate a PreseasonRpcError into readable admin copy. */
export function translatePreseasonError(err: PreseasonRpcError): string {
  const code = err.code ?? "";
  const msg = err.message ?? "";
  if (code === "42501" || /permission|unauthorized|not authorized/i.test(msg))
    return "Your administrator session is not authorized. Sign in again.";
  if (
    /ranking_type.*does not exist|column.*ranking_type|function.*does not exist/i.test(
      msg,
    )
  )
    return "This project does not support preseason rankings yet (backend work required).";
  if (
    code === "40001" ||
    /stale|fingerprint|changed since|inputs have changed/i.test(msg)
  )
    return "The draft is stale — roster, rating, cap, or publication inputs changed since generation. Regenerate the draft before publishing.";
  if (code === "P0002" || /not found|no longer exist/i.test(msg))
    return "The selected season or draft edition no longer exists. Regenerate the draft.";
  if (err.uncertain)
    return "The operation could not be confirmed (timeout or network error). Re-read the draft to check its outcome before retrying the same request.";
  if (/incomplete|missing.*mmr|roster|cap/i.test(msg))
    return "One or more teams have incomplete rosters or missing ratings. Resolve the blockers before publishing.";
  if (/confirmation|mismatch|does not match/i.test(msg))
    return "The confirmation text does not match. Re-enter the exact required confirmation.";
  return msg || "The preseason operation could not be completed.";
}

/**
 * Map a PreseasonDraftEdition to the shared PowerRankingEditionWithEntries
 * model so existing selectors/UI can render it. Server ordering and tie
 * handling (tie_position / is_tied) are preserved.
 */
export function draftToEdition(
  draft: PreseasonDraftEdition,
): PowerRankingEditionWithEntries {
  return {
    id: draft.edition_id ?? "",
    season_id: draft.season_id,
    edition_number: null,
    title: null,
    status: draft.publication_state ?? "draft",
    ranking_type: draft.ranking_type ?? "preseason",
    ranking_date: draft.ranking_date,
    methodology: null,
    published_at:
      (draft.publication_state ?? "").toLowerCase() === "published"
        ? draft.ranking_date
        : null,
    period_start: null,
    period_end: null,
    calculation_version: "preseason-mmr",
    generated_automatically: true,
    source_match_count: 0,
    source_game_count: 0,
    calculation_details: null,
    created_at: null,
    updated_at: null,
    next_run_at: null,
    cron_schedule: null,
    formula: null,
    entries: draft.entries.map((e) => ({
      id: e.season_team_id ?? "",
      edition_id: draft.edition_id,
      season_team_id: e.season_team_id,
      rank: e.rank,
      previous_rank: null,
      power_score: e.combined_starter_mmr,
      previous_power_score: null,
      series_played: null,
      series_wins: null,
      series_losses: null,
      series_win_pct: null,
      games_played: null,
      games_wins: null,
      games_losses: null,
      game_win_pct: null,
      goals_for: null,
      goals_against: null,
      goal_differential: null,
      goals_per_game: null,
      goals_against_per_game: null,
      goal_differential_per_game: null,
      team_score_per_game: null,
      assists_per_game: null,
      saves_per_game: null,
      shots_per_game: null,
      shooting_percentage: null,
      strength_of_schedule: null,
      stat_coverage: null,
      component_scores: null,
      rationale: e.is_tied ? "Tied" : e.blocker,
    })),
  };
}

// Re-export the blocker display helper for callers that import it from this
// module. The implementation lives in a focused display module.
export { describeBlocker } from "@/lib/league/preseasonBlockerDisplay";
