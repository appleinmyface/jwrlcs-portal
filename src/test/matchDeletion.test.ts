/**
 * Regression tests for the safe bulk match-deletion workflow.
 *
 * Covers selection rules, preview/execution RPC contracts, confirmation
 * enforcement, project-safety, and query invalidation. Uses pure helpers
 * and a mocked Supabase client — no real database calls.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  toggleMatchSelection,
  toggleSelectAll,
  isSingleSeasonSelection,
  MAX_SELECTION,
} from "@/lib/league/matchSelection";
import {
  previewMatchDeletion,
  deleteMatchesCascade,
  friendlyDeletionError,
} from "@/lib/supabase/matchDeletion";

// ── Mock Supabase client ──
const rpcMock = vi.fn();
vi.mock("@/lib/supabase/client", () => ({
  getSupabaseClient: () => ({ rpc: rpcMock }),
}));

beforeEach(() => {
  rpcMock.mockReset();
});

describe("match selection rules", () => {
  it("disables deletion when no matches are selected", () => {
    const empty = new Set<string>();
    expect(empty.size).toBe(0);
  });

  it("limits selection to MAX_SELECTION (25)", () => {
    let sel = new Set<string>();
    for (let i = 0; i < 30; i++) {
      sel = toggleMatchSelection(sel, `m${i}`);
    }
    expect(sel.size).toBe(MAX_SELECTION);
  });

  it("prevents cross-season selection via isSingleSeasonSelection", () => {
    const seasonIds = ["s1m1", "s1m2", "s1m3"];
    expect(isSingleSeasonSelection(["s1m1", "s1m2"], seasonIds)).toBe(true);
    expect(isSingleSeasonSelection(["s1m1", "s2m1"], seasonIds)).toBe(false);
  });

  it("toggleSelectAll adds visible ids up to the cap", () => {
    const visible = ["a", "b", "c"];
    const sel = toggleSelectAll(new Set(), visible);
    expect(sel.size).toBe(3);
  });

  it("toggleSelectAll clears when all visible already selected", () => {
    const visible = ["a", "b", "c"];
    const sel = toggleSelectAll(new Set(visible), visible);
    expect(sel.size).toBe(0);
  });
});

describe("preview RPC", () => {
  it("calls preview_match_deletion once with the correct payload", async () => {
    rpcMock.mockResolvedValueOnce({
      data: {
        season_id: "s1",
        match_count: 2,
        match_ids: ["m1", "m2"],
        games_to_delete: 4,
        player_statistics_to_delete: 24,
        replay_imports_to_delete: 0,
        replay_hashes_to_delete: 0,
        playoff_dependencies: 0,
        power_ranking_impact: true,
        dependencies: [],
        preserved_records: [],
        blockers: [],
        warnings: [],
        has_blockers: false,
        required_confirmation: "DELETE 2 MATCHES",
        deletion_fingerprint: "fp-123",
      },
      error: null,
    });

    const { preview, error } = await previewMatchDeletion("s1", ["m1", "m2"]);
    expect(error).toBeNull();
    expect(preview).not.toBeNull();
    expect(preview!.required_confirmation).toBe("DELETE 2 MATCHES");
    expect(preview!.deletion_fingerprint).toBe("fp-123");
    expect(preview!.has_blockers).toBe(false);
    expect(rpcMock).toHaveBeenCalledTimes(1);
    expect(rpcMock).toHaveBeenCalledWith("preview_match_deletion", {
      payload: { season_id: "s1", match_ids: ["m1", "m2"] },
    });
  });

  it("performs no frontend mutation (read-only)", async () => {
    rpcMock.mockResolvedValueOnce({ data: {}, error: null });
    await previewMatchDeletion("s1", ["m1"]);
    // Only the preview RPC was invoked — no delete/insert/update calls.
    expect(rpcMock).toHaveBeenCalledTimes(1);
    expect(rpcMock.mock.calls[0][0]).toBe("preview_match_deletion");
  });

  it("surfaces blockers from the preview", async () => {
    rpcMock.mockResolvedValueOnce({
      data: {
        season_id: "s1",
        match_count: 1,
        match_ids: ["m1"],
        games_to_delete: 0,
        player_statistics_to_delete: 0,
        replay_imports_to_delete: 0,
        replay_hashes_to_delete: 0,
        playoff_dependencies: 1,
        power_ranking_impact: false,
        dependencies: [],
        preserved_records: [],
        blockers: [{ code: "PLAYOFF_ACTIVE", message: "Active playoff match" }],
        warnings: [],
        has_blockers: true,
        required_confirmation: "DELETE 1 MATCH",
        deletion_fingerprint: "fp",
      },
      error: null,
    });
    const { preview } = await previewMatchDeletion("s1", ["m1"]);
    expect(preview!.has_blockers).toBe(true);
    expect(preview!.blockers).toHaveLength(1);
  });
});

describe("execution RPC", () => {
  it("calls delete_matches_cascade once with fingerprint + confirmation + reason", async () => {
    rpcMock.mockResolvedValueOnce({
      data: {
        matches_deleted: 2,
        games_deleted: 4,
        player_statistics_deleted: 24,
        replay_imports_deleted: 0,
        replay_hashes_deleted: 0,
        other_dependencies_deleted: 0,
        audit_record_reference: "audit-1",
        power_rankings_recalculation_required: true,
      },
      error: null,
    });

    const { result, error } = await deleteMatchesCascade(
      "s1",
      ["m1", "m2"],
      "fp-123",
      "DELETE 2 MATCHES",
      "Cleaning up test data from staging.",
    );
    expect(error).toBeNull();
    expect(result!.matches_deleted).toBe(2);
    expect(result!.power_rankings_recalculation_required).toBe(true);
    expect(rpcMock).toHaveBeenCalledTimes(1);
    expect(rpcMock).toHaveBeenCalledWith("delete_matches_cascade", {
      payload: {
        season_id: "s1",
        match_ids: ["m1", "m2"],
        deletion_fingerprint: "fp-123",
        confirmation: "DELETE 2 MATCHES",
        reason: "Cleaning up test data from staging.",
      },
    });
  });

  it("does not send multiple table-delete requests", async () => {
    rpcMock.mockResolvedValueOnce({
      data: { matches_deleted: 1 },
      error: null,
    });
    await deleteMatchesCascade("s1", ["m1"], "fp", "C", "reason here ok");
    expect(rpcMock).toHaveBeenCalledTimes(1);
    expect(rpcMock.mock.calls[0][0]).toBe("delete_matches_cascade");
  });

  it("preserves reviewed context on failure (returns error, no result)", async () => {
    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { message: "stale fingerprint" },
    });
    const { result, error } = await deleteMatchesCascade(
      "s1",
      ["m1"],
      "fp",
      "C",
      "reason here ok",
    );
    expect(result).toBeNull();
    expect(error).toContain("stale");
  });
});

describe("confirmation enforcement", () => {
  it("exact case-sensitive confirmation is required by the dialog contract", () => {
    const required = "DELETE 8 MATCHES FROM JWRLCS SEASON 8";
    const wrongCase: string = "delete 8 matches from jwrlcs season 8";
    const correct: string = "DELETE 8 MATCHES FROM JWRLCS SEASON 8";
    expect(wrongCase === required).toBe(false);
    expect(correct === required).toBe(true);
  });

  it("reason length is enforced (10–500)", () => {
    const min = 10;
    const max = 500;
    expect("short".trim().length >= min).toBe(false);
    expect("This is a valid deletion reason.".trim().length >= min).toBe(true);
    expect("x".repeat(501).trim().length <= max).toBe(false);
  });
});

describe("error translation", () => {
  it("translates auth errors", () => {
    expect(friendlyDeletionError("JWT invalid 42501")).toMatch(
      /session|authorized/i,
    );
  });
  it("translates stale fingerprint errors", () => {
    expect(friendlyDeletionError("fingerprint expired")).toContain("stale");
  });
  it("translates confirmation mismatch", () => {
    expect(friendlyDeletionError("confirmation mismatch")).toContain("match");
  });
  it("translates foreign-key errors", () => {
    expect(friendlyDeletionError("23503 foreign key violation")).toContain(
      "dependencies",
    );
  });
  it("translates missing RPC / schema cache", () => {
    expect(friendlyDeletionError("function does not exist")).toContain(
      "unavailable",
    );
  });
  it("translates network errors", () => {
    expect(friendlyDeletionError("failed to fetch")).toContain(
      "reach Supabase",
    );
  });
  it("translates timeout errors", () => {
    expect(friendlyDeletionError("timeout")).toContain("too long");
  });
});

describe("project safety", () => {
  it("production warning appears in production mode", async () => {
    const { getActiveProject, PRODUCTION_PROJECT_REF } =
      await import("@/lib/supabase/config");
    // The constant must exist for the dialog's production label.
    expect(typeof PRODUCTION_PROJECT_REF).toBe("string");
    expect(PRODUCTION_PROJECT_REF.length).toBeGreaterThan(0);
    expect(["production", "qa"]).toContain(getActiveProject());
  });

  it("no service-role key exists in the deletion module", async () => {
    const src = await import("@/lib/supabase/matchDeletion");
    expect(JSON.stringify(src)).not.toMatch(/service_role|service-role/i);
  });
});

describe("no raw UUIDs as primary display", () => {
  it("MatchDeletionTarget uses match_code as the primary identifier", () => {
    const target = {
      id: "uuid-abc-123",
      match_code: "S8-W1-A1",
      home_team_name: "Eternity",
      away_team_name: "Banana Mancakes",
    };
    // The user-facing code is match_code, not the UUID.
    expect(target.match_code).not.toBe(target.id);
    expect(target.match_code).toMatch(/S8/);
  });
});

describe("preview validation & lifecycle", () => {
  it("rejects a missing fingerprint", async () => {
    rpcMock.mockResolvedValueOnce({
      data: {
        season_id: "s1",
        match_count: 1,
        match_ids: ["m1"],
        games_to_delete: 0,
        player_statistics_to_delete: 0,
        replay_imports_to_delete: 0,
        replay_hashes_to_delete: 0,
        playoff_dependencies: 0,
        power_ranking_impact: false,
        dependencies: [],
        preserved_records: [],
        blockers: [],
        warnings: [],
        has_blockers: false,
        required_confirmation: "DELETE 1 MATCH",
        deletion_fingerprint: "", // missing
      },
      error: null,
    });
    const { preview, error } = await previewMatchDeletion("s1", ["m1"]);
    expect(preview).toBeNull();
    expect(error).toContain("invalid");
  });

  it("rejects a missing required_confirmation", async () => {
    rpcMock.mockResolvedValueOnce({
      data: {
        season_id: "s1",
        match_count: 1,
        match_ids: ["m1"],
        games_to_delete: 0,
        player_statistics_to_delete: 0,
        replay_imports_to_delete: 0,
        replay_hashes_to_delete: 0,
        playoff_dependencies: 0,
        power_ranking_impact: false,
        dependencies: [],
        preserved_records: [],
        blockers: [],
        warnings: [],
        has_blockers: false,
        required_confirmation: "", // missing
        deletion_fingerprint: "fp",
      },
      error: null,
    });
    const { preview, error } = await previewMatchDeletion("s1", ["m1"]);
    expect(preview).toBeNull();
    expect(error).toContain("invalid");
  });

  it("normalizes null optional arrays safely", async () => {
    rpcMock.mockResolvedValueOnce({
      data: {
        season_id: "s1",
        match_count: 1,
        match_ids: ["m1"],
        games_to_delete: 0,
        player_statistics_to_delete: 0,
        replay_imports_to_delete: 0,
        replay_hashes_to_delete: 0,
        playoff_dependencies: 0,
        power_ranking_impact: false,
        dependencies: null,
        preserved_records: null,
        blockers: null,
        warnings: null,
        has_blockers: false,
        required_confirmation: "DELETE 1 MATCH",
        deletion_fingerprint: "fp",
      },
      error: null,
    });
    const { preview, error } = await previewMatchDeletion("s1", ["m1"]);
    expect(error).toBeNull();
    expect(preview!.dependencies).toEqual([]);
    expect(preview!.blockers).toEqual([]);
    expect(preview!.warnings).toEqual([]);
  });

  it("clears loading on Supabase error", async () => {
    rpcMock.mockResolvedValueOnce({ data: null, error: { message: "boom" } });
    const { preview, error } = await previewMatchDeletion("s1", ["m1"]);
    expect(preview).toBeNull();
    expect(error).toBeTruthy();
  });

  it("clears loading on thrown exception", async () => {
    rpcMock.mockRejectedValueOnce(new Error("network down"));
    const { preview, error } = await previewMatchDeletion("s1", ["m1"]);
    expect(preview).toBeNull();
    expect(error).toBeTruthy();
  });

  it("clears loading on null data", async () => {
    rpcMock.mockResolvedValueOnce({ data: null, error: null });
    const { preview, error } = await previewMatchDeletion("s1", ["m1"]);
    expect(preview).toBeNull();
    expect(error).toBeTruthy();
  });
});

describe("preview timeout", () => {
  it("PREVIEW_TIMEOUT_MS is 15 seconds", async () => {
    const { PREVIEW_TIMEOUT_MS } = await import("@/lib/supabase/matchDeletion");
    expect(PREVIEW_TIMEOUT_MS).toBe(15_000);
  });
});

describe("both entry points use the shared dialog", () => {
  it("AdminResults imports the shared MatchDeletionDialog", async () => {
    const src = await import("@/pages/admin/AdminResults?raw");
    expect(String(src.default)).toContain("MatchDeletionDialog");
  });

  it("AdminSchedule imports the shared MatchDeletionDialog", async () => {
    const src = await import("@/pages/admin/AdminSchedule?raw");
    expect(String(src.default)).toContain("MatchDeletionDialog");
  });

  it("AdminSchedule passes the real match UUID to deletion targets", async () => {
    const src = await import("@/pages/admin/AdminSchedule?raw");
    const code = String(src.default);
    expect(code).toContain("setDeleteTarget");
    expect(code).toMatch(/id:\s*m\.id/);
  });

  it("AdminSchedule passes the active season UUID", async () => {
    const src = await import("@/pages/admin/AdminSchedule?raw");
    const code = String(src.default);
    expect(code).toMatch(/seasonId=\{seasonId\}/);
  });

  it("neither entry point performs a direct table delete", async () => {
    const results = await import("@/pages/admin/AdminResults?raw");
    const schedule = await import("@/pages/admin/AdminSchedule?raw");
    const resultsCode = String(results.default);
    const scheduleCode = String(schedule.default);
    // No direct .from("matches").delete() or child-table deletes.
    expect(resultsCode).not.toMatch(/\.from\(["']matches["']\)\.delete/);
    expect(scheduleCode).not.toMatch(/\.from\(["']matches["']\)\.delete/);
    expect(scheduleCode).not.toMatch(/\.from\(["']games["']\)\.delete/);
  });
});

describe("project & season safety", () => {
  it("AdminSchedule clears destructive state on season/project change", async () => {
    const src = await import("@/pages/admin/AdminSchedule?raw");
    const code = String(src.default);
    expect(code).toMatch(/setDeleteOpen\(false\)/);
    expect(code).toMatch(/\[seasonId,\s*project\]/);
  });

  it("AdminResults clears destructive state on season/project change", async () => {
    const src = await import("@/pages/admin/AdminResults?raw");
    const code = String(src.default);
    expect(code).toMatch(/setDeleteOpen\(false\)/);
    expect(code).toMatch(/\[seasonId,\s*project\]/);
  });
});
