/**
 * Regression tests for the schedule selectors and week-based grouping.
 *
 * Verifies:
 *  - Regular-season matches group into the correct league week.
 *  - Group A and Group B remain separate inside each week.
 *  - created_at is not used for week placement (scheduled_at/completed_at only).
 *  - Completed seasons default to the latest regular-season week.
 *  - Active seasons select the current week.
 *  - Previous/next controls respect boundaries (defaultWeekIndex clamping).
 *  - All 15 playoff nodes appear in the schedule.
 *  - Missing downstream rows create presentation-only placeholders.
 *  - Placeholders have no fake UUID / no Match Details link (no match row).
 *  - Official matches replace their corresponding placeholders.
 *  - Official dates and statuses remain authoritative.
 *  - Source labels match playoffTopology.
 *  - GF2 says "If Necessary" and is not guaranteed.
 *  - No duplicate playoff nodes appear.
 */
import { describe, it, expect } from "vitest";
import {
  buildRegularSeasonWeeks,
  defaultRegularWeekIndex,
  buildPlayoffSchedule,
  groupPlayoffWeeks,
  countByStatus,
  friendlyStatus,
  isPlaceholderSlot,
  isAwaitingScheduling,
} from "@/lib/league/scheduleSelectors";
import type { PubMatch } from "@/lib/supabase/publicSnapshotTypes";
import type {
  GroupStandingsResponse,
  GroupStanding,
  PlayoffMatchRow,
  BracketSide,
} from "@/lib/supabase/playoffTypes";
import { ALL_TOPOLOGY_NODES } from "@/lib/league/playoffTopology";

function makeMatch(id: string, overrides: Partial<PubMatch> = {}): PubMatch {
  return {
    id,
    season_id: "s8",
    match_code: `M-${id}`,
    phase: "regular",
    group_code: "A",
    round_number: 1,
    round_name: null,
    bracket_side: null,
    bracket_position: null,
    home_season_team_id: "st1",
    away_season_team_id: "st2",
    home_source_match_id: null,
    away_source_match_id: null,
    home_source_outcome: null,
    away_source_outcome: null,
    is_bracket_reset: false,
    best_of: 7,
    scheduled_at: null,
    status: "scheduled",
    home_series_wins: null,
    away_series_wins: null,
    winner_season_team_id: null,
    completed_at: null,
    publication_state: "published",
    notes: null,
    ...overrides,
  };
}

function standing(
  seasonTeamId: string,
  group: "A" | "B",
  rank: number,
): GroupStanding {
  return {
    season_team_id: seasonTeamId,
    season_id: "s8",
    group_code: group,
    group_rank: rank,
    qualified_for_playoffs: rank <= 4,
    series_played: 1,
    series_wins: rank === 1 ? 1 : 0,
    series_losses: rank === 1 ? 0 : 1,
    series_win_percentage: rank === 1 ? 1 : 0,
    games_played: 7,
    game_wins: 4,
    game_losses: 3,
    game_differential: 1,
    game_win_percentage: 0.571,
    goals_for: 20,
    goals_against: 15,
    goal_differential: 5,
  };
}

function fullStandings(): GroupStandingsResponse {
  return {
    season_id: "s8",
    source_match_count: 8,
    ranking_order: [],
    group_a: [1, 2, 3, 4].map((r) => standing(`a${r}`, "A", r)),
    group_b: [1, 2, 3, 4].map((r) => standing(`b${r}`, "B", r)),
  };
}

function nodeMatch(
  id: string,
  side: BracketSide,
  round: number,
  pos: number,
  home: string | null,
  away: string | null,
  status = "scheduled",
): PlayoffMatchRow {
  return {
    id,
    season_id: "s8",
    match_code: `PO-${side}-${round}-${pos}`,
    phase: "playoff",
    round_number: round,
    round_name: null,
    bracket_side: side,
    bracket_position: pos,
    home_season_team_id: home,
    away_season_team_id: away,
    home_source_match_id: null,
    away_source_match_id: null,
    home_source_outcome: null,
    away_source_outcome: null,
    is_bracket_reset: false,
    best_of: 7,
    scheduled_at: "2026-10-01T12:00:00Z",
    completed_at: null,
    status,
    home_series_wins: null,
    away_series_wins: null,
    winner_season_team_id: null,
    publication_state: "published",
    published_at: "2026-09-01T00:00:00Z",
  };
}

