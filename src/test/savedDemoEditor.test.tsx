/**
 * SavedDemoEditor component integration test.
 *
 * Mounts the rendered DemoOverrideControl, edits a DEM field through it, and
 * asserts the correction reaches correct_game_demolitions with the required
 * concurrency fields (expected_value / expected_source), the value present for
 * set, and the identical request_id/body preserved on retry. Stale errors
 * reload values and require renewed review.
 *
 * No real league data is written — the Supabase client is mocked.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { SavedDemoEditor } from "@/components/admin/SavedDemoEditor";
import type { PlayerGameStat } from "@/lib/supabase/statistics";

const rpcMock = vi.fn();
vi.mock("@/lib/supabase/config", () => ({
  isSupabaseConfigured: true,
  supabaseUrl: "https://test.supabase.co",
  supabasePublishableKey: "test-key",
}));
vi.mock("@/lib/supabase/client", () => ({
  getSupabaseClient: () => ({ rpc: rpcMock }),
}));

function mkStat(over: Partial<PlayerGameStat> = {}): PlayerGameStat {
  return {
    id: "stat-1",
    game_id: "game-1",
    player_id: "p-1",
    season_team_id: "st-home",
    score: 100,
    goals: 1,
    assists: 0,
    saves: 0,
    shots: 2,
    is_mvp: true,
    source: "replay",
    demolitions_inflicted: 2,
    demolitions_taken: 0,
    demolitions_inflicted_source: "parser_verified",
    demolitions_taken_source: "parser_verified",
    player: { display_name: "Test Player" },
    ...over,
  };
}

/** Click the "Set" action pill for the DEM field (first control group). */
function clickSet() {
  // Two control groups render (DEM + TAKEN); the DEM "Set" pill is first.
  const setButtons = screen.getAllByRole("button", { name: /^set$/i });
  fireEvent.click(setButtons[0]);
}

describe("SavedDemoEditor — rendered control reaches correction RPC", () => {
  beforeEach(() => {
    rpcMock.mockReset();
  });

  it("supports stored rows gaining or losing demolition data during a refresh", () => {
    const view = (stats: PlayerGameStat[]) =>
      <SavedDemoEditor gameId="game-1" stats={stats} onCorrected={() => {}} />;
    const { rerender } = render(view([]));
    expect(screen.getByText(/demolition editing is unavailable/i)).toBeVisible();
    rerender(view([mkStat()]));
    expect(screen.getByText(/stored DEM 2/)).toBeVisible();
    rerender(view([]));
    expect(screen.getByText(/demolition editing is unavailable/i)).toBeVisible();
  });

  it("edits DEM through the rendered control and submits the correction with expected_value/source", async () => {
    rpcMock.mockResolvedValue({ data: { rows_updated: 1 }, error: null });
    const onCorrected = vi.fn();
    render(
      <SavedDemoEditor
        gameId="game-1"
        stats={[mkStat()]}
        onCorrected={onCorrected}
      />,
    );

    // The stored value label is shown.
    expect(screen.getByText(/stored DEM 2/)).toBeTruthy();

    // Click the "Set" action pill to activate the set action.
    clickSet();

    // Enter a value for the set action (the value input appears only for set).
    const valueInput = screen.getByLabelText(/DEM value/i);
    fireEvent.change(valueInput, { target: { value: "5" } });

    // Enter a reason (required for every field action).
    const reasonInput = screen.getByLabelText(/DEM override reason/i);
    fireEvent.change(reasonInput, {
      target: { value: "Scoreboard correction" },
    });

    // Submit.
    const submitBtn = screen.getByRole("button", { name: /submit/i });
    await waitFor(() => expect(submitBtn).not.toBeDisabled());
    fireEvent.click(submitBtn);

    await waitFor(() => expect(rpcMock).toHaveBeenCalledTimes(1));

    const call = rpcMock.mock.calls[0];
    expect(call[0]).toBe("correct_game_demolitions");
    const sentPayload = call[1].payload;
    expect(sentPayload.game_id).toBe("game-1");
    expect(sentPayload.corrections).toHaveLength(1);
    const c = sentPayload.corrections[0];
    expect(c.player_id).toBe("p-1");
    expect(c.field).toBe("demolitions_inflicted");
    expect(c.action).toBe("set");
    expect(c.value).toBe(5);
    // Concurrency fields from the latest loaded row (explicit, not omitted).
    expect(c.expected_value).toBe(2);
    expect(c.expected_source).toBe("parser_verified");
    // A request_id is present (idempotent retries).
    expect(typeof sentPayload.request_id).toBe("string");
    expect(sentPayload.request_id.length).toBeGreaterThan(0);

    // On success the editor reloads (onCorrected) and clears local state.
    await waitFor(() => expect(onCorrected).toHaveBeenCalled());
  });

  it("preserves the identical request_id/body on retry after an uncertain failure", async () => {
    rpcMock
      .mockResolvedValueOnce({
        data: null,
        error: { message: "network error", code: "P0001" },
      })
      .mockResolvedValueOnce({ data: { rows_updated: 1 }, error: null });

    const onCorrected = vi.fn();
    render(
      <SavedDemoEditor
        gameId="game-1"
        stats={[mkStat()]}
        onCorrected={onCorrected}
      />,
    );

    clickSet();
    fireEvent.change(screen.getByLabelText(/DEM value/i), {
      target: { value: "5" },
    });
    fireEvent.change(screen.getByLabelText(/DEM override reason/i), {
      target: { value: "Correction" },
    });

    const submitBtn = screen.getByRole("button", { name: /submit/i });
    await waitFor(() => expect(submitBtn).not.toBeDisabled());
    fireEvent.click(submitBtn);

    await waitFor(() => expect(rpcMock).toHaveBeenCalledTimes(1));
    const firstId = rpcMock.mock.calls[0][1].payload.request_id;
    const firstBody = rpcMock.mock.calls[0][1].payload;

    // Error surfaced; proposed edits retained (button re-enables after submit).
    await waitFor(() => expect(submitBtn).not.toBeDisabled());
    fireEvent.click(submitBtn);

    await waitFor(() => expect(rpcMock).toHaveBeenCalledTimes(2));
    const secondId = rpcMock.mock.calls[1][1].payload.request_id;
    const secondBody = rpcMock.mock.calls[1][1].payload;

    // Identical request_id and body on retry (never rebuilt).
    expect(secondId).toBe(firstId);
    expect(secondBody).toEqual(firstBody);
  });

  it("on a stale error reloads current values and requires renewed review", async () => {
    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { message: "stale expected value", code: "40001" },
    });
    const onCorrected = vi.fn();
    render(
      <SavedDemoEditor
        gameId="game-1"
        stats={[mkStat()]}
        onCorrected={onCorrected}
      />,
    );

    clickSet();
    fireEvent.change(screen.getByLabelText(/DEM value/i), {
      target: { value: "5" },
    });
    fireEvent.change(screen.getByLabelText(/DEM override reason/i), {
      target: { value: "Correction" },
    });

    const submitBtn = screen.getByRole("button", { name: /submit/i });
    await waitFor(() => expect(submitBtn).not.toBeDisabled());
    fireEvent.click(submitBtn);

    // Stale error → onCorrected (reload) called so current values are reloaded;
    // the stale message is shown to require renewed review.
    await waitFor(() => expect(onCorrected).toHaveBeenCalled());
    expect(
      screen.getAllByText(/stored demolition values changed/i).length,
    ).toBeGreaterThan(0);
  });
});
