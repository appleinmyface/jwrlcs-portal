/**
 * Preseason draft display helpers — pure functions for resolving team
 * identity and rank labels (no network requests, no React).
 *
 * The preseason RPC supplies season_team_id / team_id but does not include a
 * logo URL in its documented response. Entries are resolved against existing
 * loaded season-team data by stable season_team_id (one batched lookup, never
 * one request per row). Abbreviation is the fallback only when the logo is
 * genuinely missing or fails to load.
 *
 * Rank labels use the server's tie_position consistently for every entry
 * when available, whether is_tied is true or false — this avoids mixing
 * tie_position (for tied rows) with rank (for untied rows). "tie" is appended
 * only when is_tied is true.
 */
import type { SeasonTeam } from "@/lib/supabase/rosters";
import type { PreseasonDraftEntry } from "@/lib/supabase/preseasonRankings";

export interface TeamIdentity {
  fullName: string;
  logoUrl: string | undefined;
  abbreviation: string | undefined;
  color: string | undefined;
}

/**
 * Build a map from season_team_id → the team's saved identity (logo,
 * abbreviation, color) from existing loaded season-team data. One batched
 * lookup; never one request per row.
 */
export function buildTeamIdentityMap(
  seasonTeams: SeasonTeam[],
): Map<string, SeasonTeam["team"]> {
  const m = new Map<string, SeasonTeam["team"]>();
  for (const st of seasonTeams) m.set(st.id, st.team);
  return m;
}

/**
 * Resolve a draft entry's team identity. Prefers the server-returned logo
 * (when present); otherwise falls back to the saved team logo/abbrev/color
 * resolved by season_team_id. Never makes a per-row request.
 */
export function resolveEntryTeam(
  e: PreseasonDraftEntry,
  teamMap: Map<string, SeasonTeam["team"]>,
): TeamIdentity {
  const team = e.season_team_id ? teamMap.get(e.season_team_id) : undefined;
  const fullName = e.team_name ?? team?.name ?? "Unknown";
  const logoUrl = e.team_logo_url ?? team?.logo_url ?? undefined;
  const abbreviation = e.team_abbreviation ?? team?.abbreviation ?? undefined;
  const color = e.team_color ?? team?.primary_color ?? undefined;
  return { fullName, logoUrl, abbreviation, color };
}

/**
 * The rank label for a draft entry. Uses the server's tie_position
 * consistently for every entry when available, whether is_tied is true or
 * false — this avoids mixing tie_position (for tied rows) with rank (for
 * untied rows). Falls back to rank when tie_position is absent. "tie" is
 * appended only when is_tied is true.
 */
export function rankLabel(e: PreseasonDraftEntry): string {
  const pos = e.tie_position ?? e.rank ?? null;
  if (pos == null) return "—";
  return e.is_tied ? `${pos} (tie)` : String(pos);
}
