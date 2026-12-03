/**
 * Live Supabase power-ranking reader.
 *
 * Loads published power_ranking_editions + their power_ranking_entries for a
 * season. Uses the anonymous browser client and existing RLS — no
 * service-role key, no direct inserts/updates. The browser never calculates
 * or writes authoritative Power Scores; it only reads the automated snapshot.
 *
 * `power_ranking_editions` has a `status` column (NOT `is_published`). Public
 * queries filter with `status = "published"` and `published_at IS NOT NULL`.
 * `power_ranking_entries` stores the Power Score in `score`/`previous_score`,
 * statistical breakdowns in the `metrics` jsonb, and coverage in
 * `data_coverage`. These are mapped to the friendly frontend model the
 * selectors already consume.
 *
 * Editions default newest-first (ranking_date desc, edition_number desc).
 * A query failure is surfaced as an error (never silently empty) but remains
 * supplemental — it must not blank the rest of the public portal.
 */
import { getSupabaseClient } from "./client";
import { isSupabaseConfigured } from "./config";
import type {
  PowerRankingEditionRaw,
  PowerRankingEntryRaw,
  PowerRankingEditionWithEntries,
  PowerRankingResult,
} from "./powerRankingTypes";

type RawEdition = Record<string, unknown>;
type RawEntry = Record<string, unknown>;

