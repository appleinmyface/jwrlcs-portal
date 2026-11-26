/**
 * QA Iron Wall conflict-field configuration.
 *
 * SYNTHETIC fixtures. No production records are changed.
 *
 * Verifies the shared conflict guard's IRON_WALL_INPUT_FIELDS:
 *  1. Conflicting demolition values produce a conflict (both orders).
 *  2. Conflicting demolition provenance produces a conflict (both orders).
 *  3. Identical duplicates count once (no conflict).
 *  4. Unrelated goals/assists/score differences do NOT invalidate the Iron
 *     Wall field selection.
 *
 * Also confirms other awards' field selections remain unchanged.
 */

import { describe, it, expect } from "vitest";
import {
  buildIndexes,
  type PublicSnapshot,
  type PubStat,
  type PubGame,
  type PubMatch,
  type PubSeason,
  type PubTeam,
  type PubSeasonTeam,
  type PubPlayer,
  type PubAccount,
  type PubMembership,
  type PubTransaction,
} from "@/lib/supabase/publicSnapshotTypes";
import {
  detectInputConflicts,
  IRON_WALL_INPUT_FIELDS,
  OFFENSIVE_INPUT_FIELDS,
  DEFAULT_AWARD_INPUT_FIELDS,
  type AwardInputField,
} from "@/lib/league/awardInputConflicts";

/* ── minimal fixture ─────────────────────────────────────────────────────── */

const SEASON_ID = "s1";