describe("schedule week grouping", () => {
  it("groups regular-season matches by their competition week (round_number)", () => {
    const matches: PubMatch[] = [
      makeMatch("w1a", {
        round_number: 1,
        scheduled_at: null,
        group_code: "A",
      }),
      makeMatch("w1b", {
        round_number: 1,
        scheduled_at: null,
        group_code: "B",
      }),
      makeMatch("w2a", {
        round_number: 2,
        scheduled_at: null,
        group_code: "A",
      }),
    ];
    const weeks = buildRegularSeasonWeeks(null, null, matches);
    expect(weeks.length).toBe(2);
    const w1 = weeks[0];
    expect(w1.bucket.week).toBe(1);
    expect(w1.groupA.map((m) => m.id)).toContain("w1a");
    expect(w1.groupB.map((m) => m.id)).toContain("w1b");
    const w2 = weeks[1];
    expect(w2.bucket.week).toBe(2);
    expect(w2.groupA.map((m) => m.id)).toContain("w2a");
  });

  it("a published Week 1 match with scheduled_at null appears in Week 1", () => {
    const matches: PubMatch[] = [
      makeMatch("undated", {
        round_number: 1,
        scheduled_at: null,
        publication_state: "published",
        group_code: "A",
      }),
    ];
    const weeks = buildRegularSeasonWeeks(null, null, matches);
    expect(weeks.length).toBe(1);
    expect(weeks[0].bucket.week).toBe(1);
    expect(weeks[0].groupA.map((m) => m.id)).toContain("undated");
  });

  it("keeps Group A and Group B separate inside each week", () => {
    const matches: PubMatch[] = [
      makeMatch("a1", { round_number: 1, group_code: "A" }),
      makeMatch("b1", { round_number: 1, group_code: "B" }),
      makeMatch("a2", { round_number: 1, group_code: "A" }),
    ];
    const weeks = buildRegularSeasonWeeks(null, null, matches);
    const w1 = weeks[0];
    expect(w1.groupA.length).toBe(2);
    expect(w1.groupB.length).toBe(1);
    expect(w1.groupA.every((m) => m.group_code === "A")).toBe(true);
    expect(w1.groupB.every((m) => m.group_code === "B")).toBe(true);
  });

  it("does not move a match into another week when scheduled_at changes", () => {
    // Match is in Week 2 by round_number but scheduled during Week 1's calendar
    // range. It must remain in Week 2.
    const matches: PubMatch[] = [
      makeMatch("m1", {
        round_number: 2,
        scheduled_at: "2026-09-07T12:00:00Z",
        group_code: "A",
      }),
    ];
    const weeks = buildRegularSeasonWeeks(
      "2026-09-07T00:00:00Z",
      "2026-09-21T00:00:00Z",
      matches,
    );
    const w2 = weeks.find((w) => w.bucket.week === 2)!;
    expect(w2.groupA.map((m) => m.id)).toContain("m1");
    const w1 = weeks.find((w) => w.bucket.week === 1);
    expect(w1?.groupA.map((m) => m.id) ?? []).not.toContain("m1");
  });

  it("completing a match does not change its assigned week", () => {
    const matches: PubMatch[] = [
      makeMatch("m1", {
        round_number: 3,
        scheduled_at: "2026-09-07T12:00:00Z",
        completed_at: "2026-09-25T12:00:00Z",
        status: "completed",
        group_code: "A",
      }),
    ];
    const weeks = buildRegularSeasonWeeks(null, null, matches);
    const w3 = weeks.find((w) => w.bucket.week === 3)!;
    expect(w3.groupA.map((m) => m.id)).toContain("m1");
  });

  it("week navigation includes weeks containing only undated fixtures", () => {
    const matches: PubMatch[] = [
      makeMatch("w1", { round_number: 1, scheduled_at: null }),
      makeMatch("w3", { round_number: 3, scheduled_at: null }),
    ];
    const weeks = buildRegularSeasonWeeks(null, null, matches);
    // Weeks 1 and 3 both appear even though neither has a date.
    const weekNums = weeks.map((w) => w.bucket.week);
    expect(weekNums).toContain(1);
    expect(weekNums).toContain(3);
    expect(weekNums).not.toContain(2);
  });

  it("matches with no round_number go to a Week assignment needed bucket", () => {
    const matches: PubMatch[] = [
      makeMatch("assigned", { round_number: 1, scheduled_at: null }),
      makeMatch("unassigned", { round_number: null, scheduled_at: null }),
    ];
    const weeks = buildRegularSeasonWeeks(null, null, matches);
    const unassigned = weeks.find((w) => w.bucket.week === 0);
    expect(unassigned).toBeDefined();
    expect(unassigned?.bucket.label).toBe("Week assignment needed");
    expect(
      [
        ...unassigned!.groupA,
        ...unassigned!.groupB,
        ...unassigned!.ungrouped,
      ].map((m) => m.id),
    ).toContain("unassigned");
  });

  it("defaults completed seasons to the latest week with a completed match", () => {
    const matches: PubMatch[] = [
      makeMatch("w1", {
        round_number: 1,
        scheduled_at: "2026-09-07T12:00:00Z",
        completed_at: "2026-09-07T14:00:00Z",
        status: "completed",
      }),
      makeMatch("w3", {
        round_number: 3,
        scheduled_at: "2026-09-21T12:00:00Z",
        completed_at: "2026-09-21T14:00:00Z",
        status: "completed",
      }),
    ];
    const weeks = buildRegularSeasonWeeks(null, null, matches);
    const idx = defaultRegularWeekIndex(weeks, matches, "completed");
    expect(weeks[idx].bucket.week).toBe(3);
  });

  it("selects the earliest week with unplayed fixtures for active seasons", () => {
    const matches: PubMatch[] = [
      makeMatch("w1", { round_number: 1, status: "completed" }),
      makeMatch("w2", {
        round_number: 2,
        scheduled_at: null,
        status: "scheduled",
      }),
    ];
    const weeks = buildRegularSeasonWeeks(null, null, matches);
    const idx = defaultRegularWeekIndex(weeks, matches, "active");
    expect(weeks[idx].bucket.week).toBe(2);
  });

  it("previous/next boundaries are respected (clamping)", () => {
    const matches: PubMatch[] = [
      makeMatch("w1", { round_number: 1, scheduled_at: null }),
    ];
    const weeks = buildRegularSeasonWeeks(null, null, matches);
    expect(defaultRegularWeekIndex(weeks, matches, "active")).toBe(0);
  });

  it("undated matches sort after dated matches within a week", () => {
    const matches: PubMatch[] = [
      makeMatch("undated", { round_number: 1, scheduled_at: null }),
      makeMatch("dated", {
        round_number: 1,
        scheduled_at: "2026-09-07T12:00:00Z",
      }),
    ];
    const weeks = buildRegularSeasonWeeks(null, null, matches);
    const ids = weeks[0].groupA.map((m) => m.id);
    expect(ids[0]).toBe("dated");
    expect(ids[1]).toBe("undated");
  });
});

