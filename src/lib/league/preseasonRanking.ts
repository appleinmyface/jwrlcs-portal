/**
 * Preseason power-ranking draft selector (pure, no network requests).
 *
 * A preseason ranking is a FORECAST, not a match-performance ranking. It ranks
 * teams by combined official MMR of their active starters — higher combined
 * starter MMR ranks first. This reuses the existing authoritative roster data
 * (roster_memberships + player official_jwrl_rating / contract_mmr) and the
 * existing mmrCap helpers. It does NOT invent performance statistics.
 *
 * Rules:
 *  - Count active starters only (membership_role = "starter", status = "active",
 *    no ended_at). Substitutes and coaches are excluded.
 *  - Require the configured starter count and complete rating data for
 *    automatic ranking. Teams with incomplete rosters or missing ratings are
 *    listed separately as "Roster incomplete" / "Rating missing".
 *  - Missing ratings are NOT treated as zero.
 *  - For equal totals, teams are tied; a stable alphabetical display order is
 *    used only to assign row positions, and the explanation states this is a
 *    display tie-break only.
 *  - Cap issues are surfaced through the existing capStatus rules (not
 *    normalized away).
 *
 * This selector produces a NON-PERSISTED draft preview. It never writes to
 * Supabase and never fakes saved rankings. Persisting/publishing a preseason
 * edition requires backend support that does not yet exist (see
 * PRESEASON_BACKEND_BLOCKER).
 */
import type { RosterMembership } from "@/lib/supabase/rosters";
import type { SeasonTeam, AdminSeason } from "@/lib/supabase/rosters";
import {
  calculateStarterMmr,
  capStatus,
  getMembershipMmr,
  isCapStarter,
  type CapBreakdown,
} from "@/lib/league/mmrCap";

export const PRESEASON_METHOD_LABEL =
  "Preseason ranking based on combined official MMR of active starters.";

export const PRESEASON_METHOD_EXPLANATION =
  "Teams are ranked by the combined official MMR of their active starters. " +
  "Higher combined starter MMR ranks first. Substitutes and coaches are not " +
  "counted. This is a preseason forecast — not a match-performance ranking. " +
  "Equal totals are tied; alphabetical order is used only to display rows.";

/**
 * The exact backend contract that must exist before a preseason edition can be
 * generated, persisted, and published safely. Documented for handoff — do NOT
 * fake persistence with localStorage or frontend-only arrays.
 */
export const PRESEASON_BACKEND_BLOCKER = [
  "power_ranking_editions has no ranking_type / edition_type column to " +
    "distinguish a 'preseason' edition from a regular-season edition.",
  "No backend RPC exists to generate a preseason (MMR-based) edition. The " +
    "only generation path is recalculate_team_power_rankings, which is " +
    "performance-based and requires completed matches.",
  "No authorized publish workflow exists for a preseason draft (the existing " +
    "RPC/cron handles regular-season publication automatically).",
  "Required backend work: add a ranking_type column (or a dedicated " +
    "preseason_editions table), a generate_preseason_power_rankings RPC that " +
    "computes combined starter MMR server-side using the authoritative roster, " +
    "and an authorized publish endpoint that follows the existing historical " +
    "snapshot workflow without overwriting published regular-season editions.",
];

export interface PreseasonTeamEntry {
  seasonTeamId: string;
  teamName: string;
  teamSlug: string | null;
  abbrev: string;
  logoUrl: string | null;
  color: string | null;
  /** Combined starter MMR, or null when ratings are incomplete. */
  combinedMmr: number | null;
  starterCount: number;
  maxStarters: number;
  mmrComplete: boolean;
  missingMmrCount: number;
  cap: CapBreakdown;
  /** Display rank (1-based) among ranked teams, or null when unranked. */
  rank: number | null;
  /** True when this team's total ties with the team above it. */
  tied: boolean;
  /** Reason the team could not be automatically ranked, or null. */
  blockReason: string | null;
}

export interface PreseasonDraft {
  ranked: PreseasonTeamEntry[];
  unranked: PreseasonTeamEntry[];
  methodLabel: string;
  explanation: string;
  /** True when every team has the configured starter count + complete ratings. */
  complete: boolean;
}

/**
 * Build a preseason draft from authoritative roster data.
 *
 * @param seasonTeams  season teams for the selected season
 * @param memberships  roster memberships for the selected season
 * @param season       the selected season (for cap + max starters)
 */
export function buildPreseasonDraft(
  seasonTeams: SeasonTeam[],
  memberships: RosterMembership[],
  season: AdminSeason | null,
): PreseasonDraft {
  const cap = season?.starter_mmr_cap ?? null;
  const maxStarters = season?.max_starters ?? 3;

  const entries: PreseasonTeamEntry[] = seasonTeams.map((st) => {
    const breakdown = calculateStarterMmr(memberships, st.id, cap, maxStarters);
    const starters = memberships.filter(
      (m) => m.season_team_id === st.id && isCapStarter(m),
    );
    const blockReason = draftBlockReason(breakdown, maxStarters);
    return {
      seasonTeamId: st.id,
      teamName: st.team.name,
      teamSlug: st.team.slug,
      abbrev: st.team.abbreviation,
      logoUrl: st.team.logo_url,
      color: st.team.primary_color,
      combinedMmr: breakdown.mmrComplete ? breakdown.starterTotal : null,
      starterCount: breakdown.starterCount,
      maxStarters,
      mmrComplete: breakdown.mmrComplete,
      missingMmrCount: breakdown.missingMmrCount,
      cap: breakdown,
      rank: null,
      tied: false,
      blockReason,
    };
  });

  // Rankable teams: complete roster + complete ratings.
  const rankable = entries.filter((e) => e.blockReason === null);
  // Stable alphabetical display order before assigning positions.
  rankable.sort((a, b) =>
    a.teamName.localeCompare(b.teamName, undefined, { sensitivity: "base" }),
  );
  // Sort by combined MMR desc, keeping alphabetical as a stable sub-order.
  rankable.sort((a, b) => (b.combinedMmr ?? 0) - (a.combinedMmr ?? 0));

  let prevTotal: number | null = null;
  let prevRank = 0;
  rankable.forEach((e, i) => {
    const total = e.combinedMmr ?? 0;
    if (prevTotal !== null && total === prevTotal) {
      e.tied = true;
      e.rank = prevRank; // same rank as the team above
    } else {
      e.rank = i + 1;
      prevRank = i + 1;
    }
    prevTotal = total;
  });

  const unranked = entries.filter((e) => e.blockReason !== null);

  return {
    ranked: rankable,
    unranked,
    methodLabel: PRESEASON_METHOD_LABEL,
    explanation: PRESEASON_METHOD_EXPLANATION,
    complete: unranked.length === 0 && entries.length > 0,
  };
}

/** Why a team cannot be automatically ranked, or null if it is rankable. */
function draftBlockReason(b: CapBreakdown, maxStarters: number): string | null {
  if (b.starterCount < maxStarters)
    return `Roster incomplete (${b.starterCount}/${maxStarters} starters)`;
  if (!b.mmrComplete)
    return `Rating missing (${b.missingMmrCount} starter${b.missingMmrCount === 1 ? "" : "s"} without MMR)`;
  return null;
}

/** Re-export cap helpers for the draft UI. */
export { capStatus, getMembershipMmr };
