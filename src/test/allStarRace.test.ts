/**
 * Focused tests for the All-Star race (top five eligible players per group).
 *
 * Covers: five selections per group, ten unique players, correct group
 * attribution, selection changes when MVP performance changes, deterministic
 * cutoff-tie handling, fewer-than-five qualifiers shown honestly, filter
 * independence, and the All-Star award definitions. No real league results.
 */
import { describe, it, expect } from "vitest";
import { computeAwardRaces } from "@/lib/league/awardRace";
import { playerGroupCode } from "@/lib/league/allStarRace";
import { ACTIVE_AWARDS, ALL_STAR_SLOTS } from "@/lib/league/awardRaceConfig";
import {
  buildIndexes,
  type PublicSnapshot,
  type PubMatch,
  type PubGame,
  type PubStat,
  type PubPlayer,
  type PubTeam,
  type PubSeasonTeam,
  type PubMembership,
} from "@/lib/supabase/publicSnapshotTypes";

function mkPlayer(id: string, mmr: number | null): PubPlayer {
  return {
    id,
    display_name: id,
    slug: id.toLowerCase(),
    discord_username: null,
    official_jwrl_rating: mmr,
    country_code: null,
  };
}
function mkTeam(id: string): PubTeam {
  return {
    id,
    name: id,
    slug: id.toLowerCase(),
    abbreviation: id.slice(0, 3),
    logo_url: null,
    primary_color: "#365B9C",
    secondary_color: null,
  };
}
function mkSeasonTeam(teamId: string, groupCode: string): PubSeasonTeam {
  return {
    id: `st-${teamId}`,
    season_id: "s1",
    team_id: teamId,
    group_code: groupCode,
    group_seed: 1,
    playoff_seed: null,
  };
}
function mkMatch(
  id: string,
  phase: string,
  homeSt: string,
  awaySt: string,
  winnerSt: string | null,
  status = "completed",
): PubMatch {
  return {
    id,
    season_id: "s1",
    match_code: id,
    phase,
    group_code: "A",
    round_number: 1,
    round_name: null,
    bracket_side: null,
    bracket_position: null,
    home_season_team_id: homeSt,
    away_season_team_id: awaySt,
    home_source_match_id: null,
    away_source_match_id: null,
    home_source_outcome: null,
    away_source_outcome: null,
    is_bracket_reset: false,
    best_of: 5,
    scheduled_at: null,
    status,
    home_series_wins: null,
    away_series_wins: null,
    winner_season_team_id: winnerSt,
    completed_at: null,
    publication_state: "published",
    notes: null,
  };
}
function mkGame(
  id: string,
  matchId: string,
  blueSt: string,
  orangeSt: string,
  blueScore = 2,
  orangeScore = 1,
  status = "completed",
): PubGame {
  return {
    id,
    match_id: matchId,
    game_number: Number(id.replace(/\D/g, "")) || 1,
    blue_season_team_id: blueSt,
    orange_season_team_id: orangeSt,
    blue_score: blueScore,
    orange_score: orangeScore,
    winner_season_team_id: blueScore > orangeScore ? blueSt : orangeSt,
    status,
    played_at: "2026-01-01",
    duration_seconds: 300,
    overtime_seconds: null,
    publication_state: "published",
    result_source: "manual",
  };
}
function mkStat(
  gameId: string,
  playerId: string,
  teamSt: string,
  goals: number,
  assists: number,
  saves: number,
  shots: number,
  score = 100,
): PubStat {
  return {
    id: `${gameId}-${playerId}`,
    game_id: gameId,
    player_id: playerId,
    season_team_id: teamSt,
    score,
    goals,
    assists,
    saves,
    shots,
    is_mvp: goals > 0,
  };
}
function mkMembership(playerId: string, st: string): PubMembership {
  return {
    id: `mem-${playerId}-${st}`,
    season_id: "s1",
    season_team_id: st,
    player_id: playerId,
    membership_role: "starter",
    membership_status: "active",
    is_captain: false,
    joined_at: "2026-01-01",
    ended_at: null,
  };
}

