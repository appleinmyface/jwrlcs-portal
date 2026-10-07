/**
 * Regression tests for the execute_player_trade payload contract.
 *
 * The RPC requires every asset inside team_a_sends / team_b_sends to contain
 * EXACTLY player_id, roster_membership_id, and destination_role — no UI
 * metadata. publication_state is always the literal "published".
 */
import { describe, it, expect } from "vitest";
import {
  buildTradePayload,
  toRpcAsset,
  assertCleanTradeAssets,
  type TradeAsset,
  type TradePayload,
} from "@/lib/supabase/trade";

const a1: TradeAsset = {
  player_id: "p1",
  membership_id: "m1",
  destination_role: "starter",
};
const b1: TradeAsset = {
  player_id: "p2",
  membership_id: "m2",
  destination_role: "substitute",
};

describe("buildTradePayload", () => {
  it("always sets publication_state to the literal 'published'", () => {
    const payload = buildTradePayload({
      season_id: "season-1",
      team_a_season_team_id: "st-a",
      team_b_season_team_id: "st-b",
      team_a_sends: [a1],
      team_b_sends: [b1],
      team_a_new_captain_player_id: null,
      team_b_new_captain_player_id: null,
      effective_at: "2026-09-03T00:00:00.000Z",
      summary: "Team A traded P1 to Team B for P2.",
    });

    expect(payload.publication_state).toBe("published");
    expect(payload.publication_state).toStrictEqual("published" as const);
  });

  it("maps assets to the exact three-key RPC shape", () => {
    const payload = buildTradePayload({
      season_id: "season-1",
      team_a_season_team_id: "st-a",
      team_b_season_team_id: "st-b",
      team_a_sends: [a1],
      team_b_sends: [b1],
      team_a_new_captain_player_id: null,
      team_b_new_captain_player_id: null,
      effective_at: "2026-09-03T00:00:00.000Z",
      summary: "summary",
    });

    const allowed = [
      "destination_role",
      "player_id",
      "roster_membership_id",
    ].sort();
    for (const asset of [...payload.team_a_sends, ...payload.team_b_sends]) {
      expect(Object.keys(asset).sort()).toStrictEqual(allowed);
    }
    expect(payload.team_a_sends[0].roster_membership_id).toBe("m1");
    expect(payload.team_b_sends[0].destination_role).toBe("substitute");
  });

  it("builds a correct 1-for-1 payload", () => {
    const payload = buildTradePayload({
      season_id: "season-1",
      team_a_season_team_id: "st-a",
      team_b_season_team_id: "st-b",
      team_a_sends: [a1],
      team_b_sends: [b1],
      team_a_new_captain_player_id: null,
      team_b_new_captain_player_id: null,
      effective_at: "2026-09-03T00:00:00.000Z",
      summary: "1-for-1",
    });

    expect(payload.team_a_sends).toHaveLength(1);
    expect(payload.team_b_sends).toHaveLength(1);
    expect(payload.transaction_batch_id).toBeTruthy();
  });

  it("builds a correct 1-for-2 payload", () => {
    const b2: TradeAsset = {
      player_id: "p3",
      membership_id: "m3",
      destination_role: "starter",
    };
    const payload = buildTradePayload({
      season_id: "season-1",
      team_a_season_team_id: "st-a",
      team_b_season_team_id: "st-b",
      team_a_sends: [a1],
      team_b_sends: [b1, b2],
      team_a_new_captain_player_id: null,
      team_b_new_captain_player_id: null,
      effective_at: "2026-09-03T00:00:00.000Z",
      summary: "1-for-2",
    });

    expect(payload.team_a_sends).toHaveLength(1);
    expect(payload.team_b_sends).toHaveLength(2);
  });

  it("keeps captain selections as top-level payload fields", () => {
    const payload = buildTradePayload({
      season_id: "season-1",
      team_a_season_team_id: "st-a",
      team_b_season_team_id: "st-b",
      team_a_sends: [a1],
      team_b_sends: [b1],
      team_a_new_captain_player_id: "p3",
      team_b_new_captain_player_id: null,
      effective_at: "2026-09-03T00:00:00.000Z",
      summary: "summary",
    });

    expect(payload.team_a_new_captain_player_id).toBe("p3");
    expect(payload.team_b_new_captain_player_id).toBeNull();
  });

  it("rejects assets with extra UI metadata", () => {
    const dirty = {
      ...a1,
      display_name: "Leaked Name",
    } as unknown as TradeAsset;
    const payload = {
      season_id: "season-1",
      team_a_season_team_id: "st-a",
      team_b_season_team_id: "st-b",
      team_a_sends: [dirty],
      team_b_sends: [b1],
      team_a_new_captain_player_id: null,
      team_b_new_captain_player_id: null,
      effective_at: "2026-09-03T00:00:00.000Z",
      summary: "summary",
      publication_state: "published" as const,
      transaction_batch_id: "batch-1",
    };
    expect(() =>
      assertCleanTradeAssets(payload as unknown as TradePayload),
    ).toThrow("Trade asset payload contains unsupported fields.");
  });
});

describe("toRpcAsset", () => {
  it("produces exactly three keys", () => {
    const rpc = toRpcAsset(a1);
    expect(Object.keys(rpc).sort()).toStrictEqual(
      ["destination_role", "player_id", "roster_membership_id"].sort(),
    );
    expect(rpc.roster_membership_id).toBe("m1");
  });
});
