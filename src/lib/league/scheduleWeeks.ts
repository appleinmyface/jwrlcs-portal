/**
 * Schedule week derivation + grouping (pure, no network requests).
 *
 * Competition weeks are derived from each match's authoritative `round_number`
 * field — NOT from scheduled_at / completed_at. This is critical because
 * predetermined regular-season fixtures are generated with a competition week
 * assigned but scheduled_at = null. Deriving weeks from timestamps caused
 * undated published matchups to vanish from the weekly view.
 *
 * The group-schedule generator assigns round_number 1..N (Season 8 uses 1..5)
 * as the competition week. A match stays in its assigned week regardless of
 * when (or whether) it is scheduled or completed. Rescheduled and makeup
 * matches remain in their assigned competition week unless an administrator
 * explicitly changes round_number.
 *
 * Matches with no round_number are placed in an admin-visible
 * "Week assignment needed" bucket (week 0) rather than silently labeled Week 1.
 *
 * Week numbers are presentation-only and never written to Supabase here.
 */
import type { PubMatch } from "@/lib/supabase/publicSnapshotTypes";

export interface WeekBucket {
  /** 1-based league week number. 0 = "Week assignment needed". */
  week: number;
  /** Human label, e.g. "Week 3" or "Week assignment needed". */
  label: string;
  /** ISO date string (UTC midnight) of the week's start, or null for week 0. */
  start: string | null;
  /** ISO date string (UTC midnight) of the week's end (exclusive), or null. */
  end: string | null;
}

/** Sentinel week number for matches missing a round_number assignment. */
export const UNASSIGNED_WEEK = 0;
export const UNASSIGNED_LABEL = "Week assignment needed";

/**
 * The authoritative competition week for a match: its `round_number`.
 * Returns null when the match has no round_number (unassigned).
 */
export function matchWeekNumber(m: PubMatch): number | null {
  if (m.round_number == null) return null;
  const n = Math.floor(m.round_number);
  if (!Number.isFinite(n) || n < 1) return null;
  return n;
}

/**
 * Build the ordered list of league-week buckets for a season.
 *
 * Weeks are derived from the distinct round_number values present in the
 * matches. Only weeks that actually contain at least one match are emitted
 * (so week navigation never shows empty weeks). The "Week assignment needed"
 * bucket (week 0) is appended last when matches lack a round_number.
 *
 * The seasonStartIso/seasonEndIso parameters are accepted for backward
 * compatibility but no longer drive week placement; weeks are independent of
 * calendar dates.
 */
export function buildWeekBuckets(
  _seasonStartIso: string | null,
  _seasonEndIso: string | null,
  matches: PubMatch[],
): WeekBucket[] {
  const weeks = new Set<number>();
  let hasUnassigned = false;
  for (const m of matches) {
    const w = matchWeekNumber(m);
    if (w == null) {
      hasUnassigned = true;
    } else {
      weeks.add(w);
    }
  }

  const sorted = [...weeks].sort((a, b) => a - b);
  const buckets: WeekBucket[] = sorted.map((w) => ({
    week: w,
    label: `Week ${w}`,
    start: null,
    end: null,
  }));

  if (hasUnassigned) {
    buckets.push({
      week: UNASSIGNED_WEEK,
      label: UNASSIGNED_LABEL,
      start: null,
      end: null,
    });
  }

  // No matches at all — return a single synthetic Week 1 so the UI always has
  // a valid current week (callers guard against empty match lists upstream).
  if (buckets.length === 0) {
    buckets.push({
      week: 1,
      label: "Week 1",
      start: null,
      end: null,
    });
  }
  return buckets;
}

/**
 * The match's effective display date (completed_at preferred, else
 * scheduled_at). Used only for display ordering within a week, never for
 * week assignment.
 */
export function matchEffectiveDate(m: PubMatch): number | null {
  const c = m.completed_at ? Date.parse(m.completed_at) : NaN;
  if (!Number.isNaN(c)) return c;
  const s = m.scheduled_at ? Date.parse(m.scheduled_at) : NaN;
  if (!Number.isNaN(s)) return s;
  return null;
}