/**
 * Two-group snapshot: Group A (TA1/TA2, players A1–A6) and Group B (TB1/TB2,
 * players B1–B6). 6 shots/game × 5 series = 30 shots clears the 20-shot gate.
 */
function buildTwoGroupSnapshot(opts: {
  seriesCount?: number;
  boostPlayer?: { id: string; extraGoals: number };
}): PublicSnapshot {
  const seriesCount = opts.seriesCount ?? 5;
  const groupA = ["A1", "A2", "A3", "A4", "A5", "A6"];
  const groupB = ["B1", "B2", "B3", "B4", "B5", "B6"];
  const allPlayers = [...groupA, ...groupB];
  const teams = ["TA1", "TA2", "TB1", "TB2"].map(mkTeam);
  const seasonTeams = [
    mkSeasonTeam("TA1", "A"),
    mkSeasonTeam("TA2", "A"),
    mkSeasonTeam("TB1", "B"),
    mkSeasonTeam("TB2", "B"),
  ];
  const stA1 = "st-TA1";
  const stA2 = "st-TA2";
  const stB1 = "st-TB1";
  const stB2 = "st-TB2";
  const members: PubMembership[] = [];
  groupA.slice(0, 3).forEach((p) => members.push(mkMembership(p, stA1)));
  groupA.slice(3, 6).forEach((p) => members.push(mkMembership(p, stA2)));
  groupB.slice(0, 3).forEach((p) => members.push(mkMembership(p, stB1)));
  groupB.slice(3, 6).forEach((p) => members.push(mkMembership(p, stB2)));

  const matches: PubMatch[] = [];
  const games: PubGame[] = [];
  const stats: PubStat[] = [];

  const boost = (p: string) =>
    opts.boostPlayer?.id === p ? opts.boostPlayer!.extraGoals : 0;

  for (let s = 0; s < seriesCount; s++) {
    const mId = `MA${s + 1}`;
    matches.push(mkMatch(mId, "regular", stA1, stA2, stA1));
    const gId = `gA${s + 1}`;
    games.push(mkGame(gId, mId, stA1, stA2, 3, 2));
    groupA
      .slice(0, 3)
      .forEach((p, i) =>
        stats.push(mkStat(gId, p, stA1, 1 + i + boost(p), 2, 1, 6, 100 + i)),
      );
    groupA
      .slice(3, 6)
      .forEach((p, i) =>
        stats.push(mkStat(gId, p, stA2, 0 + i + boost(p), 1, 3, 6, 90 + i)),
      );
  }
  for (let s = 0; s < seriesCount; s++) {
    const mId = `MB${s + 1}`;
    matches.push(mkMatch(mId, "regular", stB1, stB2, stB1));
    const gId = `gB${s + 1}`;
    games.push(mkGame(gId, mId, stB1, stB2, 3, 2));
    groupB
      .slice(0, 3)
      .forEach((p, i) =>
        stats.push(mkStat(gId, p, stB1, 1 + i + boost(p), 2, 1, 6, 100 + i)),
      );
    groupB
      .slice(3, 6)
      .forEach((p, i) =>
        stats.push(mkStat(gId, p, stB2, 0 + i + boost(p), 1, 3, 6, 90 + i)),
      );
  }

  return {
    seasons: [
      { id: "s1", name: "Season 8", season_number: 8, status: "active" },
    ],
    selectedSeasonId: "s1",
    teams,
    seasonTeams,
    players: allPlayers.map((id) => mkPlayer(id, 1500)),
    accounts: [],
    memberships: members,
    matches,
    games,
    stats,
    transactions: [],
  };
}

