import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  cleanup,
  render,
  screen,
  within,
  fireEvent,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClientProvider, QueryClient } from "@tanstack/react-query";
import AdminPlayoffs from "@/pages/admin/AdminPlayoffs";
import { postseasonFixture } from "./postseasonFixture";
import { inspectBracketInputs } from "@/lib/supabase/bracketPreflight";
const stubs = vi.hoisted(() => ({
  verify: vi.fn(),
  matches: vi.fn(),
  generate: vi.fn(),
  standings: vi.fn(),
}));
vi.mock("@/lib/supabase/bracketPreflight", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/supabase/bracketPreflight")>()),
  loadBracketPreflight: stubs.verify,
}));
vi.mock("@/components/admin/AdminLayout", () => ({
  default: ({ children }: { children: React.ReactNode }) => (
    <main>{children}</main>
  ),
}));
vi.mock("@/lib/supabase/schedule", () => ({
  fetchMatches: stubs.matches,
  fetchSeasonsForSchedule: async () => ({
    seasons: [{ id: "s1", status: "playoffs", season_number: 8, name: "S8" }],
    error: null,
  }),
}));
vi.mock("@/lib/supabase/playoffs", () => ({
  loadGroupStandings: stubs.standings,
  friendlyBracketError: (s: string) => s,
}));
let scenario: ReturnType<typeof postseasonFixture>;
vi.mock("@/lib/usePublicSnapshot", () => ({
  usePublicSnapshot: () => ({ snapshot: scenario.snap, indexes: scenario.ix }),
}));
vi.mock("@/lib/usePlayoffs", () => ({
  usePlayoffs: () => ({
    standings: scenario.standings,
    matches: [],
    isLoading: false,
    invalidate: vi.fn(),
  }),
  useGenerateBracket: () => ({ generate: stubs.generate, isPending: false }),
}));
const check = () =>
  inspectBracketInputs(
    {
      id: "s1",
      status: "playoffs",
      group_count: 2,
      publication_state: "published",
      published_at: "2026-11-01",
      regular_season_best_of: 7,
    },
    scenario.snap.seasonTeams,
    scenario.snap.matches.map((m) => ({ ...m, published_at: "2026-11-01" })),
  );
const mount = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MemoryRouter>
        <AdminPlayoffs />
      </MemoryRouter>
    </QueryClientProvider>,
  );
const name = "Generate Official Playoff Bracket";
beforeEach(() => {
  vi.resetAllMocks();
  scenario = postseasonFixture();
  stubs.matches.mockResolvedValue({ matches: [], error: null });
  stubs.standings.mockResolvedValue({
    standings: scenario.standings,
    error: null,
  });
});
afterEach(cleanup);
it("keeps generation disabled while the read is pending or failed", async () => {
  let reject: (e: Error) => void;
  stubs.verify.mockImplementation(
    () =>
      new Promise((_res, rej) => {
        reject = rej;
      }),
  );
  mount();
  expect(screen.getByRole("button", { name })).toBeDisabled();
  await waitFor(() => expect(stubs.verify).toHaveBeenCalled());
  reject!(Error("Read interrupted"));
  expect(await screen.findByText("Read interrupted")).toBeVisible();
  expect(screen.getByRole("button", { name })).toBeDisabled();
  expect(stubs.generate).not.toHaveBeenCalled();
});
it("revalidates after confirmation and prevents generating twice or from an out-of-date preview", async () => {
  const initial = check();
  stubs.verify
    .mockResolvedValueOnce(initial)
    .mockResolvedValue({
      ...initial,
      hasBracket: true,
      issues: ["An active bracket already exists."],
    });
  mount();
  const button = screen.getByRole("button", { name });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
  const dialog = await screen.findByRole("dialog");
  expect(stubs.generate).not.toHaveBeenCalled();
  const confirm = within(dialog).getByRole("button", { name: /generate/i });
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  expect(
    await screen.findAllByText("An active bracket already exists."),
  ).not.toHaveLength(0);
  expect(stubs.generate).not.toHaveBeenCalled();
});

it("opens replay import for the exact official series and leaves postponed series schedulable", async () => {
  stubs.verify.mockResolvedValue({ ...check(), hasBracket: true });
  const match = {
    id: "quarterfinal", phase: "playoff", status: "scheduled", match_code: "QF1",
    home_season_team_id: "h", away_season_team_id: "a", publication_state: "published",
    home_team: { team: { name: "Home" } }, away_team: { team: { name: "Away" } },
  };
  stubs.matches.mockResolvedValue({ matches: [match, { ...match, id: "paused", status: "postponed" }], error: null });
  mount();
  const tasks = within(await screen.findByRole("region", { name: "Playoff tasks" }));
  expect(await tasks.findByRole("link", { name: "Enter replays" }, { timeout: 4000 })).toHaveAttribute("href", "/admin/replay-import?matchId=quarterfinal&from=playoffs");
  expect(screen.getAllByRole("button", { name: "Schedule series" })).toHaveLength(2);
  expect(screen.queryByRole("button", { name })).toBeNull();
});
