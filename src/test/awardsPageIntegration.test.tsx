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
let data: ReturnType<typeof postseasonFixture>, standingsError: string | null;
vi.mock("@/lib/usePublicSnapshot", () => ({
  usePublicSnapshot: () => ({ snapshot: data.snap, indexes: data.ix }),
}));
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
  data = postseasonFixture();
  standingsError = null;
});
afterEach(cleanup);
describe("Season 8 Awards route", () => {
  it("shows the eligible MVP recipient separately from the statistical leader, with actual component details and unrestricted All-Stars", () => {
    mount();
    const mvp = within(
      screen.getByRole("region", { name: "Regular Season MVP" }),
    );
    const rank = mvp.getByRole("list", { name: /statistical ranking/ });
    expect(within(rank).getAllByRole("listitem")[0]).toHaveTextContent("A5-0");
    expect(within(rank).getAllByRole("listitem")[0]).toHaveTextContent(
      "Eliminated",
    );
    expect(
      mvp.getByText("Projected recipient:").parentElement,
    ).toHaveTextContent("A0-0");
    fireEvent.click(
      mvp.getByRole("button", { name: "Score breakdown for A5-0" }),
    );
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
    expect(screen.getByText("Team Award Races")).toBeInTheDocument();
  });
  it("preserves statistics and All-Stars through a standings outage without inventing a winner", () => {
    standingsError = "Unavailable";
    mount();
    expect(screen.getByText(/Playoff standings unavailable/)).toBeVisible();
    const mvp = within(
      screen.getByRole("region", { name: "Regular Season MVP" }),
    );
    expect(mvp.queryByText("Projected recipient:")).toBeNull();
    expect(mvp.getByRole("list")).toHaveTextContent("A5-0");
    expect(
      within(screen.getByRole("region", { name: "All-Star honors" })).getByRole(
        "heading",
        { name: "Second Team All-JWRLCS" },
      ),
    ).toBeInTheDocument();
  });
  it("does not recompute historical individual honors on a closed season", () => {
    data.snap.seasons[0].status = "completed";
    mount();
    expect(screen.getByText("Award projections closed")).toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "Regular Season MVP" }),
    ).toBeNull();
  });
});
