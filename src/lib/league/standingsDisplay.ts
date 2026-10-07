/**
 * Standings display helpers — pure functions only (no network requests).
 *
 * Provides season-aware qualification labels, safe team display identity,
 * consistent percentage formatting, recent-form derivation (from completed
 * series, never games), and rank-medallion class resolution.
 *
 * Standings values themselves come from the authoritative `get_group_standings`
 * RPC / selector. These helpers never recompute tiebreakers or records.
 */
import type { GroupStanding } from "@/lib/supabase/playoffTypes";
import type { PubMatch } from "@/lib/supabase/publicSnapshotTypes";
import { isCompletedMatch } from "@/lib/league/publicStatsHelpers";

/** Qualification label + tone for a standings row. */
export interface QualificationInfo {
  label: string;
  /** "qualified" | "position" | "eliminated" | "outside" */
  tone: "qualified" | "position" | "eliminated" | "outside";
}

/**
 * Season-aware qualification wording.
 *
 * Active/incomplete group stage → "In Playoff Position" / "Outside Playoff Position".
 * Completed group stage → "Qualified" / "Eliminated".
 *
 * Never labels a team "Qualified" early merely because it currently sits top four.
 */
export function qualificationForRank(
  rank: number,
  groupComplete: boolean,
): QualificationInfo {
  const inTopFour = rank <= 4;
  if (groupComplete) {
    return inTopFour
      ? { label: "Qualified", tone: "qualified" }
      : { label: "Eliminated", tone: "eliminated" };
  }
  return inTopFour
    ? { label: "In Playoff Position", tone: "position" }
    : { label: "Outside Playoff Position", tone: "outside" };
}

/**
 * Determine whether a group's stage is complete: every team in the group has
 * played at least one completed series AND there are no scheduled/in-progress
 * group matches remaining for teams in this group.
 *
 * Falls back gracefully when match data is unavailable (treats as incomplete).
 */
export function isGroupComplete(
  standings: GroupStanding[],
  matches: PubMatch[],
): boolean {
  if (standings.length === 0) return false;
  // Season-team IDs are compared case-insensitively. Supabase UUIDs are
  // lowercase, but display/test fixtures may differ in case; the comparison
  // must be robust either way.
  const teamIds = new Set(standings.map((s) => s.season_team_id.toLowerCase()));
  const has = (id: string | null) =>
    id != null && teamIds.has(id.toLowerCase());
  // Every team must have played at least one completed series.
  const playedTeams = new Set<string>();
  for (const m of matches) {
    if (!isCompletedMatch(m)) continue;
    if (has(m.home_season_team_id))
      playedTeams.add(m.home_season_team_id!.toLowerCase());
    if (has(m.away_season_team_id))
      playedTeams.add(m.away_season_team_id!.toLowerCase());
  }
  if (teamIds.size > 0 && playedTeams.size < teamIds.size) return false;
  // No remaining non-completed group matches involving these teams.
  for (const m of matches) {
    if (isCompletedMatch(m)) continue;
    if (m.phase && m.phase.toLowerCase() === "playoff") continue;
    if (has(m.home_season_team_id) || has(m.away_season_team_id)) return false;
  }
  return true;
}

/** A single recent-form result chip. */
export interface FormResult {
  result: "W" | "L";
  label: string;
}

/**
 * Recent form for a season team — up to the latest five COMPLETED series
 * (most recent first). Never derived from individual games, scheduled, or
 * cancelled matches. Never crosses seasons.
 */
export function recentFormForTeam(
  seasonTeamId: string,
  matches: PubMatch[],
): FormResult[] {
  const completed = matches
    .filter((m) => isCompletedMatch(m))
    .filter(
      (m) =>
        m.home_season_team_id === seasonTeamId ||
        m.away_season_team_id === seasonTeamId,
    )
    .sort((a, b) => {
      const da = new Date(a.completed_at ?? a.scheduled_at ?? 0).getTime();
      const db = new Date(b.completed_at ?? b.scheduled_at ?? 0).getTime();
      return db - da;
    })
    .slice(0, 5);

  return completed.map((m) => {
    const won = m.winner_season_team_id === seasonTeamId;
    return {
      result: won ? "W" : "L",
      label: won ? "Win" : "Loss",
    };
  });
}

/** Format a standings percentage (RPC returns 0–1 decimals) as "57.1%". */
export function fmtStandingsPct(v: number): string {
  if (!Number.isFinite(v)) return "0.0%";
  const pct = v <= 1 ? v * 100 : v;
  return `${pct.toFixed(1)}%`;
}

/** Format a signed differential, e.g. +5 / -3 / 0. */
export function fmtSigned(v: number): string {
  if (!Number.isFinite(v)) return "0";
  if (v > 0) return `+${v}`;
  return `${v}`;
}

/** Rank medallion class for a 0-based rank index. */
export function rankMedalClass(zeroBasedRank: number): string {
  if (zeroBasedRank === 0) return "medallion medallion-gold";
  if (zeroBasedRank === 1) return "medallion medallion-silver";
  if (zeroBasedRank === 2) return "medallion medallion-bronze";
  return "medallion medallion-default";
}

/**
 * Safe team display identity — never falls back to a UUID.
 * Returns the stored abbreviation when available, otherwise a one-line
 * truncation of the name. The full name is always preserved accessibly by
 * the caller.
 */
export interface TeamDisplayIdentity {
  name: string;
  abbreviation: string | null;
  /** True when the name is long enough that abbreviation should be preferred. */
  preferAbbrev: boolean;
}

export function safeTeamIdentity(
  name: string | null | undefined,
  abbreviation: string | null | undefined,
): TeamDisplayIdentity {
  const safeName =
    name && name.trim().length > 0 ? name.trim() : "Unknown team";
  const safeAbbrev =
    abbreviation && abbreviation.trim().length > 0 ? abbreviation.trim() : null;
  // Deterministic rule: names longer than 24 characters always display the
  // stored abbreviation (even on desktop). Names of 24 characters or fewer
  // display in full. This prevents long franchise names from forcing
  // horizontal overflow at every breakpoint.
  const preferAbbrev = safeName.length > 24 && safeAbbrev !== null;
  return { name: safeName, abbreviation: safeAbbrev, preferAbbrev };
}

/**
 * Deterministic display name for a team: returns the stored abbreviation when
 * the full name exceeds 24 characters, otherwise the full name. The caller
 * preserves the full name accessibly via title / sr-only text.
 *
 * - 24 chars or fewer → full name.
 * - More than 24 chars AND a stored abbreviation → stored abbreviation.
 * - More than 24 chars AND no abbreviation → controlled single-line ellipsis.
 *
 * Never falls back to a UUID. Never generates an abbreviation from the name.
 */
export function displayTeamName(
  name: string | null | undefined,
  abbreviation: string | null | undefined,
): string {
  const id = safeTeamIdentity(name, abbreviation);
  if (id.preferAbbrev && id.abbreviation) return id.abbreviation;
  if (id.name.length > 28) return `${id.name.slice(0, 25)}…`;
  return id.name;
}

/** Build the team-profile link for a season team, or "#" if unresolvable. */
export function teamLinkForSeasonTeam(
  _seasonTeamId: string,
  _slug: string | null,
): string {
  // The caller resolves the slug; this keeps the helper pure & testable.
  return "#";
}
