import { expect, it, vi } from "vitest";
import { render, screen, within, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { TeamAwardsSection } from "@/components/public/TeamAwardsSection";
import { AdditionalRanking } from "@/components/public/AdditionalAwardBoard";
import { computeTeamAwardRaces } from "@/lib/league/teamAwardRace";
import { buildIndexes } from "@/lib/supabase/publicSnapshotTypes";
import { buildLeague } from "./teamRatingFixtures";
import { rankAward } from "@/lib/league/additionalScoring";
const { read } = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock("@/lib/useTeamAwardPublications", () => ({
  useTeamAwardPublications: read,
}));
it("reads a published winner and all scoring breakdowns from the frozen season snapshot", () => {
  const s = buildLeague({ teamCount: 5, gamesPerMatchup: 3 });
  s.seasons[0].season_number = 8;
  for (const m of s.matches) {
    m.home_series_wins = 3;
    m.away_series_wins = 0;
  }
  for (const r of s.stats) {
    r.demolitions_inflicted = 1;
    r.demolitions_inflicted_source = "parser_verified";
  }
  const ix = buildIndexes(s),
    record = computeTeamAwardRaces(s, ix).get("offensiveTeamOfSeason")!;
  expect(record.ranking.length).toBe(5);
  record.ranking[0].name = "Recorded recipient";
  read.mockReturnValue({ rows: [record], error: null });
  s.stats = [];
  render(
    <MemoryRouter>
      <TeamAwardsSection snapshot={s} indexes={buildIndexes(s)} final />
    </MemoryRouter>,
  );
  const card = within(
    screen.getByRole("region", { name: "Most Offensive Team" }),
  );
  expect(card.getByText(/Finalized Winner · Recorded recipient/)).toBeVisible();
  fireEvent.click(card.getByRole("button", { name: /Scoring/ }));
  expect(
    card.getAllByText("Magnitude", { selector: "th" })[0],
  ).toBeInTheDocument();
});
it("renumbers eligible award contenders and retains statistical exclusions in the disclosure", () => {
  const s = buildLeague({ teamCount: 5 });
  const ix = buildIndexes(s);
  const rows = rankAward(
    s.players
      .slice(0, 6)
      .map((p, i) => ({
        id: p.id,
        team: "T1",
        games: 16,
        series: 4,
        values: { performance: 90 - i },
        restriction: i === 0 ? "Team eliminated from playoffs" : null,
      })),
    [["performance", 100, "direct"]],
  );
  render(
    <AdditionalRanking
      indexes={ix}
      race={{ rows, pending: null, methodology: "Test rules" }}
    />,
  );
  const visible = within(screen.getByRole("list"));
  expect(visible.queryByText(s.players[0].display_name)).toBeNull();
  expect(visible.getAllByRole("listitem")).toHaveLength(5);
  expect(visible.getAllByRole("listitem")[0]).toHaveTextContent(
    s.players[1].display_name,
  );
  expect(screen.getByText(/Team eliminated from playoffs/)).toBeInTheDocument();
});
