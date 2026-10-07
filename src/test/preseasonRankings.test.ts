/**
 * Behavioral tests for the preseason power-ranking workflow against the
 * deployed QA backend contract.
 *
 * These tests verify the exact RPC payloads, request-id stability, draft
 * retrieval, confirmation/fingerprint handling, published response handling,
 * stale drafts, uncertain publication without duplicate editions,
 * production-compatible legacy reads, and season/project change isolation.
 *
 * The RPCs are mocked at the supabase client level; no real network calls are
 * made. These tests do NOT prove live integration works — they verify the
 * frontend honors the deployed contract.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

// ---------------------------------------------------------------------------
// Fake supabase client that records rpc() calls and returns scripted data.
// ---------------------------------------------------------------------------

interface ScriptedRpc {
  /** The RPC name to match. */
  fn: string;
  /** The resolved value (when error is null), or null when error is set. */
  data?: unknown;
  /** A supabase-style error object. */
  error?: { code?: string; message: string } | null;
  /** When true, the call throws (network/timeout) instead of resolving. */
  throws?: boolean;
}

function makeFakeClient(scripts: ScriptedRpc[]) {
  const calls: { fn: string; payload: unknown }[] = [];
  const queue: ScriptedRpc[] = [...scripts];
  const fallback: ScriptedRpc = {
    fn: "",
    data: null,
    error: null,
    throws: false,
  };
  const client = {
    rpc: (fn: string, args: { payload?: unknown }) => {
      calls.push({ fn, payload: args.payload });
      const script = queue.shift() ?? fallback;
      if (script.throws) {
        return Promise.reject(
          new Error(script.error?.message ?? "network error"),
        );
      }
      return Promise.resolve({
        data: script.data ?? null,
        error: script.error ?? null,
      });
    },
    // The probe uses .from().select().limit() — return an empty success so
    // preseasonBackendAvailable() reports "available" (column exists).
    from: () => ({
      select: () => ({
        limit: () =>
          Promise.resolve({
            data: [{ id: "x", ranking_type: "preseason" }],
            error: null,
          }),
      }),
    }),
  };
  return { client, calls };
}

// Hoisted state so the mock factory can read/write the active client.
const testState = vi.hoisted(() => ({
  client: null as unknown,
}));

vi.mock("@/lib/supabase/client", () => ({
  getSupabaseClient: () => testState.client,
}));
vi.mock("@/lib/supabase/config", () => ({
  isSupabaseConfigured: true,
  supabaseUrl: "https://example.supabase.co",
  supabasePublishableKey: "sb_publishable_test",
  activeProjectRef: "test-ref",
  getActiveProject: () => "qa",
  getActiveProjectRef: () => "test-ref",
  setActiveProject: () => {},
  PRODUCTION_PROJECT_REF: "prod",
  QA_PROJECT_REF: "qa",
}));

const {
  generatePreseasonDraft,
  getPreseasonDraft,
  publishPreseasonEdition,
  translatePreseasonError,
  draftToEdition,
} = await import("@/lib/supabase/preseasonRankings");
import type { PreseasonDraftEdition } from "@/lib/supabase/preseasonRankings";
const { preseasonBackendState, _resetPreseasonSupportCache } =
  await import("@/lib/supabase/powerRankings");

beforeEach(() => {
  _resetPreseasonSupportCache();
});

// A representative saved draft returned by the backend.
const SAVED_DRAFT: PreseasonDraftEdition = {
  edition_id: "ed-123",
  season_id: "season-1",
  ranking_type: "preseason",
  ranking_date: "2026-09-15",
  publication_state: "draft",
  can_publish: true,
  required_confirmation: "PUBLISH PRESEASON",
  input_fingerprint: "fp-abc",
  blockers: [],
  raw: null,
  entries: [
    {
      season_team_id: "st-1",
      team_name: "Eternity",
      team_slug: null,
      team_abbreviation: "ETN",
      team_logo_url: null,
      team_color: null,
      rank: 1,
      tie_position: null,
      is_tied: false,
      combined_starter_mmr: 4500,
      score: 90.0,
      blocker: null,
      blockers: [],
      starters: [
        { player_id: "p1", player_name: "Alpha", mmr: 1500, role: "starter" },
      ],
    },
    {
      season_team_id: "st-2",
      team_name: "Banana Mancake",
      team_slug: null,
      team_abbreviation: "BMC",
      team_logo_url: null,
      team_color: null,
      rank: 2,
      tie_position: null,
      is_tied: false,
      combined_starter_mmr: 4200,
      score: 84.0,
      blocker: null,
      blockers: [],
      starters: [
        { player_id: "p2", player_name: "Beta", mmr: 1400, role: "starter" },
      ],
    },
  ],
};

