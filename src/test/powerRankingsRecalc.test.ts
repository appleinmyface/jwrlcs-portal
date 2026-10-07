/**
 * Focused behavioral tests for the corrected Power Rankings contract:
 *   - Manual recalculation omits ranking_date (any-day recalc).
 *   - describeBlocker renders readable messages + corrective actions.
 *   - Confirm-dialog publish flow sends the draft's required_confirmation.
 *   - Entry-level blocker objects are parsed (never [object Object]).
 *
 * The RPCs are mocked at the supabase client level; no real network calls
 * are made. These tests verify the frontend honors the deployed contract —
 * they do NOT prove live integration works.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

// Fake supabase client that records rpc() calls and returns scripted data.
interface ScriptedRpc {
  fn: string;
  data?: unknown;
  error?: { code?: string; message: string } | null;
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

const testState = vi.hoisted(() => ({ client: null as unknown }));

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

const { recalculatePowerRankings } =
  await import("@/lib/supabase/powerRankings");
const { describeBlocker, getPreseasonDraft, publishPreseasonEdition } =
  await import("@/lib/supabase/preseasonRankings");
const { _resetPreseasonSupportCache } =
  await import("@/lib/supabase/powerRankings");

beforeEach(() => {
  _resetPreseasonSupportCache();
});

const SAVED_DRAFT = {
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
      starters: [],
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
      starters: [],
    },
  ],
};

describe("manual recalculation payload", () => {
  it("omits ranking_date for a manual recalculation (server uses current date)", async () => {
    const calls: { fn: string; payload: unknown }[] = [];
    const client = {
      rpc: (fn: string, args: { payload?: unknown }) => {
        calls.push({ fn, payload: args.payload });
        return Promise.resolve({ data: { edition_id: "e1" }, error: null });
      },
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
    const { error } = await recalculatePowerRankings({ seasonId: "s1" });
    expect(error).toBeNull();
    const call = calls.find((c) => c.fn === "recalculate_team_power_rankings");
    expect(call).toBeDefined();
    expect(call!.payload).toEqual({ season_id: "s1" });
    expect(call!.payload).not.toHaveProperty("ranking_date");
  });

  it("includes ranking_date only when an explicit week date is intentionally requested", async () => {
    const calls: { fn: string; payload: unknown }[] = [];
    const client = {
      rpc: (fn: string, args: { payload?: unknown }) => {
        calls.push({ fn, payload: args.payload });
        return Promise.resolve({ data: { edition_id: "e1" }, error: null });
      },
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
    await recalculatePowerRankings({
      seasonId: "s1",
      rankingDate: "2026-09-14",
    });
    const call = calls.find((c) => c.fn === "recalculate_team_power_rankings");
    expect(call!.payload).toEqual({
      season_id: "s1",
      ranking_date: "2026-09-14",
    });
  });
});

describe("describeBlocker corrective actions", () => {
  it("maps a missing-season-cap blocker to a Season Settings action", () => {
    const out = describeBlocker({
      message: "Missing season MMR cap",
      code: "no_season_cap",
      team_name: null,
      season_team_id: null,
      player_name: null,
      raw: null,
    });
    expect(out.message).toBe("Missing season MMR cap");
    expect(out.action?.toLowerCase()).toContain("season settings");
  });

  it("maps an incomplete-roster blocker and names the team", () => {
    const out = describeBlocker({
      message: "Roster incomplete (2/3 starters)",
      code: "incomplete_roster",
      team_name: "Banana Mancake",
      season_team_id: "st-2",
      player_name: null,
      raw: null,
    });
    expect(out.action).toContain("Banana Mancake");
    expect(out.action?.toLowerCase()).toContain("starters");
  });

  it("maps a missing-rating blocker and names the player", () => {
    const out = describeBlocker({
      message: "Rating missing for a starter",
      code: "missing_rating",
      team_name: "Eternity",
      season_team_id: "st-1",
      player_name: "Alpha",
      raw: null,
    });
    expect(out.action).toContain("Alpha");
  });

  it("maps an over-cap blocker to a corrective action", () => {
    const out = describeBlocker({
      message: "Starter MMR total exceeds the cap",
      code: "over_cap",
      team_name: null,
      season_team_id: null,
      player_name: null,
      raw: null,
    });
    expect(out.action?.toLowerCase()).toContain("cap");
  });

  it("uses a readable fallback for an unknown blocker (never [object Object])", () => {
    const out = describeBlocker({
      message: "",
      code: "unknown_xyz",
      team_name: null,
      season_team_id: null,
      player_name: null,
      raw: { weird: true },
    });
    expect(out.message).toBe("Unrecognized validation blocker.");
    expect(out.action).toBeNull();
  });
});

describe("confirm-dialog publish contract", () => {
  it("sends the draft's required_confirmation as the confirmation", async () => {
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

  it("a mismatched confirmation does not report success", async () => {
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

describe("entry-level blocker objects", () => {
  it("parses entry-level blockers from each entry (never [object Object])", async () => {
    const draftWithEntryBlockers = {
      ...SAVED_DRAFT,
      entries: [
        { ...SAVED_DRAFT.entries[0] },
        {
          ...SAVED_DRAFT.entries[1],
          blockers: [
            {
              message: "Rating missing for a starter",
              code: "missing_rating",
              player_name: "Beta",
            },
          ],
        },
      ],
    };
    const { client } = makeFakeClient([
      { fn: "get_preseason_power_ranking_draft", data: draftWithEntryBlockers },
    ]);
    testState.client = client;
    const { data } = await getPreseasonDraft({ seasonId: "season-1" });
    expect(data!.draft!.entries[1].blockers).toHaveLength(1);
    expect(data!.draft!.entries[1].blockers[0].message).toBe(
      "Rating missing for a starter",
    );
    expect(data!.draft!.entries[1].blockers[0].player_name).toBe("Beta");
    // The blocker is a structured object with a readable message field — the
    // UI renders .message, never the raw object.
    expect(typeof data!.draft!.entries[1].blockers[0]).toBe("object");
    expect(data!.draft!.entries[1].blockers[0].code).toBe("missing_rating");
  });
});
