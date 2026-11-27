/**
 * Shared fixture helpers for Second Man selection tests.
 *
 * SYNTHETIC fixtures — no production records are changed.
 */

import { evaluateMvp } from "@/lib/league/mvpEvaluation";
import type { MvpEvaluationResult } from "@/lib/league/mvpEvaluation";
import type { TeamRosterEvidence } from "@/lib/league/secondManSelection";
import type { PlayoffOutlook } from "@/lib/league/playoffOutlook";
import {
  buildMvpFixture,
  uniform,
  type GameSpec,
  type PlayerStatSpec,
} from "./mvpEvaluationFixtures";
import type { PublicSnapshot } from "@/lib/supabase/publicSnapshotTypes";

export const ST1 = "st1";
export const ST2 = "st2";
export const ST3 = "st3";

/**
 * Build 16 games across 4 distinct series (m1–m4), 4 games each.
 * Series 1–2: st1 wins (blue winner). Series 3–4: st2 wins (orange winner).
 * Each team wins 2 series / 8 games. Official scores 6–5, alternating sides
 * so each team gets 88 official goals.
 */
export function buildBaseFixture(
  st1Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec],
  st2Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec],
): GameSpec[] {
  const games: GameSpec[] = [];
  const winners: ("blue" | "orange")[] = ["blue", "blue", "orange", "orange"];
  for (let s = 0; s < 4; s++) {
    const matchId = `m${s + 1}`;
    for (let k = 0; k < 4; k++) {
      const gi = s * 4 + k;
      const st1IsBlue = gi % 2 === 0;
      const winner = winners[s];
      const st1Wins = winner === "blue";
      const blueScore = st1IsBlue ? (st1Wins ? 6 : 5) : st1Wins ? 5 : 6;
      const orangeScore = st1IsBlue ? (st1Wins ? 5 : 6) : st1Wins ? 6 : 5;
      if (st1IsBlue) {
        games.push({
          blue: { team: ST1, stats: st1Stats },
          orange: { team: ST2, stats: st2Stats },
          matchId,
          winner,
          blueScore,
          orangeScore,
        });
      } else {
        games.push({
          blue: { team: ST2, stats: st2Stats },
          orange: { team: ST1, stats: st1Stats },
          matchId,
          winner,
          blueScore,
          orangeScore,
        });
      }
    }
  }
  return games;
}

/** Resolve a player's season-team-id from the snapshot (single-team only). */
export function makeTeamIdResolver(
  snap: PublicSnapshot,
): (playerId: string) => string | null {
  const teamByPlayer = new Map<string, Set<string>>();
  for (const s of snap.stats) {
    if (!teamByPlayer.has(s.player_id)) {
      teamByPlayer.set(s.player_id, new Set());
    }
    teamByPlayer.get(s.player_id)!.add(s.season_team_id);
  }
  return (playerId: string) => {
    const teams = teamByPlayer.get(playerId);
    if (!teams || teams.size !== 1) return null;
    return [...teams][0];
  };
}

/** Standard profiles: A > B > C in MVP score. */
export function standardProfiles(): {
  st1: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec];
  st2: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec];
} {
  return {
    st1: [
      uniform("p1a", 5, 2, 3, 700, 8, 1, "manual"),
      uniform("p2b", 1, 3, 2, 450, 5, 2, "manual"),
      uniform("p3c", 1, 1, 4, 400, 4, 3, "manual"),
    ],
    st2: [
      uniform("o1a", 3, 1, 1, 600, 8, 1, "manual"),
      uniform("o2b", 1, 3, 2, 450, 5, 2, "manual"),
      uniform("o3c", 1, 1, 4, 400, 4, 3, "manual"),
    ],
  };
}

export const ALL_PLAYERS = ["p1a", "p2b", "p3c", "o1a", "o2b", "o3c"];
export const ALL_TEAMS = [ST1, ST2];

export function buildEvaluation(outlooks: Map<string, PlayoffOutlook>): {
  snap: PublicSnapshot;
  mvpResult: MvpEvaluationResult;
  teamIdResolver: (playerId: string) => string | null;
} {
  const { st1, st2 } = standardProfiles();
  const games = buildBaseFixture(st1, st2);
  const { snap, indexes } = buildMvpFixture({
    games,
    players: ALL_PLAYERS,
    teams: ALL_TEAMS,
  });
  const mvpResult = evaluateMvp(snap, indexes, undefined, undefined, outlooks);
  const teamIdResolver = makeTeamIdResolver(snap);
  return { snap, mvpResult, teamIdResolver };
}

