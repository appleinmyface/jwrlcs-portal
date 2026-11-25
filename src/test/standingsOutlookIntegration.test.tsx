/**
 * Standings page integration test — proves the real mounted `Standings.tsx`
 * page passes calculated playoff outlooks from the engine through to the
 * desktop qualification badges.
 *
 * Mocks only the network/auth shell (`usePublicSnapshot`, `usePlayoffs`,
 * auth, SeasonContext, layout chrome). The Standings page, the
 * `computeGroupOutlook` engine, `GroupStandingsTable`, and
 * `StandingsQualificationBadge` all run unmocked against a controlled
 * fixture derived from the same Group B scenario used in
 * `playoffOutlook.test.ts`.
 *
 * Single acceptance case:
 *  - Byproduct's desktop row shows "100% · Clinched playoffs".
 *  - Eclipse's desktop row shows "0% · Eliminated".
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
  type PubSeasonTeam,
  type PubTeam,
  type PubPlayer,
  type PubMembership,
} from "@/lib/supabase/publicSnapshotTypes";
import type {
  GroupStanding,
  GroupStandingsResponse,
} from "@/lib/supabase/playoffTypes";

/* ── Synthetic IDs (Group B) ─────────────────────────────────────────── */
const ST = {
  swoll: "st-swoll",
  etern: "st-etern",
  elev: "st-elev",
  byprod: "st-byprod",
  eclipse: "st-eclipse",
  nbd: "st-nbd",
} as const;

const SEASON_ID = "season-8";

/* ── Standings fixture ───────────────────────────────────────────────── */
function mkStanding(
  id: string,
  rank: number,
  sw: number,
  sl: number,
  gw: number,
  gl: number,
  gf: number,
  ga: number,
): GroupStanding {
  const seriesPlayed = sw + sl;
  const gamesPlayed = gw + gl;
  return {
    season_team_id: id,
    season_id: SEASON_ID,
    group_code: "B",
    group_rank: rank,
    qualified_for_playoffs: rank <= 4,
    series_played: seriesPlayed,
    series_wins: sw,
    series_losses: sl,
    series_win_percentage: seriesPlayed > 0 ? sw / seriesPlayed : 0,
    games_played: gamesPlayed,
    game_wins: gw,
    game_losses: gl,
    game_differential: gw - gl,
    game_win_percentage: gamesPlayed > 0 ? gw / gamesPlayed : 0,
    goals_for: gf,
    goals_against: ga,
    goal_differential: gf - ga,
  };
}

const groupBStandings: GroupStanding[] = [
  mkStanding(ST.swoll, 1, 4, 0, 16, 10, 65, 54),
  mkStanding(ST.etern, 2, 3, 1, 12, 11, 52, 52),
  mkStanding(ST.elev, 3, 3, 2, 18, 14, 69, 63),
  mkStanding(ST.byprod, 4, 2, 3, 16, 14, 76, 69),
  mkStanding(ST.eclipse, 5, 1, 3, 11, 14, 55, 54),
  mkStanding(ST.nbd, 6, 0, 4, 6, 16, 47, 72),
];

const standingsResponse: GroupStandingsResponse = {
  season_id: SEASON_ID,
  source_match_count: 0,
  ranking_order: [
    "series_win_percentage",
    "series_wins",
    "game_differential",
    "game_win_percentage",
    "goal_differential",
    "goals_for",
    "group_seed",
  ],
  group_a: [],
  group_b: groupBStandings,
};

/* ── Season teams ────────────────────────────────────────────────────── */
const seasonTeams: PubSeasonTeam[] = [
  ST.swoll,
  ST.etern,
  ST.elev,
  ST.byprod,
  ST.eclipse,
  ST.nbd,
].map((id, i) => ({
  id,
  season_id: SEASON_ID,
  team_id: `t${i + 1}`,
  group_code: "B",
  group_seed: i + 1,
  playoff_seed: null,
}));

