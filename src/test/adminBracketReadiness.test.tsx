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
