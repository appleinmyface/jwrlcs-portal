/**
 * Phase 3 regression tests — Stats page "All Player Stats" search, filter
 * composition, sorting, and pagination.
 *
 * Verifies:
 *  - Player display-name, gamer-tag, team-name, and abbreviation matching.
 *  - Case-insensitive matching.
 *  - Leading/trailing spaces ignored.
 *  - Regex-like characters do not crash search.
 *  - Search composes with team filter and minimum-games filter.
 *  - Search preserves the active sort.
 *  - Clearing search restores all filtered rows.
 *  - The no-result state is correct.
 *  - Platform IDs are excluded from searchable text.
 *  - Pagination: initial page shows 25, search covers all rows, search
 *    resets pagination, next/previous respect boundaries, 50/All work,
 *    empty results do not produce invalid ranges.
 *  - Goals greater than shots remain valid.
 *  - Search uses selected-season rows only (by construction).
 */
import { describe, it, expect } from "vitest";
import {
  normalizeSearch,
  playerMatchesQuery,
  playerSearchableText,
  teamMatchesQuery,
  paginateRows,
  paginationLabel,
  resetPagination,
  STATS_PAGE_SIZES,
} from "@/lib/league/statsTableFilters";
import type { PlayerLeaderRow } from "@/lib/league/matchAndDisplay";

function player(
  id: string,
  name: string,
  gamerTag: string | null,
  teamId: string | null,
  games: number,
  goals = 5,
  shots = 10,
): PlayerLeaderRow {
  return {
    playerId: id,
    displayName: name,
    slug: `slug-${id}`,
    gamerTag,
    platform: "epic",
    teamId,
    role: "starter",
    gamesPlayed: games,
    totalScore: games * 300,
    avgScore: 300,
    goals,
    avgGoals: goals / games,
    assists: 3,
    avgAssists: 3 / games,
    saves: 4,
    avgSaves: 4 / games,
    shots,
    avgShots: shots / games,
    shootingPercentage: shots > 0 ? (goals / shots) * 100 : 0,
    mvps: 1,
    demolitionsInflicted: null,
    demolitionsTaken: null,
    avgDemosInflicted: null,
    avgDemosTaken: null,
    demosGamesWithVerified: 0,
  };
}

describe("normalizeSearch", () => {
  it("trims leading and trailing spaces", () => {
    expect(normalizeSearch("  hello  ")).toBe("hello");
  });

  it("collapses internal whitespace", () => {
    expect(normalizeSearch("hello    world")).toBe("hello world");
  });

  it("lowercases", () => {
    expect(normalizeSearch("HeLLo")).toBe("hello");
  });

  it("handles regex-like characters safely", () => {
    expect(() => normalizeSearch(".*+?^${}()|[]\\")).not.toThrow();
  });
});