/** Which week bucket a match belongs to, based on its round_number. */
export function weekForMatch(
  m: PubMatch,
  buckets: WeekBucket[],
): WeekBucket | null {
  const w = matchWeekNumber(m);
  if (w == null) {
    // Unassigned → the week-0 bucket if present.
    return buckets.find((b) => b.week === UNASSIGNED_WEEK) ?? null;
  }
  return buckets.find((b) => b.week === w) ?? null;
}

/**
 * Deterministically choose the default week index for the viewer.
 *
 * - Completed season: the latest week containing a completed match.
 * - Otherwise: the earliest week that still has unplayed (non-completed)
 *   fixtures. If every week is completed, the last week.
 * - Weeks containing only undated fixtures are valid candidates (they have
 *   unplayed fixtures).
 */
export function defaultWeekIndex(
  buckets: WeekBucket[],
  matches: PubMatch[],
  seasonStatus: string | null,
): number {
  if (buckets.length === 0) return 0;
  const isCompletedSeason = (seasonStatus ?? "").toLowerCase() === "completed";
  const completed = (m: PubMatch) =>
    (m.status ?? "").toLowerCase() === "completed";

  const matchesInBucket = (b: WeekBucket): PubMatch[] =>
    matches.filter((m) => weekForMatch(m, buckets)?.week === b.week);

  if (isCompletedSeason) {
    let latest = 0;
    for (let i = 0; i < buckets.length; i++) {
      if (matchesInBucket(buckets[i]).some(completed)) latest = i;
    }
    return latest;
  }

  // Earliest week with at least one unplayed fixture.
  for (let i = 0; i < buckets.length; i++) {
    const inB = matchesInBucket(buckets[i]);
    if (inB.length > 0 && inB.some((m) => !completed(m))) return i;
  }
  // No unplayed fixtures — fall back to the last non-unassigned week.
  for (let i = buckets.length - 1; i >= 0; i--) {
    if (
      buckets[i].week !== UNASSIGNED_WEEK &&
      matchesInBucket(buckets[i]).length > 0
    )
      return i;
  }
  return buckets.length - 1;
}

export interface WeekGroupSection {
  groupCode: "A" | "B";
  matches: PubMatch[];
}

/** Split a week's regular-season matches into Group A / Group B sections. */
export function splitWeekByGroup(weekMatches: PubMatch[]): {
  groupA: PubMatch[];
  groupB: PubMatch[];
  ungrouped: PubMatch[];
} {
  const groupA: PubMatch[] = [];
  const groupB: PubMatch[] = [];
  const ungrouped: PubMatch[] = [];
  for (const m of weekMatches) {
    const g = (m.group_code ?? "").toUpperCase();
    if (g === "A") groupA.push(m);
    else if (g === "B") groupB.push(m);
    else ungrouped.push(m);
  }
  return { groupA, groupB, ungrouped };
}

/**
 * Sort matches within a week deterministically. Dated matches sort by their
 * effective date ascending; undated matches sort after dated ones, ordered by
 * match_code so null timestamps never randomly reorder cards.
 */
export function sortWeekMatches(a: PubMatch, b: PubMatch): number {
  const ta = matchEffectiveDate(a);
  const tb = matchEffectiveDate(b);
  if (ta != null && tb != null) {
    if (ta !== tb) return ta - tb;
  } else if (ta != null && tb == null) {
    return -1; // a is dated, b is not → a first
  } else if (ta == null && tb != null) {
    return 1; // b is dated, a is not → b first
  }
  return (a.match_code ?? "").localeCompare(b.match_code ?? "");
}

/**
 * Minimal structural type accepted by isAwaitingScheduling. Both PubMatch and
 * PlayoffMatchRow satisfy it, so the same helper works for weekly + playoff
 * schedule views.
 */
export type SchedulableMatch = {
  status?: string | null;
  scheduled_at: string | null;
};

/** True when a match has no scheduled_at and is not completed (awaiting scheduling). */
export function isAwaitingScheduling(m: SchedulableMatch): boolean {
  const s = (m.status ?? "").toLowerCase();
  if (s === "completed" || s === "cancelled" || s === "canceled") return false;
  return !m.scheduled_at;
}
