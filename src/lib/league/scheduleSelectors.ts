/**
 * Schedule pure selectors (no network requests).
 *
 * Combines the week-derivation helpers in ./scheduleWeeks with the playoff
 * topology to build a complete public schedule presentation:
 *
 *  - Regular-season matches grouped into competition weeks derived from each
 *    match's authoritative `round_number` field (NOT scheduled_at /
 *    completed_at). Predetermined fixtures with scheduled_at = null remain
 *    visible in their assigned week as "Date/time TBD". A match stays in its
 *    week regardless of when it is scheduled or completed.
 *  - All 15 double-elimination playoff nodes, merging official `public.matches`
 *    rows (authoritative when present) with presentation-only placeholders
 *    derived from playoffTopology. Placeholders never carry a fake UUID or a
 *    Match Details link; they only show source labels ("Winner of UB-QF1").
 *
 * Week numbers are presentation-only and never written to Supabase.
 */
import type { PubMatch } from "@/lib/supabase/publicSnapshotTypes";
import type { BracketSlot, PlayoffMatchRow } from "@/lib/supabase/playoffTypes";
import {
  buildWeekBuckets,
  defaultWeekIndex,
  weekForMatch,
  splitWeekByGroup,
  sortWeekMatches,
  isAwaitingScheduling,
  type WeekBucket,
} from "./scheduleWeeks";
import { resolveBracket } from "./playoffSelectors";
import type { GroupStandingsResponse } from "@/lib/supabase/playoffTypes";
import { ALL_TOPOLOGY_NODES } from "./playoffTopology";

/** A regular-season week with its Group A / Group B match splits. */
export interface RegularSeasonWeek {
  bucket: WeekBucket;
  groupA: PubMatch[];
  groupB: PubMatch[];
  ungrouped: PubMatch[];
}

/** Build the ordered list of regular-season weeks with group splits. */
export function buildRegularSeasonWeeks(
  seasonStartIso: string | null,
  seasonEndIso: string | null,
  matches: PubMatch[],
): RegularSeasonWeek[] {
  const regular = matches.filter(
    (m) => (m.phase ?? "").toLowerCase() !== "playoff",
  );
  const buckets = buildWeekBuckets(seasonStartIso, seasonEndIso, regular);
  return buckets.map((bucket) => {
    const inWeek = regular
      .filter((m) => {
        const b = weekForMatch(m, buckets);
        return b?.week === bucket.week;
      })
      .sort(sortWeekMatches);
    const { groupA, groupB, ungrouped } = splitWeekByGroup(inWeek);
    return { bucket, groupA, groupB, ungrouped };
  });
}

/** Deterministic default week index for the regular season. */
export function defaultRegularWeekIndex(
  weeks: RegularSeasonWeek[],
  matches: PubMatch[],
  seasonStatus: string | null,
): number {
  const buckets = weeks.map((w) => w.bucket);
  return defaultWeekIndex(buckets, matches, seasonStatus);
}

/** Re-export awaiting-scheduling helper for calendar/weekly views. */
export { isAwaitingScheduling };

/* ── playoff schedule ── */

/** A playoff schedule slot — either an official match or a placeholder. */
export interface PlayoffScheduleSlot {
  slot: BracketSlot;
  /** True when an official public.matches row exists for this node. */
  isOfficial: boolean;
  /** Stable presentation key (topology node code, e.g. "UB-QF1"). */
  code: string;
}

/** The complete playoff schedule (all 15 nodes) grouped into playoff weeks. */
export interface PlayoffScheduleWeek {
  label: string;
  slots: PlayoffScheduleSlot[];
}

/**
 * Build the complete playoff schedule by merging official matches with the
 * topology placeholders. Every one of the 15 nodes appears exactly once.
 * Official rows replace their corresponding placeholder; missing downstream
 * rows remain presentation-only placeholders with source labels.
 */
export function buildPlayoffSchedule(
  officialMatches: PlayoffMatchRow[],
  standings: GroupStandingsResponse | null,
): PlayoffScheduleSlot[] {
  const bracket = resolveBracket(officialMatches, standings);
  const byKey = new Map<string, BracketSlot>();
  for (const slot of [
    bracket.upper.qf1,
    bracket.upper.qf2,
    bracket.upper.qf3,
    bracket.upper.qf4,
    bracket.upper.sf1,
    bracket.upper.sf2,
    bracket.upper.final,
    bracket.lower.r1m1,
    bracket.lower.r1m2,
    bracket.lower.r2m1,
    bracket.lower.r2m2,
    bracket.lower.sf,
    bracket.lower.final,
    bracket.grandFinal.gf1,
    bracket.grandFinal.gf2,
  ]) {
    byKey.set(slot.key, slot);
  }
  return ALL_TOPOLOGY_NODES.map((n) => {
    const slot = byKey.get(n.key)!;
    return {
      slot,
      isOfficial: slot.match != null,
      code: n.code,
    };
  });
}