function mkMatch(matchId: string): PubMatch {
  return {
    id: matchId,
    season_id: SEASON_ID,
    match_code: matchId,
    phase: "regular",
    group_code: "A",
    round_number: 1,
    round_name: null,
    bracket_side: null,
    bracket_position: null,
    home_season_team_id: null,
    away_season_team_id: null,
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

function mkGame(gameId: string, matchId: string): PubGame {
  return {
    id: gameId,
    match_id: matchId,
    game_number: 1,
    blue_season_team_id: "st1",
    orange_season_team_id: "st2",
    blue_score: 6,
    orange_score: 5,
    winner_season_team_id: "st1",
    status: "completed",
    played_at: null,
    duration_seconds: null,
    overtime_seconds: null,
    publication_state: "published",
    result_source: "replay",
  };
}

/** Build a snapshot with explicit stat rows for a single game. */
function buildSnapshot(stats: PubStat[]): {
  snap: PublicSnapshot;
  indexes: ReturnType<typeof buildIndexes>;
} {
  const game = mkGame("g1", "m1");
  const match = mkMatch("m1");
  const season: PubSeason = {
    id: SEASON_ID,
    name: "Season 8",
    season_number: 8,
    status: "active",
  };
  const teams: PubTeam[] = ["st1", "st2"].map((id) => ({
    id,
    name: id,
    slug: id,
    abbreviation: id.toUpperCase(),
    logo_url: null,
    primary_color: null,
    secondary_color: null,
  }));
  const seasonTeams: PubSeasonTeam[] = ["st1", "st2"].map((id) => ({
    id,
    season_id: SEASON_ID,
    team_id: id,
    group_code: "A",
    group_seed: 1,
    playoff_seed: null,
  }));
  const players: PubPlayer[] = Array.from(
    new Set(stats.map((s) => s.player_id)),
  ).map((id) => ({
    id,
    display_name: id,
    slug: id,
    discord_username: null,
    official_jwrl_rating: null,
    country_code: null,
  }));

  const snap: PublicSnapshot = {
    seasons: [season],
    selectedSeasonId: SEASON_ID,
    teams,
    seasonTeams,
    players,
    accounts: [] as PubAccount[],
    memberships: [] as PubMembership[],
    matches: [match],
    games: [game],
    stats,
    transactions: [] as PubTransaction[],
  };
  return { snap, indexes: buildIndexes(snap) };
}

function mkStat(
  gameId: string,
  playerId: string,
  teamId: string,
  overrides: Partial<PubStat> = {},
): PubStat {
  return {
    id: `${gameId}-${playerId}-${Math.random().toString(36).slice(2, 8)}`,
    game_id: gameId,
    player_id: playerId,
    season_team_id: teamId,
    score: 600,
    goals: 3,
    assists: 1,
    saves: 1,
    shots: 8,
    is_mvp: false,
    demolitions_inflicted: null,
    ...overrides,
  };
}

/* ── field-selection stability ────────────────────────────────────────────── */

describe("Iron Wall conflict field configuration", () => {
  it("IRON_WALL_INPUT_FIELDS includes saves, shots, team, demos, and source", () => {
    const expected: AwardInputField[] = [
      "saves",
      "shots",
      "season_team_id",
      "demolitions_inflicted",
      "demolitions_inflicted_source",
    ];
    expect(IRON_WALL_INPUT_FIELDS).toEqual(expected);
  });

  it("OFFENSIVE_INPUT_FIELDS remains unchanged (no demolition fields)", () => {
    expect(OFFENSIVE_INPUT_FIELDS).not.toContain("saves");
    expect(OFFENSIVE_INPUT_FIELDS).not.toContain("demolitions_inflicted");
    expect(OFFENSIVE_INPUT_FIELDS).not.toContain(
      "demolitions_inflicted_source",
    );
  });

  it("DEFAULT_AWARD_INPUT_FIELDS remains unchanged", () => {
    expect(DEFAULT_AWARD_INPUT_FIELDS).toContain("goals");
    expect(DEFAULT_AWARD_INPUT_FIELDS).toContain("assists");
    expect(DEFAULT_AWARD_INPUT_FIELDS).toContain("saves");
    expect(DEFAULT_AWARD_INPUT_FIELDS).toContain("score");
    expect(DEFAULT_AWARD_INPUT_FIELDS).toContain("shots");
    expect(DEFAULT_AWARD_INPUT_FIELDS).toContain("season_team_id");
    expect(DEFAULT_AWARD_INPUT_FIELDS).toContain("demolitions_inflicted");
    expect(DEFAULT_AWARD_INPUT_FIELDS).toContain(
      "demolitions_inflicted_source",
    );
  });
});

/* ── conflict cases ───────────────────────────────────────────────────────── */

describe("Iron Wall conflict detection", () => {
  it("conflicting demolition values produce a conflict (order 1)", () => {
    const stats = [
      mkStat("g1", "p1", "st1", {
        demolitions_inflicted: 1,
        demolitions_inflicted_source: "manual",
      }),
      mkStat("g1", "p1", "st1", {
        demolitions_inflicted: 5,
        demolitions_inflicted_source: "manual",
      }),
    ];
    const { snap, indexes } = buildSnapshot(stats);

    const conflicts = detectInputConflicts(
      snap,
      indexes,
      IRON_WALL_INPUT_FIELDS,
    );

    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].playerId).toBe("p1");
    expect(conflicts[0].conflictingFields).toContain("demolitions_inflicted");
  });

  it("conflicting demolition values produce a conflict (order 2)", () => {
    const stats = [
      mkStat("g1", "p1", "st1", {
        demolitions_inflicted: 5,
        demolitions_inflicted_source: "manual",
      }),
      mkStat("g1", "p1", "st1", {
        demolitions_inflicted: 1,
        demolitions_inflicted_source: "manual",
      }),
    ];
    const { snap, indexes } = buildSnapshot(stats);

    const conflicts = detectInputConflicts(
      snap,
      indexes,
      IRON_WALL_INPUT_FIELDS,
    );

    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].playerId).toBe("p1");
    expect(conflicts[0].conflictingFields).toContain("demolitions_inflicted");
  });

  it("conflicting demolition provenance produces a conflict (order 1)", () => {
    const stats = [
      mkStat("g1", "p1", "st1", {
        demolitions_inflicted: 3,
        demolitions_inflicted_source: "manual",
      }),
      mkStat("g1", "p1", "st1", {
        demolitions_inflicted: 3,
        demolitions_inflicted_source: "parser_verified",
      }),
    ];
    const { snap, indexes } = buildSnapshot(stats);

    const conflicts = detectInputConflicts(
      snap,
      indexes,
      IRON_WALL_INPUT_FIELDS,
    );

    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].playerId).toBe("p1");
    expect(conflicts[0].conflictingFields).toContain(
      "demolitions_inflicted_source",
    );
  });

  it("conflicting demolition provenance produces a conflict (order 2)", () => {
    const stats = [
      mkStat("g1", "p1", "st1", {
        demolitions_inflicted: 3,
        demolitions_inflicted_source: "parser_verified",
      }),
      mkStat("g1", "p1", "st1", {
        demolitions_inflicted: 3,
        demolitions_inflicted_source: "manual",
      }),
    ];
    const { snap, indexes } = buildSnapshot(stats);

    const conflicts = detectInputConflicts(
      snap,
      indexes,
      IRON_WALL_INPUT_FIELDS,
    );

    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].playerId).toBe("p1");
    expect(conflicts[0].conflictingFields).toContain(
      "demolitions_inflicted_source",
    );
  });

  it("identical duplicates produce no conflict", () => {
    const stats = [
      mkStat("g1", "p1", "st1", {
        demolitions_inflicted: 3,
        demolitions_inflicted_source: "manual",
      }),
      mkStat("g1", "p1", "st1", {
        demolitions_inflicted: 3,
        demolitions_inflicted_source: "manual",
      }),
    ];
    const { snap, indexes } = buildSnapshot(stats);

    const conflicts = detectInputConflicts(
      snap,
      indexes,
      IRON_WALL_INPUT_FIELDS,
    );

    expect(conflicts).toHaveLength(0);
  });

  it("unrelated goals/assists/score differences do not invalidate Iron Wall selection", () => {
    // Two rows identical on saves/shots/team/demos/source, but differing in
    // goals, assists, and score — none of which Iron Wall consumes.
    const stats = [
      mkStat("g1", "p1", "st1", {
        goals: 3,
        assists: 1,
        score: 600,
        saves: 1,
        shots: 8,
        demolitions_inflicted: 2,
        demolitions_inflicted_source: "manual",
      }),
      mkStat("g1", "p1", "st1", {
        goals: 5,
        assists: 7,
        score: 900,
        saves: 1,
        shots: 8,
        demolitions_inflicted: 2,
        demolitions_inflicted_source: "manual",
      }),
    ];
    const { snap, indexes } = buildSnapshot(stats);

    const conflicts = detectInputConflicts(
      snap,
      indexes,
      IRON_WALL_INPUT_FIELDS,
    );

    expect(conflicts).toHaveLength(0);
  });

  it("conflicting saves ARE caught by Iron Wall selection", () => {
    // Saves IS consumed by Iron Wall — a conflict must be detected.
    const stats = [
      mkStat("g1", "p1", "st1", {
        saves: 1,
        shots: 8,
        demolitions_inflicted: 2,
        demolitions_inflicted_source: "manual",
      }),
      mkStat("g1", "p1", "st1", {
        saves: 9,
        shots: 8,
        demolitions_inflicted: 2,
        demolitions_inflicted_source: "manual",
      }),
    ];
    const { snap, indexes } = buildSnapshot(stats);

    const conflicts = detectInputConflicts(
      snap,
      indexes,
      IRON_WALL_INPUT_FIELDS,
    );

    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].conflictingFields).toContain("saves");
  });

  it("no conflict authority is assigned by array order", () => {
    // Both orders of the same conflict produce the same result: a conflict
    // is detected, not silently resolved.
    const mk = (order: "first5" | "first1") => {
      const five = mkStat("g1", "p1", "st1", {
        demolitions_inflicted: 5,
        demolitions_inflicted_source: "manual",
      });
      const one = mkStat("g1", "p1", "st1", {
        demolitions_inflicted: 1,
        demolitions_inflicted_source: "manual",
      });
      return order === "first5" ? [five, one] : [one, five];
    };

    for (const order of ["first5", "first1"] as const) {
      const { snap, indexes } = buildSnapshot(mk(order));
      const conflicts = detectInputConflicts(
        snap,
        indexes,
        IRON_WALL_INPUT_FIELDS,
      );
      expect(conflicts).toHaveLength(1);
    }
  });
});
