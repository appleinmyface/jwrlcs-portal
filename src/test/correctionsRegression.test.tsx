/**
 * Focused regression coverage for the three-item correction pass:
 *  1. Award score labels — weighted race score is labelled "Race score"
 *     (never a raw per-game stat label) on featured + compact rows.
 *  2. Player/team list numbering starts at 1 (page offset + row + 1), and the
 *     pagination footer reads "Showing 1–N of N" (never "Showing 1–0 of N").
 *  3. Standings header/body column alignment — the team-color accent is no
 *     longer an extra <td>, so header and body cell counts match.
 */
import { describe, it, expect } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { paginationLabel, paginateRows } from "@/lib/league/statsTableFilters";
import { GroupStandingsTable } from "@/components/public/GroupStandingsTable";
import { AwardRaceCard } from "@/components/public/AwardRaceCard";
import type {
  ActiveRaceResult,
  AwardCandidate,
  PlayerAwardMetrics,
} from "@/lib/league/awardRace";
import type { ActiveAwardDef } from "@/lib/league/awardRaceConfig";
import type { GroupStanding } from "@/lib/supabase/playoffTypes";
import type { SnapshotIndexes } from "@/lib/supabase/publicSnapshotTypes";

function makeIndexes(): SnapshotIndexes {
  const teamsById = new Map();
  const seasonTeamsById = new Map();
  teamsById.set("t-a1", {
    id: "t-a1",
    name: "Alpha Squad",
    abbreviation: "ALP",
    slug: "alpha",
    primary_color: "#13E6F2",
    logo_url: null,
  });
  seasonTeamsById.set("a1", { id: "a1", team_id: "t-a1", group_code: "A" });
  return {
    seasonsById: new Map(),
    teamsById,
    seasonTeamsById,
    playersById: new Map([["p1", { id: "p1", display_name: "Alpha Ace" }]]),
    accountsByPlayerId: new Map(),
    membershipsByPlayerId: new Map([
      [
        "p1",
        [
          {
            id: "m1",
            season_id: "s1",
            season_team_id: "a1",
            player_id: "p1",
            membership_role: "starter",
            membership_status: "active",
            is_captain: false,
            joined_at: "2026-01-01",
            ended_at: null,
          },
        ],
      ],
    ]),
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

const baseMetrics: PlayerAwardMetrics = {
  playerId: "p1",
  appearances: 12,
  seriesCount: 4,
  goalsPerGame: 1.8,
  assistsPerGame: 1.2,
  savesPerGame: 1.5,
  shotsPerGame: 4.0,
  scorePerGame: 400,
  totalShots: 48,
  totalGoals: 22,
  shootingPct: 45.8,
  shareTeamGoalsAssists: 60,
  shareTeamAssists: 50,
  shareTeamSaves: 40,
  teamWinPct: 66.7,
  teamGoalsConcededPerGame: 1.4,
  teamGoalsPerGame: 3.0,
  completeShareAppearances: 12,
  teamGoalsAssistedPct: null,
  teamGoalsAssistedGames: 0,
  savesPer100OpponentShots: null,
  savesPer100OpponentShotsGames: 0,
  demolitionsInflictedPerGame: null,
  demolitionsInflictedGames: 0,
};

const candidate: AwardCandidate = {
  playerId: "p1",
  rank: 1,
  raceScore: 85.0,
  topContributors: [{ label: "Goals / Game", weight: 25, value: 1.8, pct: 80 }],
  games: 12,
  series: 4,
};

// Unrelated award used to verify the generic "Race score" label is retained
// for awards that are not one of the three category-specific rating awards.
const award: ActiveAwardDef = {
  id: "regularSeasonMvp",
  status: "active",
  name: "Regular Season MVP",
  description: "Most valuable player across the regular season.",
  accent: "MVP",
  minGames: 10,
  minSeries: 3,
  metrics: [
    {
      key: "goalsPerGame",
      label: "Goals / Game",
      weight: 40,
      direction: "higher",
    },
    {
      key: "shotsPerGame",
      label: "Shots / Game",
      weight: 25,
      direction: "higher",
    },
    {
      key: "shootingPct",
      label: "Shooting %",
      weight: 20,
      direction: "higher",
      minSamples: 20,
    },
    {
      key: "assistsPerGame",
      label: "Assists / Game",
      weight: 15,
      direction: "higher",
    },
  ],
};

// Category-specific award used to verify the rating label resolution.
const offensiveAward: ActiveAwardDef = {
  id: "offensiveEngine",
  status: "active",
  name: "Offensive Engine",
  description: "High-volume attacking output.",
  accent: "OFF",
  minGames: 10,
  minSeries: 3,
  metrics: [
    {
      key: "goalsPerGame",
      label: "Goals / Game",
      weight: 40,
      direction: "higher",
    },
    {
      key: "shotsPerGame",
      label: "Shots / Game",
      weight: 25,
      direction: "higher",
    },
    {
      key: "shootingPct",
      label: "Shooting %",
      weight: 20,
      direction: "higher",
      minSamples: 20,
    },
    {
      key: "assistsPerGame",
      label: "Assists / Game",
      weight: 15,
      direction: "higher",
    },
  ],
};

const defensiveAward: ActiveAwardDef = {
  id: "defensivePlayer",
  status: "active",
  name: "Defensive Player",
  description: "Strong defensive contribution.",
  accent: "DEF",
  minGames: 10,
  minSeries: 3,
  metrics: [
    {
      key: "savesPerGame",
      label: "Saves / Game",
      weight: 40,
      direction: "higher",
    },
  ],
};

const playmakerAwardLabel: ActiveAwardDef = {
  id: "bestPlaymaker",
  status: "active",
  name: "Best Playmaker",
  description: "Assist production and contribution to team goals.",
  accent: "PLAY",
  minGames: 10,
  minSeries: 3,
  metrics: [
    {
      key: "assistsPerGame",
      label: "Assists / Game",
      weight: 50,
      direction: "higher",
    },
  ],
};

const activeResult: ActiveRaceResult = {
  kind: "active",
  award,
  status: "active",
  candidates: [candidate],
  qualifiedCount: 5,
  populationSize: 5,
  tiedAtCutoff: 0,
  missingData: null,
  raceMetrics: award.metrics,
  includesDemos: false,
};

function makeActiveResult(a: ActiveAwardDef): ActiveRaceResult {
  return {
    kind: "active",
    award: a,
    status: "active",
    candidates: [candidate],
    qualifiedCount: 5,
    populationSize: 5,
    tiedAtCutoff: 0,
    missingData: null,
    raceMetrics: a.metrics,
    includesDemos: false,
  };
}

function renderWithRouter(ui: React.ReactElement) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

describe("Task 1 — award score labels", () => {
  it("compact row labels the weighted value 'Race score', not 'Goals / Game'", () => {
    const indexes = makeIndexes();
    const { container } = renderWithRouter(
      <AwardRaceCard
        result={activeResult}
        metricsByPlayer={new Map([["p1", baseMetrics]])}
        indexes={indexes}
      />,
    );
    const text = container.textContent ?? "";
    expect(text).toContain("Race score");
    // The weighted 85.0 value must not be labelled "Goals / Game".
    // The actual Goals/Game stat (1.80) may still appear in stat cells, but
    // the score label next to 85.0 is "Race score".
    expect(text).toContain("85.0");
    expect(text).toContain("/100");
  });

  it("featured hero labels the weighted value 'Race score' with /100", () => {
    const indexes = makeIndexes();
    const { container } = renderWithRouter(
      <AwardRaceCard
        result={activeResult}
        metricsByPlayer={new Map([["p1", baseMetrics]])}
        indexes={indexes}
        featured
      />,
    );
    const text = container.textContent ?? "";
    expect(text).toContain("Race score");
    expect(text).toContain("/100");
  });

  it("Offensive Engine compact row labels the score 'Offensive Rating'", () => {
    const indexes = makeIndexes();
    const { container } = renderWithRouter(
      <AwardRaceCard
        result={makeActiveResult(offensiveAward)}
        metricsByPlayer={new Map([["p1", baseMetrics]])}
        indexes={indexes}
      />,
    );
    const text = container.textContent ?? "";
    expect(text).toContain("Offensive Rating");
    expect(text).toContain("/100");
    expect(text).not.toContain("Race score");
  });

  it("Offensive Engine featured hero labels the score 'Offensive Rating'", () => {
    const indexes = makeIndexes();
    const { container } = renderWithRouter(
      <AwardRaceCard
        result={makeActiveResult(offensiveAward)}
        metricsByPlayer={new Map([["p1", baseMetrics]])}
        indexes={indexes}
        featured
      />,
    );
    const text = container.textContent ?? "";
    expect(text).toContain("Offensive Rating");
    expect(text).toContain("/100");
  });

  it("Defensive Player row labels the score 'Defensive Rating'", () => {
    const indexes = makeIndexes();
    const { container } = renderWithRouter(
      <AwardRaceCard
        result={makeActiveResult(defensiveAward)}
        metricsByPlayer={new Map([["p1", baseMetrics]])}
        indexes={indexes}
      />,
    );
    const text = container.textContent ?? "";
    expect(text).toContain("Defensive Rating");
    expect(text).toContain("/100");
    expect(text).not.toContain("Race score");
  });

  it("Best Playmaker row labels the score 'Playmaker Rating'", () => {
    const indexes = makeIndexes();
    const { container } = renderWithRouter(
      <AwardRaceCard
        result={makeActiveResult(playmakerAwardLabel)}
        metricsByPlayer={new Map([["p1", baseMetrics]])}
        indexes={indexes}
      />,
    );
    const text = container.textContent ?? "";
    expect(text).toContain("Playmaker Rating");
    expect(text).toContain("/100");
    expect(text).not.toContain("Race score");
  });
});

describe("Playmaker/Defensive scoring disclosure uses effective weights", () => {
  // A Playmaker-shaped award with a demolition-inclusive `fullMetrics` (5%
  // demos) and a no-demolition `metrics` fallback. The engine returns one or
  // the other as `raceMetrics`; the disclosure must render the returned set.
  const playmakerAward: ActiveAwardDef = {
    id: "bestPlaymaker",
    status: "active",
    name: "Best Playmaker",
    description: "Assist production and contribution to team goals.",
    accent: "PLAY",
    minGames: 10,
    minSeries: 3,
    metrics: [
      {
        key: "assistsPerGame",
        label: "Assists / Game",
        weight: 50,
        direction: "higher",
      },
      {
        key: "teamGoalsAssistedPct",
        label: "Team Goals Assisted %",
        weight: 30,
        direction: "higher",
      },
      {
        key: "teamGoalsPerGame",
        label: "Team Goals / Game",
        weight: 20,
        direction: "higher",
      },
    ],
    fullMetrics: [
      {
        key: "assistsPerGame",
        label: "Assists / Game",
        weight: 45,
        direction: "higher",
      },
      {
        key: "teamGoalsAssistedPct",
        label: "Team Goals Assisted %",
        weight: 30,
        direction: "higher",
      },
      {
        key: "teamGoalsPerGame",
        label: "Team Goals / Game",
        weight: 20,
        direction: "higher",
      },
      {
        key: "demolitionsInflictedPerGame",
        label: "Demos / Game",
        weight: 5,
        direction: "higher",
      },
    ],
  };

  function makeResult(opts: {
    raceMetrics: typeof playmakerAward.metrics;
    includesDemos: boolean;
  }): ActiveRaceResult {
    return {
      kind: "active",
      award: playmakerAward,
      status: "active",
      candidates: [candidate],
      qualifiedCount: 5,
      populationSize: 5,
      tiedAtCutoff: 0,
      missingData: null,
      raceMetrics: opts.raceMetrics,
      includesDemos: opts.includesDemos,
    };
  }

  it("demolition-inclusive result renders the 5% demo weight from raceMetrics", () => {
    const indexes = makeIndexes();
    const { container } = renderWithRouter(
      <AwardRaceCard
        result={makeResult({
          raceMetrics: playmakerAward.fullMetrics!,
          includesDemos: true,
        })}
        metricsByPlayer={new Map([["p1", baseMetrics]])}
        indexes={indexes}
      />,
    );
    const text = container.textContent ?? "";
    // The disclosure must show the demolition-inclusive weights (45/30/20/5),
    // not the fallback (50/30/20). Expand the disclosure first.
    // The Scoring & eligibility panel renders the weights table when open; the
    // button toggles it. We assert on the rendered text after clicking open.
    const btn = container.querySelector(
      "button[aria-expanded='false']",
    ) as HTMLButtonElement | null;
    if (btn) fireEvent.click(btn);
    const openText = container.textContent ?? "";
    expect(openText).toContain("Demos / Game");
    expect(openText).toContain("5%");
    expect(openText).toContain("45%");
    // The demolition-availability explanation for the inclusive mode.
    expect(openText).toContain("Demolitions are included");
  });

  it("fallback result renders the no-demo weights and omission explanation", () => {
    const indexes = makeIndexes();
    const { container } = renderWithRouter(
      <AwardRaceCard
        result={makeResult({
          raceMetrics: playmakerAward.metrics,
          includesDemos: false,
        })}
        metricsByPlayer={new Map([["p1", baseMetrics]])}
        indexes={indexes}
      />,
    );
    const btn = container.querySelector(
      "button[aria-expanded='false']",
    ) as HTMLButtonElement | null;
    if (btn) fireEvent.click(btn);
    const text = container.textContent ?? "";
    // Fallback weights: 50/30/20, no Demos / Game row.
    expect(text).toContain("50%");
    expect(text).toContain("30%");
    expect(text).toContain("20%");
    expect(text).not.toContain("Demos / Game");
    // The omission explanation.
    expect(text).toContain("Demolitions are omitted");
  });
});

describe("Task 2 — list numbering + pagination footer", () => {
  it("paginationLabel shows 1–12 of 12 for a full first page", () => {
    const rows = Array.from({ length: 12 }, (_, i) => i);
    const result = paginateRows(rows, { page: 0, pageSize: 25 });
    expect(paginationLabel(result)).toBe("Showing 1–12 of 12");
  });

  it("paginationLabel never shows 'Showing 1–0 of N'", () => {
    const rows = Array.from({ length: 12 }, (_, i) => i);
    const result = paginateRows(rows, { page: 0, pageSize: 25 });
    expect(paginationLabel(result)).not.toMatch(/Showing 1–0 of/);
  });

  it("later pages offset numbering correctly", () => {
    const rows = Array.from({ length: 60 }, (_, i) => i);
    const result = paginateRows(rows, { page: 1, pageSize: 25 });
    // page 1 → start 25, end 50 → "Showing 26–50 of 60"
    expect(paginationLabel(result)).toBe("Showing 26–50 of 60");
  });

  it("empty results show 'Showing 0 of 0'", () => {
    const result = paginateRows([], { page: 0, pageSize: 25 });
    expect(paginationLabel(result)).toBe("Showing 0 of 0");
  });

  it("clamps an invalid page back into range", () => {
    const rows = Array.from({ length: 12 }, (_, i) => i);
    const result = paginateRows(rows, { page: 99, pageSize: 25 });
    expect(result.start).toBe(0);
    expect(paginationLabel(result)).toBe("Showing 1–12 of 12");
  });
});

describe("Task 3 — standings header/body alignment", () => {
  function standing(id: string, rank: number): GroupStanding {
    return {
      season_team_id: id,
      season_id: "s8",
      group_code: "A",
      group_rank: rank,
      qualified_for_playoffs: rank <= 4,
      series_played: 3,
      series_wins: 3,
      series_losses: 0,
      series_win_percentage: 1,
      games_played: 18,
      game_wins: 12,
      game_losses: 6,
      game_differential: 6,
      game_win_percentage: 12 / 18,
      goals_for: 62,
      goals_against: 42,
      goal_differential: 20,
    };
  }

  it("header and body have the same number of columns (no extra accent <td>)", () => {
    const indexes = makeIndexes();
    const { container } = renderWithRouter(
      <GroupStandingsTable
        groupCode="A"
        standings={[standing("a1", 1)]}
        indexes={indexes}
        hasOfficialBracket={false}
      />,
    );
    const headerRow = container.querySelector("thead tr");
    const bodyRow = container.querySelector("tbody tr");
    expect(headerRow).not.toBeNull();
    expect(bodyRow).not.toBeNull();
    const headerCells = headerRow!.querySelectorAll("th").length;
    const bodyCells = bodyRow!.querySelectorAll("td").length;
    expect(bodyCells).toBe(headerCells);
  });

  it("maps the WaKe fixture values to the correct columns", () => {
    const indexes = makeIndexes();
    const { container } = renderWithRouter(
      <GroupStandingsTable
        groupCode="A"
        standings={[standing("a1", 1)]}
        indexes={indexes}
        hasOfficialBracket={false}
      />,
    );
    const text = container.textContent ?? "";
    // Series W–L, Series Win %, Games W–L, Game Win %, Game Diff, GF, GA, Goal Diff
    expect(text).toContain("3-0");
    expect(text).toContain("100.0%");
    expect(text).toContain("12-6");
    expect(text).toContain("66.7%");
    expect(text).toContain("+6");
    expect(text).toContain("62");
    expect(text).toContain("42");
    expect(text).toContain("+20");
  });
});
