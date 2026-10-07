/**
 * Regression test: executed free-agent pickup payloads always contain the
 * literal `publication_state: "published"` and a fresh transaction_batch_id.
 */
import { describe, it, expect } from "vitest";
import { buildPickupPayload } from "@/lib/supabase/freeAgentPickup";

describe("buildPickupPayload", () => {
  it("always sets publication_state to the literal 'published'", () => {
    const payload = buildPickupPayload({
      season_id: "season-1",
      to_season_team_id: "st-a",
      player_id: "p1",
      destination_role: "starter",
      is_captain: false,
      effective_at: "2026-09-03T00:00:00.000Z",
      summary: "P1 signed with Team A.",
      contract_mmr: null,
      contract_length_seasons: null,
      contract_expires_after_season_id: null,
      breakout_threshold_mmr: null,
      notes: null,
    });

    expect(payload.publication_state).toBe("published");
    expect(payload.publication_state).toStrictEqual("published" as const);
  });

  it("generates a transaction_batch_id", () => {
    const payload = buildPickupPayload({
      season_id: "season-1",
      to_season_team_id: "st-a",
      player_id: "p1",
      destination_role: "substitute",
      is_captain: false,
      effective_at: "2026-09-03T00:00:00.000Z",
      summary: "summary",
      contract_mmr: 1500,
      contract_length_seasons: 2,
      contract_expires_after_season_id: null,
      breakout_threshold_mmr: null,
      notes: "notes",
    });

    expect(payload.transaction_batch_id).toBeTruthy();
    expect(payload.contract_mmr).toBe(1500);
    expect(payload.details).toEqual({});
  });
});
