/**
 * Focused behavioral tests for the three Power Rankings display/usability fixes:
 *   1. Team logo resolution — entries resolve against loaded team data by
 *      season_team_id; abbreviation is the fallback only when the logo is
 *      genuinely missing.
 *   2. Rank labels — tie_position is used consistently for every entry when
 *      available, whether is_tied is true or false; "tie" appears only when
 *      is_tied is true.
 *   3. Regular-season generation clarity — interpretRecalcResult distinguishes
 *      a created edition from a no-data result; the button label reflects
 *      whether a regular-season edition exists.
 *
 * These are pure-function tests (no network). They do NOT prove live
 * integration works — they verify the display helpers honor the contract.
 */
import { describe, it, expect } from "vitest";
import {
  buildTeamIdentityMap,
  resolveEntryTeam,
  rankLabel,
} from "@/lib/league/preseasonDraftDisplay";
import { interpretRecalcResult } from "@/lib/supabase/powerRankings";
import type { SeasonTeam } from "@/lib/supabase/rosters";
import type { PreseasonDraftEntry } from "@/lib/supabase/preseasonRankings";

function makeSeasonTeam(
  id: string,
  team: Partial<SeasonTeam["team"]> & { id: string },
): SeasonTeam {
  return {
    id,
    season_id: "season-1",
    team_id: team.id,
    group_code: null,
    group_seed: null,
    playoff_seed: null,
    roster_locked_at: null,
    publication_state: "published",
    published_at: null,
    team: {
      id: team.id,
      name: team.name ?? "Team",
      slug: team.slug ?? "team",
      abbreviation: team.abbreviation ?? "TM",
      logo_url: team.logo_url ?? null,
      primary_color: team.primary_color ?? null,
    },
  } as SeasonTeam;
}

function entry(over: Partial<PreseasonDraftEntry>): PreseasonDraftEntry {
  return {
    season_team_id: "st-1",
    team_name: null,
    team_slug: null,
    team_abbreviation: null,
    team_logo_url: null,
    team_color: null,
    rank: null,
    tie_position: null,
    is_tied: null,
    combined_starter_mmr: null,
    score: null,
    blocker: null,
    blockers: [],
    starters: [],
    ...over,
  };
}

describe("team logo resolution", () => {
  it("resolves the saved logo from loaded team data by season_team_id", () => {
    const teams = [
      makeSeasonTeam("st-1", {
        id: "t-1",
        name: "Eternity",
        abbreviation: "ETN",
        logo_url: "https://cdn/etn.png",
        primary_color: "#ff0000",
      }),
    ];
    const map = buildTeamIdentityMap(teams);
    const e = entry({ season_team_id: "st-1", team_name: "Eternity" });
    const id = resolveEntryTeam(e, map);
    expect(id.logoUrl).toBe("https://cdn/etn.png");
    expect(id.abbreviation).toBe("ETN");
    expect(id.color).toBe("#ff0000");
    expect(id.fullName).toBe("Eternity");
  });

  it("prefers the server-returned logo over the saved team logo", () => {
    const teams = [
      makeSeasonTeam("st-1", {
        id: "t-1",
        name: "Eternity",
        abbreviation: "ETN",
        logo_url: "https://cdn/saved.png",
      }),
    ];
    const map = buildTeamIdentityMap(teams);
    const e = entry({
      season_team_id: "st-1",
      team_logo_url: "https://cdn/server.png",
    });
    const id = resolveEntryTeam(e, map);
    expect(id.logoUrl).toBe("https://cdn/server.png");
  });

  it("falls back to abbreviation when the logo is genuinely missing", () => {
    const teams = [
      makeSeasonTeam("st-1", {
        id: "t-1",
        name: "Banana Mancake",
        abbreviation: "BMC",
        logo_url: null,
      }),
    ];
    const map = buildTeamIdentityMap(teams);
    const e = entry({ season_team_id: "st-1" });
    const id = resolveEntryTeam(e, map);
    expect(id.logoUrl).toBeUndefined();
    expect(id.abbreviation).toBe("BMC");
  });

  it("returns no logo when the season_team_id is not in the map", () => {
    const map = buildTeamIdentityMap([]);
    const e = entry({ season_team_id: "st-unknown", team_name: "Mystery" });
    const id = resolveEntryTeam(e, map);
    expect(id.logoUrl).toBeUndefined();
    expect(id.fullName).toBe("Mystery");
  });
});

