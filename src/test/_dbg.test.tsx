import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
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

import Standings from "@/pages/Standings";
describe("dbg", () => {
  it("dumps scenarios panel html", () => {
    render(<MemoryRouter><Standings /></MemoryRouter>);
    const tab = screen.getByRole("tab", { name: "Playoff Scenarios" });
    fireEvent.click(tab);
    const panel = screen.getByRole("tabpanel");
    console.log("PANEL>>>" + panel.innerHTML.slice(0, 2500) + "<<<END");
    expect(true).toBe(true);
  });
});
