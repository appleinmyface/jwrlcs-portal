import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it } from "vitest";
import { BroadcastMatchCard } from "@/components/public/BroadcastMatchCard";
import { buildIndexes, type PubMatch } from "@/lib/supabase/publicSnapshotTypes";
import { buildStarSnapshot, mkMatch } from "./starPlayerFixtures";

const indexes = buildIndexes(buildStarSnapshot());
const result = {
  ...mkMatch("series", "st-T1", "st-T2", "st-T2"),
  home_series_wins: 0,
  away_series_wins: 3,
};

function show(match: PubMatch) {
  render(
    <MemoryRouter>
      <BroadcastMatchCard match={match} indexes={indexes} />
    </MemoryRouter>,
  );
}

afterEach(cleanup);

it("pairs each team's link and score and identifies the official winner", () => {
  show(result);
  const [home, away] = screen.getAllByRole("listitem");
  expect(within(home).getByRole("link", { name: "T1" })).toHaveAttribute("href", "/teams/t1");
  expect(home).toHaveTextContent("Series wins: 0");
  expect(within(away).getByRole("link", { name: "T2" })).toHaveAttribute("href", "/teams/t2");
  expect(away).toHaveTextContent("Series wins: 3");
  expect(within(away).getByText("Winner")).toBeVisible();
  expect(within(home).queryByText("Winner")).toBeNull();
  expect(screen.getByRole("link", { name: "Match details" })).toHaveAttribute("href", "/matches/series");
});

it("shows the scheduled time and withholds result fields for an upcoming series", () => {
  const scheduled = "2027-01-12T20:30:00Z";
  show({ ...result, status: "scheduled", scheduled_at: scheduled, winner_season_team_id: null });
  expect(screen.getByRole("heading", { name: "Next series" })).toBeVisible();
  expect(screen.getByText("Scheduled")).toBeVisible();
  expect(document.querySelector("time")).toHaveAttribute("datetime", scheduled);
  expect(screen.queryByText("Series wins:")).toBeNull();
  expect(screen.queryByText("Winner")).toBeNull();
});

it("does not award a missing team the win when the winner is unknown", () => {
  show({ ...result, away_season_team_id: null, away_series_wins: null, winner_season_team_id: null });
  const away = screen.getAllByRole("listitem")[1];
  expect(within(away).queryByRole("link")).toBeNull();
  expect(away).toHaveTextContent("Series wins: –");
  expect(screen.queryByText("Winner")).toBeNull();
});