/* ── Teams (for name/logo resolution) ────────────────────────────────── */
const teamNames: Record<string, string> = {
  [ST.swoll]: "Swoll Turtles",
  [ST.etern]: "Eternity",
  [ST.elev]: "Elevate",
  [ST.byprod]: "Byproduct",
  [ST.eclipse]: "Eclipse",
  [ST.nbd]: "NBD Esports",
};

const teams: PubTeam[] = seasonTeams.map((st) => ({
  id: st.team_id,
  name: teamNames[st.id] ?? st.id,
  slug: st.id,
  abbreviation: (teamNames[st.id] ?? st.id).slice(0, 3).toUpperCase(),
  logo_url: null,
  primary_color: "#365B9C",
  secondary_color: null,
}));

const players: PubPlayer[] = [];
const memberships: PubMembership[] = [];

/* ── Remaining matches (Swoll–Eternity, NBD–Eclipse) ──────────────────── */
function mkMatch(id: string, home: string, away: string): PubMatch {
  return {
    id,
    season_id: SEASON_ID,
    match_code: id,
    phase: "regular",
    group_code: "B",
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
    scheduled_at: null,
    status: "scheduled",
    home_series_wins: null,
    away_series_wins: null,
    winner_season_team_id: null,
    publication_state: "published",
    completed_at: null,
    notes: null,
  };
}

const remainingMatches: PubMatch[] = [
  mkMatch("m-swoll-etern", ST.swoll, ST.etern),
  mkMatch("m-nbd-eclipse", ST.nbd, ST.eclipse),
];

/* ── Snapshot ────────────────────────────────────────────────────────── */
const snapshot: PublicSnapshot = {
  seasons: [
    { id: SEASON_ID, name: "Season 8", season_number: 8, status: "active" },
  ],
  selectedSeasonId: SEASON_ID,
  teams,
  seasonTeams,
  players,
  accounts: [],
  memberships,
  matches: remainingMatches,
  games: [],
  stats: [],
  transactions: [],
};

const indexes = buildIndexes(snapshot);

/* ── mocks (network/auth shell only) ─────────────────────────────────── */

vi.mock("@/lib/usePublicSnapshot", () => ({
  usePublicSnapshot: () => ({
    snapshot,
    indexes,
    seasons: snapshot.seasons,
    selectedSeasonId: snapshot.selectedSeasonId,
    isLoading: false,
    isError: false,
    error: null,
    usingCsv: false,
    invalidate: () => {},
  }),
  usePublishedSeasons: () => ({
    data: { seasons: snapshot.seasons },
    isLoading: false,
    isError: false,
  }),
  PUBLIC_SNAPSHOT_KEY: "jwrlcs-public-snapshot",
}));

vi.mock("@/lib/usePlayoffs", () => ({
  usePlayoffs: () => ({
    standings: standingsResponse,
    matches: [],
    standingsError: null,
    matchesError: null,
    isLoading: false,
    isStandingsError: false,
    invalidate: () => {},
  }),
  useInvalidatePlayoffAdjacent: () => () => {},
  useGenerateBracket: () => ({
    generate: () => Promise.resolve({}),
    isPending: false,
  }),
  PLAYOFFS_KEY: "jwrlcs-playoffs",
  GROUP_STANDING_KEY: "jwrlcs-group-standings",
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
    selectedSeasonId: SEASON_ID,
    setSelectedSeasonId: () => {},
  }),
}));

vi.mock("@/components/ProjectCrossingGuard", () => ({ default: () => null }));
vi.mock("@/components/MobileNavigation", () => ({ default: () => null }));

/* ── render helper ───────────────────────────────────────────────────── */
import Standings from "@/pages/Standings";

const byproductHref = `/teams/${ST.byprod}`;
const eclipseHref = `/teams/${ST.eclipse}`;

