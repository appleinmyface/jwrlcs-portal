/**
 * Stats.tsx integration test — proves the production wiring of the 10-game
 * featured-leaderboard eligibility gate end-to-end through the MOUNTED page.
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
 * Select UI adapter: the shared Radix `@/components/ui/select` is replaced
 * with a test-local native `<select>` adapter that preserves the production
 * component's controlled-value, change-callback, disabled-state, and option
 * contracts (`value`, `onValueChange`, `disabled`, `SelectItem value`/label).
 * This lets the test drive the week / mode controls via real DOM events
 * without relying on Radix's pointer-capture portal interactions (which
 * jsdom does not implement). The adapter does NOT verify Radix's native
 * browser interactions; it verifies the Stats page's state changes and the
 * production data wiring (eligibility + week scoping + leaderboards + table).
 *
 * Verified behaviors:
 *  - A two-game outlier is excluded from featured leaderboards but remains
 *    in the full player statistics table.
 *  - A player with exactly 10 qualifying appearances can appear.
 *  - Per Game and Totals modes both enforce eligibility.
 *  - Selecting an earlier week excludes later appearances (a Week-1
 *    selection never qualifies a player via Week-2 games).
 *  - Selecting a later week allows a player who reaches the threshold by
 *    that week.
 *
 * No real league results. Pure fixtures built from the snapshot types.
 */
import React from "react";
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

/* ── test-local Select adapter (native <select>, preserves contracts) ──── */
/*
 * Replaces the shared Radix Select with a native control that honors the
 * same props the Stats page passes: `value`, `onValueChange`, `disabled`,
 * and the `SelectItem` children's `value`/label. The trigger keeps the
 * `aria-label` and `combobox` role so the page's controls remain queryable
 * by the same selectors production uses. This is a TEST-ONLY adapter — the
 * production `@/components/ui/select` is untouched.
 */
type SelectProps = {
  value?: string;
  onValueChange?: (v: string) => void;
  disabled?: boolean;
  children?: React.ReactNode;
};
type SelectItemProps = {
  value: string;
  children?: React.ReactNode;
};

/**
 * Walk the Select's children to extract (a) the trigger's aria-label and
 * (b) the SelectItem option set (value + label), mirroring the production
 * option set exactly. The native <select> then carries the trigger's
 * aria-label + combobox role so the page's controls remain queryable by the
 * same accessible-name selectors production uses.
 */
function collectSelectMeta(node: React.ReactNode): {
  ariaLabel?: string;
  options: { value: string; label: string }[];
} {
  let ariaLabel: string | undefined;
  const options: { value: string; label: string }[] = [];
  const walk = (n: React.ReactNode) => {
    if (n == null) return;
    if (Array.isArray(n)) {
      n.forEach(walk);
      return;
    }
    if (typeof n !== "object") return;
    const el = n as {
      type?: unknown;
      props?: {
        value?: string;
        "aria-label"?: string;
        children?: React.ReactNode;
      } | null;
    };
    if (el.type === SelectTrigger && el.props?.["aria-label"]) {
      ariaLabel = el.props["aria-label"];
    }
    if (el.type === SelectItem && el.props?.value != null) {
      options.push({
        value: el.props.value,
        label: collectText(el.props.children),
      });
    }
    if (el.props?.children) walk(el.props.children);
  };
  walk(node);
  return { ariaLabel, options };
}

