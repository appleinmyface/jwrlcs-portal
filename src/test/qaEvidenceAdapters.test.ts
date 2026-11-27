/**
 * Focused tests for QA historical evidence adapters.
 *
 * Verifies that authoritative membership records (role, status, effective
 * dates) and player MMR are correctly converted into the typed evidence
 * consumed by the Second Man and Substitute selectors. Tests use small
 * synthetic snapshots that exercise role changes, contradictory records,
 * missing history, and starter/substitute separation.
 *
 * QA-only.
 */

import { describe, it, expect } from "vitest";
import {
  buildSecondManRosters,
  buildSubstituteRoleEvidence,
  resolvePlayerTeam,
} from "@/lib/league/qaEvidenceAdapters";
import type {
  PublicSnapshot,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";
import { buildIndexes } from "@/lib/supabase/publicSnapshotTypes";

function mkSnapshot(overrides: Partial<PublicSnapshot> = {}): PublicSnapshot {
  const base: any = {
    seasons: [{ id: "s1", name: "Test", season_number: 8 }],
    selectedSeasonId: "s1",
    teams: [{ id: "t1", abbreviation: "TM1" }],
    seasonTeams: [
      {
        id: "st1",
        season_id: "s1",
        team_id: "t1",
        group_code: "A",
        group_seed: 1,
        playoff_seed: null,
      },
      {
        id: "st2",
        season_id: "s1",
        team_id: "t1",
        group_code: "B",
        group_seed: 1,
        playoff_seed: null,
      },
    ],
    players: [],
    memberships: [],
    accounts: [],
    matches: [],
    games: [],
    stats: [],
    transactions: [],
  };
  return { ...base, ...overrides } as unknown as PublicSnapshot;
}

function mkIndexes(snap: PublicSnapshot): SnapshotIndexes {
  return buildIndexes(snap);
}

describe("buildSecondManRosters", () => {
  it("builds 3-starter rosters with MMR ordering and starterRank", () => {
    const snap = mkSnapshot({
      players: [
        mkPlayer("p1","A",1800)},
        mkPlayer("p2","B",1650)},
        mkPlayer("p3","C",1450)},
      ],
      memberships: [
        {
          id: "m1",
          season_id: "s1",
          season_team_id: "st1",
          player_id: "p1",
          membership_role: "starter",
          membership_status: "active",
          joined_at: "2026-09-01T00:00:00+00:00",
          ended_at: null,
          is_captain: false,
        },
        {
          id: "m2",
          season_id: "s1",
          season_team_id: "st1",
          player_id: "p2",
          membership_role: "starter",
          membership_status: "active",
          joined_at: "2026-09-01T00:00:00+00:00",
          ended_at: null,
          is_captain: false,
        },
        {
          id: "m3",
          season_id: "s1",
          season_team_id: "st1",
          player_id: "p3",
          membership_role: "starter",
          membership_status: "active",
          joined_at: "2026-09-01T00:00:00+00:00",
          ended_at: null,
          is_captain: false,
        },
      ],
    });
    const rosters = buildSecondManRosters(snap, mkIndexes(snap));
    expect(rosters).toHaveLength(1);
    const r = rosters[0];
    expect(r.seasonTeamId).toBe("st1");
    expect(r.starters).toHaveLength(3);
    // Sorted by MMR descending: p1 (1800), p2 (1650), p3 (1450)
    expect(r.starters[0].playerId).toBe("p1");
    expect(r.starters[0].mmr).toBe(1800);
    expect(r.starters[0].starterRank).toBe(1);
    expect(r.starters[1].playerId).toBe("p2");
    expect(r.starters[1].starterRank).toBe(2);
    expect(r.starters[2].playerId).toBe("p3");
    expect(r.starters[2].starterRank).toBe(3);
  });

  it("excludes ended memberships and non-starter roles", () => {
    const snap = mkSnapshot({
      players: [
        mkPlayer("p1","A",1800)},
        mkPlayer("p2","B",1600)},
        mkPlayer("p3","C",1500)},
        mkPlayer("p4","D",1400)},
      ],
      memberships: [
        {
          id: "m1",
          season_id: "s1",
          season_team_id: "st1",
          player_id: "p1",
          membership_role: "starter",
          membership_status: "active",
          joined_at: "2026-09-01T00:00:00+00:00",
          ended_at: "2026-10-15T00:00:00+00:00",
          is_captain: false,
        },
        {
          id: "m2",
          season_id: "s1",
          season_team_id: "st1",
          player_id: "p2",
          membership_role: "starter",
          membership_status: "active",
          joined_at: "2026-09-01T00:00:00+00:00",
          ended_at: null,
          is_captain: false,
        },
        {
          id: "m3",
          season_id: "s1",
          season_team_id: "st1",
          player_id: "p3",
          membership_role: "starter",
          membership_status: "active",
          joined_at: "2026-09-01T00:00:00+00:00",
          ended_at: null,
          is_captain: false,
        },
        {
          id: "m4",
          season_id: "s1",
          season_team_id: "st1",
          player_id: "p4",
          membership_role: "substitute",
          membership_status: "active",
          joined_at: "2026-09-01T00:00:00+00:00",
          ended_at: null,
          is_captain: false,
        },
      ],
    });
    const rosters = buildSecondManRosters(snap, mkIndexes(snap));
    // Only 2 active starters → excluded (needs exactly 3)
    expect(rosters).toHaveLength(0);
  });

  it("handles MMR ties by assigning starterRank to disambiguate", () => {
    const snap = mkSnapshot({
      players: [
        mkPlayer("p1","A",1800)},
        mkPlayer("p2","B",1800)},
        mkPlayer("p3","C",1500)},
      ],
      memberships: [
        {
          id: "m1",
          season_id: "s1",
          season_team_id: "st1",
          player_id: "p1",
          membership_role: "starter",
          membership_status: "active",
          joined_at: "2026-09-01T00:00:00+00:00",
          ended_at: null,
          is_captain: false,
        },
        {
          id: "m2",
          season_id: "s1",
          season_team_id: "st1",
          player_id: "p2",
          membership_role: "starter",
          membership_status: "active",
          joined_at: "2026-09-01T00:00:00+00:00",
          ended_at: null,
          is_captain: false,
        },
        {
          id: "m3",
          season_id: "s1",
          season_team_id: "st1",
          player_id: "p3",
          membership_role: "starter",
          membership_status: "active",
          joined_at: "2026-09-01T00:00:00+00:00",
          ended_at: null,
          is_captain: false,
        },
      ],
    });
    const rosters = buildSecondManRosters(snap, mkIndexes(snap));
    expect(rosters).toHaveLength(1);
    // Both p1 and p2 have MMR 1800. starterRank 1 and 2 are assigned
    // (the sort is stable so the order is deterministic but the key
    // property is that starterRank disambiguates the tie).
    const top = rosters[0].starters.filter((s) => s.mmr === 1800);
    expect(top).toHaveLength(2);
    expect(new Set(top.map((s) => s.starterRank))).toEqual(new Set([1, 2]));
  });

  it("missing MMR defaults to 0 without crashing", () => {
    const snap = mkSnapshot({
      players: [
        mkPlayer("p1","A",null)},
        mkPlayer("p2","B",1600)},
        mkPlayer("p3","C",1500)},
      ],
      memberships: [
        {
          id: "m1",
          season_id: "s1",
          season_team_id: "st1",
          player_id: "p1",
          membership_role: "starter",
          membership_status: "active",
          joined_at: "2026-09-01T00:00:00+00:00",
          ended_at: null,
          is_captain: false,
        },
        {
          id: "m2",
          season_id: "s1",
          season_team_id: "st1",
          player_id: "p2",
          membership_role: "starter",
          membership_status: "active",
          joined_at: "2026-09-01T00:00:00+00:00",
          ended_at: null,
          is_captain: false,
        },
        {
          id: "m3",
          season_id: "s1",
          season_team_id: "st1",
          player_id: "p3",
          membership_role: "starter",
          membership_status: "active",
          joined_at: "2026-09-01T00:00:00+00:00",
          ended_at: null,
          is_captain: false,
        },
      ],
    });
    const rosters = buildSecondManRosters(snap, mkIndexes(snap));
    expect(rosters).toHaveLength(1);
    const p1 = rosters[0].starters.find((s) => s.playerId === "p1");
    expect(p1?.mmr).toBe(0);
    // p1 (0 MMR) should be the lowest → starterRank 3
    expect(p1?.starterRank).toBe(3);
  });
});