function asNum(v: unknown): number | null {
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function asStr(v: unknown): string | null {
  if (v == null) return null;
  const s = String(v);
  return s === "" ? null : s;
}

function asBool(v: unknown): boolean | null {
  if (v == null) return null;
  if (typeof v === "boolean") return v;
  const s = String(v).toLowerCase();
  return s === "true" || s === "1" || s === "yes";
}

/**
 * Real columns selected from power_ranking_editions (no is_published).
 * `ranking_type` exists only on the QA staging project; on Production it is
 * absent. Selecting a non-existent column makes PostgREST error and would
 * break existing regular-season reads, so the legacy list (without
 * ranking_type) is used when the probe reports the column is unavailable.
 */
const EDITION_COLUMNS = [
  "id",
  "season_id",
  "edition_number",
  "title",
  "status",
  "ranking_type",
  "ranking_date",
  "methodology",
  "published_at",
  "period_start",
  "period_end",
  "calculation_version",
  "generated_automatically",
  "source_match_count",
  "source_game_count",
  "calculation_details",
  "created_at",
  "updated_at",
].join(", ");

/** Legacy column list for projects without the ranking_type column (Production). */
const LEGACY_EDITION_COLUMNS = EDITION_COLUMNS.replace(", ranking_type", "");

/** Real columns selected from power_ranking_entries. */
const ENTRY_COLUMNS = [
  "id",
  "season_id",
  "edition_id",
  "season_team_id",
  "rank",
  "previous_rank",
  "score",
  "previous_score",
  "score_change",
  "rationale",
  "metrics",
  "data_coverage",
  "created_at",
  "updated_at",
].join(", ");

function mapEditionRow(r: RawEdition): PowerRankingEditionRaw {
  return {
    id: String(r.id ?? ""),
    season_id: asStr(r.season_id),
    edition_number: asNum(r.edition_number),
    title: asStr(r.title),
    status: asStr(r.status),
    ranking_type: asStr(r.ranking_type),
    ranking_date: asStr(r.ranking_date),
    methodology: r.methodology ?? null,
    published_at: asStr(r.published_at),
    period_start: asStr(r.period_start),
    period_end: asStr(r.period_end),
    calculation_version: asStr(r.calculation_version),
    generated_automatically: asBool(r.generated_automatically),
    source_match_count: asNum(r.source_match_count),
    source_game_count: asNum(r.source_game_count),
    calculation_details: r.calculation_details ?? null,
    created_at: asStr(r.created_at),
    updated_at: asStr(r.updated_at),
    // Not present in the live table; retained for admin display compatibility.
    next_run_at: null,
    cron_schedule: null,
    formula: null,
  };
}

/**
 * Extract a numeric metrics field from the `metrics` jsonb. The backend stores
 * per-team statistical breakdowns inside `metrics`; the friendly frontend
 * model reads them as flat top-level numbers.
 */
function metric(metrics: unknown, key: string): number | null {
  if (!metrics || typeof metrics !== "object") return null;
  const v = (metrics as Record<string, unknown>)[key];
  return asNum(v);
}

function preseasonStarters(value:unknown):{playerId:string;mmr:number}[] {
  if(!value || typeof value!=="object")return [];
  const m=value as Record<string,unknown>;
  if(m.ranking_type!=="preseason" || m.is_complete!==true || !Array.isArray(m.starters) || m.starters.length!==3)return [];
  return m.starters.flatMap(r=>r && typeof r.player_id==="string" && Number.isInteger(r.official_jwrl_rating) && r.official_jwrl_rating>0 && r.membership_publication_state==="published" && r.player_publication_state==="published" ? [{playerId:r.player_id,mmr:r.official_jwrl_rating}] : []);
}
function mapEntryRow(r: RawEntry): PowerRankingEntryRaw {
  const metrics = r.metrics ?? null;
  const componentScores =
    (metrics &&
      typeof metrics === "object" &&
      (metrics as Record<string, unknown>).component_scores) ||
    null;
  return {
    id: String(r.id ?? ""),
    edition_id: asStr(r.edition_id),
    preseasonStarters: preseasonStarters(metrics),
    season_team_id: asStr(r.season_team_id),
    rank: asNum(r.rank),
    previous_rank: asNum(r.previous_rank),
    // Real column is `score` → friendly `power_score`.
    power_score: asNum(r.score),
    // Real column is `previous_score` → friendly `previous_power_score`.
    previous_power_score: asNum(r.previous_score),
    series_played: metric(metrics, "series_played"),
    series_wins: metric(metrics, "series_wins"),
    series_losses: metric(metrics, "series_losses"),
    series_win_pct: metric(metrics, "series_win_pct"),
    games_played: metric(metrics, "games_played"),
    games_wins: metric(metrics, "games_wins"),
    games_losses: metric(metrics, "games_losses"),
    game_win_pct: metric(metrics, "game_win_pct"),
    goals_for: metric(metrics, "goals_for"),
    goals_against: metric(metrics, "goals_against"),
    goal_differential: metric(metrics, "goal_differential"),
    goals_per_game: metric(metrics, "goals_per_game"),
    goals_against_per_game: metric(metrics, "goals_against_per_game"),
    goal_differential_per_game: metric(metrics, "goal_differential_per_game"),
    team_score_per_game: metric(metrics, "team_score_per_game"),
    assists_per_game: metric(metrics, "assists_per_game"),
    saves_per_game: metric(metrics, "saves_per_game"),
    shots_per_game: metric(metrics, "shots_per_game"),
    shooting_percentage: metric(metrics, "shooting_percentage"),
    strength_of_schedule: metric(metrics, "strength_of_schedule"),
    // Real column is `data_coverage` → friendly `stat_coverage`.
    stat_coverage: asNum(r.data_coverage),
    component_scores: componentScores ?? null,
    rationale: asStr(r.rationale),
  };
}

/**
 * Load published power-ranking editions for a season, newest-first. Each
 * edition includes its entries. When seasonId is omitted, loads all published
 * editions (the page resolves the latest).
 */
export async function loadPowerRankings(
  seasonId?: string,
): Promise<PowerRankingResult> {
  if (!isSupabaseConfigured)
    return { editions: [], error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase) return { editions: [], error: "Database is not configured." };

  try {
    // Use the legacy column list (without ranking_type) on Production so the
    // query does not error and break existing regular-season reads.
    const columns = (await preseasonBackendAvailable())
      ? EDITION_COLUMNS
      : LEGACY_EDITION_COLUMNS;
    let query = supabase
      .from("power_ranking_editions")
      .select(columns)
      .eq("status", "published")
      .not("published_at", "is", null)
      .order("ranking_date", { ascending: false, nullsFirst: false })
      .order("edition_number", { ascending: false, nullsFirst: false });
    if (seasonId) query = query.eq("season_id", seasonId);
    const { data: edData, error: edErr } = await query;
    if (edErr) return { editions: [], error: edErr.message };
    const editions = (edData ?? []) as unknown as RawEdition[];
    if (editions.length === 0) return { editions: [], error: null };

    const editionIds = editions.map((e) => String(e.id));
    const { data: enData, error: enErr } = await supabase
      .from("power_ranking_entries")
      .select(ENTRY_COLUMNS)
      .in("edition_id", editionIds)
      .order("rank", { ascending: true, nullsFirst: false });
    if (enErr) return { editions: [], error: enErr.message };

    const entriesByEdition = new Map<string, PowerRankingEntryRaw[]>();
    for (const e of (enData ?? []) as unknown as RawEntry[]) {
      const mapped = mapEntryRow(e);
      const eid = mapped.edition_id ?? "";
      const list = entriesByEdition.get(eid) ?? [];
      list.push(mapped);
      entriesByEdition.set(eid, list);
    }

    const result: PowerRankingEditionWithEntries[] = editions.map((e) => {
      const mapped = mapEditionRow(e);
      return {
        ...mapped,
        entries: entriesByEdition.get(mapped.id) ?? [],
      };
    });
    return { editions: result, error: null };
  } catch (e) {
    return { editions: [], error: (e as Error).message };
  }
}

/**
 * Load ALL editions for a season (including draft/unpublished) for admin
 * review. On projects with the ranking_type column, filters by ranking_type
 * when provided. On Production (no ranking_type column) the legacy column
 * list is used and the ranking_type filter is skipped — editions default to
 * regular_season. Drafts stay private — this function is only called from
 * authenticated admin routes and relies on RLS.
 */
export async function loadAdminPowerRankings(
  seasonId: string,
  rankingType?: "preseason" | "regular_season",
): Promise<PowerRankingResult> {
  if (!isSupabaseConfigured)
    return { editions: [], error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase) return { editions: [], error: "Database is not configured." };

  try {
    const hasRankingType = await preseasonBackendAvailable();
    const columns = hasRankingType ? EDITION_COLUMNS : LEGACY_EDITION_COLUMNS;
    let query = supabase
      .from("power_ranking_editions")
      .select(columns)
      .eq("season_id", seasonId)
      .order("ranking_date", { ascending: false, nullsFirst: false })
      .order("edition_number", { ascending: false, nullsFirst: false });
    // Only filter by ranking_type when the column exists (QA). On Production
    // the filter would error; editions default to regular_season.
    if (rankingType && hasRankingType)
      query = query.eq("ranking_type", rankingType);
    const { data: edData, error: edErr } = await query;
    if (edErr) return { editions: [], error: edErr.message };
    const editions = (edData ?? []) as unknown as RawEdition[];
    if (editions.length === 0) return { editions: [], error: null };

    const editionIds = editions.map((e) => String(e.id));
    const { data: enData, error: enErr } = await supabase
      .from("power_ranking_entries")
      .select(ENTRY_COLUMNS)
      .in("edition_id", editionIds)
      .order("rank", { ascending: true, nullsFirst: false });
    if (enErr) return { editions: [], error: enErr.message };

    const entriesByEdition = new Map<string, PowerRankingEntryRaw[]>();
    for (const e of (enData ?? []) as unknown as RawEntry[]) {
      const mapped = mapEntryRow(e);
      const eid = mapped.edition_id ?? "";
      const list = entriesByEdition.get(eid) ?? [];
      list.push(mapped);
      entriesByEdition.set(eid, list);
    }

    const result: PowerRankingEditionWithEntries[] = editions.map((e) => {
      const mapped = mapEditionRow(e);
      return {
        ...mapped,
        entries: entriesByEdition.get(mapped.id) ?? [],
      };
    });
    return { editions: result, error: null };
  } catch (e) {
    return { editions: [], error: (e as Error).message };
  }
}

/**
 * Resolve an edition's ranking type. When the column is absent (Production),
 * editions default to "regular_season". This never throws.
 */
export function rankingTypeOf(
  edition: PowerRankingEditionRaw,
): "preseason" | "regular_season" {
  const t = (edition.ranking_type ?? "").toLowerCase();
  return t === "preseason" ? "preseason" : "regular_season";
}

/**
 * Detect whether the active project supports the preseason ranking_type column
 * + generate RPC. Probed once and cached. Production lacks both, so preseason
 * generation is feature-gated and shows a backend blocker there.
 *
 * A ranking_type column probe alone does not prove all three RPCs are
 * available, but it is the only signal readable with the publishable key.
 * The probe distinguishes:
 *   - "unsupported" — the column does not exist (Production) → false
 *   - "available" — the column exists (rows or empty success) → true
 *   - "uncertain" — a network/auth error that is NOT a missing-column error.
 *     An uncertain result is treated as unavailable for gating (the workflow
 *     is hidden) but is NOT cached, so a later retry can recover.
 */
export type PreseasonSupportState = "unsupported" | "available" | "uncertain";

let preseasonSupportCache: PreseasonSupportState | null = null;

/** Simple boolean: true only when the backend is confirmed available. */
export async function preseasonBackendAvailable(): Promise<boolean> {
  return (await preseasonBackendState()) === "available";
}

export async function preseasonBackendState(): Promise<PreseasonSupportState> {
  if (preseasonSupportCache !== null) return preseasonSupportCache;
  if (!isSupabaseConfigured) {
    preseasonSupportCache = "unsupported";
    return "unsupported";
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    preseasonSupportCache = "unsupported";
    return "unsupported";
  }
  // Probe by selecting ranking_type on a single row. A "column does not exist"
  // error means Production (no preseason support). Any other result (rows or
  // an empty success) means the column exists. A network/auth error is
  // uncertain and is NOT cached so a later retry can recover.
  try {
    const { error } = await supabase
      .from("power_ranking_editions")
      .select("id,ranking_type")
      .limit(1);
    if (error) {
      if (
        /ranking_type.*does not exist|column.*ranking_type/i.test(error.message)
      ) {
        preseasonSupportCache = "unsupported";
        return "unsupported";
      }
      // Auth (42501) or other errors are uncertain, not "unsupported".
      return "uncertain";
    }
    preseasonSupportCache = "available";
    return "available";
  } catch {
    return "uncertain";
  }
}

/** Reset the cached preseason-support probe (used by tests). */
export function _resetPreseasonSupportCache(): void {
  preseasonSupportCache = null;
}

/**
 * Recalculate the current edition via the deployed RPC. Exactly one call,
 * authenticated browser client, no service-role key. The database performs
 * the authoritative calculation. The RPC JSON response may carry a
 * `publication_state` property (distinct from the table's `status` column);
 * that response field is valid and is not renamed here.
 *
 * MANUAL RECALCULATION (any day):
 *   The backend restricts the *automatic* Monday cron to Mondays, but a
 *   verified administrator may recalculate on any day. To include newly
 *   eligible published results through the intended current cutoff, manual
 *   recalculation OMITS ranking_date — the server uses its own current
 *   America/New_York date as the cutoff. We never substitute the previous
 *   Monday (which would exclude newer results or recalculate the wrong
 *   edition) and never fabricate a date to evade validation.
 *
 *   The edition's stored `ranking_date` (a Monday) is the edition/week date —
 *   a label, not the calculation timestamp. The actual calculation timestamp
 *   is the server's current date. These are distinct.
 */
export async function recalculatePowerRankings(input: {
  seasonId: string;
  /**
   * When provided, pins the edition's week date. Manual recalculation should
   * omit this so the server uses the current cutoff and includes the newest
   * results. Only pass an explicit date when intentionally recalculating a
   * specific past week.
   */
  rankingDate?: string;
}): Promise<{ data: unknown; error: string | null }> {
  if (!isSupabaseConfigured)
    return { data: null, error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase) return { data: null, error: "Database is not configured." };

  try {
    const payload: Record<string, unknown> = { season_id: input.seasonId };
    // Manual recalculation omits ranking_date so the server uses the current
    // cutoff. Only include it when an explicit week date is intentionally
    // requested (never the edition's stored Monday for a "current" recalc).
    if (input.rankingDate) payload.ranking_date = input.rankingDate;
    const { data, error } = await supabase.rpc(
      "recalculate_team_power_rankings",
      { payload },
    );
    if (error) return { data: null, error: error.message };
    return { data, error: null };
  } catch (e) {
    return { data: null, error: (e as Error).message };
  }
}

/** Translate common recalculation RPC errors into readable copy. */
export function translateRecalcError(err: {
  code?: string;
  message: string;
}): string {
  const code = (err.code ?? "").toUpperCase();
  const msg = err.message ?? "";
  if (code === "42501" || /permission|unauthorized|not authorized/i.test(msg))
    return "Your administrator session is not authorized. Sign in again.";
  if (code === "P0002" || /not found|no longer exist/i.test(msg))
    return "The selected season or edition no longer exists.";
  if (/timeout|lock/i.test(msg))
    return "The recalculation could not obtain the lock. Wait briefly and retry.";
  if (/window|closed/i.test(msg)) return "The recalculation window is closed.";
  // Missing eligible results — the backend reports no completed
  // matches/statistics to rank. This is NOT a generic error.
  if (
    /no.*eligible|no.*completed|no.*results|no.*matches|no.*statistics|nothing to rank|no teams/i.test(
      msg,
    )
  )
    return msg;
  return msg || "The recalculation could not be completed.";
}

/**
 * The interpreted outcome of a recalculation RPC response. Distinguishes a
 * created/updated edition from a no-data result (no eligible results) without
 * assuming generic status fields. `created` is true only when the response
 * carries an edition id; `noData` is true when the response indicates no
 * eligible results were available.
 */
export interface RecalcOutcome {
  created: boolean;
  noData: boolean;
  editionId: string | null;
  message: string;
}

/**
 * Interpret a recalculation RPC response into a typed outcome. Does not
 * assume generic `status` or `ranked_team_count` fields — reads only fields
 * the response actually carries (edition_id/id, ranked_team_count,
 * message/notice). A null/empty response with no edition id is treated as
 * no-data, not success.
 */
export function interpretRecalcResult(data: unknown): RecalcOutcome {
  const r = (Array.isArray(data) ? data[0] : data) as Record<
    string,
    unknown
  > | null;
  if (!r || typeof r !== "object") {
    return {
      created: false,
      noData: true,
      editionId: null,
      message:
        "Regular-season rankings require eligible published match results and statistics. Use preseason rankings until results are available.",
    };
  }
  const editionId = asStr(r.edition_id ?? r.id);
  const ranked = asNum(r.ranked_team_count ?? r.ranked_count);
  // An explicit no-eligible-results signal from the backend.
  const notice = asStr(r.message ?? r.notice ?? r.detail ?? r.reason);
  const noDataSignal =
    /no.*eligible|no.*completed|no.*results|no.*matches|no.*statistics|nothing to rank|no teams/i.test(
      notice ?? "",
    );
  if (!editionId && (noDataSignal || ranked === 0)) {
    return {
      created: false,
      noData: true,
      editionId: null,
      message:
        "Regular-season rankings require eligible published match results and statistics. Use preseason rankings until results are available.",
    };
  }
  if (!editionId) {
    return {
      created: false,
      noData: true,
      editionId: null,
      message:
        "Regular-season rankings require eligible published match results and statistics. Use preseason rankings until results are available.",
    };
  }
  return {
    created: true,
    noData: false,
    editionId,
    message: `Recalculated. Edition: ${editionId.slice(0, 8)}. Ranked teams: ${ranked != null ? String(ranked) : "—"}.`,
  };
}
