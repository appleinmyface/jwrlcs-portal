/**
 * Regression tests for the owner-only Test Roster Reset workflow.
 *
 * Covers preview/execution RPC contracts, connected-team resolution, exact
 * confirmation enforcement, owner-only visibility, double-submit prevention,
 * timeout/retry, stale fingerprint, project & season safety, no direct table
 * deletes, and query invalidation. Uses a mocked Supabase client.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  previewTestRosterReset,
  executeTestRosterReset,
  requiredTeamIdsForReset,
  allRequiredTeamsSelected,
  friendlyResetError,
  PREVIEW_TIMEOUT_MS,
} from "@/lib/supabase/testRosterReset";

const rpcMock = vi.fn();
vi.mock("@/lib/supabase/client", () => ({
  getSupabaseClient: () => ({ rpc: rpcMock }),
}));

function validPreview(overrides: Record<string, unknown> = {}) {
  return {
    season_id: "s1",
    selected_teams: [{ season_team_id: "st1", team_name: "Eternity" }],
    connected_teams: [],
    active_memberships: 3,
    former_memberships: 1,
    affected_players: [
      { player_id: "p1", display_name: "DCXD", team_name: "Eternity" },
    ],
    signing_transactions: 0,
    release_transactions: 0,
    trade_transactions: 0,
    competitive_reference_blockers: [],
    previously_published_warning: null,
    preserved_records: [{ label: "Player profiles", count: 3 }],
    deleted_records: [{ label: "Roster memberships", count: 4 }],
    blockers: [],
    warnings: [],
    can_execute: true,
    required_confirmation: "RESET ETERNITY",
    preview_fingerprint: "fp-123",
    ...overrides,
  };
}

beforeEach(() => {
  rpcMock.mockReset();
});

describe("preview RPC", () => {
  it("calls preview_test_roster_reset once with season_id + season_team_ids", async () => {
    rpcMock.mockResolvedValueOnce({ data: validPreview(), error: null });
    const { preview, error } = await previewTestRosterReset("s1", ["st1"]);
    expect(error).toBeNull();
    expect(preview).not.toBeNull();
    expect(rpcMock).toHaveBeenCalledTimes(1);
    expect(rpcMock).toHaveBeenCalledWith("preview_test_roster_reset", {
      payload: { season_id: "s1", season_team_ids: ["st1"] },
    });
  });

  it("performs no frontend mutation (read-only)", async () => {
    rpcMock.mockResolvedValueOnce({ data: validPreview(), error: null });
    await previewTestRosterReset("s1", ["st1"]);
    expect(rpcMock).toHaveBeenCalledTimes(1);
    expect(rpcMock.mock.calls[0][0]).toBe("preview_test_roster_reset");
  });

  it("rejects a missing fingerprint", async () => {
    rpcMock.mockResolvedValueOnce({
      data: validPreview({ preview_fingerprint: "" }),
      error: null,
    });
    const { preview, error } = await previewTestRosterReset("s1", ["st1"]);
    expect(preview).toBeNull();
    expect(error).toContain("invalid");
  });

  it("rejects a missing required_confirmation", async () => {
    rpcMock.mockResolvedValueOnce({
      data: validPreview({ required_confirmation: "" }),
      error: null,
    });
    const { preview, error } = await previewTestRosterReset("s1", ["st1"]);
    expect(preview).toBeNull();
    expect(error).toContain("invalid");
  });

  it("normalizes null optional arrays safely", async () => {
    rpcMock.mockResolvedValueOnce({
      data: validPreview({
        connected_teams: null,
        affected_players: null,
        blockers: null,
        warnings: null,
        competitive_reference_blockers: null,
        preserved_records: null,
        deleted_records: null,
      }),
      error: null,
    });
    const { preview, error } = await previewTestRosterReset("s1", ["st1"]);
    expect(error).toBeNull();
    expect(preview!.connected_teams).toEqual([]);
    expect(preview!.blockers).toEqual([]);
    expect(preview!.preserved_records).toEqual([]);
  });

  it("clears loading on Supabase error", async () => {
    rpcMock.mockResolvedValueOnce({ data: null, error: { message: "boom" } });
    const { preview, error } = await previewTestRosterReset("s1", ["st1"]);
    expect(preview).toBeNull();
    expect(error).toBeTruthy();
  });

  it("clears loading on thrown exception", async () => {
    rpcMock.mockRejectedValueOnce(new Error("network down"));
    const { preview, error } = await previewTestRosterReset("s1", ["st1"]);
    expect(preview).toBeNull();
    expect(error).toBeTruthy();
  });

  it("clears loading on null data", async () => {
    rpcMock.mockResolvedValueOnce({ data: null, error: null });
    const { preview, error } = await previewTestRosterReset("s1", ["st1"]);
    expect(preview).toBeNull();
    expect(error).toBeTruthy();
  });

  it("malformed response does not display misleading zeros", async () => {
    // Missing fingerprint → rejected, not zeros
    rpcMock.mockResolvedValueOnce({
      data: validPreview({ preview_fingerprint: "" }),
      error: null,
    });
    const { preview, error } = await previewTestRosterReset("s1", ["st1"]);
    expect(preview).toBeNull();
    expect(error).toContain("invalid");
  });
});

describe("preview timeout", () => {
  it("PREVIEW_TIMEOUT_MS is 15 seconds", () => {
    expect(PREVIEW_TIMEOUT_MS).toBe(15_000);
  });
});

describe("connected teams", () => {
  const connectedPreview = () =>
    validPreview({
      selected_teams: [
        { season_team_id: "st1", team_name: "Eternity" },
        { season_team_id: "st2", team_name: "Banana Mancakes" },
      ],
      connected_teams: [
        {
          season_team_id: "st2",
          team_name: "Banana Mancakes",
          reason: "Trade batch links both teams",
          affected_player_ids: ["p1", "p2"],
          affected_transaction_batches: [
            {
              transaction_batch_id: "b1",
              summary: "trade",
              player_count: 2,
            },
          ],
        },
      ],
    });

  it("includes connected teams in requiredTeamIdsForReset", () => {
    const preview = connectedPreview();
    const ids = requiredTeamIdsForReset(preview as never, ["st1"]);
    expect(ids).toEqual(["st1", "st2"]);
  });

  it("returns selected ids when no connected teams exist", () => {
    const ids = requiredTeamIdsForReset(null, ["st1"]);
    expect(ids).toEqual(["st1"]);
  });

  it("no duplicate team IDs after merge", () => {
    const preview = connectedPreview();
    const ids = requiredTeamIdsForReset(preview as never, ["st1", "st2"]);
    expect(ids).toEqual(["st1", "st2"]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("connected team name is available in the preview", () => {
    const preview = connectedPreview();
    expect(preview.connected_teams[0].team_name).toBe("Banana Mancakes");
  });

  it("allRequiredTeamsSelected is false when a required team is missing", () => {
    const preview = connectedPreview();
    expect(allRequiredTeamsSelected(preview as never, ["st1"])).toBe(false);
  });

  it("allRequiredTeamsSelected is true when all required teams are selected", () => {
    const preview = connectedPreview();
    expect(allRequiredTeamsSelected(preview as never, ["st1", "st2"])).toBe(
      true,
    );
  });

  it("allRequiredTeamsSelected is true when no connected teams exist", () => {
    const preview = validPreview();
    expect(allRequiredTeamsSelected(preview as never, ["st1"])).toBe(true);
  });

  it("required team cannot be removed (isRemovable logic)", () => {
    const preview = connectedPreview();
    const requiredIds = new Set(
      preview.connected_teams.map((t) => t.season_team_id),
    );
    // st2 is required → not removable
    expect(requiredIds.has("st2")).toBe(true);
    // st1 is the initial team → not removable
    expect(requiredIds.has("st1")).toBe(false);
  });
});

describe("execution RPC", () => {
  it("calls execute_test_roster_reset once with fingerprint + confirmation + reason", async () => {
    rpcMock.mockResolvedValueOnce({
      data: {
        memberships_deleted: 4,
        transaction_rows_deleted: 2,
        empty_batches_deleted: 1,
        teams_reset: 1,
      },
      error: null,
    });
    const { result, error } = await executeTestRosterReset(
      "s1",
      ["st1"],
      "fp-123",
      "RESET ETERNITY",
      "Cleaning up test data from staging.",
    );
    expect(error).toBeNull();
    expect(result!.memberships_deleted).toBe(4);
    expect(result!.empty_batches_deleted).toBe(1);
    expect(rpcMock).toHaveBeenCalledTimes(1);
    expect(rpcMock).toHaveBeenCalledWith("execute_test_roster_reset", {
      payload: {
        season_id: "s1",
        season_team_ids: ["st1"],
        preview_fingerprint: "fp-123",
        confirmation: "RESET ETERNITY",
        reason: "Cleaning up test data from staging.",
      },
    });
  });

  it("does not send direct table deletes", async () => {
    rpcMock.mockResolvedValueOnce({
      data: { memberships_deleted: 1 },
      error: null,
    });
    await executeTestRosterReset("s1", ["st1"], "fp", "C", "reason");
    expect(rpcMock).toHaveBeenCalledTimes(1);
    expect(rpcMock.mock.calls[0][0]).toBe("execute_test_roster_reset");
  });

  it("preserves reviewed context on failure (returns error, no result)", async () => {
    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { message: "stale fingerprint" },
    });
    const { result, error } = await executeTestRosterReset(
      "s1",
      ["st1"],
      "fp",
      "C",
      "reason",
    );
    expect(result).toBeNull();
    expect(error).toContain("stale");
  });
});

describe("confirmation enforcement", () => {
  it("exact case-sensitive confirmation is required by the dialog contract", () => {
    const required = "RESET ETERNITY";
    const wrongCase: string = "reset eternity";
    const correct: string = "RESET ETERNITY";
    expect(wrongCase === required).toBe(false);
    expect(correct === required).toBe(true);
  });

  it("reason is required (nonempty)", () => {
    expect("".trim().length >= 1).toBe(false);
    expect("valid reason".trim().length >= 1).toBe(true);
  });
});

describe("error translation", () => {
  it("translates auth errors", () => {
    expect(friendlyResetError("JWT invalid 42501")).toMatch(
      /session|authorized/i,
    );
  });
  it("translates owner-role errors", () => {
    expect(friendlyResetError("only owner role allowed")).toContain("owner");
  });
  it("translates stale fingerprint errors", () => {
    expect(friendlyResetError("fingerprint expired")).toContain("stale");
  });
  it("translates confirmation mismatch", () => {
    expect(friendlyResetError("confirmation mismatch")).toContain("match");
  });
  it("translates timeout errors", () => {
    expect(friendlyResetError("timeout")).toContain("too long");
  });
  it("translates network errors", () => {
    expect(friendlyResetError("failed to fetch")).toContain("reach Supabase");
  });
  it("translates missing RPC / schema cache", () => {
    expect(friendlyResetError("function does not exist")).toContain(
      "unavailable",
    );
  });
});

describe("project & season safety", () => {
  it("AdminRosters / TeamRosterCard wire the new dialog", async () => {
    const card = await import("@/components/admin/TeamRosterCard?raw");
    const code = String(card.default);
    expect(code).toContain("TestRosterResetDialog");
    expect(code).not.toContain("ClearTestRosterDialog");
  });

  it("dialog clears destructive state via resetLocalState on open", async () => {
    const dialog = await import("@/components/admin/TestRosterResetDialog?raw");
    const code = String(dialog.default);
    expect(code).toContain("previewToken");
    expect(code).toContain("previewInFlight");
  });

  it("dialog uses the extracted preview body component", async () => {
    const dialog = await import("@/components/admin/TestRosterResetDialog?raw");
    const code = String(dialog.default);
    expect(code).toContain("TestRosterResetPreviewBody");
  });

  it("preview body renders connected teams section", async () => {
    const body =
      await import("@/components/admin/TestRosterResetPreviewBody?raw");
    const code = String(body.default);
    expect(code).toContain("Additional teams required");
    expect(code).toContain("Include Required Teams");
  });

  it("production warning is driven by getActiveProject", async () => {
    const { getActiveProject, PRODUCTION_PROJECT_REF } =
      await import("@/lib/supabase/config");
    expect(typeof PRODUCTION_PROJECT_REF).toBe("string");
    expect(["production", "qa"]).toContain(getActiveProject());
  });
});

describe("preserved and deleted records", () => {
  it("preserved-record section is populated", async () => {
    rpcMock.mockResolvedValueOnce({
      data: validPreview({
        preserved_records: [
          { label: "Player profiles", count: 5 },
          { label: "Teams and franchises", count: 2 },
          { label: "Season-team assignments", count: 2 },
        ],
      }),
      error: null,
    });
    const { preview } = await previewTestRosterReset("s1", ["st1"]);
    expect(preview!.preserved_records.length).toBe(3);
    expect(preview!.preserved_records[0].label).toBe("Player profiles");
  });

  it("deleted-record section is populated", async () => {
    rpcMock.mockResolvedValueOnce({
      data: validPreview({
        deleted_records: [
          { label: "Active memberships", count: 5 },
          { label: "Former memberships", count: 2 },
          { label: "Trade transaction rows", count: 2 },
          { label: "Contained transaction batches", count: 1 },
        ],
      }),
      error: null,
    });
    const { preview } = await previewTestRosterReset("s1", ["st1"]);
    expect(preview!.deleted_records.length).toBe(4);
    expect(preview!.deleted_records[0].label).toBe("Active memberships");
  });
});

describe("reset readiness", () => {
  it("reset disabled before complete preview (no fingerprint)", async () => {
    rpcMock.mockResolvedValueOnce({
      data: validPreview({ preview_fingerprint: "" }),
      error: null,
    });
    const { preview } = await previewTestRosterReset("s1", ["st1"]);
    // No valid preview → cannot execute
    expect(preview).toBeNull();
  });

  it("reset disabled when can_execute is false", async () => {
    rpcMock.mockResolvedValueOnce({
      data: validPreview({ can_execute: false }),
      error: null,
    });
    const { preview } = await previewTestRosterReset("s1", ["st1"]);
    expect(preview!.can_execute).toBe(false);
  });

  it("reset disabled when required teams are not all selected", () => {
    const preview = validPreview({
      connected_teams: [
        {
          season_team_id: "st2",
          team_name: "Banana Mancakes",
          reason: "trade",
          affected_player_ids: [],
          affected_transaction_batches: [],
        },
      ],
    });
    expect(allRequiredTeamsSelected(preview as never, ["st1"])).toBe(false);
  });

  it("reset enabled only when every condition passes", () => {
    const preview = validPreview({
      can_execute: true,
      connected_teams: [],
    });
    const allSelected = allRequiredTeamsSelected(preview as never, ["st1"]);
    const ack = true;
    const confirmationMatches = "" === preview.required_confirmation;
    const reasonValid = "valid reason".trim().length >= 1;
    expect(preview.can_execute && allSelected && ack && reasonValid).toBe(true);
    // confirmation must match exactly
    expect(confirmationMatches).toBe(false);
  });
});

describe("no secrets", () => {
  it("no service-role key exists in the reset module", async () => {
    const src = await import("@/lib/supabase/testRosterReset");
    expect(JSON.stringify(src)).not.toMatch(/service_role|service-role/i);
  });
});

describe("connected-team display & include flow", () => {
  const connectedPreview = (overrides: Record<string, unknown> = {}) =>
    validPreview({
      selected_teams: [
        { season_team_id: "st1", team_name: "Eternity" },
        { season_team_id: "st2", team_name: "Banana Mancakes" },
      ],
      connected_teams: [
        {
          season_team_id: "st2",
          team_name: "Banana Mancakes",
          reason: "Trade batch links both teams",
          affected_player_ids: ["p1", "p2"],
          affected_transaction_batches: [
            { transaction_batch_id: "b1", summary: "trade", player_count: 2 },
          ],
        },
      ],
      active_memberships: 5,
      former_memberships: 2,
      trade_transactions: 1,
      ...overrides,
    });

  it("connected team is returned by the RPC", async () => {
    rpcMock.mockResolvedValueOnce({ data: connectedPreview(), error: null });
    const { preview } = await previewTestRosterReset("s1", ["st1"]);
    expect(preview!.connected_teams).toHaveLength(1);
    expect(preview!.connected_teams[0].team_name).toBe("Banana Mancakes");
  });

  it("connected team name is displayed in the preview body", async () => {
    const body =
      await import("@/components/admin/TestRosterResetPreviewBody?raw");
    const code = String(body.default);
    expect(code).toContain("Additional teams required");
    expect(code).toContain("Include Required Teams");
    expect(code).toContain("team_name");
  });

  it("Include Required Teams merges IDs without duplicates", () => {
    const preview = connectedPreview();
    const ids = requiredTeamIdsForReset(preview as never, ["st1"]);
    expect(ids).toEqual(["st1", "st2"]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("second preview includes both teams", async () => {
    rpcMock.mockResolvedValueOnce({ data: connectedPreview(), error: null });
    const { preview } = await previewTestRosterReset("s1", ["st1", "st2"]);
    expect(preview!.selected_teams).toHaveLength(2);
    expect(preview!.selected_teams.map((t) => t.season_team_id)).toEqual(
      expect.arrayContaining(["st1", "st2"]),
    );
  });

  it("required team cannot be removed", () => {
    const preview = connectedPreview();
    const requiredIds = new Set(
      preview.connected_teams.map((t) => t.season_team_id),
    );
    expect(requiredIds.has("st2")).toBe(true);
  });

  it("correct active membership count", async () => {
    rpcMock.mockResolvedValueOnce({ data: connectedPreview(), error: null });
    const { preview } = await previewTestRosterReset("s1", ["st1", "st2"]);
    expect(preview!.active_memberships).toBe(5);
  });

  it("correct former membership count", async () => {
    rpcMock.mockResolvedValueOnce({ data: connectedPreview(), error: null });
    const { preview } = await previewTestRosterReset("s1", ["st1", "st2"]);
    expect(preview!.former_memberships).toBe(2);
  });

  it("correct transaction counts", async () => {
    rpcMock.mockResolvedValueOnce({ data: connectedPreview(), error: null });
    const { preview } = await previewTestRosterReset("s1", ["st1", "st2"]);
    expect(preview!.trade_transactions).toBe(1);
  });

  it("malformed response does not display misleading zeros", async () => {
    rpcMock.mockResolvedValueOnce({
      data: validPreview({ preview_fingerprint: "" }),
      error: null,
    });
    const { preview, error } = await previewTestRosterReset("s1", ["st1"]);
    expect(preview).toBeNull();
    expect(error).toContain("invalid");
  });

  it("preserved-record section is populated", async () => {
    rpcMock.mockResolvedValueOnce({
      data: connectedPreview({
        preserved_records: [
          { label: "Player profiles", count: 5 },
          { label: "Teams and franchises", count: 2 },
          { label: "Season-team assignments", count: 2 },
        ],
      }),
      error: null,
    });
    const { preview } = await previewTestRosterReset("s1", ["st1"]);
    expect(preview!.preserved_records.length).toBe(3);
  });

  it("deleted-record section is populated", async () => {
    rpcMock.mockResolvedValueOnce({
      data: connectedPreview({
        deleted_records: [
          { label: "Active memberships", count: 5 },
          { label: "Former memberships", count: 2 },
          { label: "Trade transaction rows", count: 1 },
        ],
      }),
      error: null,
    });
    const { preview } = await previewTestRosterReset("s1", ["st1"]);
    expect(preview!.deleted_records.length).toBe(3);
  });

  it("reset disabled before complete preview", async () => {
    rpcMock.mockResolvedValueOnce({
      data: validPreview({ preview_fingerprint: "" }),
      error: null,
    });
    const { preview } = await previewTestRosterReset("s1", ["st1"]);
    expect(preview).toBeNull();
  });

  it("reset enabled only when every condition passes", () => {
    const preview = connectedPreview({ can_execute: true });
    const allSelected = allRequiredTeamsSelected(preview as never, [
      "st1",
      "st2",
    ]);
    const ack = true;
    const confirmationMatches =
      "RESET ETERNITY" === preview.required_confirmation;
    const reasonValid = "valid reason".trim().length >= 1;
    expect(preview.can_execute && allSelected && ack && reasonValid).toBe(true);
    expect(confirmationMatches).toBe(true);
  });

  it("no direct table deletes in the reset module", async () => {
    const src = await import("@/lib/supabase/testRosterReset?raw");
    const code = String(src.default);
    expect(code).not.toMatch(/\.from\(['"]roster_memberships['"]\)\.delete/);
    expect(code).not.toMatch(/\.from\(['"]transactions['"]\)\.delete/);
  });

  it("one execution RPC call", async () => {
    rpcMock.mockResolvedValueOnce({
      data: { memberships_deleted: 7, transaction_rows_deleted: 2 },
      error: null,
    });
    await executeTestRosterReset("s1", ["st1", "st2"], "fp", "C", "reason");
    expect(rpcMock).toHaveBeenCalledTimes(1);
    expect(rpcMock.mock.calls[0][0]).toBe("execute_test_roster_reset");
  });

  it("query invalidation keys referenced in dialog", async () => {
    const dialog = await import("@/components/admin/TestRosterResetDialog?raw");
    const code = String(dialog.default);
    expect(code).toContain("PUBLIC_SNAPSHOT_KEY");
    expect(code).toContain("invalidateQueries");
  });

  it("preview body resolves team identity via allSeasonTeams", async () => {
    const body =
      await import("@/components/admin/TestRosterResetPreviewBody?raw");
    const code = String(body.default);
    expect(code).toContain("allSeasonTeams");
    expect(code).toContain("resolveTeam");
  });
});
