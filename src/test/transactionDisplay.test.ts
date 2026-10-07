/**
 * Unit tests for public transaction display helpers.
 *
 * Verifies entity resolution (never UUID fallback), trade batch grouping,
 * multi-player trade grouping, signings with null source teams, and friendly
 * date formatting.
 */
import { describe, it, expect } from "vitest";
import {
  groupTransactionsByBatch,
  resolveTransactionBatch,
  friendlyTransactionType,
  isTradeType,
  formatTransactionDate,
} from "@/lib/league/transactionDisplay";
import type {
  PubTransaction,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";

function makeIndexes(): SnapshotIndexes {
  const team1 = {
    id: "team-1",
    name: "Eternity",
    slug: "eternity",
    abbreviation: "ETN",
    logo_url: "https://e.png",
    primary_color: "#1e90ff",
    secondary_color: null,
  };
  const team2 = {
    id: "team-2",
    name: "Banana Mancakes",
    slug: "banana-mancakes",
    abbreviation: "BMC",
    logo_url: "https://b.png",
    primary_color: "#ffd700",
    secondary_color: null,
  };
  const teamsById = new Map([
    ["team-1", team1],
    ["team-2", team2],
  ]);
  const st1 = {
    id: "st-1",
    season_id: "s1",
    team_id: "team-1",
    group_code: null,
    group_seed: null,
    playoff_seed: null,
  };
  const st2 = {
    id: "st-2",
    season_id: "s1",
    team_id: "team-2",
    group_code: null,
    group_seed: null,
    playoff_seed: null,
  };
  const seasonTeamsById = new Map([
    ["st-1", st1],
    ["st-2", st2],
  ]);
  const p1 = {
    id: "p1",
    display_name: "Wolf",
    slug: "wolf",
    discord_username: null,
    official_jwrl_rating: 1700,
    country_code: null,
  };
  const p2 = {
    id: "p2",
    display_name: "Gigan",
    slug: "gigan",
    discord_username: null,
    official_jwrl_rating: 1650,
    country_code: null,
  };
  const playersById = new Map([
    ["p1", p1],
    ["p2", p2],
  ]);
  const empty = new Map<string, never>();
  return {
    seasonsById: new Map(),
    teamsById,
    seasonTeamsById,
    playersById,
    accountsByPlayerId: empty,
    membershipsByPlayerId: empty,
    membershipsBySeasonTeamId: empty,
    matchesById: new Map(),
    matchesBySeasonTeamId: empty,
    gamesById: new Map(),
    gamesByMatchId: empty,
    statisticsByGameId: empty,
    statisticsByPlayerId: empty,
    statisticsBySeasonTeamId: empty,
  } as SnapshotIndexes;
}

const indexes = makeIndexes();

function tx(over: Partial<PubTransaction>): PubTransaction {
  return {
    id: "t-" + Math.random().toString(36).slice(2),
    season_id: "s1",
    effective_at: "2026-09-03T12:00:00.000Z",
    transaction_type: "trade",
    player_id: null,
    from_season_team_id: null,
    to_season_team_id: null,
    publication_state: "published",
    published_at: "2026-09-03T12:00:00.000Z",
    summary: null,
    details: null,
    transaction_batch_id: "batch-1",
    ...over,
  };
}

describe("friendlyTransactionType", () => {
  it("maps known types to friendly labels", () => {
    expect(friendlyTransactionType("trade")).toBe("Trade");
    expect(friendlyTransactionType("signing")).toBe("Signing");
    expect(friendlyTransactionType("coach_add")).toBe("Coach Added");
  });
  it("falls back to Other for unknown types", () => {
    expect(friendlyTransactionType("unknown")).toBe("Other");
    expect(friendlyTransactionType("")).toBe("Other");
  });
});

describe("isTradeType", () => {
  it("detects trades case-insensitively", () => {
    expect(isTradeType("trade")).toBe(true);
    expect(isTradeType("TRADE")).toBe(true);
    expect(isTradeType("signing")).toBe(false);
  });
});

describe("groupTransactionsByBatch", () => {
  it("groups rows by transaction_batch_id", () => {
    const rows = [
      tx({ id: "a", transaction_batch_id: "b1" }),
      tx({ id: "b", transaction_batch_id: "b1" }),
      tx({ id: "c", transaction_batch_id: "b2" }),
    ];
    const groups = groupTransactionsByBatch(rows);
    expect(groups).toHaveLength(2);
    expect(groups[0]).toHaveLength(2);
    expect(groups[1]).toHaveLength(1);
  });
});

describe("resolveTransactionBatch", () => {
  it("resolves a 1-for-1 trade into one card with two teams", () => {
    const rows = [
      tx({
        player_id: "p1",
        from_season_team_id: "st-1",
        to_season_team_id: "st-2",
      }),
      tx({
        player_id: "p2",
        from_season_team_id: "st-2",
        to_season_team_id: "st-1",
      }),
    ];
    const batch = resolveTransactionBatch(rows, indexes);
    expect(batch.isTrade).toBe(true);
    expect(batch.typeLabel).toBe("Trade");
    expect(batch.teams).toHaveLength(2);
    expect(batch.movements).toHaveLength(2);
    // Each team receives exactly one player.
    expect(batch.receivedByTeam).toHaveLength(2);
    const eternity = batch.receivedByTeam.find(
      (g) => g.team.seasonTeamId === "st-1",
    );
    expect(eternity?.players[0].name).toBe("Gigan");
  });

  it("resolves a multi-player trade grouping received players by team", () => {
    const rows = [
      tx({
        player_id: "p1",
        from_season_team_id: "st-1",
        to_season_team_id: "st-2",
      }),
      tx({
        player_id: "p2",
        from_season_team_id: "st-2",
        to_season_team_id: "st-1",
      }),
      tx({
        id: "extra",
        player_id: "p2",
        from_season_team_id: "st-2",
        to_season_team_id: "st-1",
      }),
    ];
    const batch = resolveTransactionBatch(rows, indexes);
    expect(batch.movements).toHaveLength(3);
    const eternity = batch.receivedByTeam.find(
      (g) => g.team.seasonTeamId === "st-1",
    );
    expect(eternity?.players).toHaveLength(2);
  });

  it("renders a signing with null source team as Free Agent → Team", () => {
    const rows = [
      tx({
        transaction_type: "signing",
        player_id: "p1",
        from_season_team_id: null,
        to_season_team_id: "st-1",
        details: { destination_role: "substitute" },
      }),
    ];
    const batch = resolveTransactionBatch(rows, indexes);
    expect(batch.isTrade).toBe(false);
    expect(batch.typeLabel).toBe("Signing");
    expect(batch.movements[0].fromTeam).toBeNull();
    expect(batch.movements[0].toTeam?.name).toBe("Eternity");
    expect(batch.movements[0].role).toBe("substitute");
  });

  it("never uses a UUID as a display fallback for unresolved entities", () => {
    const rows = [
      tx({
        player_id: "does-not-exist",
        from_season_team_id: "st-1",
        to_season_team_id: "also-missing",
      }),
    ];
    const batch = resolveTransactionBatch(rows, indexes);
    expect(batch.movements[0].player.name).toBe("Unknown player");
    expect(batch.movements[0].toTeam).toBeNull();
  });
});

describe("formatTransactionDate", () => {
  it("formats an ISO timestamp to a localized date", () => {
    const out = formatTransactionDate("2026-09-03T12:00:00.000Z");
    expect(out).toMatch(/2026/);
    expect(out).not.toContain("T");
  });
  it("returns empty string for null", () => {
    expect(formatTransactionDate(null)).toBe("");
  });
});
