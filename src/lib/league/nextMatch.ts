/**
 * Next-match selection for the public Home page (pure, no network requests).
 *
 * Selects the earliest *upcoming, scheduled* published match for the selected
 * season across all groups, comparing actual timestamps (not formatted date
 * strings) so a null/TBD fixture can never outrank a real upcoming date.
 *
 * Exclusions:
 *  - completed / cancelled matches
 *  - matches with no valid scheduled_at timestamp (TBD fixtures stay on the
 *    Schedule page but never become "Next Match")
 *  - projected playoff placeholders: playoff-phase matches whose participants
 *    are not yet decided (home or away season team is null)
 *  - past fixtures (scheduled_at earlier than now)
 *
 * Sort is by scheduled_at timestamp ascending (Date.getTime), then match_code
 * as a stable tiebreaker — never by array order, creation date, or team name.
 */
import type { PubMatch } from "@/lib/supabase/publicSnapshotTypes";

/** Parse a scheduled_at into an epoch ms number, or null when invalid/absent. */
function scheduledTime(m: PubMatch): number | null {
  if (!m.scheduled_at) return null;
  const t = Date.parse(m.scheduled_at);
  return Number.isNaN(t) ? null : t;
}

/** True for a playoff-phase match whose participants are not yet decided. */
function isPlayoffPlaceholder(m: PubMatch): boolean {
  if ((m.phase ?? "").toLowerCase() !== "playoff") return false;
  // A real playoff fixture has both participants assigned. Projected
  // downstream slots leave home/away null until the bracket is generated.
  return m.home_season_team_id == null || m.away_season_team_id == null;
}

/** True when a match is eligible to be the "Next Match" (upcoming + scheduled). */
export function isNextMatchEligible(
  m: PubMatch,
  now: number = Date.now(),
): boolean {
  const status = (m.status ?? "").toLowerCase();
  if (status === "completed" || status === "cancelled" || status === "canceled")
    return false;
  if (isPlayoffPlaceholder(m)) return false;
  const t = scheduledTime(m);
  if (t == null) return false; // TBD / unscheduled never qualifies
  return t >= now;
}

/**
 * Select the earliest upcoming scheduled match across all groups for the
 * given matches. Returns null when no eligible upcoming match exists.
 *
 * Comparison is by actual timestamp (Date.getTime), not formatted strings.
 */
export function selectNextMatch(
  matches: PubMatch[],
  now: number = Date.now(),
): PubMatch | null {
  let best: PubMatch | null = null;
  let bestTime = Infinity;
  for (const m of matches) {
    if (!isNextMatchEligible(m, now)) continue;
    const t = scheduledTime(m);
    if (t == null) continue;
    if (
      t < bestTime ||
      (t === bestTime &&
        best !== null &&
        (m.match_code ?? "").localeCompare(best.match_code ?? "") < 0)
    ) {
      best = m;
      bestTime = t;
    }
  }
  return best;
}

/** Upcoming scheduled matches (eligible), sorted by timestamp ascending. */
export function selectUpcomingMatches(
  matches: PubMatch[],
  now: number = Date.now(),
  limit = 5,
): PubMatch[] {
  const eligible = matches.filter((m) => isNextMatchEligible(m, now));
  eligible.sort((a, b) => {
    const ta = scheduledTime(a) ?? Infinity;
    const tb = scheduledTime(b) ?? Infinity;
    if (ta !== tb) return ta - tb;
    return (a.match_code ?? "").localeCompare(b.match_code ?? "");
  });
  return eligible.slice(0, limit);
}