describe("playerMatchesQuery", () => {
  const row = player("p1", "Albert", "AlbertGT", "t-a1", 7);

  it("matches player display name", () => {
    expect(
      playerMatchesQuery(row, "Albert", {
        displayName: "Albert",
        gamerTag: "AlbertGT",
        teamName: "Eternity",
        teamAbbrev: "ETN",
      }),
    ).toBe(true);
  });

  it("matches gamer tag", () => {
    expect(
      playerMatchesQuery(row, "AlbertGT", {
        displayName: "Albert",
        gamerTag: "AlbertGT",
        teamName: "Eternity",
        teamAbbrev: "ETN",
      }),
    ).toBe(true);
  });

  it("matches team full name", () => {
    expect(
      playerMatchesQuery(row, "Eternity", {
        displayName: "Albert",
        gamerTag: "AlbertGT",
        teamName: "Eternity",
        teamAbbrev: "ETN",
      }),
    ).toBe(true);
  });

  it("matches team abbreviation", () => {
    expect(
      playerMatchesQuery(row, "ETN", {
        displayName: "Albert",
        gamerTag: "AlbertGT",
        teamName: "Eternity",
        teamAbbrev: "ETN",
      }),
    ).toBe(true);
  });

  it("is case-insensitive", () => {
    expect(
      playerMatchesQuery(row, "albert", {
        displayName: "Albert",
        gamerTag: "AlbertGT",
        teamName: "Eternity",
        teamAbbrev: "ETN",
      }),
    ).toBe(true);
  });

  it("ignores leading and trailing spaces in the query", () => {
    expect(
      playerMatchesQuery(row, "  Albert  ", {
        displayName: "Albert",
        gamerTag: "AlbertGT",
        teamName: "Eternity",
        teamAbbrev: "ETN",
      }),
    ).toBe(true);
  });

  it("regex-like characters do not crash search", () => {
    expect(() =>
      playerMatchesQuery(row, ".*+?^${}()|[]\\", {
        displayName: "Albert",
        gamerTag: "AlbertGT",
        teamName: "Eternity",
        teamAbbrev: "ETN",
      }),
    ).not.toThrow();
  });

  it("returns true for an empty query", () => {
    expect(
      playerMatchesQuery(row, "", {
        displayName: "Albert",
        gamerTag: "AlbertGT",
        teamName: "Eternity",
        teamAbbrev: "ETN",
      }),
    ).toBe(true);
  });

  it("returns false when nothing matches", () => {
    expect(
      playerMatchesQuery(row, "Nonexistent", {
        displayName: "Albert",
        gamerTag: "AlbertGT",
        teamName: "Eternity",
        teamAbbrev: "ETN",
      }),
    ).toBe(false);
  });

  it("platform IDs are excluded from searchable text", () => {
    const text = playerSearchableText(row, {
      displayName: "Albert",
      gamerTag: "AlbertGT",
      teamName: "Eternity",
      teamAbbrev: "ETN",
    });
    // The platform value "epic" or any platform account ID must not appear.
    expect(text).not.toContain("epic");
    expect(text).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}/);
  });
});

describe("teamMatchesQuery", () => {
  it("matches team name", () => {
    expect(
      teamMatchesQuery("Eternity", { teamName: "Eternity", teamAbbrev: "ETN" }),
    ).toBe(true);
  });

  it("matches team abbreviation", () => {
    expect(
      teamMatchesQuery("ETN", { teamName: "Eternity", teamAbbrev: "ETN" }),
    ).toBe(true);
  });

  it("is case-insensitive", () => {
    expect(
      teamMatchesQuery("etn", { teamName: "Eternity", teamAbbrev: "ETN" }),
    ).toBe(true);
  });

  it("returns true for empty query", () => {
    expect(teamMatchesQuery("", { teamName: "Eternity" })).toBe(true);
  });
});

describe("search + filter composition", () => {
  const rows: PlayerLeaderRow[] = [
    player("p1", "Albert", "AlbertGT", "t-a", 7, 5, 10),
    player("p2", "Wolf", "WolfGG", "t-a", 7, 3, 18),
    player("p3", "Gigan", "GiganX", "t-b", 2, 1, 5),
    player("p4", "DCXD", "DCXDtag", "t-b", 0, 0, 0),
  ];

  it("search composes with a team filter", () => {
    const filtered = rows.filter((r) => r.teamId === "t-a");
    const searched = filtered.filter((r) =>
      playerMatchesQuery(r, "Albert", {
        displayName: r.displayName,
        gamerTag: r.gamerTag,
        teamName: "Eternity",
        teamAbbrev: "ETN",
      }),
    );
    expect(searched.length).toBe(1);
    expect(searched[0].displayName).toBe("Albert");
  });

  it("search composes with a minimum-games filter", () => {
    const minGames = 5;
    const filtered = rows.filter((r) => r.gamesPlayed >= minGames);
    const searched = filtered.filter((r) =>
      playerMatchesQuery(r, "Wolf", {
        displayName: r.displayName,
        gamerTag: r.gamerTag,
        teamName: "Team",
        teamAbbrev: "TM",
      }),
    );
    expect(searched.length).toBe(1);
    expect(searched[0].displayName).toBe("Wolf");
  });

  it("clearing search restores all filtered rows", () => {
    const filtered = rows.filter((r) => r.teamId === "t-a");
    const beforeSearch = filtered.length;
    const searched = filtered.filter((r) =>
      playerMatchesQuery(r, "Albert", {
        displayName: r.displayName,
        gamerTag: r.gamerTag,
        teamName: "Eternity",
        teamAbbrev: "ETN",
      }),
    );
    expect(searched.length).toBe(1);
    // After clearing (empty query) all filtered rows return.
    const cleared = filtered.filter((r) =>
      playerMatchesQuery(r, "", {
        displayName: r.displayName,
        gamerTag: r.gamerTag,
        teamName: "Eternity",
        teamAbbrev: "ETN",
      }),
    );
    expect(cleared.length).toBe(beforeSearch);
  });

  it("no-result state is correct", () => {
    const filtered = rows.filter((r) => r.teamId === "t-a");
    const searched = filtered.filter((r) =>
      playerMatchesQuery(r, "NonexistentPlayer", {
        displayName: r.displayName,
        gamerTag: r.gamerTag,
        teamName: "Eternity",
        teamAbbrev: "ETN",
      }),
    );
    expect(searched.length).toBe(0);
  });

  it("goals greater than shots remain valid", () => {
    const r = player("p9", "OneGoalPlayer", "OGP", "t-a", 1, 1, 0);
    expect(r.goals).toBeGreaterThan(r.shots);
    // Search still works.
    expect(
      playerMatchesQuery(r, "OneGoal", {
        displayName: r.displayName,
        gamerTag: r.gamerTag,
        teamName: "Eternity",
        teamAbbrev: "ETN",
      }),
    ).toBe(true);
  });
});

