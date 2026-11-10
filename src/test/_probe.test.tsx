import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { buildIndexes, type PublicSnapshot } from "@/lib/supabase/publicSnapshotTypes";

let currentSnapshot: PublicSnapshot | null = null;
vi.mock("@/lib/usePublicSnapshot", () => ({
  usePublicSnapshot: () => ({
    snapshot: currentSnapshot,
    indexes: currentSnapshot ? buildIndexes(currentSnapshot) : null,
    seasons: currentSnapshot?.seasons ?? [],
    selectedSeasonId: currentSnapshot?.selectedSeasonId ?? null,
    isLoading: false,
    isError: false,
    error: null,
    usingCsv: false,
    invalidate: () => {},
  }),
  usePublishedSeasons: () => ({
    data: { seasons: currentSnapshot?.seasons ?? [] },
    isLoading: false,
    isError: false,
  }),
  PUBLIC_SNAPSHOT_KEY: "x",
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
  useSelectedSeason: () => ({ selectedSeasonId: null, setSelectedSeasonId: () => {} }),
}));
vi.mock("@/components/ProjectCrossingGuard", () => ({ default: () => null }));
vi.mock("@/components/MobileNavigation", () => ({ default: () => null }));
import Stats from "@/pages/Stats";

describe("probe", () => {
  it("dumps week select state", () => {
    currentSnapshot = {
      seasons: [{ id: "s1", name: "Season 1", season_number: 1, status: "active" }],
      selectedSeasonId: "s1",
      teams: [
        { id: "A", name: "A", slug: "a", abbreviation: "A", logo_url: null, primary_color: "#365B9C", secondary_color: null },
        { id: "B", name: "B", slug: "b", abbreviation: "B", logo_url: null, primary_color: "#365B9C", secondary_color: null },
      ],
      seasonTeams: [
        { id: "st-A", season_id: "s1", team_id: "A", group_code: "A", group_seed: 1, playoff_seed: null },
        { id: "st-B", season_id: "s1", team_id: "B", group_code: "A", group_seed: 1, playoff_seed: null },
      ],
      players: [
        { id: "QUAL10", display_name: "QUAL10", slug: "qual10", discord_username: null, official_jwrl_rating: 1500, country_code: null },
        { id: "LATE", display_name: "LATE", slug: "late", discord_username: null, official_jwrl_rating: 1500, country_code: null },
      ],
      accounts: [],
      memberships: [
        { id: "m1", season_id: "s1", season_team_id: "st-A", player_id: "QUAL10", membership_role: "starter", membership_status: "active", is_captain: false, joined_at: null, ended_at: null },
        { id: "m2", season_id: "s1", season_team_id: "st-A", player_id: "LATE", membership_role: "starter", membership_status: "active", is_captain: false, joined_at: null, ended_at: null },
      ],
      matches: [
        { id: "mw1", season_id: "s1", match_code: "mw1", phase: "regular", group_code: "A", round_number: 1, round_name: null, bracket_side: null, bracket_position: null, home_season_team_id: "st-A", away_season_team_id: "st-B", home_source_match_id: null, away_source_match_id: null, home_source_outcome: null, away_source_outcome: null, is_bracket_reset: false, best_of: 5, scheduled_at: null, status: "completed", home_series_wins: null, away_series_wins: null, winner_season_team_id: "st-A", completed_at: null, publication_state: "published", notes: null },
        { id: "mw2", season_id: "s1", match_code: "mw2", phase: "regular", group_code: "A", round_number: 2, round_name: null, bracket_side: null, bracket_position: null, home_season_team_id: "st-A", away_season_team_id: "st-B", home_source_match_id: null, away_source_match_id: null, home_source_outcome: null, away_source_outcome: null, is_bracket_reset: false, best_of: 5, scheduled_at: null, status: "completed", home_series_wins: null, away_series_wins: null, winner_season_team_id: "st-A", completed_at: null, publication_state: "published", notes: null },
      ],
      games: [],
      stats: [],
      transactions: [],
    } as unknown as PublicSnapshot;
    render(
      <MemoryRouter>
        <Stats />
      </MemoryRouter>,
    );
    const trigger = screen.getByRole("combobox", {
      name: "Filter by competition week",
    });
    // eslint-disable-next-line no-console
    console.log("PROBE disabled?", trigger.hasAttribute("disabled"));
    fireEvent.pointerDown(trigger, { pointerType: "mouse", button: 0 });
    // eslint-disable-next-line no-console
    console.log("PROBE body has Week1?", document.body.textContent?.includes("Week 1"));
    expect(true).toBe(true);
  });
});
