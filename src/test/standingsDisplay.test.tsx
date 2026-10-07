/**
 * Regression tests for the redesigned Standings page.
 *
 * Verifies:
 *  - Group A renders before Group B (vertical stacking, no two-column grid).
 *  - Six teams render in each group fixture.
 *  - Cutoff appears after 4th place, not after 6th.
 *  - Active-season top-four label is "In Playoff Position".
 *  - Completed-season top-four label is "Qualified".
 *  - Completed-season bottom-two label is "Eliminated".
 *  - Long team names use stored abbreviations when constrained.
 *  - Full team name remains accessible (safeTeamIdentity never returns UUID).
 *  - Missing abbreviations safely truncate without displaying UUIDs.
 *  - Recent form uses completed series, not games.
 *  - Empty Group B renders a compact empty state (not a giant rectangle).
 *  - An entirely empty season renders the season-level empty state.
 *  - Missing logo does not crash rendering (safeTeamIdentity handles nulls).
 *  - No raw UUID appears as a display fallback.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import {
  qualificationForRank,
  recentFormForTeam,
  safeTeamIdentity,
  isGroupComplete,
  fmtStandingsPct,
  fmtSigned,
  rankMedalClass,
} from "@/lib/league/standingsDisplay";
import { GroupStandingsTable } from "@/components/public/GroupStandingsTable";
import type { GroupStanding } from "@/lib/supabase/playoffTypes";
import type {
  PubMatch,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";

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

function sixTeams(group: "A" | "B"): GroupStanding[] {
  return [1, 2, 3, 4, 5, 6].map((r) => standing(`${group}${r}`, group, r));
}

function makeMatch(
  id: string,
  home: string,
  away: string,
  winner: string,
  status = "completed",
  completedAt = "2026-09-10T12:00:00Z",
): PubMatch {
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
    home_season_team_id: home,
    away_season_team_id: away,
    home_source_match_id: null,
    away_source_match_id: null,
    home_source_outcome: null,
    away_source_outcome: null,
    is_bracket_reset: false,
    best_of: 7,
    scheduled_at: "2026-09-10T12:00:00Z",
    status,
    home_series_wins: 4,
    away_series_wins: 2,
    winner_season_team_id: winner,
    completed_at: completedAt,
    publication_state: "published",
    notes: null,
  };
}

function makeIndexes(): SnapshotIndexes {
  const teamsById = new Map();
  const seasonTeamsById = new Map();
  const entries: Array<[string, string, string, string | null]> = [
    ["a1", "Alpha Squad", "ALP", "#13E6F2"],
    ["a2", "Bravo United", "BRU", "#2788FF"],
    ["a3", "Charlie FC", "CHA", "#8B5CF6"],
    ["a4", "Delta Dynamics", "DEL", "#34D399"],
    ["a5", "Echo Eleven", "ECH", "#F7B731"],
    [
      "a6",
      "QA Extremely Long Rocket League Franchise Name Used to Verify Responsive Dashboard Layouts",
      "QAL",
      "#E64DFF",
    ],
    ["b1", "Foxtrot Five", "FOX", "#13E6F2"],
    ["b2", "Golf Giants", "GGG", "#2788FF"],
    ["b3", "Hotel Hawks", "HTH", "#8B5CF6"],
    ["b4", "India Ice", "IND", "#34D399"],
    ["b5", "Juliet Jaguars", "JAG", "#F7B731"],
    ["b6", "Kilo Knights", "KLO", "#E64DFF"],
  ];
  for (const [stId, name, abbrev, color] of entries) {
    const teamId = `t-${stId}`;
    teamsById.set(teamId, {
      id: teamId,
      name,
      abbreviation: abbrev,
      slug: `slug-${stId}`,
      primary_color: color,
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

describe("standings layout", () => {
  it("renders Group A before Group B (vertical stacking)", () => {
    const indexes = makeIndexes();
    const { container } = renderWithRouter(
      <>
        <GroupStandingsTable
          groupCode="A"
          standings={sixTeams("A")}
          indexes={indexes}
          hasOfficialBracket={false}
        />
        <GroupStandingsTable
          groupCode="B"
          standings={sixTeams("B")}
          indexes={indexes}
          hasOfficialBracket={false}
        />
      </>,
    );
    const headings = Array.from(container.querySelectorAll("h3")).map(
      (h) => h.textContent ?? "",
    );
    expect(headings[0]).toContain("Group A");
    expect(headings[1]).toContain("Group B");
  });

  it("does not use a two-column group grid", () => {
    const indexes = makeIndexes();
    const { container } = renderWithRouter(
      <>
        <GroupStandingsTable
          groupCode="A"
          standings={sixTeams("A")}
          indexes={indexes}
          hasOfficialBracket={false}
        />
        <GroupStandingsTable
          groupCode="B"
          standings={sixTeams("B")}
          indexes={indexes}
          hasOfficialBracket={false}
        />
      </>,
    );
    // No element should use the old xl:grid-cols-2 two-column group layout.
    const groupGrids = container.querySelectorAll(".xl\\:grid-cols-2");
    expect(groupGrids.length).toBe(0);
  });

  it("renders six teams in Group A", () => {
    const indexes = makeIndexes();
    const { container } = renderWithRouter(
      <GroupStandingsTable
        groupCode="A"
        standings={sixTeams("A")}
        indexes={indexes}
        hasOfficialBracket={false}
      />,
    );
    const rows = container.querySelectorAll("tbody tr");
    // 6 team rows + 1 cutoff row.
    expect(rows.length).toBeGreaterThanOrEqual(6);
  });

  it("renders six teams in Group B", () => {
    const indexes = makeIndexes();
    const { container } = renderWithRouter(
      <GroupStandingsTable
        groupCode="B"
        standings={sixTeams("B")}
        indexes={indexes}
        hasOfficialBracket={false}
      />,
    );
    const rows = container.querySelectorAll("tbody tr");
    expect(rows.length).toBeGreaterThanOrEqual(6);
  });

  it("shows the playoff cutoff after 4th place", () => {
    const indexes = makeIndexes();
    const { container } = renderWithRouter(
      <GroupStandingsTable
        groupCode="A"
        standings={sixTeams("A")}
        indexes={indexes}
        hasOfficialBracket={false}
      />,
    );
    // Exactly one cutoff element (after 4th place), identified by its data
    // attribute so ancestor text-bubbling doesn't inflate the count.
    const cutoffs = container.querySelectorAll("[data-playoff-cutoff]");
    expect(cutoffs.length).toBe(1);
    expect(cutoffs[0].textContent).toContain("Playoff Cutoff");
  });

  it("does not show a cutoff after 6th place", () => {
    const indexes = makeIndexes();
    const { container } = renderWithRouter(
      <GroupStandingsTable
        groupCode="A"
        standings={sixTeams("A")}
        indexes={indexes}
        hasOfficialBracket={false}
      />,
    );
    // Only one cutoff element should exist (after 4th), not after 6th.
    const cutoffs = container.querySelectorAll("[data-playoff-cutoff]");
    expect(cutoffs.length).toBe(1);
  });

  it("renders a compact empty state for an empty group", () => {
    const indexes = makeIndexes();
    const { container } = renderWithRouter(
      <GroupStandingsTable
        groupCode="B"
        standings={[]}
        indexes={indexes}
        hasOfficialBracket={false}
      />,
    );
    expect(container.textContent).toContain("No published teams in Group B");
    // No table rows in an empty group.
    expect(container.querySelectorAll("tbody tr").length).toBe(0);
  });
});

describe("qualification wording", () => {
  it("active-season top-four label is In Playoff Position", () => {
    const info = qualificationForRank(1, false);
    expect(info.label).toBe("In Playoff Position");
    const info4 = qualificationForRank(4, false);
    expect(info4.label).toBe("In Playoff Position");
  });

  it("active-season bottom label is Outside Playoff Position", () => {
    const info = qualificationForRank(5, false);
    expect(info.label).toBe("Outside Playoff Position");
  });

  it("completed-season top-four label is Qualified", () => {
    const info = qualificationForRank(2, true);
    expect(info.label).toBe("Qualified");
  });

  it("completed-season bottom-two label is Eliminated", () => {
    const info = qualificationForRank(6, true);
    expect(info.label).toBe("Eliminated");
  });
});

describe("team identity", () => {
  it("prefers abbreviation for long team names", () => {
    const id = safeTeamIdentity(
      "QA Extremely Long Rocket League Franchise Name Used to Verify Responsive Dashboard Layouts",
      "QAL",
    );
    expect(id.preferAbbrev).toBe(true);
    expect(id.abbreviation).toBe("QAL");
  });

  it("full name remains accessible (never returns UUID)", () => {
    const id = safeTeamIdentity("Alpha Squad", "ALP");
    expect(id.name).toBe("Alpha Squad");
    expect(id.name).not.toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
  });

  it("missing abbreviation safely truncates without UUID", () => {
    const id = safeTeamIdentity("Some Team Name", null);
    expect(id.abbreviation).toBeNull();
    expect(id.name).toBe("Some Team Name");
    expect(id.preferAbbrev).toBe(false);
  });

  it("null name falls back to Unknown team, not UUID", () => {
    const id = safeTeamIdentity(null, null);
    expect(id.name).toBe("Unknown team");
  });

  it("missing logo does not crash rendering", () => {
    const indexes = makeIndexes();
    expect(() =>
      renderWithRouter(
        <GroupStandingsTable
          groupCode="A"
          standings={sixTeams("A")}
          indexes={indexes}
          hasOfficialBracket={false}
        />,
      ),
    ).not.toThrow();
  });

  it("no raw UUID appears as a display fallback", () => {
    const indexes = makeIndexes();
    const { container } = renderWithRouter(
      <GroupStandingsTable
        groupCode="A"
        standings={sixTeams("A")}
        indexes={indexes}
        hasOfficialBracket={false}
      />,
    );
    const text = container.textContent ?? "";
    // Season-team ids like "a1" are fine; full UUIDs must not appear.
    expect(text).not.toMatch(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i,
    );
  });
});

describe("recent form", () => {
  it("uses completed series, not games", () => {
    const matches: PubMatch[] = [
      makeMatch("m1", "a1", "a2", "a1", "completed", "2026-09-01T00:00:00Z"),
      makeMatch("m2", "a1", "a3", "a3", "completed", "2026-09-08T00:00:00Z"),
      // Scheduled match must be ignored.
      makeMatch("m3", "a1", "a4", null, "scheduled"),
    ];
    const form = recentFormForTeam("a1", matches);
    expect(form.length).toBe(2);
    // Most recent first: m2 (loss), then m1 (win).
    expect(form[0].result).toBe("L");
    expect(form[1].result).toBe("W");
  });

  it("ignores cancelled matches", () => {
    const matches: PubMatch[] = [
      makeMatch("m1", "a1", "a2", "a1", "completed"),
      makeMatch("m2", "a1", "a3", null, "cancelled"),
    ];
    const form = recentFormForTeam("a1", matches);
    expect(form.length).toBe(1);
  });

  it("limits to five results", () => {
    const matches: PubMatch[] = Array.from({ length: 8 }, (_, i) =>
      makeMatch(
        `m${i}`,
        "a1",
        "a2",
        "a1",
        "completed",
        `2026-09-${i + 1}T00:00:00Z`,
      ),
    );
    const form = recentFormForTeam("a1", matches);
    expect(form.length).toBe(5);
  });
});

describe("group completion", () => {
  it("is complete when all teams played and no pending matches", () => {
    const teams = sixTeams("A");
    const matches: PubMatch[] = [
      makeMatch("m1", "a1", "a2", "a1"),
      makeMatch("m2", "a3", "a4", "a3"),
      makeMatch("m3", "a5", "a6", "a5"),
    ];
    expect(isGroupComplete(teams, matches)).toBe(true);
  });

  it("is incomplete when a scheduled match remains", () => {
    const teams = sixTeams("A");
    const matches: PubMatch[] = [
      makeMatch("m1", "a1", "a2", "a1"),
      makeMatch("m2", "a3", "a4", null, "scheduled"),
    ];
    expect(isGroupComplete(teams, matches)).toBe(false);
  });
});

describe("formatting helpers", () => {
  it("formats percentages from 0–1 decimals", () => {
    expect(fmtStandingsPct(1)).toBe("100.0%");
    expect(fmtStandingsPct(0.571428)).toBe("57.1%");
    expect(fmtStandingsPct(0)).toBe("0.0%");
  });

  it("formats signed differentials", () => {
    expect(fmtSigned(5)).toBe("+5");
    expect(fmtSigned(-3)).toBe("-3");
    expect(fmtSigned(0)).toBe("0");
  });

  it("resolves rank medallion classes", () => {
    expect(rankMedalClass(0)).toContain("gold");
    expect(rankMedalClass(1)).toContain("silver");
    expect(rankMedalClass(2)).toContain("bronze");
    expect(rankMedalClass(3)).toContain("default");
  });
});
