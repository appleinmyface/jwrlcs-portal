import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RosterSwapDialog } from "@/components/admin/RosterSwapDialog";
import type {
  AdminSeason,
  RosterMembership,
  SeasonTeam,
} from "@/lib/supabase/rosters";
import { swapRosterRoles } from "@/lib/supabase/swapRosterRoles";

vi.mock("@/lib/supabase/swapRosterRoles", () => ({ swapRosterRoles: vi.fn() }));
const rpc = vi.mocked(swapRosterRoles);
const joined = "2026-01-01T00:00:00Z";
const season: AdminSeason = {
  id: "season",
  name: "Test season",
  season_number: 8,
  status: "active",
  starter_mmr_cap: 4950,
  max_starters: 3,
  roster_lock_at: "2099-01-01T00:00:00Z",
};
const team: SeasonTeam = {
  id: "entry",
  season_id: season.id,
  team_id: "team",
  group_code: "A",
  group_seed: 1,
  playoff_seed: null,
  roster_locked_at: null,
  publication_state: "published",
  published_at: joined,
  team: {
    id: "team",
    name: "Test team",
    slug: "test-team",
    abbreviation: "TT",
    logo_url: null,
    primary_color: null,
  },
};
function member(
  name: string,
  role: RosterMembership["membership_role"],
  mmr = 1650,
): RosterMembership {
  return {
    id: name,
    player_id: name,
    season_id: season.id,
    season_team_id: team.id,
    membership_role: role,
    membership_status: "active",
    is_captain: false,
    joined_at: joined,
    ended_at: null,
    updated_at: joined,
    official_rating_at_signing: 1400,
    contract_mmr: 1400,
    signing_baseline_mmr: null,
    contract_length_seasons: null,
    contract_expires_after_season_id: null,
    breakout_threshold_mmr: null,
    breakout_status: "not_evaluated",
    notes: null,
    publication_state: "published",
    published_at: joined,
    player: {
      id: name,
      display_name: name,
      slug: name,
      official_jwrl_rating: mmr,
    },
  };
}
const captain = { ...member("Captain", "starter"), is_captain: true };
const sub = member("Bench", "substitute");
const teammates = [
  captain,
  member("Second", "starter"),
  member("Third", "starter"),
  sub,
];
function show(members = teammates, currentSeason = season, currentTeam = team) {
  const onSaved = vi.fn();
  render(
    <RosterSwapDialog
      season={currentSeason}
      team={currentTeam}
      members={members}
      onClose={vi.fn()}
      onSaved={onSaved}
    />,
  );
  return onSaved;
}
function selectPlayers(starter = "Captain") {
  fireEvent.change(screen.getByLabelText("Starter moving to substitute"), {
    target: { value: starter },
  });
  fireEvent.change(screen.getByLabelText("Substitute moving to starter"), {
    target: { value: "Bench" },
  });
  return screen.getByRole("button", { name: "Confirm swap" });
}
beforeEach(() => rpc.mockReset());

describe("Admin roster swap", () => {
  it("requires explicit captain transfer, accepts the exact cap, and submits once", async () => {
    const onSaved = show();
    const save = selectPlayers();
    expect(save).toBeDisabled();
    expect(screen.getByText("4,950 / 4,950")).toBeVisible();
    fireEvent.click(
      screen.getByRole("checkbox", { name: /transfer captain/i }),
    );
    rpc.mockResolvedValue({ effectiveAt: joined, alreadyApplied: false });
    fireEvent.click(save);
    fireEvent.click(save);
    await waitFor(() =>
      expect(onSaved).toHaveBeenCalledWith(
        expect.stringContaining("Bench moved to starter"),
      ),
    );
    expect(rpc).toHaveBeenCalledExactlyOnceWith(team, captain, sub, true);
  });
  it("counts proposed starters at their official rating in the cap preview", () => {
    const proposed = {
      ...member("Reserved", "starter", 1750),
      membership_status: "proposed" as const,
    };
    show([captain, teammates[1], proposed, sub]);
    const save = selectPlayers("Second");
    expect(screen.queryByRole("option", { name: "Reserved" })).toBeNull();
    expect(screen.getByText("5,050 / 4,950")).toBeVisible();
    expect(save).toBeDisabled();
    expect(rpc).not.toHaveBeenCalled();
  });
  it.each(["active", "playoffs"] as const)("allows current teammates to swap after both locks during %s", (status) => {
    show(teammates, { ...season, status, roster_lock_at: joined }, { ...team, roster_locked_at: joined });
    expect(selectPlayers("Second")).toBeEnabled();
  });
  it("preserves closed season rosters", () => {
    show(teammates, { ...season, status: "completed" });
    expect(screen.queryByRole("combobox")).toBeNull();
  });
  it("retains the selection on a failed response and reports a replayed receipt", async () => {
    const onSaved = show();
    const save = selectPlayers("Second");
    rpc
      .mockRejectedValueOnce(new Error("Connection interrupted"))
      .mockResolvedValueOnce({ effectiveAt: joined, alreadyApplied: true });
    fireEvent.click(save);
    expect(await screen.findByText("Connection interrupted")).toBeVisible();
    expect(onSaved).not.toHaveBeenCalled();
    fireEvent.click(save);
    await waitFor(() =>
      expect(onSaved).toHaveBeenCalledWith(
        expect.stringContaining("already recorded"),
      ),
    );
    expect(rpc).toHaveBeenLastCalledWith(team, teammates[1], sub, false);
  });
});