describe("rank labels use tie_position consistently", () => {
  it("uses tie_position for a tied row and appends (tie)", () => {
    const e = entry({ tie_position: 1, is_tied: true, rank: 1 });
    expect(rankLabel(e)).toBe("1 (tie)");
  });

  it("uses tie_position for an untied row WITHOUT (tie)", () => {
    // The bug: mixing tie_position (tied) with rank (untied). The fix uses
    // tie_position consistently for every row when available.
    const e = entry({ tie_position: 2, is_tied: false, rank: 2 });
    expect(rankLabel(e)).toBe("2");
  });

  it("reproduces the reported inconsistent sequence and fixes it", () => {
    // Reported: 1, 1, 2, 2, 5, 4, 4, 8, 6, 6, 6, 6 (mixed tie_position/rank).
    // With the fix, tie_position is used consistently and (tie) only appears
    // when is_tied is true.
    const rows: PreseasonDraftEntry[] = [
      entry({ tie_position: 1, is_tied: true, rank: 1 }),
      entry({ tie_position: 1, is_tied: true, rank: 2 }),
      entry({ tie_position: 2, is_tied: false, rank: 3 }),
      entry({ tie_position: 2, is_tied: false, rank: 4 }),
      entry({ tie_position: 5, is_tied: false, rank: 5 }),
      entry({ tie_position: 4, is_tied: true, rank: 6 }),
      entry({ tie_position: 4, is_tied: true, rank: 7 }),
      entry({ tie_position: 8, is_tied: false, rank: 8 }),
      entry({ tie_position: 6, is_tied: true, rank: 9 }),
      entry({ tie_position: 6, is_tied: true, rank: 10 }),
      entry({ tie_position: 6, is_tied: true, rank: 11 }),
      entry({ tie_position: 6, is_tied: true, rank: 12 }),
    ];
    const labels = rows.map(rankLabel);
    expect(labels).toEqual([
      "1 (tie)",
      "1 (tie)",
      "2",
      "2",
      "5",
      "4 (tie)",
      "4 (tie)",
      "8",
      "6 (tie)",
      "6 (tie)",
      "6 (tie)",
      "6 (tie)",
    ]);
  });

  it("falls back to rank when tie_position is absent", () => {
    const e = entry({ tie_position: null, is_tied: false, rank: 3 });
    expect(rankLabel(e)).toBe("3");
  });

  it("falls back to rank with (tie) when tie_position is absent but tied", () => {
    const e = entry({ tie_position: null, is_tied: true, rank: 2 });
    expect(rankLabel(e)).toBe("2 (tie)");
  });

  it("returns — when both tie_position and rank are absent", () => {
    const e = entry({ tie_position: null, is_tied: null, rank: null });
    expect(rankLabel(e)).toBe("—");
  });
});

describe("regular-season generation result interpretation", () => {
  it("reports a created edition with a readable id prefix", () => {
    const outcome = interpretRecalcResult({
      edition_id: "edition-abc-123",
      ranked_team_count: 8,
    });
    expect(outcome.created).toBe(true);
    expect(outcome.noData).toBe(false);
    expect(outcome.editionId).toBe("edition-abc-123");
    expect(outcome.message).toContain("edition-");
    expect(outcome.message).toContain("8");
  });

  it("does not report success when no edition was created (null response)", () => {
    const outcome = interpretRecalcResult(null);
    expect(outcome.created).toBe(false);
    expect(outcome.noData).toBe(true);
    expect(outcome.message).toContain("eligible published match results");
  });

  it("does not report success when the backend signals no eligible results", () => {
    const outcome = interpretRecalcResult({
      message: "No eligible completed matches to rank",
    });
    expect(outcome.created).toBe(false);
    expect(outcome.noData).toBe(true);
    expect(outcome.message).toContain("eligible published match results");
  });

  it("does not report success when ranked_team_count is 0", () => {
    const outcome = interpretRecalcResult({
      edition_id: null,
      ranked_team_count: 0,
    });
    expect(outcome.created).toBe(false);
    expect(outcome.noData).toBe(true);
  });

  it("accepts an array response (supabase-js wraps single row)", () => {
    const outcome = interpretRecalcResult([
      { edition_id: "ed-1", ranked_team_count: 6 },
    ]);
    expect(outcome.created).toBe(true);
    expect(outcome.editionId).toBe("ed-1");
  });
});