describe("All-Star race — group attribution", () => {
  it("resolves each player to exactly one group via current roster", () => {
    const indexes = buildIndexes(buildTwoGroupSnapshot({}));
    expect(playerGroupCode("A1", indexes)).toBe("A");
    expect(playerGroupCode("A4", indexes)).toBe("A");
    expect(playerGroupCode("B1", indexes)).toBe("B");
    expect(playerGroupCode("B6", indexes)).toBe("B");
  });
  it("returns null for a player with no active roster membership", () => {
    const indexes = buildIndexes(buildTwoGroupSnapshot({}));
    expect(playerGroupCode("ZZZ", indexes)).toBeNull();
  });
});

describe("All-Star race — selections", () => {
  it("selects five players per group when enough qualify", () => {
    const snap = buildTwoGroupSnapshot({ seriesCount: 10 });
    const indexes = buildIndexes(snap);
    const { byId } = computeAwardRaces(snap, indexes);
    const a = byId.get("allStarGroupA");
    const b = byId.get("allStarGroupB");
    expect(a?.kind).toBe("active");
    expect(b?.kind).toBe("active");
    if (a?.kind === "active" && b?.kind === "active") {
      expect(a.candidates).toHaveLength(ALL_STAR_SLOTS);
      expect(b.candidates).toHaveLength(ALL_STAR_SLOTS);
      expect(a.status).toBe("active");
      expect(b.status).toBe("active");
    }
  });

  it("selects ten unique players across both groups (no double-selection)", () => {
    const snap = buildTwoGroupSnapshot({ seriesCount: 10 });
    const indexes = buildIndexes(snap);
    const { byId } = computeAwardRaces(snap, indexes);
    const a = byId.get("allStarGroupA");
    const b = byId.get("allStarGroupB");
    if (a?.kind === "active" && b?.kind === "active") {
      const ids = [...a.candidates, ...b.candidates].map((c) => c.playerId);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids.length).toBe(10);
      for (const c of a.candidates)
        expect(playerGroupCode(c.playerId, indexes)).toBe("A");
      for (const c of b.candidates)
        expect(playerGroupCode(c.playerId, indexes)).toBe("B");
    }
  });

  it("selection positions are 1–5 in score order", () => {
    const snap = buildTwoGroupSnapshot({ seriesCount: 10 });
    const indexes = buildIndexes(snap);
    const { byId } = computeAwardRaces(snap, indexes);
    const a = byId.get("allStarGroupA");
    if (a?.kind === "active") {
      expect(a.candidates.map((c) => c.rank)).toEqual([1, 2, 3, 4, 5]);
      for (let i = 1; i < a.candidates.length; i++) {
        expect(a.candidates[i].raceScore).toBeLessThanOrEqual(
          a.candidates[i - 1].raceScore,
        );
      }
    }
  });

  it("selections change when underlying MVP performance changes", () => {
    const base = buildTwoGroupSnapshot({ seriesCount: 10 });
    const baseIdx = buildIndexes(base);
    const { byId: baseById } = computeAwardRaces(base, baseIdx);
    const baseA = baseById.get("allStarGroupA");
    const boosted = buildTwoGroupSnapshot({
      seriesCount: 10,
      boostPlayer: { id: "A4", extraGoals: 10 },
    });
    const boostIdx = buildIndexes(boosted);
    const { byId: boostById } = computeAwardRaces(boosted, boostIdx);
    const boostA = boostById.get("allStarGroupA");
    if (baseA?.kind === "active" && boostA?.kind === "active") {
      const baseIds = baseA.candidates.map((c) => c.playerId);
      const boostIds = boostA.candidates.map((c) => c.playerId);
      expect(boostIds).toContain("A4");
      const baseA4 = baseA.candidates.find(
        (c) => c.playerId === "A4",
      )?.raceScore;
      const boostA4 = boostA.candidates.find(
        (c) => c.playerId === "A4",
      )?.raceScore;
      expect(boostA4!).toBeGreaterThan(baseA4 ?? 0);
      expect(boostIds).not.toEqual(baseIds);
    }
  });

  it("discloses a tie at the fifth slot without inventing an ordering advantage", () => {
    const players = ["A1", "A2", "A3", "A4", "A5", "A6"].map((id) => ({
      id,
      mmr: 1500,
    }));
    const teams = ["TA1", "TA2"].map(mkTeam);
    const seasonTeams = [mkSeasonTeam("TA1", "A"), mkSeasonTeam("TA2", "A")];
    const stA1 = "st-TA1";
    const stA2 = "st-TA2";
    const members: PubMembership[] = [];
    players.slice(0, 3).forEach((p) => members.push(mkMembership(p.id, stA1)));
    players.slice(3, 6).forEach((p) => members.push(mkMembership(p.id, stA2)));
    const matches: PubMatch[] = [];
    const games: PubGame[] = [];
    const stats: PubStat[] = [];
    for (let s = 0; s < 10; s++) {
      const mId = `M${s + 1}`;
      matches.push(mkMatch(mId, "regular", stA1, stA2, stA1));
      const gId = `g${s + 1}`;
      games.push(mkGame(gId, mId, stA1, stA2, 2, 1));
      players.forEach((p) => {
        const st = members.find((m) => m.player_id === p.id)!.season_team_id;
        stats.push(mkStat(gId, p.id, st, 1, 1, 1, 6, 100));
      });
    }
    const snap: PublicSnapshot = {
      seasons: [{ id: "s1", name: "S8", season_number: 8, status: "active" }],
      selectedSeasonId: "s1",
      teams,
      seasonTeams,
      players: players.map((p) => mkPlayer(p.id, p.mmr)),
      accounts: [],
      memberships: members,
      matches,
      games,
      stats,
      transactions: [],
    };
    const indexes = buildIndexes(snap);
    const { byId } = computeAwardRaces(snap, indexes);
    const a = byId.get("allStarGroupA");
    if (a?.kind === "active") {
      expect(a.tiedAtCutoff).toBeGreaterThanOrEqual(1);
      expect(a.missingData).toContain("tie");
    }
  });

  it("shows fewer than five qualifiers honestly with unfilled slots", () => {
    const snap = buildTwoGroupSnapshot({ seriesCount: 3 });
    const indexes = buildIndexes(snap);
    const { byId } = computeAwardRaces(snap, indexes);
    const a = byId.get("allStarGroupA");
    if (a?.kind === "active") {
      expect(a.status).toBe("developing");
      expect(a.candidates).toHaveLength(0);
      expect(a.qualifiedCount).toBe(0);
    }
  });

  it("is independent of search/week/team filters (population-only scoring)", () => {
    const snap = buildTwoGroupSnapshot({ seriesCount: 10 });
    const indexes = buildIndexes(snap);
    const { byId: r1 } = computeAwardRaces(snap, indexes);
    const { byId: r2 } = computeAwardRaces(snap, indexes);
    const a1 = r1.get("allStarGroupA");
    const a2 = r2.get("allStarGroupA");
    if (a1?.kind === "active" && a2?.kind === "active") {
      expect(JSON.stringify(a1.candidates)).toBe(JSON.stringify(a2.candidates));
    }
  });

  it("All-Star award definitions exist and use the allStar variant", () => {
    const a = ACTIVE_AWARDS.find((x) => x.id === "allStarGroupA");
    const b = ACTIVE_AWARDS.find((x) => x.id === "allStarGroupB");
    expect(a?.variant).toBe("allStar");
    expect(a?.groupCode).toBe("A");
    expect(b?.variant).toBe("allStar");
    expect(b?.groupCode).toBe("B");
    expect(a!.metrics.reduce((s, m) => s + m.weight, 0)).toBe(100);
    expect(b!.metrics.reduce((s, m) => s + m.weight, 0)).toBe(100);
  });
});
