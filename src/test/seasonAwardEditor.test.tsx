import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { postseasonFixture } from "./postseasonFixture";
import { SeasonAwardEditor } from "@/components/admin/SeasonAwardEditor";

const { update, from } = vi.hoisted(() => ({ update: vi.fn(), from: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({ getSupabaseClient: () => ({ from }) }));
afterEach(cleanup);

function mount(winners: Record<string, string> = {}) {
  const { snap, ix } = postseasonFixture();
  snap.seasons[0].award_winners = winners;
  render(<SeasonAwardEditor focusOnMount={false} snapshot={snap} indexes={ix} bracket={null} refresh={vi.fn()} />);
}

it("persists the selected season team without overwriting another award or season rule", async () => {
  const read = { single: async () => ({ data: { updated_at: "revision", rules: { format: "groups", award_winners: { mostImproved: "A0-0" } } } }) };
  const write = { eq: vi.fn().mockReturnThis(), select: () => ({ maybeSingle: async () => ({ data: { id: "s1" } }) }) };
  update.mockReturnValue(write);
  from.mockReturnValue({ select: () => ({ eq: () => read }), update });
  mount();
  fireEvent.change(screen.getByLabelText("Award"), { target: { value: "underdogTeam" } });
  fireEvent.change(screen.getByLabelText("Recipient"), { target: { value: "A1" } });
  fireEvent.click(screen.getByRole("button", { name: "Save final winner" }));
  await screen.findByText("Selection saved.");
  expect(update).toHaveBeenCalledWith({ rules: { format: "groups", award_winners: { mostImproved: "A0-0", underdogTeam: "A1" } } });
  expect(write.eq).toHaveBeenCalledWith("updated_at", "revision");
});

it("locks saved winners after group play and keeps Finals MVP pending", () => {
  mount({ mostImproved: "A0-0" });
  expect(screen.getByRole("button", { name: "Final" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Award"), { target: { value: "finalsMvp" } });
  expect(screen.getByLabelText("Recipient")).toBeDisabled();
  expect(screen.getByText("Pending championship result")).toBeInTheDocument();
});