function getDesktopTeamRow(container: HTMLElement, href: string) {
  const link = container.querySelector<HTMLAnchorElement>(
    `table tbody a[href="${href}"]`,
  );
  if (!link) {
    throw new Error(`Desktop team link not found: ${href}`);
  }
  const row = link.closest("tr");
  if (!row) {
    throw new Error(`Desktop standings row not found: ${href}`);
  }
  return row;
}

function renderStandings() {
  return render(
    <MemoryRouter>
      <Standings />
    </MemoryRouter>,
  );
}

/** Render helper for tab interactions (fireEvent-based; user-event unavailable).
 *  Radix Tabs activate on mouseDown (button 0, no ctrlKey), not click. */
function renderStandingsWithUser() {
  const utils = render(
    <MemoryRouter>
      <Standings />
    </MemoryRouter>,
  );
  const clickTab = (name: string) => {
    const tab = screen.getByRole("tab", { name });
    if (!tab) throw new Error(`Tab not found: ${name}`);
    // Radix Tabs use onMouseDown for activation in jsdom.
    fireEvent.mouseDown(tab, { button: 0, ctrlKey: false });
  };
  return { clickTab, ...utils };
}

/**
 * Locate a team's scenario card inside a group section by its team-profile
 * link href (stable, unlike display names duplicated across cards).
 */
function getScenarioCard(scope: HTMLElement, href: string) {
  // A team's href can appear as an opponent link inside another team's card
  // (e.g. Swoll's card links to Eternity as a remaining opponent). Match the
  // card whose own identity link (the first <a> in the card) equals the href.
  const cards = scope.querySelectorAll<HTMLElement>("[data-scenario-card]");
  for (const card of cards) {
    const identityLink = card.querySelector<HTMLAnchorElement>("a[href]");
    if (identityLink && identityLink.getAttribute("href") === href) {
      return card;
    }
  }
  throw new Error(`Scenario card not found for: ${href}`);
}

