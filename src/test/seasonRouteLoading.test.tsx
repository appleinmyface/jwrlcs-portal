import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { buildIndexes, type PublicSnapshot } from "@/lib/supabase/publicSnapshotTypes";
import PlayerProfile from "@/pages/PlayerProfile";
import Schedule from "@/pages/Schedule";
import MatchDetails from "@/pages/MatchDetails";
import { DashboardPowerRankings } from "@/components/public/DashboardPowerRankings";
import { computePlayerSeasonView, playerLastFive } from "@/lib/league/playerStats";
import { buildStarSnapshot, mkGame } from "./starPlayerFixtures";

let snapshot: PublicSnapshot | null;
const reads = vi.hoisted(() => ({
  playoffs: vi.fn(() => ({ matches: [], standings: null })),
  rankings: vi.fn(() => ({ editions: [], isEmpty: true })),
}));
vi.mock("@/lib/usePublicSnapshot", () => ({
  usePublicSnapshot: () => ({
    snapshot, indexes: snapshot ? buildIndexes(snapshot) : null,
    isLoading: !snapshot, selectedSeasonId: snapshot?.selectedSeasonId ?? null,
  }),
}));
vi.mock("@/lib/usePlayoffs", () => ({ usePlayoffs: reads.playoffs }));
vi.mock("@/lib/usePowerRankings", async (original) => ({
  ...await original<typeof import("@/lib/usePowerRankings")>(),
  usePowerRankings: reads.rankings,
}));

describe("opening a public route without a saved season", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    snapshot = null;
  });

  it("shows the player profile after the initial snapshot arrives", () => {
    const data = buildStarSnapshot({ t1: [{ id: "PlayerOne", games: 1 }] });
    const player = data.players.find((p) => p.id === "PlayerOne")!;
    const profile = () => (
      <MemoryRouter initialEntries={[`/players/${player.slug}`]}>
        <Routes><Route path="/players/:slug" element={<PlayerProfile />} /></Routes>
      </MemoryRouter>
    );
    const { rerender } = render(profile());
    snapshot = data;
    rerender(profile());
    expect(screen.getByRole("heading", { name: player.display_name })).toBeVisible();
  });

  it("requests playoff fixtures and power rankings for the season that actually loaded", () => {
    snapshot = buildStarSnapshot();
    render(<MemoryRouter><Schedule /><MatchDetails /><DashboardPowerRankings /></MemoryRouter>);
    expect(reads.playoffs).toHaveBeenCalledWith(snapshot.selectedSeasonId);
    expect(reads.rankings).toHaveBeenCalledTimes(2);
    for (const call of reads.rankings.mock.calls) expect(call).toEqual([snapshot.selectedSeasonId]);
  });
});

function renderMatch(data: PublicSnapshot) {
  snapshot = data;
  return render(
    <MemoryRouter initialEntries={[`/matches/${data.matches[0].id}`]}>
      <Routes><Route path="/matches/:matchId" element={<MatchDetails />} /></Routes>
    </MemoryRouter>,
  );
}

describe("published match results", () => {
  it.each([
    ["in_progress", "In progress"],
    ["postponed", "Postponed"],
    ["cancelled", "Cancelled"],
  ])("preserves %s before any game has a result", (status, label) => {
    const data = buildStarSnapshot();
    Object.assign(data.matches[0], { status, winner_season_team_id: null });
    data.games = [];
    data.stats = [];
    renderMatch(data);
    expect(screen.getByText(label)).toBeVisible();
    expect(screen.getByText("VS", { exact: true })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Estimated Series Win Chance" })).toBeNull();
  });

  it("keeps a postponed series' published game score when stored counters are zero", () => {
    const data = buildStarSnapshot();
    data.games[0].winner_season_team_id = null;
    Object.assign(data.matches[0], {
      status: "postponed", winner_season_team_id: null, home_series_wins: 0, away_series_wins: 0,
    });
    renderMatch(data);
    expect(screen.getByText("Postponed · Partial results published")).toBeVisible();
    expect(screen.getByText("1–0", { exact: true })).toBeVisible();
    expect(screen.getByRole("tab", { name: "Game 1" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Estimated Series Win Chance" })).toBeNull();
  });

  it("shows the official status without inventing a score when no games are published", () => {
    const data = buildStarSnapshot();
    data.games = [];
    data.stats = [];
    renderMatch(data);
    expect(screen.getByText("Completed", { exact: true })).toBeVisible();
    expect(screen.getByText(/Game-by-game results and player statistics have not been published/)).toBeVisible();
    expect(screen.queryByText("0–0")).toBeNull();
  });

  it("recaps a team that won the series despite scoring fewer total goals", () => {
    const data = buildStarSnapshot();
    const match = data.matches[0];
    match.best_of = 3;
    data.games = [[1, 0], [0, 6], [1, 0]].map(([home, away], i) =>
      mkGame(`g${i + 1}`, match.id, "st-T1", "st-T2", home, away),
    );
    renderMatch(data);
    expect(screen.getByText(/T1 won 2-1 against T2.*T1 scored 2 goals and T2 scored 6/)).toBeVisible();
  });

  it("preserves appearances without assigning wins or losses to an unknown side or winner", () => {
    const data = buildStarSnapshot({ t1: [{ id: "P", goals: 1, games: 3 }] });
    data.stats.find((s) => s.player_id === "P" && s.game_id === "g1")!.season_team_id = null;
    data.matches[1].winner_season_team_id = null;
    data.games[1].winner_season_team_id = null;
    data.games[1].blue_score = null;
    data.games[1].orange_score = null;
    const view = computePlayerSeasonView("P", data, buildIndexes(data));
    expect(view).toMatchObject({ gamesPlayed: 3, seriesPlayed: 3, goals: 3, gameWins: 1, gameLosses: 0, seriesWins: 1, seriesLosses: 0 });
    expect(playerLastFive(view)).toEqual(["W"]);
    expect(view.recentSeries.find((s) => s.matchId === "M1")).toMatchObject({
      result: null, opponentSeasonTeamId: null, seriesScore: { team: null, opp: null },
    });
    expect(view.recentSeries.find((s) => s.matchId === "M2")?.result).toBeNull();
  });
});