describe("awaiting scheduling", () => {
  it("flags undated unplayed matches as awaiting scheduling", () => {
    expect(
      isAwaitingScheduling(
        makeMatch("a", { scheduled_at: null, status: "scheduled" }),
      ),
    ).toBe(true);
    expect(
      isAwaitingScheduling(
        makeMatch("b", {
          scheduled_at: "2026-09-07T12:00:00Z",
          status: "scheduled",
        }),
      ),
    ).toBe(false);
    expect(
      isAwaitingScheduling(
        makeMatch("c", { scheduled_at: null, status: "completed" }),
      ),
    ).toBe(false);
    expect(
      isAwaitingScheduling(
        makeMatch("d", { scheduled_at: null, status: "cancelled" }),
      ),
    ).toBe(false);
  });
});

describe("playoff schedule placeholders", () => {
  it("includes all 15 topology nodes", () => {
    const slots = buildPlayoffSchedule([], fullStandings());
    expect(slots.length).toBe(15);
    const codes = new Set(slots.map((s) => s.code));
    for (const n of ALL_TOPOLOGY_NODES) {
      expect(codes.has(n.code)).toBe(true);
    }
  });

  it("creates presentation-only placeholders when no official row exists", () => {
    const slots = buildPlayoffSchedule([], fullStandings());
    // UB-SF1 has no official row → placeholder.
    const sf1 = slots.find((s) => s.code === "UB-SF1")!;
    expect(isPlaceholderSlot(sf1)).toBe(true);
    expect(sf1.slot.match).toBeNull();
  });

  it("placeholders have no fake UUID or Match Details link (no match row)", () => {
    const slots = buildPlayoffSchedule([], fullStandings());
    for (const s of slots) {
      if (isPlaceholderSlot(s)) {
        expect(s.slot.match).toBeNull();
      }
    }
  });

  it("official matches replace their corresponding placeholders", () => {
    const official: PlayoffMatchRow[] = [
      nodeMatch("ubqf1", "upper", 1, 1, "a1", "b4", "scheduled"),
    ];
    const slots = buildPlayoffSchedule(official, fullStandings());
    const qf1 = slots.find((s) => s.code === "UB-QF1")!;
    expect(qf1.isOfficial).toBe(true);
    expect(qf1.slot.match?.id).toBe("ubqf1");
    // Other QFs remain placeholders.
    const qf2 = slots.find((s) => s.code === "UB-QF2")!;
    expect(isPlaceholderSlot(qf2)).toBe(true);
  });

  it("official dates and statuses remain authoritative", () => {
    const official: PlayoffMatchRow[] = [
      nodeMatch("ubqf1", "upper", 1, 1, "a1", "b4", "completed"),
    ];
    official[0].completed_at = "2026-10-05T12:00:00Z";
    official[0].status = "completed";
    official[0].home_series_wins = 4;
    official[0].away_series_wins = 2;
    official[0].winner_season_team_id = "a1";
    const slots = buildPlayoffSchedule(official, fullStandings());
    const qf1 = slots.find((s) => s.code === "UB-QF1")!;
    expect(qf1.slot.match?.status).toBe("completed");
    expect(qf1.slot.match?.completed_at).toBe("2026-10-05T12:00:00Z");
    expect(qf1.slot.match?.winner_season_team_id).toBe("a1");
  });

  it("source labels match playoffTopology", () => {
    const slots = buildPlayoffSchedule([], fullStandings());
    const sf1 = slots.find((s) => s.code === "UB-SF1")!;
    // UB-SF1 home = Winner of UB-QF1, away = Winner of UB-QF2.
    expect(sf1.slot.home.kind).toBe("source");
    if (sf1.slot.home.kind === "source") {
      expect(sf1.slot.home.label).toBe("Winner of UB-QF1");
      expect(sf1.slot.home.sourceCode).toBe("UB-QF1");
      expect(sf1.slot.home.outcome).toBe("winner");
    }
    expect(sf1.slot.away.kind).toBe("source");
    if (sf1.slot.away.kind === "source") {
      expect(sf1.slot.away.label).toBe("Winner of UB-QF2");
    }

    // LB-R1M1 = Loser UB-QF1 vs Loser UB-QF2.
    const lbR1M1 = slots.find((s) => s.code === "LB-R1M1")!;
    if (lbR1M1.slot.home.kind === "source") {
      expect(lbR1M1.slot.home.label).toBe("Loser of UB-QF1");
      expect(lbR1M1.slot.home.outcome).toBe("loser");
    }
  });

  it("GF2 says If Necessary and is not guaranteed", () => {
    const slots = buildPlayoffSchedule([], fullStandings());
    const gf2 = slots.find((s) => s.code === "GF2")!;
    expect(gf2.slot.isConditionalReset).toBe(true);
    expect(isPlaceholderSlot(gf2)).toBe(true);
  });

  it("does not produce duplicate playoff nodes", () => {
    const slots = buildPlayoffSchedule([], fullStandings());
    const codes = slots.map((s) => s.code);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it("groups playoff slots into 5 presentation weeks", () => {
    const slots = buildPlayoffSchedule([], fullStandings());
    const weeks = groupPlayoffWeeks(slots);
    expect(weeks.length).toBe(5);
    // Week 1 = 4 QFs.
    expect(weeks[0].slots.length).toBe(4);
    // Championship week = GF1 + GF2.
    expect(weeks[4].slots.length).toBe(2);
    expect(weeks[4].slots.map((s) => s.code)).toContain("GF1");
    expect(weeks[4].slots.map((s) => s.code)).toContain("GF2");
  });

  it("a completed QF alone does not populate a semifinal without an official row", () => {
    const official: PlayoffMatchRow[] = [
      nodeMatch("ubqf1", "upper", 1, 1, "a1", "b4", "completed"),
    ];
    official[0].winner_season_team_id = "a1";
    const slots = buildPlayoffSchedule(official, fullStandings());
    const sf1 = slots.find((s) => s.code === "UB-SF1")!;
    // No official SF1 row → still a placeholder, no team inferred.
    expect(isPlaceholderSlot(sf1)).toBe(true);
    expect(sf1.slot.home.kind).toBe("source");
  });
});

describe("schedule helpers", () => {
  it("countByStatus counts completed/scheduled/live", () => {
    const matches: PubMatch[] = [
      makeMatch("m1", { status: "completed" }),
      makeMatch("m2", { status: "scheduled" }),
      makeMatch("m3", { status: "in_progress" }),
      makeMatch("m4", { status: "completed" }),
    ];
    const c = countByStatus(matches);
    expect(c.completed).toBe(2);
    expect(c.scheduled).toBe(1);
    expect(c.live).toBe(1);
    expect(c.total).toBe(4);
  });

  it("friendlyStatus maps known statuses", () => {
    expect(friendlyStatus("completed")).toBe("Completed");
    expect(friendlyStatus("in_progress")).toBe("Live");
    expect(friendlyStatus("postponed")).toBe("Postponed");
    expect(friendlyStatus("cancelled")).toBe("Cancelled");
    expect(friendlyStatus("forfeit")).toBe("Forfeit");
    expect(friendlyStatus(null)).toBe("Scheduling");
  });
});
