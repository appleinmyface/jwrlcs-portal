/**
 * Pure power-ranking display selectors (no network requests).
 *
 * Resolves each entry's season_team_id through season_teams → teams by stable
 * UUID (never by name). Derives rank movement, score change, and incomplete-
 * coverage warnings from the stored snapshot. The browser never calculates
 * authoritative Power Scores — it only reads the automated values.
 *
 * Supporting statistics (series/games records, per-game metrics, SoS,
 * coverage) are RECOMPUTED from the authoritative public snapshot via
 * `computePowerRankingSupport` and merged onto each resolved entry. The stored
 * `metrics` jsonb is not a reliable display source (it is frequently empty or
 * missing keys while the Power Score and rationale are populated), so the
 * recomputed values guarantee the podium, table, breakdown, rationale, and
 * coverage indicator all describe the same team and statistical scope. The
 * stored `power_score`, `rank`, `previous_rank`, `rationale`, and
 * `component_scores` remain the authoritative ranking values.
 */
import type { SnapshotIndexes } from "@/lib/supabase/publicSnapshotTypes";
import type { PublicSnapshot } from "@/lib/supabase/publicSnapshotTypes";
import type {
  PowerRankingEditionWithEntries,
  PowerRankingEntryRaw,
  MethodologyWeight,
} from "@/lib/supabase/powerRankingTypes";
import {
  TEAM_STAT_V1_METHODOLOGY,
  DEFAULT_CALCULATION_VERSION,
} from "@/lib/supabase/powerRankingTypes";
import {
  computePowerRankingSupport,
  editionCutoff,
} from "./powerRankingSupport";

export type RankMovement = "up" | "down" | "none" | "new";

export interface ResolvedRankingEntry {
  entry: PowerRankingEntryRaw;
  seasonTeamId: string | null;
  teamName: string;
  teamSlug: string | null;
  logoUrl?: string;
  color?: string;
  abbrev: string;
  rank: number;
  previousRank: number | null;
  powerScore: number | null;
  previousPowerScore: number | null;
  movement: RankMovement;
  rankDelta: number;
  scoreChange: number | null;
  hasIncompleteCoverage: boolean;
  componentScores: Record<string, number>;
  rationale: string | null;
}

export interface ResolvedRankingEdition {
  edition: PowerRankingEditionWithEntries;
  ranked: ResolvedRankingEntry[];
  notRanked: ResolvedRankingEntry[];
  methodology: MethodologyWeight[];
  calculationVersion: string;
  /** "preseason" | "regular_season" (defaults to regular_season when absent). */
  rankingType: "preseason" | "regular_season";
}

/** Pick the newest published edition (ranking_date desc, edition_number desc). */
export function pickLatestEdition(
  editions: PowerRankingEditionWithEntries[],
): PowerRankingEditionWithEntries | null {
  if (editions.length === 0) return null;
  const sorted = [...editions].sort((a, b) => {
    const rd = (b.ranking_date ?? "").localeCompare(a.ranking_date ?? "");
    if (rd !== 0) return rd;
    return (b.edition_number ?? 0) - (a.edition_number ?? 0);
  });
  return sorted[0];
}

function deriveMovement(entry: PowerRankingEntryRaw): {
  movement: RankMovement;
  rankDelta: number;
} {
  if (entry.previous_rank == null) return { movement: "new", rankDelta: 0 };
  const diff = entry.previous_rank - (entry.rank ?? 0);
  if (diff > 0) return { movement: "up", rankDelta: diff };
  if (diff < 0) return { movement: "down", rankDelta: Math.abs(diff) };
  return { movement: "none", rankDelta: 0 };
}

function parseComponentScores(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const n = Number(v);
    if (Number.isFinite(n)) out[k] = n;
  }
  return out;
}

/**
 * Resolve an edition's entries through the snapshot indexes. Entries with a
 * null rank (no eligible completed games) are separated into `notRanked`.
 *
 * Supporting statistics are recomputed from the authoritative snapshot and
 * merged onto each entry, replacing the unreliable stored `metrics` jsonb for
 * display. The stored `power_score`, `rank`, `previous_rank`, `rationale`,
 * and `component_scores` are preserved as the authoritative ranking values.
 * `snap` may be omitted only when callers intentionally want the raw stored
 * metrics (none currently do); the public path always passes the snapshot.
 */