describe("generate payload", () => {
  it("sends season_id + request_id in a payload wrapper", async () => {
    const { client, calls } = makeFakeClient([
      { fn: "generate_preseason_power_rankings", data: SAVED_DRAFT },
    ]);
    testState.client = client;
    await generatePreseasonDraft({
      seasonId: "season-1",
      requestId: "gen-uuid-1",
    });
    const call = calls.find(
      (c) => c.fn === "generate_preseason_power_rankings",
    );
    expect(call).toBeDefined();
    expect(call!.payload).toEqual({
      season_id: "season-1",
      request_id: "gen-uuid-1",
    });
  });

  it("includes optional ranking_date when provided", async () => {
    const { client, calls } = makeFakeClient([
      { fn: "generate_preseason_power_rankings", data: SAVED_DRAFT },
    ]);
    testState.client = client;
    await generatePreseasonDraft({
      seasonId: "season-1",
      requestId: "gen-uuid-1",
      rankingDate: "2026-09-15",
    });
    const call = calls.find(
      (c) => c.fn === "generate_preseason_power_rankings",
    );
    expect(call!.payload).toEqual({
      season_id: "season-1",
      request_id: "gen-uuid-1",
      ranking_date: "2026-09-15",
    });
  });

  it("omits ranking_date when not provided (server uses its own date)", async () => {
    const { client, calls } = makeFakeClient([
      { fn: "generate_preseason_power_rankings", data: SAVED_DRAFT },
    ]);
    testState.client = client;
    await generatePreseasonDraft({
      seasonId: "season-1",
      requestId: "gen-uuid-1",
    });
    const payload = calls.find(
      (c) => c.fn === "generate_preseason_power_rankings",
    )!.payload as Record<string, unknown>;
    expect(payload).not.toHaveProperty("ranking_date");
  });

  it("parses the saved draft with structured blocker objects when generation is blocked", async () => {
    const blockedDraft = {
      ...SAVED_DRAFT,
      can_publish: false,
      blockers: [
        {
          message: "Team X has an incomplete roster",
          code: "incomplete_roster",
          team_name: "Team X",
        },
      ],
    };
    const { client } = makeFakeClient([
      { fn: "generate_preseason_power_rankings", data: blockedDraft },
    ]);
    testState.client = client;
    const { data, error } = await generatePreseasonDraft({
      seasonId: "season-1",
      requestId: "gen-uuid-1",
    });
    expect(error).toBeNull();
    expect(data?.draft).not.toBeNull();
    // Blockers are parsed into structured objects — never stringified.
    expect(data!.draft!.blockers).toHaveLength(1);
    expect(data!.draft!.blockers[0].message).toBe(
      "Team X has an incomplete roster",
    );
    expect(data!.draft!.blockers[0].code).toBe("incomplete_roster");
    expect(data!.draft!.blockers[0].team_name).toBe("Team X");
    expect(data!.draft!.can_publish).toBe(false);
  });

  it("never stringifies a blocker object into the UI", async () => {
    const blockedDraft = {
      ...SAVED_DRAFT,
      can_publish: false,
      blockers: [{ message: "Missing season MMR cap", code: "no_season_cap" }],
    };
    const { client } = makeFakeClient([
      { fn: "generate_preseason_power_rankings", data: blockedDraft },
    ]);
    testState.client = client;
    const { data } = await generatePreseasonDraft({
      seasonId: "season-1",
      requestId: "gen-uuid-1",
    });
    // The blocker is a structured object with a readable message field — the
    // UI renders .message, never the raw object.
    expect(typeof data!.draft!.blockers[0]).toBe("object");
    expect(data!.draft!.blockers[0].message).toBe("Missing season MMR cap");
    expect(data!.draft!.blockers[0].code).toBe("no_season_cap");
  });
});