/**
 * Build a three-team evaluation for the sufficient-race (≥ 3 nominees) test.
 * ST3 plays ST2 in 16 games across 4 series (st3 blue wins series 1–2,
 * st2 orange wins series 3–4). ST3 has its own three-player roster with
 * profiles ranked A > B > C in MVP score.
 */
export function buildThreeTeamEvaluation(
  outlooks: Map<string, PlayoffOutlook>,
): {
  snap: PublicSnapshot;
  mvpResult: MvpEvaluationResult;
  teamIdResolver: (playerId: string) => string | null;
  rosters: TeamRosterEvidence[];
} {
  const { st1, st2 } = standardProfiles();
  // ST3 profiles: r1a > r2b > r3c in MVP score.
  const st3: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec] = [
    uniform("r1a", 4, 2, 2, 650, 7, 1, "manual"),
    uniform("r2b", 2, 3, 2, 500, 5, 2, "manual"),
    uniform("r3c", 1, 1, 3, 400, 4, 3, "manual"),
  ];
  // ST3 vs ST2: 16 games, 4 series. st3 wins series 1–2 (blue), st2 wins 3–4.
  const games: GameSpec[] = [];
  const winners3: ("blue" | "orange")[] = ["blue", "blue", "orange", "orange"];
  for (let s = 0; s < 4; s++) {
    const matchId = `m${s + 5}`;
    for (let k = 0; k < 4; k++) {
      const gi = s * 4 + k;
      const st3IsBlue = gi % 2 === 0;
      const winner = winners3[s];
      const st3Wins = winner === "blue";
      const blueScore = st3IsBlue ? (st3Wins ? 6 : 5) : st3Wins ? 5 : 6;
      const orangeScore = st3IsBlue ? (st3Wins ? 5 : 6) : st3Wins ? 6 : 5;
      if (st3IsBlue) {
        games.push({
          blue: { team: ST3, stats: st3 },
          orange: { team: ST2, stats: st2 },
          matchId,
          winner,
          blueScore,
          orangeScore,
        });
      } else {
        games.push({
          blue: { team: ST2, stats: st2 },
          orange: { team: ST3, stats: st3 },
          matchId,
          winner,
          blueScore,
          orangeScore,
        });
      }
    }
  }
  // Also keep the original ST1 vs ST2 games so all 9 players appear.
  const st1Vs2 = buildBaseFixture(st1, st2);
  const allGames = [...st1Vs2, ...games];
  const allPlayers = [...ALL_PLAYERS, "r1a", "r2b", "r3c"];
  const allTeams = [ST1, ST2, ST3];
  const { snap, indexes } = buildMvpFixture({
    games: allGames,
    players: allPlayers,
    teams: allTeams,
  });
  const mvpResult = evaluateMvp(snap, indexes, undefined, undefined, outlooks);
  const teamIdResolver = makeTeamIdResolver(snap);
  const rosters: TeamRosterEvidence[] = [
    {
      seasonTeamId: ST1,
      starters: [
        { playerId: "p1a", seasonTeamId: ST1, mmr: 1800 },
        { playerId: "p2b", seasonTeamId: ST1, mmr: 1500 },
        { playerId: "p3c", seasonTeamId: ST1, mmr: 1400 },
      ],
    },
    {
      seasonTeamId: ST2,
      starters: [
        { playerId: "o1a", seasonTeamId: ST2, mmr: 1800 },
        { playerId: "o2b", seasonTeamId: ST2, mmr: 1500 },
        { playerId: "o3c", seasonTeamId: ST2, mmr: 1400 },
      ],
    },
    {
      seasonTeamId: ST3,
      starters: [
        { playerId: "r1a", seasonTeamId: ST3, mmr: 1800 },
        { playerId: "r2b", seasonTeamId: ST3, mmr: 1500 },
        { playerId: "r3c", seasonTeamId: ST3, mmr: 1400 },
      ],
    },
  ];
  return { snap, mvpResult, teamIdResolver, rosters };
}

export function clinchedOutlooks(): Map<string, PlayoffOutlook> {
  return new Map<string, PlayoffOutlook>([
    [ST1, "clinched"],
    [ST2, "clinched"],
  ]);
}