describe("buildSubstituteRoleEvidence", () => {
  function mkGameSnap(opts: {
    players?: any[];
    memberships?: any[];
    games?: any[];
    matches?: any[];
    stats?: any[];
  }): PublicSnapshot {
    return mkSnapshot({
      players: opts.players ?? [],
      memberships: opts.memberships ?? [],
      games: opts.games ?? [],
      matches: opts.matches ?? [],
      stats: opts.stats ?? [],
    });
  }

  it("resolves substitute role at game time from effective memberships", () => {
    const snap = mkGameSnap({
      players: [
        mkPlayer("p1","A",1500)},
        mkPlayer("p2","B",1500)},
        mkPlayer("p3","C",1500)},
      ],
      memberships: [
        {
          id: "m1",
          season_id: "s1",
          season_team_id: "st1",
          player_id: "p1",
          membership_role: "substitute",
          membership_status: "active",
          joined_at: "2026-09-01T00:00:00+00:00",
          ended_at: null,
          is_captain: false,
        },
        {
          id: "m2",
          season_id: "s1",
          season_team_id: "st1",
          player_id: "p2",
          membership_role: "starter",
          membership_status: "active",
          joined_at: "2026-09-01T00:00:00+00:00",
          ended_at: null,
          is_captain: false,
        },
        {
          id: "m3",
          season_id: "s1",
          season_team_id: "st1",
          player_id: "p3",
          membership_role: "starter",
          membership_status: "active",
          joined_at: "2026-09-01T00:00:00+00:00",
          ended_at: null,
          is_captain: false,
        },
      ],
      matches: [
        {
          id: "mt1",
          season_id: "s1",
          phase: "regular",
          status: "completed",
          publication_state: "published",
          home_season_team_id: "st1",
          away_season_team_id: "st2",
          group_code: "A",
        },
      ],
      games: [
        {
          id: "g1",
          match_id: "mt1",
          status: "completed",
          publication_state: "published",
          played_at: "2026-10-01T00:00:00+00:00",
          blue_score: 6,
          orange_score: 5,
          blue_season_team_id: "st1",
          orange_season_team_id: "st2",
        },
        {
          id: "g2",
          match_id: "mt1",
          status: "completed",
          publication_state: "published",
          played_at: "2026-10-01T01:00:00+00:00",
          blue_score: 6,
          orange_score: 5,
          blue_season_team_id: "st1",
          orange_season_team_id: "st2",
        },
      ],
      stats: [
        {
          id: "r1",
          game_id: "g1",
          player_id: "p1",
          season_team_id: "st1",
          goals: 1,
          assists: 0,
          saves: 0,
          score: 100,
          shots: 2,
          demolitions_inflicted: 0,
          demolitions_inflicted_source: null,
        },
        {
          id: "r2",
          game_id: "g2",
          player_id: "p1",
          season_team_id: "st1",
          goals: 1,
          assists: 0,
          saves: 0,
          score: 100,
          shots: 2,
          demolitions_inflicted: 0,
          demolitions_inflicted_source: null,
        },
        {
          id: "r3",
          game_id: "g1",
          player_id: "p2",
          season_team_id: "st1",
          goals: 1,
          assists: 0,
          saves: 0,
          score: 100,
          shots: 2,
          demolitions_inflicted: 0,
          demolitions_inflicted_source: null,
        },
      ],
    });
    const evidence = buildSubstituteRoleEvidence(snap, mkIndexes(snap));
    // p1 was a substitute in both g1 and g2
    expect(evidence.byPlayer.get("p1")?.size).toBe(2);
    // p2 was a starter — not in evidence
    expect(evidence.byPlayer.has("p2")).toBe(false);
  });

  it("excludes starter appearances even when current role changed to substitute", () => {
    // p1 started as starter, then switched to substitute mid-season.
    // At game time (before switch), p1 should NOT count as substitute.
    const snap = mkGameSnap({
      players: [mkPlayer("p1","A",1500)}],
      memberships: [
        // p1 was starter Sep 1 – Oct 10, then substitute Oct 11 onwards
        {
          id: "m1",
          season_id: "s1",
          season_team_id: "st1",
          player_id: "p1",
          membership_role: "starter",
          membership_status: "active",
          joined_at: "2026-09-01T00:00:00+00:00",
          ended_at: "2026-10-10T00:00:00+00:00",
          is_captain: false,
        },
        {
          id: "m2",
          season_id: "s1",
          season_team_id: "st1",
          player_id: "p1",
          membership_role: "substitute",
          membership_status: "active",
          joined_at: "2026-10-11T00:00:00+00:00",
          ended_at: null,
          is_captain: false,
        },
      ],
      matches: [
        {
          id: "mt1",
          season_id: "s1",
          phase: "regular",
          status: "completed",
          publication_state: "published",
          home_season_team_id: "st1",
          away_season_team_id: "st2",
          group_code: "A",
        },
      ],
      games: [
        // g1 played Oct 5 — p1 was still a starter
        {
          id: "g1",
          match_id: "mt1",
          status: "completed",
          publication_state: "published",
          played_at: "2026-10-05T00:00:00+00:00",
          blue_score: 6,
          orange_score: 5,
          blue_season_team_id: "st1",
          orange_season_team_id: "st2",
        },
        // g2 played Oct 15 — p1 is now a substitute
        {
          id: "g2",
          match_id: "mt1",
          status: "completed",
          publication_state: "published",
          played_at: "2026-10-15T00:00:00+00:00",
          blue_score: 6,
          orange_score: 5,
          blue_season_team_id: "st1",
          orange_season_team_id: "st2",
        },
      ],
      stats: [
        {
          id: "r1",
          game_id: "g1",
          player_id: "p1",
          season_team_id: "st1",
          goals: 1,
          assists: 0,
          saves: 0,
          score: 100,
          shots: 2,
          demolitions_inflicted: 0,
          demolitions_inflicted_source: null,
        },
        {
          id: "r2",
          game_id: "g2",
          player_id: "p1",
          season_team_id: "st1",
          goals: 1,
          assists: 0,
          saves: 0,
          score: 100,
          shots: 2,
          demolitions_inflicted: 0,
          demolitions_inflicted_source: null,
        },
      ],
    });
    const evidence = buildSubstituteRoleEvidence(snap, mkIndexes(snap));
    // p1 should only count g2 (when they were a substitute), not g1
    expect(evidence.byPlayer.get("p1")?.has("g1")).toBe(false);
    expect(evidence.byPlayer.get("p1")?.has("g2")).toBe(true);
    expect(evidence.byPlayer.get("p1")?.size).toBe(1);
  });

  it("excludes unpublished, incomplete, and playoff games", () => {
    const snap = mkGameSnap({
      players: [mkPlayer("p1","A",1500)}],
      memberships: [
        {
          id: "m1",
          season_id: "s1",
          season_team_id: "st1",
          player_id: "p1",
          membership_role: "substitute",
          membership_status: "active",
          joined_at: "2026-09-01T00:00:00+00:00",
          ended_at: null,
          is_captain: false,
        },
      ],
      matches: [
        {
          id: "mt1",
          season_id: "s1",
          phase: "regular",
          status: "completed",
          publication_state: "published",
          home_season_team_id: "st1",
          away_season_team_id: "st2",
          group_code: "A",
        },
        {
          id: "mt2",
          season_id: "s1",
          phase: "playoff",
          status: "completed",
          publication_state: "published",
          home_season_team_id: "st1",
          away_season_team_id: "st2",
          group_code: "A",
        },
        {
          id: "mt3",
          season_id: "s1",
          phase: "regular",
          status: "completed",
          publication_state: "draft",
          home_season_team_id: "st1",
          away_season_team_id: "st2",
          group_code: "A",
        },
      ],
      games: [
        {
          id: "g1",
          match_id: "mt1",
          status: "completed",
          publication_state: "published",
          played_at: "2026-10-01T00:00:00+00:00",
          blue_score: 6,
          orange_score: 5,
          blue_season_team_id: "st1",
          orange_season_team_id: "st2",
        },
        {
          id: "g2",
          match_id: "mt2",
          status: "completed",
          publication_state: "published",
          played_at: "2026-10-01T00:00:00+00:00",
          blue_score: 6,
          orange_score: 5,
          blue_season_team_id: "st1",
          orange_season_team_id: "st2",
        },
        {
          id: "g3",
          match_id: "mt3",
          status: "completed",
          publication_state: "draft",
          played_at: "2026-10-01T00:00:00+00:00",
          blue_score: 6,
          orange_score: 5,
          blue_season_team_id: "st1",
          orange_season_team_id: "st2",
        },
        {
          id: "g4",
          match_id: "mt1",
          status: "in_progress",
          publication_state: "published",
          played_at: "2026-10-01T00:00:00+00:00",
          blue_score: 6,
          orange_score: 5,
          blue_season_team_id: "st1",
          orange_season_team_id: "st2",
        },
      ],
      stats: [
        {
          id: "r1",
          game_id: "g1",
          player_id: "p1",
          season_team_id: "st1",
          goals: 1,
          assists: 0,
          saves: 0,
          score: 100,
          shots: 2,
          demolitions_inflicted: 0,
          demolitions_inflicted_source: null,
        },
        {
          id: "r2",
          game_id: "g2",
          player_id: "p1",
          season_team_id: "st1",
          goals: 1,
          assists: 0,
          saves: 0,
          score: 100,
          shots: 2,
          demolitions_inflicted: 0,
          demolitions_inflicted_source: null,
        },
        {
          id: "r3",
          game_id: "g3",
          player_id: "p1",
          season_team_id: "st1",
          goals: 1,
          assists: 0,
          saves: 0,
          score: 100,
          shots: 2,
          demolitions_inflicted: 0,
          demolitions_inflicted_source: null,
        },
        {
          id: "r4",
          game_id: "g4",
          player_id: "p1",
          season_team_id: "st1",
          goals: 1,
          assists: 0,
          saves: 0,
          score: 100,
          shots: 2,
          demolitions_inflicted: 0,
          demolitions_inflicted_source: null,
        },
      ],
    });
    const evidence = buildSubstituteRoleEvidence(snap, mkIndexes(snap));
    // Only g1 should count (published, completed, regular season)
    expect(evidence.byPlayer.get("p1")?.size).toBe(1);
    expect(evidence.byPlayer.get("p1")?.has("g1")).toBe(true);
  });

  it("returns empty evidence when no substitute memberships exist", () => {
    const snap = mkGameSnap({
      players: [mkPlayer("p1","A",1500)}],
      memberships: [
        {
          id: "m1",
          season_id: "s1",
          season_team_id: "st1",
          player_id: "p1",
          membership_role: "starter",
          membership_status: "active",
          joined_at: "2026-09-01T00:00:00+00:00",
          ended_at: null,
          is_captain: false,
        },
      ],
      matches: [
        {
          id: "mt1",
          season_id: "s1",
          phase: "regular",
          status: "completed",
          publication_state: "published",
          home_season_team_id: "st1",
          away_season_team_id: "st2",
          group_code: "A",
        },
      ],
      games: [
        {
          id: "g1",
          match_id: "mt1",
          status: "completed",
          publication_state: "published",
          played_at: "2026-10-01T00:00:00+00:00",
          blue_score: 6,
          orange_score: 5,
          blue_season_team_id: "st1",
          orange_season_team_id: "st2",
        },
      ],
      stats: [
        {
          id: "r1",
          game_id: "g1",
          player_id: "p1",
          season_team_id: "st1",
          goals: 1,
          assists: 0,
          saves: 0,
          score: 100,
          shots: 2,
          demolitions_inflicted: 0,
          demolitions_inflicted_source: null,
        },
      ],
    });
    const evidence = buildSubstituteRoleEvidence(snap, mkIndexes(snap));
    expect(evidence.byPlayer.size).toBe(0);
  });

  it("resolves role for the correct season_team_id only", () => {
    // p1 is a substitute for st1 but a starter for st2. Only appearances
    // for st1 should count as substitute appearances.
    const snap = mkSnapshot({
      teams: [
        { id: "t1", abbreviation: "TM1" },
        { id: "t2", abbreviation: "TM2" },
      ],
      seasonTeams: [
        {
          id: "st1",
          season_id: "s1",
          team_id: "t1",
          group_code: "A",
          group_seed: 1,
          playoff_seed: null,
        },
        {
          id: "st2",
          season_id: "s1",
          team_id: "t2",
          group_code: "B",
          group_seed: 1,
          playoff_seed: null,
        },
      ],
      players: [mkPlayer("p1","A",1500)}],
      memberships: [
        {
          id: "m1",
          season_id: "s1",
          season_team_id: "st1",
          player_id: "p1",
          membership_role: "substitute",
          membership_status: "active",
          joined_at: "2026-09-01T00:00:00+00:00",
          ended_at: null,
          is_captain: false,
        },
        {
          id: "m2",
          season_id: "s1",
          season_team_id: "st2",
          player_id: "p1",
          membership_role: "starter",
          membership_status: "active",
          joined_at: "2026-11-01T00:00:00+00:00",
          ended_at: null,
          is_captain: false,
        },
      ],
      matches: [
        {
          id: "mt1",
          season_id: "s1",
          phase: "regular",
          status: "completed",
          publication_state: "published",
          home_season_team_id: "st1",
          away_season_team_id: "st2",
          group_code: "A",
        },
      ],
      games: [
        {
          id: "g1",
          match_id: "mt1",
          status: "completed",
          publication_state: "published",
          played_at: "2026-10-01T00:00:00+00:00",
          blue_score: 6,
          orange_score: 5,
          blue_season_team_id: "st1",
          orange_season_team_id: "st2",
        },
      ],
      stats: [
        // p1 appears for st1 as sub
        {
          id: "r1",
          game_id: "g1",
          player_id: "p1",
          season_team_id: "st1",
          goals: 1,
          assists: 0,
          saves: 0,
          score: 100,
          shots: 2,
          demolitions_inflicted: 0,
          demolitions_inflicted_source: null,
        },
      ],
    });
    const evidence = buildSubstituteRoleEvidence(snap, mkIndexes(snap));
    expect(evidence.byPlayer.get("p1")?.size).toBe(1);
    expect(evidence.byPlayer.get("p1")?.has("g1")).toBe(true);
  });
});

describe("resolvePlayerTeam", () => {
  it("returns the single team when player appeared for one team", () => {
    const snap = mkSnapshot({
      stats: [
        {
          game_id: "g1",
          player_id: "p1",
          season_team_id: "st1",
          goals: 1,
          assists: 0,
          saves: 0,
          score: 100,
          shots: 2,
        },
        {
          game_id: "g2",
          player_id: "p1",
          season_team_id: "st1",
          goals: 1,
          assists: 0,
          saves: 0,
          score: 100,
          shots: 2,
        },
      ],
    });
    expect(resolvePlayerTeam(snap, "p1")).toBe("st1");
  });

  it("returns null for multi-team (ambiguous transfer) attribution", () => {
    const snap = mkSnapshot({
      stats: [
        {
          game_id: "g1",
          player_id: "p1",
          season_team_id: "st1",
          goals: 1,
          assists: 0,
          saves: 0,
          score: 100,
          shots: 2,
        },
        {
          game_id: "g2",
          player_id: "p1",
          season_team_id: "st2",
          goals: 1,
          assists: 0,
          saves: 0,
          score: 100,
          shots: 2,
        },
      ],
    });
    expect(resolvePlayerTeam(snap, "p1")).toBeNull();
  });
});
