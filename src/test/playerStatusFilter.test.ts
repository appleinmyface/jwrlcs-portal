/**
 * Player status filter — focused behavioral tests.
 *
 * Verifies:
 *  - Captains Only: captains in the selected season.
 *  - Free Agents Only: eligible players without an active team membership this
 *    season (historical / other-season memberships do NOT misclassify).
 *  - Active Players Only: current active starters + substitutes (captains
 *    included); coach-only and former (ended / non-active) excluded.
 *  - All Players: no filtering.
 *  - Deduplication by player ID (one row per player).
 *  - Season switching reclassifies correctly.
 */
import { describe, it, expect } from "vitest";
import {
  buildIndexes,
  type PublicSnapshot,
} from "@/lib/supabase/publicSnapshotTypes";
import {
  resolvePlayerRosterStatus,
  matchesPlayerStatus,
  isCurrentMembership,
  DEFAULT_PLAYER_STATUS,
  PLAYER_STATUS_OPTIONS,
  type PlayerStatus,
} from "@/lib/league/playerStatusFilter";

const SEASON = "s8";
const OTHER_SEASON = "s7";

function mkSnapshot(memberships: PublicSnapshot["memberships"]): {
  snap: PublicSnapshot;
  indexes: ReturnType<typeof buildIndexes>;
} {
  const snap: PublicSnapshot = {
    seasons: [
      { id: SEASON, name: "Season 8", season_number: 8, status: "active" },
    ],
    selectedSeasonId: SEASON,
    teams: [],
    seasonTeams: [],
    players: [],
    accounts: [],
    memberships,
    matches: [],
    games: [],
    stats: [],
    transactions: [],
  };
  return { snap, indexes: buildIndexes(snap) };
}

function mem(
  playerId: string,
  overrides: Partial<PublicSnapshot["memberships"][number]> = {},
): PublicSnapshot["memberships"][number] {
  return {
    id: `m-${playerId}-${Math.random().toString(36).slice(2, 6)}`,
    season_id: SEASON,
    season_team_id: "st-1",
    player_id: playerId,
    membership_role: "starter",
    membership_status: "active",
    is_captain: false,
    joined_at: "2026-01-01",
    ended_at: null,
    ...overrides,
  };
}

describe("isCurrentMembership", () => {
  it("treats active + unended as current", () => {
    expect(isCurrentMembership(mem("p1"))).toBe(true);
  });
  it("excludes ended memberships", () => {
    expect(isCurrentMembership(mem("p1", { ended_at: "2026-02-01" }))).toBe(
      false,
    );
  });
  it("excludes non-active statuses", () => {
    expect(
      isCurrentMembership(mem("p1", { membership_status: "released" })),
    ).toBe(false);
  });
});

describe("resolvePlayerRosterStatus", () => {
  it("classifies a captain starter as captain + active", () => {
    const { indexes } = mkSnapshot([mem("cap", { is_captain: true })]);
    const rs = resolvePlayerRosterStatus("cap", indexes, SEASON);
    expect(rs.isCaptain).toBe(true);
    expect(rs.isActiveRoster).toBe(true);
    expect(rs.isFreeAgent).toBe(false);
  });

  it("classifies a substitute as active but not captain", () => {
    const { indexes } = mkSnapshot([
      mem("sub", { membership_role: "substitute" }),
    ]);
    const rs = resolvePlayerRosterStatus("sub", indexes, SEASON);
    expect(rs.isStarter).toBe(false);
    expect(rs.isSubstitute).toBe(true);
    expect(rs.isActiveRoster).toBe(true);
    expect(rs.isCaptain).toBe(false);
  });

  it("excludes coach-only from active roster", () => {
    const { indexes } = mkSnapshot([
      mem("coach", { membership_role: "coach" }),
    ]);
    const rs = resolvePlayerRosterStatus("coach", indexes, SEASON);
    expect(rs.isActiveRoster).toBe(false);
    // coach has an active membership, so NOT a free agent
    expect(rs.isFreeAgent).toBe(false);
  });

  it("excludes former (ended) memberships — treats as free agent", () => {
    const { indexes } = mkSnapshot([
      mem("former", { ended_at: "2026-03-01", membership_status: "active" }),
    ]);
    const rs = resolvePlayerRosterStatus("former", indexes, SEASON);
    expect(rs.isActiveRoster).toBe(false);
    expect(rs.isFreeAgent).toBe(true);
  });

  it("excludes non-active status memberships — treats as free agent", () => {
    const { indexes } = mkSnapshot([
      mem("released", { membership_status: "released" }),
    ]);
    const rs = resolvePlayerRosterStatus("released", indexes, SEASON);
    expect(rs.isFreeAgent).toBe(true);
  });

  it("classifies a player with no memberships as a free agent", () => {
    const { indexes } = mkSnapshot([]);
    const rs = resolvePlayerRosterStatus("ghost", indexes, SEASON);
    expect(rs.isFreeAgent).toBe(true);
    expect(rs.isActiveRoster).toBe(false);
  });

  it("does NOT misclassify a player using another season's membership", () => {
    const { indexes } = mkSnapshot([
      mem("p", { season_id: OTHER_SEASON, membership_role: "starter" }),
    ]);
    const rs = resolvePlayerRosterStatus("p", indexes, SEASON);
    // Other-season membership must not count as active this season.
    expect(rs.isActiveRoster).toBe(false);
    expect(rs.isFreeAgent).toBe(true);
  });

  it("prefers the current active membership over a historical one", () => {
    const { indexes } = mkSnapshot([
      mem("p", { ended_at: "2026-02-01", membership_role: "starter" }),
      mem("p", { membership_role: "substitute" }),
    ]);
    const rs = resolvePlayerRosterStatus("p", indexes, SEASON);
    expect(rs.isSubstitute).toBe(true);
    expect(rs.isActiveRoster).toBe(true);
  });
});

