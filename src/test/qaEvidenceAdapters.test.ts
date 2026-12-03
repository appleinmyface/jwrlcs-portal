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

function mkPlayer(id: string, mmr: number | null) {
  return {
    id,
    display_name: id,
    slug: null,
    discord_username: null,
    official_jwrl_rating: mmr,
    country_code: null,
  };
}

function mkSnapshot(overrides: Partial<PublicSnapshot> = {}): PublicSnapshot {
  const base: PublicSnapshot = {
    seasons: [{ id: "s1", name: "Test", season_number: 8, status: "active" }],
    selectedSeasonId: "s1",
    teams: [{ id: "t1", name: "Team 1", slug: null, abbreviation: "TM1", logo_url: null, primary_color: null, secondary_color: null }],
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
  return { ...base, ...overrides };
}

function mkIndexes(snap: PublicSnapshot): SnapshotIndexes {
  return buildIndexes(snap);
}

function starterMem(
  id: string,
  team: string,
  player: string,
  role = "starter",
  status = "active",
  joined = "2026-09-01T00:00:00+00:00",
  ended: string | null = null,
) {
  return {
    id,
    season_id: "s1",
    season_team_id: team,
    player_id: player,
    membership_role: role,
    membership_status: status,
    joined_at: joined,
    ended_at: ended,
    is_captain: false,
  };
}

function gameRow(
  id: string,
  matchId: string,
  playedAt: string,
  blue: string,
  orange: string,
  pub = "published",
  status = "completed",
) {
  return {
    id,
    match_id: matchId,
    game_number: 1,
    blue_season_team_id: blue,
    orange_season_team_id: orange,
    blue_score: 6,
    orange_score: 5,
    winner_season_team_id: null,
    status,
    played_at: playedAt,
    duration_seconds: null,
    overtime_seconds: null,
    publication_state: pub,
  };
}

function statRow(id: string, game: string, player: string, team: string) {
  return {
    id,
    game_id: game,
    player_id: player,
    season_team_id: team,
    goals: 1,
    assists: 0,
    saves: 0,
    score: 100,
    shots: 2,
    is_mvp: false,
    demolitions_inflicted: 0,
    demolitions_inflicted_source: null,
  };
}

function regularMatch(id: string, home: string, away: string, group = "A") {
  return {
    id,
    season_id: "s1",
    match_code: "",
    phase: "regular",
    group_code: group,
    round_number: null,
    round_name: null,
    bracket_side: null,
    bracket_position: null,
    home_season_team_id: home,
    away_season_team_id: away,
    home_source_match_id: null,
    away_source_match_id: null,
    home_source_outcome: null,
    away_source_outcome: null,
    is_bracket_reset: false,
    best_of: 7,
    scheduled_at: null,
    status: "completed",
    home_series_wins: null,
    away_series_wins: null,
    winner_season_team_id: null,
    completed_at: null,
    publication_state: "published",
    notes: null,
  };
}

describe("buildSecondManRosters", () => {
  it("builds 3-starter rosters with MMR ordering (no invented starterRank)", () => {
    const snap = mkSnapshot({
      players: [
        mkPlayer("p1", 1800),
        mkPlayer("p2", 1650),
        mkPlayer("p3", 1450),
      ],
      memberships: [
        starterMem("m1", "st1", "p1"),
        starterMem("m2", "st1", "p2"),
        starterMem("m3", "st1", "p3"),
      ],
    });
    const rosters = buildSecondManRosters(snap, mkIndexes(snap));
    expect(rosters).toHaveLength(1);
    const r = rosters[0];
    expect(r.seasonTeamId).toBe("st1");
    expect(r.starters).toHaveLength(3);
    // No invented starterRank — MMR is the only ordering signal.
    for (const s of r.starters) {
      expect(s.starterRank).toBeUndefined();
    }
  });

  it("excludes ended memberships and non-starter roles", () => {
    const snap = mkSnapshot({
      players: [
        mkPlayer("p1", 1800),
        mkPlayer("p2", 1600),
        mkPlayer("p3", 1500),
        mkPlayer("p4", 1400),
      ],
      memberships: [
        starterMem(
          "m1",
          "st1",
          "p1",
          "starter",
          "active",
          "2026-09-01",
          "2026-10-15",
        ),
        starterMem("m2", "st1", "p2"),
        starterMem("m3", "st1", "p3"),
        starterMem("m4", "st1", "p4", "substitute"),
      ],
    });
    const rosters = buildSecondManRosters(snap, mkIndexes(snap));
    // Only 2 active starters → excluded (needs exactly 3)
    expect(rosters).toHaveLength(0);
  });

  it("does not invent starterRank for MMR ties; preserves both", () => {
    const snap = mkSnapshot({
      players: [
        mkPlayer("p1", 1800),
        mkPlayer("p2", 1800),
        mkPlayer("p3", 1500),
      ],
      memberships: [
        starterMem("m1", "st1", "p1"),
        starterMem("m2", "st1", "p2"),
        starterMem("m3", "st1", "p3"),
      ],
    });
    const rosters = buildSecondManRosters(snap, mkIndexes(snap));
    expect(rosters).toHaveLength(1);
    const top = rosters[0].starters.filter((s) => s.mmr === 1800);
    expect(top).toHaveLength(2);
    // No starterRank invented — the selector must treat this as ambiguous.
    for (const s of top) {
      expect(s.starterRank).toBeUndefined();
    }
  });

  it("keeps a team nomination unresolved when a starter has no recorded MMR", () => {
    const snap = mkSnapshot({
      players: [
        mkPlayer("p1", null),
        mkPlayer("p2", 1600),
        mkPlayer("p3", 1500),
      ],
      memberships: [
        starterMem("m1", "st1", "p1"),
        starterMem("m2", "st1", "p2"),
        starterMem("m3", "st1", "p3"),
      ],
    });
    const rosters = buildSecondManRosters(snap, mkIndexes(snap));
    expect(rosters).toHaveLength(0);
  });
});

describe("buildSubstituteRoleEvidence", () => {
  it("resolves an offset and microsecond swap boundary while ignoring proposed roles", () => {
    const swap = "2026-10-01T00:00:00.000002Z";
    const snap = mkSnapshot({
      memberships: [
        starterMem("old", "st1", "p", "substitute", "inactive", "2026-09-01T00:00:00Z", swap),
        starterMem("new", "st1", "p", "starter", "active", swap),
        starterMem("pending", "st1", "p", "substitute", "proposed"),
      ],
      matches: [regularMatch("m", "st1", "st2")],
      games: [
        gameRow("before", "m", "2026-09-30T20:00:00.000001-04:00", "st1", "st2"),
        gameRow("at", "m", swap, "st1", "st2"),
      ],
      stats: [statRow("r1", "before", "p", "st1"), statRow("r2", "at", "p", "st1")],
    });
    expect(buildSubstituteRoleEvidence(snap, mkIndexes(snap)).byPlayer.get("p")).toEqual(new Set(["before"]));
  });
  it("resolves substitute role at game time from effective memberships", () => {
    const snap = mkSnapshot({
      players: [
        mkPlayer("p1", 1500),
        mkPlayer("p2", 1500),
        mkPlayer("p3", 1500),
      ],
      memberships: [
        starterMem("m1", "st1", "p1", "substitute"),
        starterMem("m2", "st1", "p2", "starter"),
        starterMem("m3", "st1", "p3", "starter"),
      ],
      matches: [regularMatch("mt1", "st1", "st2")],
      games: [
        gameRow("g1", "mt1", "2026-10-01T00:00:00+00:00", "st1", "st2"),
        gameRow("g2", "mt1", "2026-10-01T01:00:00+00:00", "st1", "st2"),
      ],
      stats: [
        statRow("r1", "g1", "p1", "st1"),
        statRow("r2", "g2", "p1", "st1"),
        statRow("r3", "g1", "p2", "st1"),
      ],
    });
    const evidence = buildSubstituteRoleEvidence(snap, mkIndexes(snap));
    expect(evidence.byPlayer.get("p1")?.size).toBe(2);
    expect(evidence.byPlayer.has("p2")).toBe(false);
  });

  it("excludes starter appearances even when current role changed to substitute", () => {
    const snap = mkSnapshot({
      players: [mkPlayer("p1", 1500)],
      memberships: [
        starterMem(
          "m1",
          "st1",
          "p1",
          "starter",
          "active",
          "2026-09-01",
          "2026-10-10",
        ),
        starterMem(
          "m2",
          "st1",
          "p1",
          "substitute",
          "active",
          "2026-10-11",
          null,
        ),
      ],
      matches: [regularMatch("mt1", "st1", "st2")],
      games: [
        gameRow("g1", "mt1", "2026-10-05T00:00:00+00:00", "st1", "st2"),
        gameRow("g2", "mt1", "2026-10-15T00:00:00+00:00", "st1", "st2"),
      ],
      stats: [
        statRow("r1", "g1", "p1", "st1"),
        statRow("r2", "g2", "p1", "st1"),
      ],
    });
    const evidence = buildSubstituteRoleEvidence(snap, mkIndexes(snap));
    expect(evidence.byPlayer.get("p1")?.has("g1")).toBe(false);
    expect(evidence.byPlayer.get("p1")?.has("g2")).toBe(true);
    expect(evidence.byPlayer.get("p1")?.size).toBe(1);
  });

  it("excludes unpublished, incomplete, and playoff games", () => {
    const snap = mkSnapshot({
      players: [mkPlayer("p1", 1500)],
      memberships: [starterMem("m1", "st1", "p1", "substitute")],
      matches: [
        regularMatch("mt1", "st1", "st2"),
        { ...regularMatch("mt2", "st1", "st2"), phase: "playoff" },
        { ...regularMatch("mt3", "st1", "st2"), publication_state: "draft" },
      ],
      games: [
        gameRow("g1", "mt1", "2026-10-01T00:00:00+00:00", "st1", "st2"),
        gameRow("g2", "mt2", "2026-10-01T00:00:00+00:00", "st1", "st2"),
        gameRow(
          "g3",
          "mt3",
          "2026-10-01T00:00:00+00:00",
          "st1",
          "st2",
          "draft",
        ),
        gameRow(
          "g4",
          "mt1",
          "2026-10-01T00:00:00+00:00",
          "st1",
          "st2",
          "published",
          "in_progress",
        ),
      ],
      stats: [
        statRow("r1", "g1", "p1", "st1"),
        statRow("r2", "g2", "p1", "st1"),
        statRow("r3", "g3", "p1", "st1"),
        statRow("r4", "g4", "p1", "st1"),
      ],
    });
    const evidence = buildSubstituteRoleEvidence(snap, mkIndexes(snap));
    expect(evidence.byPlayer.get("p1")?.size).toBe(1);
    expect(evidence.byPlayer.get("p1")?.has("g1")).toBe(true);
  });

  it("returns empty evidence when no substitute memberships exist", () => {
    const snap = mkSnapshot({
      players: [mkPlayer("p1", 1500)],
      memberships: [starterMem("m1", "st1", "p1", "starter")],
      matches: [regularMatch("mt1", "st1", "st2")],
      games: [gameRow("g1", "mt1", "2026-10-01T00:00:00+00:00", "st1", "st2")],
      stats: [statRow("r1", "g1", "p1", "st1")],
    });
    const evidence = buildSubstituteRoleEvidence(snap, mkIndexes(snap));
    expect(evidence.byPlayer.size).toBe(0);
  });

  it("resolves role for the correct season_team_id only", () => {
    const snap = mkSnapshot({
      teams: [
        {
          id: "t1",
          name: "Team1",
          slug: null,
          abbreviation: "TM1",
          logo_url: null,
          primary_color: null,
          secondary_color: null,
        },
        {
          id: "t2",
          name: "Team2",
          slug: null,
          abbreviation: "TM2",
          logo_url: null,
          primary_color: null,
          secondary_color: null,
        },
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
      players: [mkPlayer("p1", 1500)],
      memberships: [
        starterMem("m1", "st1", "p1", "substitute"),
        starterMem("m2", "st2", "p1", "starter", "active", "2026-11-01", null),
      ],
      matches: [regularMatch("mt1", "st1", "st2")],
      games: [gameRow("g1", "mt1", "2026-10-01T00:00:00+00:00", "st1", "st2")],
      stats: [statRow("r1", "g1", "p1", "st1")],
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
          id: "r1",
          game_id: "g1",
          player_id: "p1",
          season_team_id: "st1",
          goals: 1,
          assists: 0,
          saves: 0,
          score: 100,
          shots: 2,
          is_mvp: false,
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
          is_mvp: false,
        },
      ],
    });
    expect(resolvePlayerTeam(snap, "p1")).toBe("st1");
  });

  it("returns null for multi-team (ambiguous transfer) attribution", () => {
    const snap = mkSnapshot({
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
          is_mvp: false,
        },
        {
          id: "r2",
          game_id: "g2",
          player_id: "p1",
          season_team_id: "st2",
          goals: 1,
          assists: 0,
          saves: 0,
          score: 100,
          shots: 2,
          is_mvp: false,
        },
      ],
    });
    expect(resolvePlayerTeam(snap, "p1")).toBeNull();
  });
});