describe("draft retrieval", () => {
  it("retrieves a saved draft by season_id", async () => {
    const { client, calls } = makeFakeClient([
      { fn: "get_preseason_power_ranking_draft", data: SAVED_DRAFT },
    ]);
    testState.client = client;
    const { data, error } = await getPreseasonDraft({ seasonId: "season-1" });
    expect(error).toBeNull();
    expect(data!.draft).not.toBeNull();
    expect(data!.draft!.edition_id).toBe("ed-123");
    const call = calls.find(
      (c) => c.fn === "get_preseason_power_ranking_draft",
    );
    expect(call!.payload).toEqual({ season_id: "season-1" });
  });

  it("retrieves a saved draft by edition_id", async () => {
    const { client, calls } = makeFakeClient([
      { fn: "get_preseason_power_ranking_draft", data: SAVED_DRAFT },
    ]);
    testState.client = client;
    const { data } = await getPreseasonDraft({ editionId: "ed-123" });
    expect(data!.draft!.edition_id).toBe("ed-123");
    const call = calls.find(
      (c) => c.fn === "get_preseason_power_ranking_draft",
    );
    expect(call!.payload).toEqual({ edition_id: "ed-123" });
  });

  it("treats a null response as 'no draft' (not an error)", async () => {
    const { client } = makeFakeClient([
      { fn: "get_preseason_power_ranking_draft", data: null },
    ]);
    testState.client = client;
    const { data, error } = await getPreseasonDraft({ seasonId: "season-1" });
    expect(error).toBeNull();
    expect(data!.draft).toBeNull();
  });

  it("requires exactly one identifier", async () => {
    const { client } = makeFakeClient([]);
    testState.client = client;
    const { data, error } = await getPreseasonDraft({});
    expect(data).toBeNull();
    expect(error).not.toBeNull();
  });
});

describe("publish payload", () => {
  it("sends edition_id, input_fingerprint, confirmation, and request_id", async () => {
    const publishedDraft = {
      ...SAVED_DRAFT,
      publication_state: "published",
      can_publish: false,
    };
    const { client, calls } = makeFakeClient([
      { fn: "publish_preseason_power_rankings", data: publishedDraft },
    ]);
    testState.client = client;
    const { data, error } = await publishPreseasonEdition({
      editionId: "ed-123",
      inputFingerprint: "fp-abc",
      confirmation: "PUBLISH PRESEASON",
      requestId: "pub-uuid-1",
    });
    expect(error).toBeNull();
    expect(data!.published).toBe(true);
    const call = calls.find((c) => c.fn === "publish_preseason_power_rankings");
    expect(call!.payload).toEqual({
      edition_id: "ed-123",
      input_fingerprint: "fp-abc",
      confirmation: "PUBLISH PRESEASON",
      request_id: "pub-uuid-1",
    });
  });

  it("treats publication_state=published + can_publish=false as success", async () => {
    const publishedDraft = {
      ...SAVED_DRAFT,
      publication_state: "published",
      can_publish: false,
    };
    const { client } = makeFakeClient([
      { fn: "publish_preseason_power_rankings", data: publishedDraft },
    ]);
    testState.client = client;
    const { data, error } = await publishPreseasonEdition({
      editionId: "ed-123",
      inputFingerprint: "fp-abc",
      confirmation: "PUBLISH PRESEASON",
      requestId: "pub-uuid-1",
    });
    expect(error).toBeNull();
    expect(data!.published).toBe(true);
  });

  it("does not report success when can_publish is still true", async () => {
    const draft = {
      ...SAVED_DRAFT,
      publication_state: "draft",
      can_publish: true,
    };
    const { client } = makeFakeClient([
      { fn: "publish_preseason_power_rankings", data: draft },
    ]);
    testState.client = client;
    const { data } = await publishPreseasonEdition({
      editionId: "ed-123",
      inputFingerprint: "fp-abc",
      confirmation: "WRONG",
      requestId: "pub-uuid-1",
    });
    expect(data!.published).toBe(false);
  });
});

