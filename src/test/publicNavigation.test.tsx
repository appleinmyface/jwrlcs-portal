import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Link, MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { PublicBackLink, PublicNavigation, SectionLink } from "@/components/PublicNavigation";
import { usePageFilters } from "@/hooks/usePageFilters";

function Fixture({ start }: { start: string }) {
  return (
    <MemoryRouter initialEntries={[start]}>
      <PublicNavigation>
        <Routes>
          <Route path="/" element={<Link to="/stats?mode=totals#assists">Assists leaders</Link>} />
          <Route path="/stats" element={<StatsList />} />
          <Route path="/players/:slug" element={<><PublicBackLink fallback="/players" /><Link to="/teams/wheaties">Wheaties</Link></>} />
          <Route path="/teams/:slug" element={<PublicBackLink fallback="/teams" />} />
          <Route path="/players" element={<h1>Player directory</h1>} />
        </Routes>
      </PublicNavigation>
    </MemoryRouter>
  );
}

function StatsList() {
  const { update } = usePageFilters();
  const navigate = useNavigate();
  const location = useLocation();
  return <>
    <output>{location.search + location.hash}</output>
    <button onClick={() => update({ mode: "totals", week: "3", page: 2 })}>Filter</button>
    <SectionLink id="assists">Jump to assists</SectionLink>
    <h2 id="assists">Assists</h2>
    <Link to="/players/rich">Rich</Link>
    <button onClick={() => navigate(1)}>Forward</button>
  </>;
}

const scroll = vi.fn();
beforeEach(() => {
  window.history.replaceState(null, "");
  sessionStorage.clear();
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: scroll });
  scroll.mockClear();
});
afterEach(() => { cleanup(); });
const link = (name: string) => screen.getByRole("link", { name });

it("keeps the filtered leaderboard through nested profiles, back and forward", () => {
  render(<Fixture start="/stats" />);
  fireEvent.click(screen.getByText("Filter"));
  fireEvent.click(link("Rich"));
  fireEvent.click(link("Wheaties"));
  fireEvent.click(link("Back to player profile"));
  expect(link("Back to Stats")).toHaveAttribute("href", "/stats?mode=totals&week=3&page=2");
  fireEvent.click(link("Back to Stats"));
  expect(screen.getByRole("status")).toHaveTextContent("?mode=totals&week=3&page=2");
  fireEvent.click(screen.getByText("Forward"));
  expect(link("Back to Stats")).toBeInTheDocument();
});

it("jumps to a metric on arrival and keeps filters for in-page section links", () => {
  render(<Fixture start="/" />);
  fireEvent.click(link("Assists leaders"));
  expect(scroll).toHaveBeenCalled();
  expect(link("Jump to assists")).toHaveAttribute("href", "/stats?mode=totals#assists");
});

it("uses the directory for a direct player URL", () => {
  render(<Fixture start="/players/rich" />);
  fireEvent.click(link("Back to Players"));
  expect(screen.getByRole("heading", { name: "Player directory" })).toBeInTheDocument();
});
