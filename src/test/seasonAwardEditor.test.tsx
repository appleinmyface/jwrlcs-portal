import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { postseasonFixture } from "./postseasonFixture";
import { SeasonAwardEditor } from "@/components/admin/SeasonAwardEditor";
import { evaluateSeasonAwards } from "@/lib/league/seasonAwards";
import { evaluateAdditional } from "@/lib/league/additionalAwards";
const { insert, read } = vi.hoisted(() => ({ insert: vi.fn(), read: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({
  getSupabaseClient: () => ({ from: () => ({ insert }) }),
}));
vi.mock("@/lib/useAdditionalAwards", () => ({ useAdditionalAwards: read }));
afterEach(cleanup);
it("saves a private manual choice only with an eligible team and explanation", async () => {
  const { snap, ix, standings } = postseasonFixture();
  const report = evaluateAdditional(
    snap,
    ix,
    evaluateSeasonAwards(snap, ix, standings),
    standings,
    null,
    [],
  );
  read.mockReturnValue({ report, decisions: [], refresh: vi.fn() });
  insert.mockReturnValue({
    select: () => ({ single: async () => ({ error: null }) }),
  });
  render(
    <SeasonAwardEditor focusOnMount={false} snapshot={snap} indexes={ix} />,
  );
  expect(screen.getByRole("button", { name: "Publish winner" })).toBeDisabled();
  const select = screen.getByLabelText("Eligible team");
  expect(select.querySelector('option[value="A5"]')).toBeNull();
  fireEvent.change(select, { target: { value: "A1" } });
  expect(screen.getByRole("button", { name: "Save draft" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Selection explanation"), {
    target: { value: "Exceeded preseason expectations." },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
  expect(insert).toHaveBeenCalledWith(
    expect.objectContaining({
      award: "underdogTeam",
      recipients: ["A1"],
      state: "draft",
    }),
  );
});

it("saves a manually chosen Most Improved player with a written explanation", () => {
  const { snap, ix, standings } = postseasonFixture();
  const report = evaluateAdditional(snap, ix, evaluateSeasonAwards(snap, ix, standings), standings, null, []);
  read.mockReturnValue({ report: { ...report, improvedPlayers: [snap.players[1]] }, decisions: [], refresh: vi.fn() });
  insert.mockReturnValue({ select: () => ({ single: async () => ({ error: null }) }) });
  render(<SeasonAwardEditor focusOnMount={false} snapshot={snap} indexes={ix} />);
  fireEvent.change(screen.getByLabelText("Award"), { target: { value: "mostImproved" } });
  fireEvent.change(screen.getByLabelText("Eligible player"), { target: { value: snap.players[1].id } });
  expect(screen.getByRole("button", { name: "Save draft" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Selection explanation"), { target: { value: "Developed as a defender against stronger opponents." } });
  fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
  expect(insert).toHaveBeenCalledWith(expect.objectContaining({
    award: "mostImproved", recipients: [snap.players[1].id], state: "draft",
    snapshot: { selection: "manual", version: "additional-v1" },
  }));
});