function Select({ value, onValueChange, disabled, children }: SelectProps) {
  const { ariaLabel, options } = collectSelectMeta(children);
  return (
    <select
      aria-label={ariaLabel}
      role="combobox"
      value={value ?? ""}
      disabled={disabled}
      onChange={(e) => onValueChange?.(e.target.value)}
      data-testid="native-select"
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}
function collectText(node: React.ReactNode): string {
  if (node == null) return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(collectText).join("");
  if (typeof node === "object" && node) {
    const el = node as { props?: { children?: React.ReactNode } | null };
    if (el.props?.children) return collectText(el.props.children);
  }
  return "";
}
// SelectTrigger is cosmetic here — Select extracts its aria-label and
// renders the native control. Kept as a passthrough so the production JSX
// tree (Select > SelectTrigger > SelectValue, Select > SelectContent) is
// unchanged.
function SelectTrigger({
  "aria-label": _ariaLabel,
  className: _className,
  children: _children,
}: {
  className?: string;
  "aria-label"?: string;
  children?: React.ReactNode;
}) {
  return null;
}
function SelectValue({ placeholder: _placeholder }: { placeholder?: string }) {
  return null;
}
function SelectContent({
  children: _children,
}: {
  children?: React.ReactNode;
}) {
  return null;
}
function SelectItem({ value: _value, children: _children }: SelectItemProps) {
  return null;
}

vi.mock("@/components/ui/select", () => ({
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
  SelectGroup: () => null,
  SelectLabel: () => null,
  SelectSeparator: () => null,
  SelectScrollUpButton: () => null,
  SelectScrollDownButton: () => null,
}));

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

it("filters the player standings and table by the selected season team", () => {
  currentSnapshot = buildBaseSnapshot();
  const other = currentSnapshot.memberships.find((m) => m.player_id === "OUTLIER")!;
  other.season_team_id = "st-B";
  for (const row of currentSnapshot.stats) {
    if (row.player_id === "OUTLIER") row.season_team_id = "st-B";
  }
  renderStats();
  const select = screen.getByRole("combobox", { name: "Filter by team" });
  const team = within(select).getByRole("option", { name: "A" }) as HTMLOptionElement;
  fireEvent.change(select, { target: { value: team.value } });
  expect(within(featuredSection()).getByText("QUAL10")).toBeVisible();
  const table = screen.getByRole("table", { name: /player statistics/i });
  expect(within(table).getByText("NEAR9")).toBeInTheDocument();
  expect(within(table).queryByText("OUTLIER")).toBeNull();
  expect(screen.getByRole("heading", { name: "Season 1 Statistics" })).toBeVisible();
});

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

describe("full statistics tables", () => {
  it("keeps a rostered player with no games in the table without displaying measured rates", () => {
    currentSnapshot = buildBaseSnapshot();
    currentSnapshot.players.push(mkPlayer("BENCH"));
    currentSnapshot.memberships.push(mkMembership("BENCH", "st-A", "substitute"));
    renderStats();
    const table = within(screen.getByRole("table", { name: "Player statistics" }));
    const row = within(table.getByRole("link", { name: "BENCH" }).closest("tr")!);
    const goalsColumn = table.getAllByRole("columnheader").indexOf(table.getByRole("columnheader", { name: "G/G" }));
    expect(row.getAllByRole("cell")[goalsColumn]).toHaveTextContent("—");
    fireEvent.click(screen.getByRole("button", { name: "Totals" }));
    expect(row.getAllByRole("cell")[goalsColumn]).toHaveTextContent("0");
  });
  it("sorts in the displayed units and preserves demolition precision on mobile and desktop", () => {
    currentSnapshot = buildBaseSnapshot();
    const rows = currentSnapshot.stats.filter((s) => s.player_id === "QUAL10");
    rows.forEach((s, index) => { s.demolitions_inflicted = index === 0 ? 4 : 1; });
    renderStats();
    const table = within(screen.getByRole("table", { name: "Player statistics" }));
    const firstPlayer = () => within(table.getAllByRole("row")[1]).getAllByRole("link")[0].textContent;
    const mobileCard = screen.getAllByRole("link", { name: "QUAL10" })
      .map((link) => link.closest<HTMLElement>("div.rounded-lg"))
      .find((card) => card && within(card).queryByText("DEM/G", { selector: "p" }));
    expect(mobileCard).toBeTruthy();
    expect(firstPlayer()).toBe("OUTLIER");
    expect(table.getByText("1.30")).toBeInTheDocument();
    expect(within(mobileCard!).getByText("DEM/G").previousElementSibling).toHaveTextContent("1.30");
    fireEvent.click(screen.getByRole("button", { name: "Totals" }));
    expect(firstPlayer()).toBe("NEAR9");
    expect(table.getByText("13")).toBeInTheDocument();
    expect(within(mobileCard!).getByText("DEM").previousElementSibling).toHaveTextContent("13");
    fireEvent.click(table.getByRole("button", { name: "DEM" }));
    expect(firstPlayer()).toBe("QUAL10");
    fireEvent.click(screen.getByRole("button", { name: "Per Game" }));
    expect(table.getByRole("columnheader", { name: "DEM/G" })).toHaveAttribute("aria-sort", "descending");
    expect(firstPlayer()).toBe("QUAL10");
  });

  it("keeps an unmeasured shooting percentage below a measured zero in both sort directions", () => {
    currentSnapshot = buildBaseSnapshot();
    for (const row of currentSnapshot.stats) {
      if (row.player_id === "OUTLIER") Object.assign(row, { shots: 0, goals: 0 });
      if (row.player_id === "NEAR9") row.goals = 0;
    }
    renderStats();
    const table = within(screen.getByRole("table", { name: "Player statistics" }));
    const names = () => table.getAllByRole("row").slice(1).map((row) =>
      within(row).getAllByRole("link")[0].textContent,
    );
    const sort = table.getByRole("button", { name: "Shot %" });
    fireEvent.click(sort);
    expect(names()).toEqual(["QUAL10", "NEAR9", "OUTLIER"]);
    fireEvent.click(sort);
    expect(names()).toEqual(["NEAR9", "QUAL10", "OUTLIER"]);
    expect(within(table.getAllByRole("row")[1]).getByText("0.0%")).toBeInTheDocument();
  });
});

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

/** Change the competition-week control by its accessible name. */
function selectWeek(label: string) {
  const weekSelect = screen.getByRole("combobox", {
    name: "Filter by competition week",
  });
  fireEvent.change(weekSelect, {
    target: { value: label === "all" ? "all" : label },
  });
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

  it("selecting an earlier week excludes later appearances (Week 1)", () => {
    currentSnapshot = buildWeekSnapshot();
    renderStats();
    // Default: All Weeks. LATE has 10 season-total games → eligible and
    // appears (its per-game goals: (2*9 + 8*1)/10 = 2.6). QUAL10 (3.0) ranks
    // above LATE.
    let section = featuredSection();
    expect(within(section).getByText("QUAL10")).toBeInTheDocument();
    expect(within(section).getByText("LATE")).toBeInTheDocument();

    // Select Week 1 via the competition-week control (native select adapter).
    selectWeek("1");
    section = featuredSection();
    expect(within(section).getByText("QUAL10")).toBeInTheDocument();
    // LATE is excluded under Week 1 (only 2 games through week 1).
    expect(within(section).queryByText("LATE")).toBeNull();
  });

  it("selecting a later week allows a player who reaches the threshold by that week (Week 2)", () => {
    currentSnapshot = buildWeekSnapshot();
    renderStats();
    // Start from Week 1: LATE is excluded (only 2 games through week 1).
    selectWeek("1");
    let section = featuredSection();
    expect(within(section).queryByText("LATE")).toBeNull();
    expect(within(section).getByText("QUAL10")).toBeInTheDocument();

    // Move to Week 2: LATE now has 10 games through week 2 (2 + 8) → eligible.
    selectWeek("2");
    section = featuredSection();
    expect(within(section).getByText("QUAL10")).toBeInTheDocument();
    expect(within(section).getByText("LATE")).toBeInTheDocument();
  });

  it("All Weeks restores season-to-date eligibility after a week selection", () => {
    currentSnapshot = buildWeekSnapshot();
    renderStats();
    // Week 1 excludes LATE.
    selectWeek("1");
    let section = featuredSection();
    expect(within(section).queryByText("LATE")).toBeNull();
    // Back to All Weeks: LATE is eligible again (10 season-total games).
    selectWeek("all");
    section = featuredSection();
    expect(within(section).getByText("QUAL10")).toBeInTheDocument();
    expect(within(section).getByText("LATE")).toBeInTheDocument();
  });

  it("preserves the substitute award's separate two-game minimum", () => {
    // The Stats eligibility gate (10 games) is distinct from the substitute
    // award's own two-game minimum constant. This guards against the gate
    // accidentally changing award-specific thresholds.
    expect(MIN_FEATURED_GAMES).toBe(10);
    expect(SUBSTITUTE_MIN_GAMES).toBe(2);
  });
});

