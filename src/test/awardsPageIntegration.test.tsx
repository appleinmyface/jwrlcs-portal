import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Awards from "@/pages/Awards";
import { postseasonFixture } from "./postseasonFixture";
import type { AwardDecision } from "@/lib/useAdditionalAwards";
let decisions: AwardDecision[];
let data: ReturnType<typeof postseasonFixture>, standingsError: string | null;
vi.mock("@/lib/usePublicSnapshot", () => ({
  usePublicSnapshot: () => ({ snapshot: data.snap, indexes: data.ix }),
}));
vi.mock("@/lib/useAdditionalAwards", async () => {
  const {evaluateSeasonAwards}=await import("@/lib/league/seasonAwards");
  const {evaluateAdditional}=await import("@/lib/league/additionalAwards");
  return {useAdditionalAwards:()=>({report:evaluateAdditional(data.snap,data.ix,evaluateSeasonAwards(data.snap,data.ix,data.standings),data.standings,null,[]),decisions})};
});
vi.mock("@/lib/usePlayoffs", () => ({
  usePlayoffs: () => ({
    standings: standingsError ? null : data.standings,
    standingsError,
  }),
}));
const mount = () =>
  render(
    <MemoryRouter>
      <Awards />
    </MemoryRouter>,
  );
beforeEach(() => {
  decisions = [];
  data = postseasonFixture();
  standingsError = null;
});
afterEach(cleanup);
describe("Season 8 Awards route", () => {
  it("backfills the MVP and specialist lists from the remaining contenders and keeps All-Stars league-wide", () => {
    mount();
    const mvp = within(
      screen.getByRole("region", { name: "Regular Season MVP" }),
    );
    const list = mvp.getByRole("list", { name: /race standings/ });
    expect(within(list).getAllByRole("listitem")).toHaveLength(5);
    expect(within(list).getAllByRole("listitem")[0]).toHaveTextContent("A0-0");
    expect(within(list).getAllByRole("listitem")[0].querySelector(".award-rank")).toHaveTextContent(/^1$/);
    expect(mvp.getByText("Winner").parentElement).toHaveTextContent("A0-0");
    fireEvent.click(mvp.getByRole("button", { name: "Show all 24 contenders" }));
    expect(within(list).getAllByRole("listitem")).toHaveLength(24);
    expect(mvp.queryByText("A5-0")).toBeNull();
    expect(mvp.getByText("24 players in the race")).toBeVisible();
    for (const title of ["Offensive Engine", "Iron Wall", "Playmaker"]) {
      const card = within(screen.getByRole("region", { name: title }));
      const standings = card.getByRole("list", { name: /race standings/ });
      expect(within(standings).getAllByRole("listitem")).toHaveLength(3);
      fireEvent.click(card.getByRole("button", { name: "Show all 23 contenders" }));
      expect(within(standings).getAllByRole("listitem")).toHaveLength(23);
      expect(card.queryByText("A0-0")).toBeNull();
      expect(card.queryByText("A5-0")).toBeNull();
    }
    fireEvent.click(mvp.getByRole("button", { name: "Score breakdown for A0-0" }));
    expect(mvp.getByText(/Statistical rank 2/)).toBeVisible();
    const table = mvp.getByRole("table");
    expect(within(table).getAllByRole("row")).toHaveLength(8);
    expect(within(table).getByText("17.5%")).toBeVisible();
    expect(within(table).queryByText("Team game wins")).toBeNull();
    const honors = within(
      screen.getByRole("region", { name: "All-Star honors" }),
    );
    expect(
      honors.getByRole("heading", { name: "First Team All-JWRLCS" }),
    ).toBeInTheDocument();
    expect(
      within(honors.getAllByRole("list")[0]).getByRole("link", {
        name: "A5-0",
      }),
    ).toBeVisible();
    expect(honors.getByText(/Exhibition captains:/)).toHaveTextContent(
      "Group B",
    );
    expect(screen.getByText("Team Awards")).toBeInTheDocument();
  });
  it("preserves statistics and All-Stars through a standings outage without inventing a winner", () => {
    standingsError = "Unavailable";
    mount();
    expect(screen.getByText(/Playoff standings unavailable/)).toBeVisible();
    const mvp = within(
      screen.getByRole("region", { name: "Regular Season MVP" }),
    );
    expect(mvp.queryByText("Winner")).toBeNull();
    expect(mvp.getByRole("list")).toHaveTextContent("A5-0");
    expect(mvp.getByRole("list")).toHaveTextContent("Playoff status unknown");
    expect(
      within(screen.getByRole("region", { name: "All-Star honors" })).getByRole(
        "heading",
        { name: "Second Team All-JWRLCS" },
      ),
    ).toBeInTheDocument();
  });
  it("keeps final standings visible on a completed season and leaves Finals MVP pending", () => {
    data.snap.seasons[0].status = "completed";
    mount();
    expect(screen.getByText(/Final regular-season awards/)).toBeVisible();
    expect(screen.getByText("Pending championship result")).toBeVisible();
  });

  it("features the published Underdog recipient using its season team logo and color", () => {
    const team = data.snap.teams[1];
    team.primary_color = "#00AFFF";
    team.logo_url = "/team-logo.png";
    const seasonTeam = data.snap.seasonTeams.find((st) => st.team_id === team.id)!;
    decisions = [{
      season_id: seasonTeam.season_id, award: "underdogTeam", state: "published",
      recipients: [seasonTeam.id], names: ["Catalyst"], explanation: "Finished first in Group A.",
      revision: 3, snapshot: {},
    }];
    mount();
    const card = screen.getByRole("heading", { name: "Underdog Team" }).closest("article")!;
    expect(card.style.getPropertyValue("--team-color")).toBe(team.primary_color);
    expect(card.querySelector("img")).toHaveAttribute("src", team.logo_url);
    expect(within(card).getByText("Winner")).toBeVisible();
    expect(within(card).getByText("Catalyst")).toBeVisible();
    expect(within(card).getByText("Finished first in Group A.")).toBeVisible();
  });

  it("keeps incomplete schedules provisional and keeps unpublished selections private", () => {
    data.snap.matches.pop();
    data.snap.seasons[0].award_winners = { mostImproved: "A0-0" };
    mount();
    expect(screen.getByText(/Provisional award races/)).toBeVisible();
    for (const award of ["Most Improved Player", "Underdog Team"]) {
      const card = screen.getByRole("heading", { name: award }).closest("article")!;
      expect(within(card).getByText("Pending Selection")).toBeVisible();
      expect(within(card).queryByRole("list")).toBeNull();
    }
  });
});
