import { describe, expect, it } from "vitest";
import { seasonAwardEvidence } from "@/lib/league/awardEvidence";
import {
  groupTransactionsByBatch,
  resolveTransactionBatch,
} from "@/lib/league/transactionDisplay";
import {
  buildIndexes,
  type PubMembership,
  type PubTransaction,
} from "@/lib/supabase/publicSnapshotTypes";
import { postseasonFixture } from "./postseasonFixture";

const joined = "2026-01-01T00:00:00Z";
const revision = "2026-02-01T00:00:00.000020Z";
const lock = "2026-10-03T00:00:00Z";
const closed = "2026-10-04T01:00:00.123440Z";
const boundary = "2026-10-04T01:00:00.123456Z";

function member(id: string, role: string): PubMembership {
  return {
    id,
    player_id: id,
    season_id: "s1",
    season_team_id: "A0",
    membership_role: role,
    membership_status: "active",
    is_captain: false,
    joined_at: joined,
    ended_at: null,
    updated_at: revision,
  };
}

function swapHistory() {
  const { snap } = postseasonFixture();
  snap.seasons[0].roster_lock_at = lock;
  const incoming = member("A0-0", "substitute");
  const outgoing = member("A0-1", "starter");
  snap.memberships = [
    incoming,
    outgoing,
    member("A0-2", "starter"),
    member("extra-starter", "starter"),
  ];
  snap.players.push({ ...snap.players[0], id: "extra-starter" });
  for (const player of snap.players) {
    player.official_jwrl_rating = 1500;
    player.updated_at = joined;
  }
  for (const old of [incoming, outgoing]) {
    const next = {
      ...old,
      id: old.id + "-next",
      membership_role: old === incoming ? "starter" : "substitute",
      joined_at: boundary,
      updated_at: closed,
    };
    const receipt: PubTransaction = {
      id: old.id + "-tx",
      season_id: old.season_id,
      transaction_type: "substitution",
      transaction_batch_id: "swap-batch",
      player_id: old.player_id,
      from_season_team_id: null,
      to_season_team_id: old.season_team_id,
      roster_membership_id: next.id,
      effective_at: boundary,
      publication_state: "published",
      published_at: boundary,
      summary: null,
      details: {
        action: "roster_role_swap",
        previous_membership_id: old.id,
        previous_role: old.membership_role,
        destination_role: next.membership_role,
        previous_revision: old.updated_at,
        closed_revision: closed,
      },
    };
    Object.assign(old, {
      ended_at: boundary,
      updated_at: closed,
      membership_status: "inactive",
    });
    snap.memberships.push(next);
    snap.transactions.push(receipt);
  }
  snap.games[0].played_at = "2026-10-04T01:00:00.123455Z";
  snap.games[1].played_at = boundary;
  return { snap, incoming, outgoing };
}

describe("role swaps in the published season", () => {
  it("preserves past substitute games and frozen Second Man starters, and switches roles at the exact boundary", () => {
    const { snap, incoming, outgoing } = swapHistory();
    const ix = buildIndexes(snap);
    const e = seasonAwardEvidence(snap, ix);
    const [before, after] = snap.games;
    expect(
      e.roleEvidence.byPlayer.get(incoming.player_id)?.has(before.id),
    ).toBe(true);
    expect(e.roleEvidence.byPlayer.get(incoming.player_id)?.has(after.id)).toBe(
      false,
    );
    expect(
      e.roleEvidence.byPlayer.get(outgoing.player_id)?.has(before.id),
    ).toBe(false);
    expect(e.roleEvidence.byPlayer.get(outgoing.player_id)?.has(after.id)).toBe(
      true,
    );
    expect(
      e.rosters
        .find((t) => t.seasonTeamId === "A0")
        ?.starters.map((s) => s.playerId)
        .sort(),
    ).toEqual(["A0-1", "A0-2", "extra-starter"]);

    const batches = groupTransactionsByBatch(snap.transactions);
    expect(batches).toHaveLength(1);
    const batch = resolveTransactionBatch(batches[0], ix);
    expect(batch.isRoleSwap).toBe(true);
    expect(batch.movements.map((m) => m.role)).toEqual([
      "starter",
      "substitute",
    ]);
  });

  it("withholds old role evidence after a correction, mismatched successor or unpublished receipt", () => {
    for (const change of ["revision", "successor", "publication"] as const) {
      const { snap, incoming } = swapHistory();
      snap.games[0].played_at = "2026-10-02T00:00:00Z";
      if (change === "revision")
        incoming.updated_at = "2026-10-04T01:00:00.123441Z";
      if (change === "successor")
        snap.transactions[0].roster_membership_id = snap.memberships[1].id;
      if (change === "publication")
        snap.transactions[0].publication_state = "draft";
      const e = seasonAwardEvidence(snap, buildIndexes(snap));
      expect(
        e.unknownRoles.get(incoming.player_id)?.has(snap.games[0].id),
      ).toBe(true);
    }
  });
});