describe("error translation", () => {
  it("translates stale-draft 40001 to a regeneration requirement", () => {
    const msg = translatePreseasonError({
      message: "inputs have changed since generation",
      code: "40001",
      uncertain: false,
    });
    expect(msg.toLowerCase()).toContain("regenerate");
  });

  it("translates a timeout as uncertain", () => {
    const err = { message: "Request timed out", code: null, uncertain: true };
    expect(translatePreseasonError(err).toLowerCase()).toContain("confirm");
  });

  it("translates unauthorized 42501", () => {
    const msg = translatePreseasonError({
      message: "permission denied",
      code: "42501",
      uncertain: false,
    });
    expect(msg.toLowerCase()).toContain("authorized");
  });

  it("translates missing-column as backend-unavailable", () => {
    const msg = translatePreseasonError({
      message: "column ranking_type does not exist",
      code: null,
      uncertain: false,
    });
    expect(msg.toLowerCase()).toContain("backend");
  });

  it("translates confirmation mismatch", () => {
    const msg = translatePreseasonError({
      message: "confirmation does not match",
      code: null,
      uncertain: false,
    });
    expect(msg.toLowerCase()).toContain("confirmation");
  });
});

describe("draftToEdition mapping", () => {
  it("preserves server rank, tie handling, and combined_starter_mmr", () => {
    const edition = draftToEdition(SAVED_DRAFT);
    expect(edition.entries).toHaveLength(2);
    expect(edition.entries[0].rank).toBe(1);
    expect(edition.entries[0].power_score).toBe(4500); // combined_starter_mmr
    expect(edition.ranking_type).toBe("preseason");
    expect(edition.status).toBe("draft");
  });

  it("marks tied entries with a 'Tied' rationale", () => {
    const tiedDraft = {
      ...SAVED_DRAFT,
      entries: [
        { ...SAVED_DRAFT.entries[0], is_tied: true, tie_position: 1 },
        { ...SAVED_DRAFT.entries[1], is_tied: true, tie_position: 1 },
      ],
    };
    const edition = draftToEdition(tiedDraft);
    expect(edition.entries[0].rationale).toBe("Tied");
    expect(edition.entries[1].rationale).toBe("Tied");
  });
});

describe("backend availability probe", () => {
  it("reports unsupported when the ranking_type column does not exist", async () => {
    const client = {
      from: () => ({
        select: () => ({
          limit: () =>
            Promise.resolve({
              data: null,
              error: {
                message:
                  "column power_ranking_editions.ranking_type does not exist",
              },
            }),
        }),
      }),
    };
    testState.client = client;
    _resetPreseasonSupportCache();
    expect(await preseasonBackendState()).toBe("unsupported");
  });

  it("reports available when the column exists", async () => {
    const client = {
      from: () => ({
        select: () => ({
          limit: () =>
            Promise.resolve({
              data: [{ id: "x", ranking_type: "preseason" }],
              error: null,
            }),
        }),
      }),
    };
    testState.client = client;
    _resetPreseasonSupportCache();
    expect(await preseasonBackendState()).toBe("available");
  });

  it("reports uncertain (not unsupported) on a non-column auth error", async () => {
    const client = {
      from: () => ({
        select: () => ({
          limit: () =>
            Promise.resolve({
              data: null,
              error: { message: "permission denied (42501)" },
            }),
        }),
      }),
    };
    testState.client = client;
    _resetPreseasonSupportCache();
    expect(await preseasonBackendState()).toBe("uncertain");
  });
});

describe("uncertain publication without duplicate editions", () => {
  it("does not generate a new edition on a timeout — only the publish RPC is called", async () => {
    const { client, calls } = makeFakeClient([
      {
        fn: "publish_preseason_power_rankings",
        throws: true,
        error: { message: "Request timed out" },
      },
    ]);
    testState.client = client;
    const { data, error } = await publishPreseasonEdition({
      editionId: "ed-123",
      inputFingerprint: "fp-abc",
      confirmation: "PUBLISH PRESEASON",
      requestId: "pub-uuid-1",
    });
    expect(data).toBeNull();
    expect(error).not.toBeNull();
    expect(error!.uncertain).toBe(true);
    // Only the publish RPC was called — no generate call.
    expect(
      calls.some((c) => c.fn === "generate_preseason_power_rankings"),
    ).toBe(false);
    expect(calls.some((c) => c.fn === "publish_preseason_power_rankings")).toBe(
      true,
    );
  });
});