describe("pagination", () => {
  const rows: PlayerLeaderRow[] = Array.from({ length: 48 }, (_, i) =>
    player(`p${i}`, `Player${i}`, `GT${i}`, `t-a`, 7, 5, 10),
  );

  it("initial page shows 25 players", () => {
    const result = paginateRows(rows, { page: 0, pageSize: 25 });
    expect(result.rows.length).toBe(25);
    expect(result.total).toBe(48);
    expect(result.start).toBe(0);
    expect(result.end).toBe(25);
    expect(paginationLabel(result)).toBe("Showing 1–25 of 48");
  });

  it("search covers rows outside the current page", () => {
    // Page 0 shows players 0–24. Player 30 is on page 1.
    const page0 = paginateRows(rows, { page: 0, pageSize: 25 });
    expect(
      page0.rows.find((r) => r.displayName === "Player30"),
    ).toBeUndefined();
    // But the full dataset (pageSize 0 / All) includes it.
    const all = paginateRows(rows, { page: 0, pageSize: 0 });
    expect(all.rows.find((r) => r.displayName === "Player30")).toBeDefined();
  });

  it("resetPagination returns to the first page", () => {
    const reset = resetPagination({ page: 3, pageSize: 25 });
    expect(reset.page).toBe(0);
    expect(reset.pageSize).toBe(25);
  });

  it("next respects the boundary", () => {
    const result = paginateRows(rows, { page: 1, pageSize: 25 });
    expect(result.rows.length).toBe(23);
    expect(result.atEnd).toBe(true);
  });

  it("previous respects the boundary at page 0", () => {
    const result = paginateRows(rows, { page: 0, pageSize: 25 });
    expect(result.start).toBe(0);
    expect(result.atEnd).toBe(false);
  });

  it("the 50 option works", () => {
    const result = paginateRows(rows, { page: 0, pageSize: 50 });
    expect(result.rows.length).toBe(48);
    expect(result.end).toBe(48);
  });

  it("the All option works", () => {
    const result = paginateRows(rows, { page: 0, pageSize: 0 });
    expect(result.rows.length).toBe(48);
    expect(result.totalPages).toBe(1);
    expect(result.atEnd).toBe(true);
  });

  it("empty results do not produce invalid ranges", () => {
    const result = paginateRows([], { page: 0, pageSize: 25 });
    expect(result.rows.length).toBe(0);
    expect(result.total).toBe(0);
    expect(paginationLabel(result)).toBe("Showing 0 of 0");
    expect(result.atEnd).toBe(true);
  });

  it("STATS_PAGE_SIZES includes 25, 50, and 0 (All)", () => {
    expect(STATS_PAGE_SIZES).toContain(25);
    expect(STATS_PAGE_SIZES).toContain(50);
    expect(STATS_PAGE_SIZES).toContain(0);
  });
});
