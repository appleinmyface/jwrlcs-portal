/**
 * Mounted-component regressions for the Statistics-page featured
 * leaderboards' 10-game eligibility gate.
 *
 * These render the ACTUAL mounted components the Stats page uses
 * (`FeaturedLeaderboard`, `LeaderboardCard`, `PlayerStatsTable`) with the
 * real eligibility wiring (`buildFeaturedEligibility` +
 * `isPlayerFeaturedEligible`), rather than only the pure helper. They prove
 * the gate is enforced before ranking and before the display limit in both
 * Per Game and Totals modes, that a two-game outlier is absent, that exactly
 * 10 games qualifies, that empty/partial leaderboards explain the minimum,
 * that ineligible players remain visible in the full statistics table, and
 * that the substitute award's separate two-game minimum is unchanged.
 *
 * No real league results. Pure fixtures built from the snapshot types.
 */
import { describe, it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import {
  buildIndexes,
  type PublicSnapshot,
  type PubMatch,
  type PubGame,
  type PubStat,
  type PubPlayer,
  type PubTeam,
  type PubSeasonTeam,
  type PubMembership,
} from "@/lib/supabase/publicSnapshotTypes";
import {
  buildFeaturedEligibility,
  MIN_FEATURED_GAMES,
} from "@/lib/league/statsEligibility";
import { computePlayerLeaderboard } from "@/lib/league/publicStats";
import { DashboardStatLeaders } from "@/components/public/DashboardStatLeaders";
import { featuredMetric, secondaryCategories } from "@/lib/league/statsCategories";
import { FeaturedLeaderboard } from "@/components/public/FeaturedLeaderboard";
import { LeaderboardCard } from "@/components/public/LeaderboardCard";
import { PlayerStatsTable } from "@/components/public/StatsTables";
import type { PaginationState } from "@/lib/league/statsTableFilters";
import { SUBSTITUTE_MIN_GAMES } from "@/lib/league/awardRaceConfig";

/* ── fixture builders (mirror statsEligibility.test.ts) ──────────────── */

function mkPlayer(id: string): PubPlayer {
  return {
    id,
    display_name: id,
    slug: id.toLowerCase(),
    discord_username: null,
    official_jwrl_rating: 1500,
    country_code: null,
  };
}
function mkTeam(id: string): PubTeam {
  return {
    id,
    name: id,
    slug: id.toLowerCase(),
    abbreviation: id.slice(0, 3),
    logo_url: null,
    primary_color: "#365B9C",
    secondary_color: null,
  };
}
function mkSeasonTeam(teamId: string): PubSeasonTeam {
  return {
    id: `st-${teamId}`,
    season_id: "s1",
    team_id: teamId,
    group_code: "A",
    group_seed: 1,
    playoff_seed: null,
  };
}
function mkMatch(id: string, round: number): PubMatch {
  return {
    id,
    season_id: "s1",
    match_code: id,
    phase: "regular",
    group_code: "A",
    round_number: round,
    round_name: null,
    bracket_side: null,
    bracket_position: null,
    home_season_team_id: "st-A",
    away_season_team_id: "st-B",
    home_source_match_id: null,
    away_source_match_id: null,
    home_source_outcome: null,
    away_source_outcome: null,
    is_bracket_reset: false,
    best_of: 5,
    scheduled_at: null,
    status: "completed",
    home_series_wins: null,
    away_series_wins: null,
    winner_season_team_id: "st-A",
    completed_at: null,
    publication_state: "published",
    notes: null,
  };
}
function mkGame(id: string, matchId: string): PubGame {
  return {
    id,
    match_id: matchId,
    game_number: Number(id.replace("g", "")) || 1,
    blue_season_team_id: "st-A",
    orange_season_team_id: "st-B",
    blue_score: 2,
    orange_score: 1,
    winner_season_team_id: "st-A",
    status: "completed",
    played_at: "2026-01-01",
    duration_seconds: 300,
    overtime_seconds: null,
    publication_state: "published",
    result_source: "manual",
  };
}
function mkStat(
  gameId: string,
  playerId: string,
  teamSt: string,
  goals: number,
  assists: number,
  saves: number,
  shots: number,
  score = 100,
): PubStat {
  return {
    id: `${gameId}-${playerId}`,
    game_id: gameId,
    player_id: playerId,
    season_team_id: teamSt,
    score,
    goals,
    assists,
    saves,
    shots,
    is_mvp: goals > 0,
  };
}
function mkMembership(
  playerId: string,
  st: string,
  role = "starter",
): PubMembership {
  return {
    id: `mem-${playerId}-${st}`,
    season_id: "s1",
    season_team_id: st,
    player_id: playerId,
    membership_role: role,
    membership_status: "active",
    is_captain: false,
    joined_at: null,
    ended_at: null,
  };
}

interface BuildOpts {
  /** games per player (regular season, week 1). */
  games: Record<string, number>;
  /** per-game goals for each player (default 1). */
  goals?: Record<string, number>;
  /** role per player (default starter). */
  roles?: Record<string, "starter" | "substitute">;
}

function buildSnapshot(opts: BuildOpts): {
  snapshot: PublicSnapshot;
  indexes: ReturnType<typeof buildIndexes>;
} {
  const playerIds = Object.keys(opts.games);
  const players = playerIds.map(mkPlayer);
  const teams = [mkTeam("A"), mkTeam("B")];
  const seasonTeams = [mkSeasonTeam("A"), mkSeasonTeam("B")];
  const memberships = playerIds.map((pid) =>
    mkMembership(pid, "st-A", opts.roles?.[pid] ?? "starter"),
  );
  const matches: PubMatch[] = [mkMatch("m1", 1)];
  const games: PubGame[] = [];
  const stats: PubStat[] = [];
  let gi = 1;
  for (const pid of playerIds) {
    const g = opts.goals?.[pid] ?? 1;
    for (let i = 0; i < opts.games[pid]; i++) {
      const gid = `g${gi++}`;
      games.push(mkGame(gid, "m1"));
      stats.push(mkStat(gid, pid, "st-A", g, 1, 1, 3, 200));
    }
  }
  const snapshot: PublicSnapshot = {
    seasons: [
      { id: "s1", name: "Season 1", season_number: 1, status: "active" },
    ],
    selectedSeasonId: "s1",
    teams,
    seasonTeams,
    players,
    accounts: [],
    memberships,
    matches,
    games,
    stats,
    transactions: [],
  };
  return { snapshot, indexes: buildIndexes(snapshot) };
}

const noopSort = () => {};
const noopPagination: PaginationState = { page: 0, pageSize: 25 };
const noopPagChange = () => {};

describe("Stats featured leaderboards — mounted component behavior", () => {
  it.each(["perGame", "totals"] as const)("matches Home to the first three Stats leaders for every %s category", (mode) => {
    const { snapshot } = buildSnapshot({
      games: { Short: 2, Zebra: 10, Alpha: 10, Zero: 10, NoShots: 10 },
      goals: { Short: 12, Zebra: 2, Alpha: 2, Zero: 0, NoShots: 0 },
    });
    for (const row of snapshot.stats) {
      if (row.player_id === "NoShots") row.shots = 0;
      if (row.player_id === "Alpha") row.demolitions_inflicted = 1;
    }
    snapshot.stats.find((row) => row.player_id === "Alpha")!.demolitions_inflicted = 4;
    snapshot.stats.find((row) => row.player_id === "Zebra")!.demolitions_inflicted = 20;
    const indexes = buildIndexes(snapshot);
    const rows = computePlayerLeaderboard(snapshot, indexes);
    const eligibility = buildFeaturedEligibility(snapshot, indexes, "all");
    const perGame = mode === "perGame";
    const featured = featuredMetric(perGame);
    const secondary = secondaryCategories(perGame);
    const { container } = render(
      <MemoryRouter>
        <DashboardStatLeaders snapshot={snapshot} indexes={indexes} mode={mode} onModeChange={() => {}} />
        <div>
          <FeaturedLeaderboard title={featured.label} metricLabel={featured.label} metricKey={featured.key}
            rows={rows} indexes={indexes} eligibility={eligibility} entity="players" perGame={perGame} />
          {secondary.map((category) => (
            <LeaderboardCard key={category.key} category={category} rows={rows} indexes={indexes}
              eligibility={eligibility} entity="players" perGame={perGame} />
          ))}
        </div>
      </MemoryRouter>,
    );
    const home = within(container.children[0] as HTMLElement);
    const stats = within(container.children[1] as HTMLElement);
    const leaders = (card: Element) => Array.from(card.querySelectorAll("ol li")).map((li) => [
      li.querySelector('a[href^="/players/"]')?.textContent,
      li.querySelector('a[href^="/players/"] ~ .tnum, a[href^="/players/"] ~ div .tnum')?.textContent,
    ]);
    for (const cat of [featured, ...secondary]) {
      const homeCard = home.getByRole("heading", { name: cat.label }).parentElement!;
      const statsTitle = stats.getByRole("heading", { name: cat.label });
      const statsCard = cat === featured ? statsTitle.closest("section")! : statsTitle.parentElement!.parentElement!;
      expect(leaders(homeCard)).toEqual(leaders(statsCard).slice(0, 3));
      expect(homeCard).not.toHaveTextContent("Short");
    }
    const shooting = home.getByRole("heading", { name: "Shooting Percentage" }).parentElement!;
    expect(leaders(shooting)).toEqual([["Alpha", "66.7%"], ["Zebra", "66.7%"], ["Zero", "0.0%"]]);
    const demos = home.getByRole("heading", { name: perGame ? "Demos / Game" : "Total Demos" }).parentElement!;
    expect(leaders(demos)).toEqual(perGame ? [["Alpha", "1.30"]] : [["Zebra", "20"], ["Alpha", "13"]]);
  });
  it("a two-game outlier is absent from the featured leaderboard (Per Game)", () => {
    const { snapshot, indexes } = buildSnapshot({
      games: { p1: 2, p2: 10, p3: 10 },
      goals: { p1: 9, p2: 1, p3: 1 },
    });
    const elig = buildFeaturedEligibility(snapshot, indexes, "all");
    const leaders = computePlayerLeaderboard(snapshot, indexes);
    render(
      <MemoryRouter>
        <FeaturedLeaderboard
          title="Goals / Game"
          metricKey="avgGoals"
          metricLabel="Top eligible scorers"
          rows={leaders}
          entity="players"
          perGame
          indexes={indexes}
          eligibility={elig}
          limit={10}
        />
      </MemoryRouter>,
    );
    // p1 (2-game outlier) is excluded from the featured list.
    const section = screen
      .getByRole("heading", {
        name: "Goals / Game",
      })
      .closest("section")!;
    expect(within(section).queryByText("p1")).toBeNull();
    // Eligible players are present.
    expect(within(section).getByText("p2")).toBeInTheDocument();
    expect(within(section).getByText("p3")).toBeInTheDocument();
  });

  it("a two-game outlier is absent from the featured leaderboard (Totals)", () => {
    const { snapshot, indexes } = buildSnapshot({
      games: { p1: 2, p2: 10, p3: 10 },
      goals: { p1: 9, p2: 1, p3: 1 },
    });
    const elig = buildFeaturedEligibility(snapshot, indexes, "all");
    const leaders = computePlayerLeaderboard(snapshot, indexes);
    render(
      <MemoryRouter>
        <FeaturedLeaderboard
          title="Total Goals"
          metricKey="goals"
          metricLabel="Top eligible scorers"
          rows={leaders}
          entity="players"
          perGame={false}
          indexes={indexes}
          eligibility={elig}
          limit={10}
        />
      </MemoryRouter>,
    );
    const section = screen
      .getByRole("heading", {
        name: "Total Goals",
      })
      .closest("section")!;
    expect(within(section).queryByText("p1")).toBeNull();
    expect(within(section).getByText("p2")).toBeInTheDocument();
  });

  it("exactly 10 qualifying games permits entry", () => {
    const { snapshot, indexes } = buildSnapshot({
      games: { p1: 10, p2: 9 },
      goals: { p1: 1, p2: 5 },
    });
    const elig = buildFeaturedEligibility(snapshot, indexes, "all");
    expect(elig.get("p1")?.seasonGames).toBe(10);
    expect(elig.get("p2")?.seasonGames).toBe(9);
    const leaders = computePlayerLeaderboard(snapshot, indexes);
    render(
      <MemoryRouter>
        <FeaturedLeaderboard
          title="Goals / Game"
          metricKey="avgGoals"
          metricLabel="Top eligible scorers"
          rows={leaders}
          entity="players"
          perGame
          indexes={indexes}
          eligibility={elig}
          limit={10}
        />
      </MemoryRouter>,
    );
    const section = screen
      .getByRole("heading", {
        name: "Goals / Game",
      })
      .closest("section")!;
    // p1 (10 games) qualifies; p2 (9 games) does not, even though p2 has the
    // higher per-game rate.
    expect(within(section).getByText("p1")).toBeInTheDocument();
    expect(within(section).queryByText("p2")).toBeNull();
  });

  it("a substitute with 10 games can qualify (same rule as starters)", () => {
    const { snapshot, indexes } = buildSnapshot({
      games: { p1: 10, p2: 10 },
      goals: { p1: 1, p2: 2 },
      roles: { p1: "substitute", p2: "starter" },
    });
    const elig = buildFeaturedEligibility(snapshot, indexes, "all");
    expect(elig.get("p1")?.seasonGames).toBe(10);
    const leaders = computePlayerLeaderboard(snapshot, indexes);
    render(
      <MemoryRouter>
        <FeaturedLeaderboard
          title="Goals / Game"
          metricKey="avgGoals"
          metricLabel="Top eligible scorers"
          rows={leaders}
          entity="players"
          perGame
          indexes={indexes}
          eligibility={elig}
          limit={10}
        />
      </MemoryRouter>,
    );
    const section = screen
      .getByRole("heading", {
        name: "Goals / Game",
      })
      .closest("section")!;
    expect(within(section).getByText("p1")).toBeInTheDocument();
  });

  it("a secondary LeaderboardCard enforces the gate and backfills (Per Game)", () => {
    const { snapshot, indexes } = buildSnapshot({
      games: { p1: 2, p2: 10, p3: 10, p4: 10, p5: 10, p6: 10 },
      goals: { p1: 9, p2: 1, p3: 2, p4: 3, p5: 4, p6: 5 },
    });
    const elig = buildFeaturedEligibility(snapshot, indexes, "all");
    const leaders = computePlayerLeaderboard(snapshot, indexes);
    render(
      <MemoryRouter>
        <LeaderboardCard
          category={{
            key: "avgGoals",
            label: "Goals / Game",
            icon: () => null,
          }}
          rows={leaders}
          perGame
          indexes={indexes}
          entity="players"
          eligibility={elig}
        />
      </MemoryRouter>,
    );
    const list = screen.getByRole("list");
    // p1 (2-game outlier) excluded; the five eligible players fill the card.
    expect(within(list).queryByText("p1")).toBeNull();
    const names = ["p2", "p3", "p4", "p5", "p6"];
    for (const n of names) {
      expect(within(list).getByText(n)).toBeInTheDocument();
    }
    // Exactly five rows.
    expect(within(list).getAllByRole("listitem")).toHaveLength(5);
  });

  it("zero eligible players render a developing state explaining the minimum", () => {
    const { snapshot, indexes } = buildSnapshot({
      games: { p1: 2, p2: 5, p3: 9 },
    });
    const elig = buildFeaturedEligibility(snapshot, indexes, "all");
    const leaders = computePlayerLeaderboard(snapshot, indexes);
    render(
      <MemoryRouter>
        <FeaturedLeaderboard
          title="Goals / Game"
          metricKey="avgGoals"
          metricLabel="Top eligible scorers"
          rows={leaders}
          entity="players"
          perGame
          indexes={indexes}
          eligibility={elig}
          limit={10}
        />
      </MemoryRouter>,
    );
    const section = screen
      .getByRole("heading", {
        name: "Goals / Game",
      })
      .closest("section")!;
    expect(
      within(section).getByText(/No qualified leaders yet/i),
    ).toBeInTheDocument();
    expect(
      within(section).getByText(/Minimum 10 season games played/i),
    ).toBeInTheDocument();
  });

  it("fewer than five eligible render fewer rows in a secondary card", () => {
    const { snapshot, indexes } = buildSnapshot({
      games: { p1: 10, p2: 10, p3: 2 },
    });
    const elig = buildFeaturedEligibility(snapshot, indexes, "all");
    const leaders = computePlayerLeaderboard(snapshot, indexes);
    render(
      <MemoryRouter>
        <LeaderboardCard
          category={{
            key: "avgGoals",
            label: "Goals / Game",
            icon: () => null,
          }}
          rows={leaders}
          perGame
          indexes={indexes}
          entity="players"
          eligibility={elig}
        />
      </MemoryRouter>,
    );
    const list = screen.getByRole("list");
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    expect(within(list).getByText("p1")).toBeInTheDocument();
    expect(within(list).getByText("p2")).toBeInTheDocument();
    expect(within(list).queryByText("p3")).toBeNull();
  });

  it("ineligible players remain visible in the full statistics table", () => {
    const { snapshot, indexes } = buildSnapshot({
      games: { p1: 2, p2: 10, p3: 10 },
      goals: { p1: 9, p2: 1, p3: 1 },
    });
    const leaders = computePlayerLeaderboard(snapshot, indexes);
    render(
      <MemoryRouter>
        <PlayerStatsTable
          rows={leaders}
          perGame
          sortKey="goals"
          sortDir="desc"
          onSort={noopSort}
          indexes={indexes}
          pagination={noopPagination}
          onPaginationChange={noopPagChange}
          searchQuery=""
        />
      </MemoryRouter>,
    );
    // The full table is NOT gated — p1 (2 games) remains visible. The table
    // renders both a desktop table and mobile cards, so use getAllByText.
    expect(screen.getAllByText("p1").length).toBeGreaterThan(0);
    expect(screen.getAllByText("p2").length).toBeGreaterThan(0);
    expect(screen.getAllByText("p3").length).toBeGreaterThan(0);
  });

  it("the substitute award's separate two-game minimum is unchanged", () => {
    // The featured-leaderboard gate (10 games) does not alter the substitute
    // award's own two-game minimum constant.
    expect(MIN_FEATURED_GAMES).toBe(10);
    expect(SUBSTITUTE_MIN_GAMES).toBe(2);
  });
});