/** Group the 15 playoff slots into presentation weeks. */
export function groupPlayoffWeeks(
  slots: PlayoffScheduleSlot[],
): PlayoffScheduleWeek[] {
  const byCode = new Map(slots.map((s) => [s.code, s]));
  const pick = (code: string) => byCode.get(code)!;
  return [
    {
      label: "Playoff Week 1 — Upper Quarterfinals",
      slots: [pick("UB-QF1"), pick("UB-QF2"), pick("UB-QF3"), pick("UB-QF4")],
    },
    {
      label: "Playoff Week 2 — Upper Semifinals & Lower Round 1",
      slots: [pick("UB-SF1"), pick("UB-SF2"), pick("LB-R1M1"), pick("LB-R1M2")],
    },
    {
      label: "Playoff Week 3 — Upper Final & Lower Round 2",
      slots: [pick("UB-F"), pick("LB-R2M1"), pick("LB-R2M2")],
    },
    {
      label: "Playoff Week 4 — Lower Semifinal & Lower Final",
      slots: [pick("LB-SF"), pick("LB-F")],
    },
    {
      label: "Championship Week — Grand Finals",
      slots: [pick("GF1"), pick("GF2")],
    },
  ];
}

/* ── playoff schedule grouped by bracket section ── */

export type PlayoffSectionAccent = "primary" | "magenta" | "gold";

export interface PlayoffRoundGroup {
  label: string;
  slots: PlayoffScheduleSlot[];
}

export interface PlayoffSection {
  id: "upper" | "lower" | "grand_final";
  label: string;
  accent: PlayoffSectionAccent;
  rounds: PlayoffRoundGroup[];
}

/**
 * Group the 15 playoff slots into Upper Bracket / Lower Bracket / Grand Finals
 * sections, each split into readable rounds. Uses round names (not invented
 * playoff-week numbers) because no authoritative competition-week mapping
 * exists for playoff matches. Every topology node appears exactly once.
 */
export function groupPlayoffBySection(
  slots: PlayoffScheduleSlot[],
): PlayoffSection[] {
  const byCode = new Map(slots.map((s) => [s.code, s]));
  const pick = (code: string) => byCode.get(code)!;
  return [
    {
      id: "upper",
      label: "Upper Bracket",
      accent: "primary",
      rounds: [
        {
          label: "Quarterfinals",
          slots: [
            pick("UB-QF1"),
            pick("UB-QF2"),
            pick("UB-QF3"),
            pick("UB-QF4"),
          ],
        },
        { label: "Semifinals", slots: [pick("UB-SF1"), pick("UB-SF2")] },
        { label: "Final", slots: [pick("UB-F")] },
      ],
    },
    {
      id: "lower",
      label: "Lower Bracket",
      accent: "magenta",
      rounds: [
        { label: "Round 1", slots: [pick("LB-R1M1"), pick("LB-R1M2")] },
        { label: "Round 2", slots: [pick("LB-R2M1"), pick("LB-R2M2")] },
        { label: "Semifinal", slots: [pick("LB-SF")] },
        { label: "Final", slots: [pick("LB-F")] },
      ],
    },
    {
      id: "grand_final",
      label: "Grand Finals",
      accent: "gold",
      rounds: [
        { label: "Grand Final", slots: [pick("GF1")] },
        { label: "Bracket Reset", slots: [pick("GF2")] },
      ],
    },
  ];
}

/** Count matches by status within a list. */
export function countByStatus(matches: PubMatch[]): {
  completed: number;
  scheduled: number;
  live: number;
  awaiting: number;
  total: number;
} {
  let completed = 0;
  let scheduled = 0;
  let live = 0;
  let awaiting = 0;
  for (const m of matches) {
    const s = (m.status ?? "").toLowerCase();
    if (s === "completed") completed++;
    else if (s === "in_progress" || s === "live") live++;
    else if (s === "cancelled" || s === "canceled") {
      /* cancelled — not counted as scheduled or awaiting */
    } else {
      scheduled++;
      if (isAwaitingScheduling(m)) awaiting++;
    }
  }
  return { completed, scheduled, live, awaiting, total: matches.length };
}

/** Friendly label for a match status. */
export function friendlyStatus(status: string | null): string {
  const s = (status ?? "").toLowerCase();
  switch (s) {
    case "completed":
      return "Completed";
    case "in_progress":
    case "live":
      return "Live";
    case "postponed":
      return "Postponed";
    case "cancelled":
    case "canceled":
      return "Cancelled";
    case "forfeit":
    case "forfeited":
      return "Forfeit";
    case "scheduled":
      return "Scheduled";
    default:
      return status ? status : "Scheduling";
  }
}

/** Format a match date for display. */
export function formatMatchDate(iso: string | null): string {
  if (!iso) return "Date/Time TBD";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Date/Time TBD";
  return d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Whether a playoff schedule slot is a placeholder (no official match). */
export function isPlaceholderSlot(slot: PlayoffScheduleSlot): boolean {
  return !slot.isOfficial;
}
