import { describe, it, expect } from "vitest";
import {
  collectParticipation,
  collectTeamGameDenominators,
  resolveParticipationDenominator,
  buildFixture,
  mkGame,
  mkStat,
  mkSnapshot,
  players,
  teams,
  seasonTeams,
  resetGid,
} from "./awardEligibilityFixtures";
import {
  buildIndexes,
  type PublicSnapshot,
  type PubStat,
  type PubMatch,
} from "@/lib/supabase/publicSnapshotTypes";

describe("awardEligibility — canonical participation records", () => {
  it("counts distinct games and series", () => {
    resetGid();
    const { snap, indexes } = buildFixture({
      team: "st1",
      opp: "st2",
      pid: "p1",
      playerGames: 12,
      games: 20,
      series: 4,
    });
    const parts = collectParticipation(snap, indexes);
    const p1 = parts.get("p1")!;
    expect(p1).toBeDefined();
    expect(p1.gameCount).toBe(12);
    expect(p1.seriesCount).toBe(4);
  });

  it("excludes unpublished games", () => {
    resetGid();
    const { snap, indexes } = buildFixture({
      team: "st1",
      opp: "st2",
      pid: "p1",
      playerGames: 12,
      games: 20,
      series: 4,
      pub: "draft",
    });
    const parts = collectParticipation(snap, indexes);
    expect(parts.get("p1")).toBeUndefined();
  });

  it("collapses duplicate (game, player) rows", () => {
    resetGid();
    const { snap, indexes } = buildFixture({
      team: "st1",
      opp: "st2",
      pid: "p1",
      playerGames: 12,
      games: 20,
      series: 4,
    });
    const dupStat: PubStat = {
      id: "dup",
      game_id: snap.games[0].id,
      player_id: "p1",
      season_team_id: "st1",
      score: 200,
      goals: 5,
      assists: 5,
      saves: 5,
      shots: 5,
      is_mvp: false,
      demolitions_inflicted: null,
    };
    const snap2: PublicSnapshot = { ...snap, stats: [...snap.stats, dupStat] };
    const indexes2 = buildIndexes(snap2);
    const parts = collectParticipation(snap2, indexes2);
    expect(parts.get("p1")!.gameCount).toBe(12);
  });

  it("tracks participation separately from usable metric observations", () => {
    resetGid();
    const { snap, indexes } = buildFixture({
      team: "st1",
      opp: "st2",
      pid: "p1",
      playerGames: 12,
      games: 20,
      series: 4,
    });
    const firstGameId = snap.games[0].id;
    const reducedStats = snap.stats.filter(
      (r) => !(r.game_id === firstGameId && r.player_id === "st1-t2"),
    );
    const snap2: PublicSnapshot = { ...snap, stats: reducedStats };
    const indexes2 = buildIndexes(snap2);
    const parts = collectParticipation(snap2, indexes2);
    expect(parts.get("p1")!.gameCount).toBe(12);
  });
});

describe("awardEligibility — participation denominators", () => {
  it("uses team games (including missed) as denominator", () => {
    resetGid();
    const { snap, indexes } = buildFixture({
      team: "st1",
      opp: "st2",
      pid: "p1",
      playerGames: 12,
      games: 20,
      series: 4,
    });
    const parts = collectParticipation(snap, indexes);
    const teamDenoms = collectTeamGameDenominators(snap, indexes);
    const denom = resolveParticipationDenominator(parts.get("p1")!, teamDenoms);
    expect(denom.resolved).toBe(true);
    expect(denom.playerGameCount).toBe(12);
    expect(denom.teamGameCount).toBe(20);
    expect(denom.fraction).toBeCloseTo(0.6, 5);
  });

  it("ambiguous multi-team history is unresolved by default", () => {
    resetGid();
    const { snap, indexes } = buildFixture({
      team: "st1",
      opp: "st2",
      pid: "p1",
      playerGames: 12,
      games: 20,
      series: 4,
    });
    const extraGame = mkGame("st3", "st4", "mExtra");
    const extraMatch: PubMatch = {
      id: "mExtra",
      season_id: "s1",
      match_code: "mExtra",
      phase: "regular",
      group_code: "A",
      round_number: 5,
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
    const snap2: PublicSnapshot = {
      ...snap,
      matches: [...snap.matches, extraMatch],
      games: [...snap.games, extraGame],
      stats: [
        ...snap.stats,
        mkStat(extraGame.id, "p1", "st3"),
        mkStat(extraGame.id, "st3-o1", "st3"),
        mkStat(extraGame.id, "st3-o2", "st3"),
        mkStat(extraGame.id, "st4-o1", "st4"),
        mkStat(extraGame.id, "st4-o2", "st4"),
        mkStat(extraGame.id, "st4-o3", "st4"),
      ],
      teams: [...snap.teams, ...teams(["st3", "st4"])],
      seasonTeams: [...snap.seasonTeams, ...seasonTeams(["st3", "st4"])],
      players: [
        ...snap.players,
        ...players(["st3-o1", "st3-o2", "st4-o1", "st4-o2", "st4-o3"]),
      ],
    };
    const indexes2 = buildIndexes(snap2);
    const parts = collectParticipation(snap2, indexes2);
    const teamDenoms = collectTeamGameDenominators(snap2, indexes2);
    const denom = resolveParticipationDenominator(parts.get("p1")!, teamDenoms);
    expect(denom.resolved).toBe(false);
    expect(denom.unresolvedReason).toContain("ambiguous");
  });
});
