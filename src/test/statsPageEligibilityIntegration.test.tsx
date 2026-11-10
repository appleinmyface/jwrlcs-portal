/**
 * Stats.tsx integration test — proves the production wiring of the 10-game
 * featured-leaderboard eligibility gate end-to-end.
 *
 * This renders the REAL mounted `Stats` page component (not just the
 * eligibility helper or a single card). It mocks only the network/auth shell
 * the page depends on (`usePublicSnapshot`, `useSelectedSeason`, `useAuth`,
 * and the layout's published-seasons query) so the page's real
 * `useStatsLeaderboards` hook + `buildFeaturedEligibility` +
 * `FeaturedLeaderboard`/`LeaderboardCard`/`PlayerStatsTable` wiring runs
 * against a controlled fixture. The leaderboard hook itself is NOT mocked
 * and candidates are NOT prefiltered — the page computes everything from
 * the snapshot exactly as in production.
 *
 * Verified behaviors:
 *  - A two-game outlier is excluded from featured leaderboards but remains
 *    in the full player statistics table.
 *  - A player with exactly 10 qualifying appearances can appear.
 *  - Per Game and Totals modes both enforce eligibility.
 *  - Changing the selected week updates eligibility without counting later
 *    weeks (a Week-1 selection never qualifies a player via Week-2 games).
 *
 * No real league results. Pure fixtures built from the snapshot types.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within, fireEvent } from "@testing-library/react";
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
import { SUBSTITUTE_MIN_GAMES } from "@/lib/league/awardRaceConfig";
import { MIN_FEATURED_GAMES } from "@/lib/league/statsEligibility";

/* ── fixture builders ─────────────────────────────────────────────────── */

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
    game_number: Number(id.replace(/\D/g, "")) || 1,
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
  score = 200,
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

/**
 * Build a snapshot with a two-game outlier (OUTLIER, huge per-game output),
 * an exactly-10-game qualifier (QUAL10), and a nine-game near-miss (NEAR9).
 * All games are regular-season, completed, week 1. The outlier ranks ABOVE
 * every eligible player on raw per-game goals so a missing gate would show
 * it at #1.
 */
