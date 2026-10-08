/**
 * Focused tests for next-match selection (pure selector, no network).
 */
import { describe, it, expect } from "vitest";
import {
  selectNextMatch,
  selectUpcomingMatches,
  isNextMatchEligible,
} from "@/lib/league/nextMatch";
import type { PubMatch } from "@/lib/supabase/publicSnapshotTypes";

const NOW = Date.parse("2026-10-07T12:00:00Z");

function mk(partial: Partial<PubMatch>): PubMatch {
  return {
    id: partial.id ?? "m-" + Math.random().toString(36).slice(2),
    season_id: "s1",
    match_code: partial.match_code ?? "M1",
    phase: partial.phase ?? "regular",
    group_code: partial.group_code ?? null,
    round_number: partial.round_number ?? 1,
    round_name: partial.round_name ?? null,
    bracket_side: partial.bracket_side ?? null,
    bracket_position: partial.bracket_position ?? null,
    home_season_team_id: partial.home_season_team_id ?? "st-home",
    away_season_team_id: partial.away_season_team_id ?? "st-away",
    home_source_match_id: null,
    away_source_match_id: null,
    home_source_outcome: null,
    away_source_outcome: null,
    is_bracket_reset: false,
    best_of: partial.best_of ?? 5,
    scheduled_at: partial.scheduled_at ?? null,
    status: partial.status ?? "scheduled",
    home_series_wins: null,
    away_series_wins: null,
    winner_season_team_id: null,
    completed_at: partial.completed_at ?? null,
    publication_state: "published",
    notes: null,
    ...partial,
  };
}

describe("selectNextMatch", () => {
  it("selects the earliest upcoming scheduled match by timestamp", () => {
    const matches = [
      mk({ id: "a", match_code: "M3", scheduled_at: "2026-10-20T18:00:00Z" }),
      mk({ id: "b", match_code: "M2", scheduled_at: "2026-10-13T18:00:00Z" }),
      mk({ id: "c", match_code: "M1", scheduled_at: "2026-10-15T18:00:00Z" }),
    ];
    expect(selectNextMatch(matches, NOW)?.id).toBe("b");
  });

  it("a TBD fixture listed first does not outrank a future scheduled match", () => {
    const matches = [
      // Aspect vs Catalyst — TBD, listed first by array order / match_code.
      mk({
        id: "tbd",
        match_code: "M1",
        scheduled_at: null,
        home_season_team_id: "st-aspect",
        away_season_team_id: "st-catalyst",
      }),
      // Eternity vs Byproduct — scheduled Oct 13.
      mk({
        id: "eternity",
        match_code: "M2",
        scheduled_at: "2026-10-13T18:00:00Z",
        home_season_team_id: "st-eternity",
        away_season_team_id: "st-byproduct",
      }),
    ];
    expect(selectNextMatch(matches, NOW)?.id).toBe("eternity");
  });

  it("excludes completed, cancelled, past, and other-phase-placeholder matches", () => {
    const matches = [
      mk({
        id: "completed",
        status: "completed",
        scheduled_at: "2026-10-13T18:00:00Z",
        completed_at: "2026-10-13T19:00:00Z",
      }),
      mk({
        id: "cancelled",
        status: "cancelled",
        scheduled_at: "2026-10-13T18:00:00Z",
      }),
      mk({
        id: "past",
        status: "scheduled",
        scheduled_at: "2026-10-01T18:00:00Z",
      }),
      mk({
        id: "placeholder",
        phase: "playoff",
        home_season_team_id: null,
        away_season_team_id: null,
        scheduled_at: "2026-10-14T18:00:00Z",
      }),
      mk({
        id: "future",
        status: "scheduled",
        scheduled_at: "2026-10-14T18:00:00Z",
      }),
    ];
    expect(selectNextMatch(matches, NOW)?.id).toBe("future");
  });

  it("returns null when no upcoming scheduled match exists", () => {
    const matches = [
      mk({ id: "tbd", scheduled_at: null }),
      mk({
        id: "done",
        status: "completed",
        scheduled_at: "2026-10-13T18:00:00Z",
        completed_at: "2026-10-13T19:00:00Z",
      }),
    ];
    expect(selectNextMatch(matches, NOW)).toBeNull();
  });

  it("a real playoff fixture with both participants is eligible", () => {
    const matches = [
      mk({
        id: "po",
        phase: "playoff",
        home_season_team_id: "st-a",
        away_season_team_id: "st-b",
        scheduled_at: "2026-10-14T18:00:00Z",
      }),
    ];
    expect(selectNextMatch(matches, NOW)?.id).toBe("po");
  });

  it("compares timestamps not formatted strings (lexicographic would misorder)", () => {
    // "2026-9-01" (Sept 1) chronologically precedes "2026-10-13" (Oct 13), but a
    // lexicographic string sort would place Oct 13 first ('1' < '9' at index 5).
    // NOW is Oct 7, 2026: Sept 1 is past (ineligible), Oct 13 is upcoming.
    const matches = [
      mk({ id: "sep", match_code: "M1", scheduled_at: "2026-9-01T18:00:00Z" }),
      mk({ id: "oct", match_code: "M2", scheduled_at: "2026-10-13T18:00:00Z" }),
    ];
    // A non-zero-padded month parses to a real timestamp; a past date is excluded
    // and an upcoming date is included — never compared as a formatted string.
    expect(isNextMatchEligible(matches[0], NOW)).toBe(false);
    expect(isNextMatchEligible(matches[1], NOW)).toBe(true);
    // Selection uses timestamps: the upcoming Oct 13 match is chosen, never the
    // past Sept 1 match even though it is listed first by array order.
    expect(selectNextMatch(matches, NOW)?.id).toBe("oct");
  });
});

describe("selectUpcomingMatches", () => {
  it("returns upcoming matches sorted by timestamp ascending", () => {
    const matches = [
      mk({ id: "a", scheduled_at: "2026-10-20T18:00:00Z" }),
      mk({ id: "b", scheduled_at: "2026-10-13T18:00:00Z" }),
      mk({ id: "c", scheduled_at: "2026-10-15T18:00:00Z" }),
      mk({ id: "tbd", scheduled_at: null }),
    ];
    const res = selectUpcomingMatches(matches, NOW);
    expect(res.map((m) => m.id)).toEqual(["b", "c", "a"]);
  });
});