export function resolveRankingEdition(
  edition: PowerRankingEditionWithEntries,
  indexes: SnapshotIndexes,
  snap?: PublicSnapshot,
): ResolvedRankingEdition {
  const ranked: ResolvedRankingEntry[] = [];
  const notRanked: ResolvedRankingEntry[] = [];

  // Derive the publication cutoff so supporting statistics describe the SAME
  // scope the stored Power Score was calculated over. A historical
  // publication's records and explanation are never altered by later matches.
  // The latest/current edition (no period_end/ranking_date) uses all completed
  // results. See `editionCutoff` for the priority order.
  const cutoff = editionCutoff(edition);

  for (const entry of edition.entries) {
    const stId = entry.season_team_id;
    const st = stId ? indexes.seasonTeamsById.get(stId) : undefined;
    const team = st ? indexes.teamsById.get(st.team_id) : undefined;
    const { movement, rankDelta } = deriveMovement(entry);
    const powerScore = entry.power_score;
    const prevScore = entry.previous_power_score;
    const scoreChange =
      powerScore != null && prevScore != null ? powerScore - prevScore : null;

    // Recompute supporting statistics from the authoritative snapshot so the
    // podium, table, breakdown, rationale, and coverage share one scope. When
    // no snapshot is supplied, fall back to the stored metrics (defensive).
    const support =
      snap && stId
        ? computePowerRankingSupport(stId, snap, indexes, cutoff)
        : null;
    const merged: PowerRankingEntryRaw = support
      ? { ...entry, ...support }
      : entry;
    const coverage = merged.stat_coverage ?? null;

    const resolved: ResolvedRankingEntry = {
      entry: merged,
      seasonTeamId: stId,
      teamName: team?.name ?? "Unknown team",
      teamSlug: team?.slug ?? null,
      logoUrl: team?.logo_url ?? undefined,
      color: team?.primary_color ?? undefined,
      abbrev: team?.abbreviation ?? "—",
      rank: merged.rank ?? 0,
      previousRank: merged.previous_rank,
      powerScore,
      previousPowerScore: prevScore,
      movement,
      rankDelta,
      scoreChange,
      hasIncompleteCoverage: coverage != null && coverage < 1,
      componentScores: parseComponentScores(entry.component_scores),
      rationale: entry.rationale,
    };
    if (entry.rank == null) notRanked.push(resolved);
    else ranked.push(resolved);
  }

  ranked.sort((a, b) => a.rank - b.rank);

  const methodology = parseMethodology(edition.methodology);
  const calcVersion =
    edition.calculation_version ?? DEFAULT_CALCULATION_VERSION;
  const rankingType =
    (edition.ranking_type ?? "").toLowerCase() === "preseason"
      ? "preseason"
      : "regular_season";

  return {
    edition,
    ranked,
    notRanked,
    methodology,
    calculationVersion: calcVersion,
    rankingType,
  };
}

/** Parse methodology metadata from the edition, falling back to team-stat-v1. */
function parseMethodology(raw: unknown): MethodologyWeight[] {
  if (!raw || typeof raw !== "object") return TEAM_STAT_V1_METHODOLOGY;
  const arr = Array.isArray(raw)
    ? raw
    : (raw as Record<string, unknown>).weights;
  if (!Array.isArray(arr)) return TEAM_STAT_V1_METHODOLOGY;
  const out: MethodologyWeight[] = [];
  for (const item of arr as Record<string, unknown>[]) {
    const key = String(item.key ?? "");
    const label = String(item.label ?? "");
    const weight = Number(item.weight);
    if (key && label && Number.isFinite(weight)) {
      out.push({ key, label, weight });
    }
  }
  return out.length > 0 ? out : TEAM_STAT_V1_METHODOLOGY;
}

/** Format a power score with one decimal. */
export function fmtPowerScore(v: number | null): string {
  if (v == null || !Number.isFinite(v)) return "—";
  return v.toFixed(1);
}

/** Format a per-game metric with one decimal. */
export function fmtPerGame(v: number | null): string {
  if (v == null || !Number.isFinite(v)) return "—";
  return v.toFixed(1);
}

/** Format a percentage with one decimal + %. */
export function fmtRankPct(v: number | null): string {
  if (v == null || !Number.isFinite(v)) return "—";
  return `${v.toFixed(1)}%`;
}