function buildBaseSnapshot(): PublicSnapshot {
  const players = [mkPlayer("OUTLIER"), mkPlayer("QUAL10"), mkPlayer("NEAR9")];
  const teams = [mkTeam("A"), mkTeam("B")];
  const seasonTeams = [mkSeasonTeam("A"), mkSeasonTeam("B")];
  const memberships = [
    mkMembership("OUTLIER", "st-A", "starter"),
    mkMembership("QUAL10", "st-A", "starter"),
    mkMembership("NEAR9", "st-A", "starter"),
  ];
  const matches: PubMatch[] = [mkMatch("m1", 1)];
  const games: PubGame[] = [];
  const stats: PubStat[] = [];
  let gi = 1;
  // OUTLIER: 2 games, 9 goals each (highest per-game rate).
  for (let i = 0; i < 2; i++) {
    const gid = `g${gi++}`;
    games.push(mkGame(gid, "m1"));
    stats.push(mkStat(gid, "OUTLIER", "st-A", 9, 1, 1, 3, 200));
  }
  // QUAL10: exactly 10 games, 3 goals each.
  for (let i = 0; i < 10; i++) {
    const gid = `g${gi++}`;
    games.push(mkGame(gid, "m1"));
    stats.push(mkStat(gid, "QUAL10", "st-A", 3, 1, 1, 3, 200));
  }
  // NEAR9: 9 games, 5 goals each (higher rate than QUAL10 but ineligible).
  for (let i = 0; i < 9; i++) {
    const gid = `g${gi++}`;
    games.push(mkGame(gid, "m1"));
    stats.push(mkStat(gid, "NEAR9", "st-A", 5, 1, 1, 3, 200));
  }
  return {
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
}

/**
 * Snapshot for the week-scope test. QUAL10 plays 10 games in week 1 and 0 in
 * week 2. LATE plays 2 games in week 1 and 8 in week 2 (10 season-total, but
 * only 2 through week 1). Both rank on per-game goals; the gate must use
 * season-to-date appearances THROUGH the selected week.
 */
function buildWeekSnapshot(): PublicSnapshot {
  const players = [mkPlayer("QUAL10"), mkPlayer("LATE")];
  const teams = [mkTeam("A"), mkTeam("B")];
  const seasonTeams = [mkSeasonTeam("A"), mkSeasonTeam("B")];
  const memberships = [
    mkMembership("QUAL10", "st-A", "starter"),
    mkMembership("LATE", "st-A", "starter"),
  ];
  const matches: PubMatch[] = [mkMatch("mw1", 1), mkMatch("mw2", 2)];
  const games: PubGame[] = [];
  const stats: PubStat[] = [];
  let gi = 1;
  // QUAL10: 10 week-1 games.
  for (let i = 0; i < 10; i++) {
    const gid = `gw${gi++}`;
    games.push(mkGame(gid, "mw1"));
    stats.push(mkStat(gid, "QUAL10", "st-A", 3, 1, 1, 3, 200));
  }
  // LATE: 2 week-1 games (high output) + 8 week-2 games.
  for (let i = 0; i < 2; i++) {
    const gid = `gw${gi++}`;
    games.push(mkGame(gid, "mw1"));
    stats.push(mkStat(gid, "LATE", "st-A", 9, 1, 1, 3, 200));
  }
  for (let i = 0; i < 8; i++) {
    const gid = `gw${gi++}`;
    games.push(mkGame(gid, "mw2"));
    stats.push(mkStat(gid, "LATE", "st-A", 1, 1, 1, 3, 200));
  }
  return {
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
}

/* ── mocks (network/auth shell only; the leaderboard hook is NOT mocked) ── */

let currentSnapshot: PublicSnapshot | null = null;

vi.mock("@/lib/usePublicSnapshot", () => ({
  usePublicSnapshot: () => {
    const snapshot = currentSnapshot;
    const indexes = snapshot ? buildIndexes(snapshot) : null;
    return {
      snapshot,
      indexes,
      seasons: snapshot?.seasons ?? [],
      selectedSeasonId: snapshot?.selectedSeasonId ?? null,
      isLoading: false,
      isError: false,
      error: null,
      usingCsv: false,
      invalidate: () => {},
    };
  },
  usePublishedSeasons: () => ({
    data: { seasons: currentSnapshot?.seasons ?? [] },
    isLoading: false,
    isError: false,
  }),
  PUBLIC_SNAPSHOT_KEY: "jwrlcs-public-snapshot",
}));

vi.mock("@/lib/supabase/auth", () => ({
  useAuth: () => ({ status: "anonymous" }),
  AuthProvider: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
}));

vi.mock("@/lib/SeasonContext", () => ({
  SeasonProvider: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
  useSelectedSeason: () => ({
    selectedSeasonId: null,
    setSelectedSeasonId: () => {},
  }),
}));

vi.mock("@/components/ProjectCrossingGuard", () => ({ default: () => null }));
vi.mock("@/components/MobileNavigation", () => ({ default: () => null }));

/* ── helpers ─────────────────────────────────────────────────────────── */

import Stats from "@/pages/Stats";

function renderStats() {
  return render(
    <MemoryRouter>
      <Stats />
    </MemoryRouter>,
  );
}

/** The featured leaderboard <section> (Goals / Game or Total Goals). */
function featuredSection(): HTMLElement {
  // The featured card heading is "Goals / Game" (Per Game) or "Total Goals"
  // (Totals). Find the section wrapping it.
  const heading =
    screen.queryByRole("heading", { name: "Goals / Game" }) ??
    screen.queryByRole("heading", { name: "Total Goals" });
  if (!heading) throw new Error("Featured leaderboard heading not found");
  return heading.closest("section")!;
}

/** All secondary LeaderboardCard <ol> lists on the page. */
function secondaryLists(): HTMLElement[] {
  // Each LeaderboardCard renders an <ol>. Scope to the secondary section:
  // the grid heading lives inside a header div whose PARENT also contains
  // the card grid, so go up two levels to the section wrapper.
  const gridHeading =
    screen.queryByRole("heading", { name: /Per Game Leaderboards/ }) ??
    screen.queryByRole("heading", { name: /Totals Leaderboards/ });
  if (!gridHeading) return [];
  const section = gridHeading.parentElement!.parentElement!;
  return Array.from(section.querySelectorAll("ol"));
}

describe("Stats page — 10-game eligibility integration (mounted Stats.tsx)", () => {
  beforeEach(() => {
    currentSnapshot = null;
  });

  it("excludes a two-game outlier from featured leaderboards (Per Game)", () => {
    currentSnapshot = buildBaseSnapshot();
    renderStats();
    const section = featuredSection();
    // The two-game outlier is NOT in the featured leaderboard.
    expect(within(section).queryByText("OUTLIER")).toBeNull();
    // The exactly-10-game qualifier IS present.
    expect(within(section).getByText("QUAL10")).toBeInTheDocument();
    // The nine-game near-miss is excluded even though it has a higher rate.
    expect(within(section).queryByText("NEAR9")).toBeNull();
  });

  it("keeps the two-game outlier visible in the full player statistics table", () => {
    currentSnapshot = buildBaseSnapshot();
    renderStats();
    // The "All Player Stats" table is NOT gated — every player appears. The
    // table renders both a desktop table and mobile cards, so use
    // getAllByText.
    expect(screen.getAllByText("OUTLIER").length).toBeGreaterThan(0);
    expect(screen.getAllByText("QUAL10").length).toBeGreaterThan(0);
    expect(screen.getAllByText("NEAR9").length).toBeGreaterThan(0);
  });

  it("enforces eligibility in Totals mode too", () => {
    currentSnapshot = buildBaseSnapshot();
    renderStats();
    // Switch to Totals mode via the segmented control button.
    const totalsBtn = screen.getByRole("button", { name: "Totals" });
    fireEvent.click(totalsBtn);
    const section = featuredSection();
    // The featured metric is now Total Goals; the outlier (2 games, 18 total
    // goals) is still excluded by the participation gate.
    expect(within(section).queryByText("OUTLIER")).toBeNull();
    expect(within(section).getByText("QUAL10")).toBeInTheDocument();
    expect(within(section).queryByText("NEAR9")).toBeNull();
  });

  it("secondary LeaderboardCards enforce the gate in both modes", () => {
    currentSnapshot = buildBaseSnapshot();
    renderStats();
    // Per Game secondary cards.
    let lists = secondaryLists();
    expect(lists.length).toBeGreaterThan(0);
    for (const list of lists) {
      expect(within(list).queryByText("OUTLIER")).toBeNull();
      expect(within(list).queryByText("NEAR9")).toBeNull();
    }
    // Switch to Totals and re-check.
    fireEvent.click(screen.getByRole("button", { name: "Totals" }));
    lists = secondaryLists();
    expect(lists.length).toBeGreaterThan(0);
    for (const list of lists) {
      expect(within(list).queryByText("OUTLIER")).toBeNull();
      expect(within(list).queryByText("NEAR9")).toBeNull();
    }
  });

  it("shows the eligibility explanation near the featured leaderboards", () => {
    currentSnapshot = buildBaseSnapshot();
    renderStats();
    // The shared eligibility label is rendered near the leaderboards.
    expect(
      screen.getAllByText(/Minimum 10 season games played/i).length,
    ).toBeGreaterThan(0);
  });

  it("changing the selected week recalculates eligibility without counting later weeks", () => {
    currentSnapshot = buildWeekSnapshot();
    renderStats();
    // Default: All Weeks. LATE has 10 season-total games → eligible and
    // appears (its per-game goals: (2*9 + 8*1)/10 = 2.6). QUAL10 (3.0) ranks
    // above LATE.
    let section = featuredSection();
    expect(within(section).getByText("QUAL10")).toBeInTheDocument();
    expect(within(section).getByText("LATE")).toBeInTheDocument();

    // Select Week 1 via the competition-week Select. Radix Select opens on
    // pointerDown; fire a pointer-down + down + enter sequence to open the
    // listbox and choose the option. The Week 1 option text is rendered in
    // the portal once open.
    const weekTrigger = screen.getByRole("combobox", {
      name: "Filter by competition week",
    });
    fireEvent.pointerDown(weekTrigger, {
      pointerType: "mouse",
      button: 0,
    });
    // The Week 1 option appears in the portal (exact match to avoid the
    // "Week 1" substring inside "All Weeks").
    const week1Option = screen.getByText("Week 1", { exact: true });
    fireEvent.click(week1Option);

    section = featuredSection();
    expect(within(section).getByText("QUAL10")).toBeInTheDocument();
    // LATE is excluded under Week 1 (only 2 games through week 1).
    expect(within(section).queryByText("LATE")).toBeNull();
  });

  it("preserves the substitute award's separate two-game minimum", () => {
    // The Stats eligibility gate (10 games) is distinct from the substitute
    // award's own two-game minimum constant. This guards against the gate
    // accidentally changing award-specific thresholds.
    expect(MIN_FEATURED_GAMES).toBe(10);
    expect(SUBSTITUTE_MIN_GAMES).toBe(2);
  });
});