it("switches both stats views between regular weeks, playoff games and combined results", () => {
  currentSnapshot = buildWeekSnapshot();
  currentSnapshot.matches[1].phase = "playoff";
  currentSnapshot.matches[1].round_number = 1;
  renderStats();
  const phase = (name: string) => fireEvent.click(
    within(screen.getByRole("group", { name: "Phase" })).getByRole("button", { name }),
  );
  const player = (name: string) =>
    within(screen.getByRole("table", { name: "Player statistics" })).queryByText(name)?.closest("tr");
  expect(player("LATE")!.children[3]).toHaveTextContent(/^10$/);
  selectWeek("1");
  expect(screen.getByRole("button", { name: "Regular Season" })).toHaveAttribute("aria-pressed", "true");
  phase("Playoffs");
  expect(screen.queryByLabelText("Filter by competition week")).toBeNull();
  expect(player("QUAL10")).toBeFalsy();
  expect(player("LATE")!.children[3]).toHaveTextContent(/^8$/);
  fireEvent.click(screen.getByRole("button", { name: "Teams" }));
  const team = () => within(screen.getByRole("table", { name: /team statistics/i })).getAllByRole("row")[1];
  expect(team().children[3]).toHaveTextContent(/^8$/);
  phase("Regular Season");
  expect(team().children[3]).toHaveTextContent(/^12$/);
  phase("All");
  expect(team().children[3]).toHaveTextContent(/^20$/);
});

it("keeps phase controls available when playoffs have no published games", () => {
  currentSnapshot = buildBaseSnapshot();
  renderStats();
  fireEvent.click(screen.getByRole("button", { name: "Playoffs" }));
  expect(screen.getByText("No published results for Playoffs")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Regular Season" }));
  expect(screen.getByRole("table", { name: "Player statistics" })).toBeVisible();
});