describe("matchesPlayerStatus", () => {
  const captain = {
    isCaptain: true,
    isStarter: true,
    isSubstitute: false,
    isActiveRoster: true,
    isFreeAgent: false,
  };
  const sub = {
    isCaptain: false,
    isStarter: false,
    isSubstitute: true,
    isActiveRoster: true,
    isFreeAgent: false,
  };
  const coach = {
    isCaptain: false,
    isStarter: false,
    isSubstitute: false,
    isActiveRoster: false,
    isFreeAgent: false,
  };
  const fa = {
    isCaptain: false,
    isStarter: false,
    isSubstitute: false,
    isActiveRoster: false,
    isFreeAgent: true,
  };

  const cases: [
    ReturnType<typeof resolvePlayerRosterStatus>,
    PlayerStatus,
    boolean,
  ][] = [
    [captain, "all", true],
    [captain, "captains", true],
    [captain, "active", true],
    [captain, "freeAgents", false],
    [sub, "captains", false],
    [sub, "active", true],
    [sub, "freeAgents", false],
    [coach, "active", false],
    [coach, "freeAgents", false],
    [fa, "freeAgents", true],
    [fa, "active", false],
    [fa, "all", true],
  ];
  for (const [rs, filter, expected] of cases) {
    it(`${filter} matches captain=${rs.isCaptain} active=${rs.isActiveRoster} fa=${rs.isFreeAgent} → ${expected}`, () => {
      expect(matchesPlayerStatus(rs, filter)).toBe(expected);
    });
  }
});

describe("player status options", () => {
  it("defaults to All Players", () => {
    expect(DEFAULT_PLAYER_STATUS).toBe("all");
  });
  it("exposes the four required options in order", () => {
    expect(PLAYER_STATUS_OPTIONS.map((o) => o.label)).toEqual([
      "All Players",
      "Captains Only",
      "Free Agents Only",
      "Active Players Only",
    ]);
  });
});

describe("deduplication by player ID", () => {
  it("a player with two active memberships is still a single active classification", () => {
    const { indexes } = mkSnapshot([
      mem("p", { season_team_id: "st-1", membership_role: "starter" }),
      mem("p", { season_team_id: "st-2", membership_role: "substitute" }),
    ]);
    const rs = resolvePlayerRosterStatus("p", indexes, SEASON);
    expect(rs.isStarter).toBe(true);
    expect(rs.isSubstitute).toBe(true);
    expect(rs.isActiveRoster).toBe(true);
  });
});

describe("season switching", () => {
  it("reclassifies when the selected season changes", () => {
    // Player is a starter in s8 but had only an ended membership in s7.
    const memberships = [
      mem("p", { season_id: SEASON, membership_role: "starter" }),
      mem("p", {
        season_id: OTHER_SEASON,
        ended_at: "2025-12-01",
        membership_role: "starter",
      }),
    ];
    const { indexes } = mkSnapshot(memberships);
    const inS8 = resolvePlayerRosterStatus("p", indexes, SEASON);
    const inS7 = resolvePlayerRosterStatus("p", indexes, OTHER_SEASON);
    expect(inS8.isActiveRoster).toBe(true);
    expect(inS7.isActiveRoster).toBe(false);
    expect(inS7.isFreeAgent).toBe(true);
  });
});