describe("Standings page — playoff outlook wiring (mounted Standings.tsx)", () => {
  beforeEach(() => {
    // Force desktop rendering so the <table> path (not mobile cards) runs.
    // matchMedia already defaults to non-mobile in setup.ts.
  });

  it("passes calculated outlooks to desktop badges (Byproduct clinched, Eclipse eliminated)", () => {
    const { container } = renderStandings();

    expect(getDesktopTeamRow(container, byproductHref)).toHaveTextContent(
      /100%\s*·\s*Clinched playoffs/i,
    );

    expect(getDesktopTeamRow(container, eclipseHref)).toHaveTextContent(
      /0%\s*·\s*Eliminated/i,
    );
  });

  it("Playoff Scenarios tab shows remaining opponents, statuses, and returns to Standings", async () => {
    const { clickTab, container } = renderStandingsWithUser();

    // Open the Playoff Scenarios tab.
    clickTab("Playoff Scenarios");

    // Verify the trigger is selected, then locate the active panel.
    const trigger = screen.getByRole("tab", { name: "Playoff Scenarios" });
    expect(trigger).toHaveAttribute("aria-selected", "true");

    const panel = screen.getByRole("tabpanel", {
      name: /Playoff Scenarios/i,
    });
    expect(panel).toHaveAttribute("data-state", "active");

    // Group B section lives inside the active scenarios panel.
    const groupBSection = panel.querySelector<HTMLElement>(
      'section[aria-labelledby="scenarios-group-b"]',
    );
    if (!groupBSection) {
      throw new Error("Group B scenarios section not found");
    }

    // Eclipse: eliminated, with its remaining opponent NBD Esports.
    const eclipseCard = getScenarioCard(groupBSection, eclipseHref);
    expect(eclipseCard).toHaveTextContent(/0%\s*·\s*Eliminated/i);
    expect(eclipseCard).toHaveTextContent("NBD Esports");

    // Byproduct: clinched, with no remaining series.
    const byprodCard = getScenarioCard(groupBSection, byproductHref);
    expect(byprodCard).toHaveTextContent(/100%\s*·\s*Clinched playoffs/i);
    expect(byprodCard).toHaveTextContent(/No remaining series/i);

    // Return to the Standings tab — the existing table is preserved.
    clickTab("Standings");
    expect(getDesktopTeamRow(container, byproductHref)).toHaveTextContent(
      /100%\s*·\s*Clinched playoffs/i,
    );
    expect(getDesktopTeamRow(container, eclipseHref)).toHaveTextContent(
      /0%\s*·\s*Eliminated/i,
    );
  });

  it("Playoff Scenarios tab shows reachable group finishes and locked positions", () => {
    const { clickTab } = renderStandingsWithUser();
    clickTab("Playoff Scenarios");

    const panel = screen.getByRole("tabpanel", {
      name: /Playoff Scenarios/i,
    });
    const groupBSection = panel.querySelector<HTMLElement>(
      'section[aria-labelledby="scenarios-group-b"]',
    );
    if (!groupBSection) {
      throw new Error("Group B scenarios section not found");
    }

    // Byproduct: clinched and locked into 4th.
    const byprodCard = getScenarioCard(groupBSection, byproductHref);
    expect(byprodCard).toHaveTextContent(/Group position locked:\s*4th/i);

    // Swoll: clinched but can finish 1st or 2nd.
    const swollHref = `/teams/${ST.swoll}`;
    const swollCard = getScenarioCard(groupBSection, swollHref);
    expect(swollCard).toHaveTextContent(
      /Possible (group )?finish(es)?:\s*1st or 2nd/i,
    );

    // Elevate: no remaining series but can move (2nd or 3rd).
    const elevHref = `/teams/${ST.elev}`;
    const elevCard = getScenarioCard(groupBSection, elevHref);
    expect(elevCard).toHaveTextContent(
      /Possible (group )?finish(es)?:\s*2nd or 3rd/i,
    );

    // Eclipse: eliminated but can still finish 5th or 6th.
    const eclipseCard = getScenarioCard(groupBSection, eclipseHref);
    expect(eclipseCard).toHaveTextContent(
      /Possible (group )?finish(es)?:\s*5th or 6th/i,
    );
  });

  it("Playoff Scenarios tab shows current group position label on each card", () => {
    const { clickTab } = renderStandingsWithUser();
    clickTab("Playoff Scenarios");

    const panel = screen.getByRole("tabpanel", {
      name: /Playoff Scenarios/i,
    });
    const groupBSection = panel.querySelector<HTMLElement>(
      'section[aria-labelledby="scenarios-group-b"]',
    );
    if (!groupBSection) {
      throw new Error("Group B scenarios section not found");
    }

    // Byproduct is currently 4th.
    const byprodCard = getScenarioCard(groupBSection, byproductHref);
    expect(byprodCard).toHaveTextContent(/Current (group )?position:\s*4th/i);

    // Swoll is currently 1st.
    const swollHref = `/teams/${ST.swoll}`;
    const swollCard = getScenarioCard(groupBSection, swollHref);
    expect(swollCard).toHaveTextContent(/Current (group )?position:\s*1st/i);
  });

  it("uncertain outlook displays its reason without claiming an exact finish", async () => {
    // Override the outlook mock to force a goal-tiebreak-uncertain result for
    // one team, then verify the card shows the uncertainty reason and never
    // claims an exact reachable finish.
    vi.doMock("@/lib/league/playoffOutlook", async () => {
      const actual = await vi.importActual<
        typeof import("@/lib/league/playoffOutlook")
      >("@/lib/league/playoffOutlook");
      const wrapped = (
        groupCode: "A" | "B",
        standings: any,
        matches: any,
        indexes: any,
      ) => {
        const res = actual.computeGroupOutlook(
          groupCode,
          standings,
          matches,
          indexes,
        );
        if (groupCode === "B") {
          res.teams = res.teams.map((t) =>
            t.seasonTeamId === ST.byprod
              ? {
                  ...t,
                  reachablePositions: null,
                  positionLocked: false,
                  positionUncertainty:
                    "Final position may depend on goal-based tiebreakers in remaining games.",
                }
              : t,
          );
        }
        return res;
      };
      return { ...actual, computeGroupOutlook: wrapped };
    });

    // Re-import Standings so it picks up the mocked module.
    vi.resetModules();
    const { default: StandingsMod } = await import("@/pages/Standings");
    const utils = render(
      <MemoryRouter>
        <StandingsMod />
      </MemoryRouter>,
    );
    const clickTab = (name: string) => {
      const tab = screen.getByRole("tab", { name });
      fireEvent.mouseDown(tab, { button: 0, ctrlKey: false });
    };
    clickTab("Playoff Scenarios");

    const panel = screen.getByRole("tabpanel", {
      name: /Playoff Scenarios/i,
    });
    const groupBSection = panel.querySelector<HTMLElement>(
      'section[aria-labelledby="scenarios-group-b"]',
    );
    if (!groupBSection) {
      throw new Error("Group B scenarios section not found");
    }

    const byprodCard = getScenarioCard(groupBSection, byproductHref);
    expect(byprodCard).toHaveTextContent(
      /Final position may depend on goal-based tiebreakers/i,
    );
    // Must NOT claim an exact finish or a locked position.
    expect(byprodCard).not.toHaveTextContent(/Group position locked/i);
    expect(byprodCard).not.toHaveTextContent(/Possible group finish:/i);

    utils.unmount();
    vi.doUnmock("@/lib/league/playoffOutlook");
    vi.resetModules();
  });

  it("noncontiguous reachable set is represented accurately without implying gaps are reachable", async () => {
    vi.doMock("@/lib/league/playoffOutlook", async () => {
      const actual = await vi.importActual<
        typeof import("@/lib/league/playoffOutlook")
      >("@/lib/league/playoffOutlook");
      const wrapped = (
        groupCode: "A" | "B",
        standings: any,
        matches: any,
        indexes: any,
      ) => {
        const res = actual.computeGroupOutlook(
          groupCode,
          standings,
          matches,
          indexes,
        );
        if (groupCode === "B") {
          res.teams = res.teams.map((t) =>
            t.seasonTeamId === ST.etern
              ? {
                  ...t,
                  reachablePositions: [2, 4],
                  positionLocked: false,
                  positionUncertainty: null,
                }
              : t,
          );
        }
        return res;
      };
      return { ...actual, computeGroupOutlook: wrapped };
    });

    vi.resetModules();
    const { default: StandingsMod } = await import("@/pages/Standings");
    const utils = render(
      <MemoryRouter>
        <StandingsMod />
      </MemoryRouter>,
    );
    const clickTab = (name: string) => {
      const tab = screen.getByRole("tab", { name });
      fireEvent.mouseDown(tab, { button: 0, ctrlKey: false });
    };
    clickTab("Playoff Scenarios");

    const panel = screen.getByRole("tabpanel", {
      name: /Playoff Scenarios/i,
    });
    const groupBSection = panel.querySelector<HTMLElement>(
      'section[aria-labelledby="scenarios-group-b"]',
    );
    if (!groupBSection) {
      throw new Error("Group B scenarios section not found");
    }

    const eternHref = `/teams/${ST.etern}`;
    const eternCard = getScenarioCard(groupBSection, eternHref);
    // Noncontiguous set [2, 4] must show "2nd or 4th" — not "2nd, 3rd or 4th".
    expect(eternCard).toHaveTextContent(
      /Possible (group )?finish(es)?:\s*2nd or 4th/i,
    );
    expect(eternCard).not.toHaveTextContent(/3rd/);

    utils.unmount();
    vi.doUnmock("@/lib/league/playoffOutlook");
    vi.resetModules();
  });
});
