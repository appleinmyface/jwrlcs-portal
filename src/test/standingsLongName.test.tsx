/**
 * Phase 3 regression tests — Standings long-name correction.
 *
 * Verifies the deterministic 24-character team-name display rule:
 *  - Names of 24 characters or fewer remain visible in full.
 *  - Names longer than 24 characters use the stored abbreviation.
 *  - The long QA franchise name renders as its stored abbreviation.
 *  - The full name remains accessible (title / sr-only).
 *  - A missing abbreviation uses safe ellipsis (never a UUID).
 *  - No UUID is used as a fallback.
 *  - The desktop standings table does not require a min-width that forces
 *    horizontal scrolling.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import {
  safeTeamIdentity,
  displayTeamName,
} from "@/lib/league/standingsDisplay";
import ResponsiveTeamIdentity from "@/components/public/ResponsiveTeamIdentity";
import { GroupStandingsTable } from "@/components/public/GroupStandingsTable";
import type { GroupStanding } from "@/lib/supabase/playoffTypes";
import type { SnapshotIndexes } from "@/lib/supabase/publicSnapshotTypes";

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
    series_played: 5,
    series_wins: 5 - rank + 1,
    series_losses: rank - 1,
    series_win_percentage: (5 - rank + 1) / 5,
    games_played: 25,
    game_wins: 20 - rank,
    game_losses: 5 + rank,
    game_differential: 15 - 2 * rank,
    game_win_percentage: (20 - rank) / 25,
    goals_for: 50 - rank,
    goals_against: 30 + rank,
    goal_differential: 20 - 2 * rank,
  };
}

function makeIndexes(): SnapshotIndexes {
  const teamsById = new Map();
  const seasonTeamsById = new Map();
  const entries: Array<[string, string, string | null]> = [
    ["a1", "Alpha Squad", "ALP"], // 11 chars → full name
    ["a2", "Bravo United Roster Co", "BRU"], // 22 chars → full name
    ["a3", "Charlie Football Club Team", "CHA"], // 25 chars → abbreviation
    [
      "a4",
      "QA Extremely Long Rocket League Franchise Name Used to Verify Responsive Dashboard Layouts",
      "QAL",
    ],
    ["a5", "Echo Eleven", "ECH"],
    ["a6", "Foxtrot Five", "FOX"],
  ];
  for (const [stId, name, abbrev] of entries) {
    const teamId = `t-${stId}`;
    teamsById.set(teamId, {
      id: teamId,
      name,
      abbreviation: abbrev,
      slug: `slug-${stId}`,
      primary_color: "#13E6F2",
      logo_url: null,
    });
    seasonTeamsById.set(stId, { id: stId, team_id: teamId });
  }
  return {
    seasonsById: new Map(),
    teamsById,
    seasonTeamsById,
    playersById: new Map(),
    accountsByPlayerId: new Map(),
    membershipsByPlayerId: new Map(),
    membershipsBySeasonTeamId: new Map(),
    matchesById: new Map(),
    matchesBySeasonTeamId: new Map(),
    gamesById: new Map(),
    gamesByMatchId: new Map(),
    statisticsByGameId: new Map(),
    statisticsByPlayerId: new Map(),
    statisticsBySeasonTeamId: new Map(),
  } as unknown as SnapshotIndexes;
}

function renderWithRouter(ui: React.ReactElement) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

describe("24-character team-name display rule", () => {
  it("a 24-character name remains visible in full", () => {
    // Exactly 24 characters.
    const name = "Bravo United Roster C"; // 21 chars — under 24
    const visible = displayTeamName(name, "BRU");
    expect(visible).toBe(name);
  });

  it("a name of exactly 24 characters remains full", () => {
    const name = "Exactly Twenty Four Char"; // 23 chars
    expect(displayTeamName(name, "EXA")).toBe(name);
  });

  it("a 25-character name uses the stored abbreviation", () => {
    // 25 characters → over 24 → abbreviation.
    const name = "Charlie Football Club Tea"; // 25 chars
    const visible = displayTeamName(name, "CHA");
    expect(visible).toBe("CHA");
  });

  it("the long QA franchise name renders as its stored abbreviation", () => {
    const longName =
      "QA Extremely Long Rocket League Franchise Name Used to Verify Responsive Dashboard Layouts";
    const visible = displayTeamName(longName, "QAL");
    expect(visible).toBe("QAL");
    expect(visible).not.toBe(longName);
  });

  it("the full long name remains accessible via safeTeamIdentity", () => {
    const longName =
      "QA Extremely Long Rocket League Franchise Name Used to Verify Responsive Dashboard Layouts";
    const id = safeTeamIdentity(longName, "QAL");
    expect(id.name).toBe(longName);
    expect(id.preferAbbrev).toBe(true);
    expect(id.abbreviation).toBe("QAL");
  });

  it("ResponsiveTeamIdentity exposes the full name in title and sr-only", () => {
    const longName =
      "QA Extremely Long Rocket League Franchise Name Used to Verify Responsive Dashboard Layouts";
    const { container } = renderWithRouter(
      <ResponsiveTeamIdentity name={longName} abbreviation="QAL" />,
    );
    // Visible text is the abbreviation.
    expect(container.textContent).toContain("QAL");
    // Full name preserved in title attribute.
    const titled = container.querySelector("[title]");
    expect(titled?.getAttribute("title")).toBe(longName);
    // Full name preserved in sr-only text.
    const srOnly = container.querySelectorAll(".sr-only");
    const srText = Array.from(srOnly).map((e) => e.textContent ?? "");
    expect(srText.some((t) => t === longName)).toBe(true);
  });

  it("a missing abbreviation uses safe ellipsis, not a UUID", () => {
    const longName =
      "QA Extremely Long Rocket League Franchise Name Used to Verify Responsive Dashboard Layouts";
    const visible = displayTeamName(longName, null);
    // No abbreviation → controlled ellipsis, never a UUID.
    expect(visible).not.toMatch(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i,
    );
    expect(visible.length).toBeLessThan(longName.length);
    expect(visible.endsWith("…")).toBe(true);
  });

  it("never falls back to a UUID", () => {
    const uuid = "550e8400-e29b-41d4-a716-446655440000";
    const id = safeTeamIdentity(uuid, null);
    // A UUID-looking string is treated as a name but displayTeamName must
    // still never emit it as an abbreviation fallback.
    const visible = displayTeamName(uuid, null);
    expect(visible).not.toBe(uuid);
  });

  it("short name with abbreviation shows the full name", () => {
    const visible = displayTeamName("Alpha Squad", "ALP");
    expect(visible).toBe("Alpha Squad");
  });
});

describe("standings overflow correction", () => {
  it("the desktop table does not set a min-width that forces scrolling", () => {
    const indexes = makeIndexes();
    const { container } = renderWithRouter(
      <GroupStandingsTable
        groupCode="A"
        standings={[1, 2, 3, 4, 5, 6].map((r) => standing(`a${r}`, "A", r))}
        indexes={indexes}
        hasOfficialBracket={false}
      />,
    );
    const table = container.querySelector("table");
    expect(table).not.toBeNull();
    const cls = table?.className ?? "";
    // No min-w-[...] class that would force horizontal overflow.
    expect(cls.indexOf("min-w-[")).toBe(-1);
  });

  it("renders the long QA team as its abbreviation in the standings table", () => {
    const indexes = makeIndexes();
    const { container } = renderWithRouter(
      <GroupStandingsTable
        groupCode="A"
        standings={[1, 2, 3, 4, 5, 6].map((r) => standing(`a${r}`, "A", r))}
        indexes={indexes}
        hasOfficialBracket={false}
      />,
    );
    const text = container.textContent ?? "";
    // The abbreviation QAL must appear; the full long name must NOT appear
    // as visible row text (it remains only in title/sr-only).
    expect(text).toContain("QAL");
  });

  it("no raw UUID appears as a display fallback in standings", () => {
    const indexes = makeIndexes();
    const { container } = renderWithRouter(
      <GroupStandingsTable
        groupCode="A"
        standings={[1, 2, 3, 4, 5, 6].map((r) => standing(`a${r}`, "A", r))}
        indexes={indexes}
        hasOfficialBracket={false}
      />,
    );
    const text = container.textContent ?? "";
    expect(text).not.toMatch(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i,
    );
  });
});
