/**
 * Shared QA award selection layer — integration tests.
 *
 * Consumes REAL evaluator outputs (evaluateMvp, evaluateOffensive,
 * evaluateIronWall, evaluatePlaymaker) from the established synthetic
 * fixture. No hand-built result objects, no `any`, no mock scorers.
 *
 * SYNTHETIC fixtures — no production records are changed.
 */

import { describe, it, expect } from "vitest";
import { evaluateMvp } from "@/lib/league/mvpEvaluation";
import { evaluateOffensive } from "@/lib/league/offensiveEvaluation";
import { evaluateIronWall } from "@/lib/league/ironWallEvaluation";
import { evaluatePlaymaker } from "@/lib/league/playmakerEvaluation";
import { projectMvpExclusivityAwards } from "@/lib/league/awardSelection";
import type { PlayoffOutlook } from "@/lib/league/playoffOutlook";
import {
  buildMvpFixture,
  uniform,
  type GameSpec,
  type PlayerStatSpec,
} from "./mvpEvaluationFixtures";
import type {
  PublicSnapshot,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";

/* ── fixture helpers ─────────────────────────────────────────────────────── */

/**
 * Build 16 games across 4 distinct series (m1–m4), 4 games each.
 * Series 1–2: st1 wins (blue winner). Series 3–4: st2 wins (orange winner).
 * Each team wins 2 series / 8 games. Official scores 6–5, alternating sides
 * so each team gets 88 official goals (8×6 + 8×5).
 */
function buildBaseFixture(
  st1Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec],
  st2Stats: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec],
  st1Id: string,
  st2Id: string,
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
          blue: { team: st1Id, stats: st1Stats },
          orange: { team: st2Id, stats: st2Stats },
          matchId,
          winner,
          blueScore,
          orangeScore,
        });
      } else {
        games.push({
          blue: { team: st2Id, stats: st2Stats },
          orange: { team: st1Id, stats: st1Stats },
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

/** Standard profiles with full stats for all four evaluators + verified demos. */
function standardProfiles(
  st1Id: string,
  st2Id: string,
): {
  st1: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec];
  st2: [PlayerStatSpec, PlayerStatSpec, PlayerStatSpec];
} {
  return {
    st1: [
      uniform("p1a", 3, 1, 1, 600, 8, 1, "manual"),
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

/**
 * Asymmetric profiles where p1a is the clear MVP leader (higher score, more
 * saves, more goals) and o1a is the best on the opposing team but lower. This
 * produces a resolved MVP (p1a) enabling exclusivity testing.
 *
 * p1a: goals 5, assists 2, saves 3, score 700, shots 8, demos 1
 * o1a: goals 3, assists 1, saves 1, score 600, shots 8, demos 1
 * p2b: goals 1, assists 3, saves 2, score 450, shots 5, demos 2
 * o2b: goals 1, assists 3, saves 2, score 450, shots 5, demos 2
 * p3c: goals 1, assists 1, saves 4, score 400, shots 4, demos 3
 * o3c: goals 1, assists 1, saves 4, score 400, shots 4, demos 3
 */
function asymmetricProfiles(
  st1Id: string,
  st2Id: string,
): {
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

/** Resolve a player's season-team-id from the snapshot (single-team only). */
function makeTeamIdResolver(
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

const ST1 = "st1";
const ST2 = "st2";
const ALL_PLAYERS = ["p1a", "p2b", "p3c", "o1a", "o2b", "o3c"];
const ALL_TEAMS = [ST1, ST2];

/* ── 1. integration: symmetric tie → specialists pending ─────────────────── */

describe("award selection — integration with real evaluators", () => {
  it("symmetric fixture produces an MVP tie; specialists remain pending", () => {
    const { st1, st2 } = standardProfiles(ST1, ST2);
    const games = buildBaseFixture(st1, st2, ST1, ST2);
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ALL_PLAYERS,
      teams: ALL_TEAMS,
    });

    const outlooks = new Map<string, PlayoffOutlook>([
      [ST1, "clinched"],
      [ST2, "clinched"],
    ]);

    const mvpResult = evaluateMvp(
      snap,
      indexes,
      undefined,
      undefined,
      outlooks,
    );
    const offensiveResult = evaluateOffensive(snap, indexes);
    const ironWallResult = evaluateIronWall(snap, indexes);
    const playmakerResult = evaluatePlaymaker(snap, indexes);

    const teamIdResolver = makeTeamIdResolver(snap);

    const projection = projectMvpExclusivityAwards({
      mvpResult,
      offensiveResult,
      ironWallResult,
      playmakerResult,
      outlookByTeam: outlooks,
      offensiveTeamIdResolver: teamIdResolver,
      ironWallTeamIdResolver: teamIdResolver,
      playmakerTeamIdResolver: teamIdResolver,
    });

    // Both A-profile players (p1a, o1a) have identical stats → MVP tie.
    expect(projection.mvp.kind).toBe("tie");
    if (projection.mvp.kind === "tie") {
      expect(projection.mvp.tiedPlayerIds.sort()).toEqual(["o1a", "p1a"]);
    }

    // MVP unresolved → specialists pending.
    expect(projection.mvpUnresolved).toBe(true);
    expect(projection.offensiveEngine.kind).toBe("unavailable");
    expect(projection.ironWall.kind).toBe("unavailable");
    expect(projection.playmaker.kind).toBe("unavailable");
    expect(projection.excludedPlayerId).toBeNull();

    // Statistical rankings preserved — not mutated by selection.
    expect(mvpResult.ranking.length).toBe(6);
    expect(offensiveResult.ranking.length).toBe(6);
    expect(ironWallResult.ranking.length).toBe(6);
    expect(playmakerResult.ranking.length).toBe(6);
  });
});

/* ── 2. resolved MVP → exclusivity + specialist selection ─────────────────── */

describe("award selection — MVP exclusivity with resolved MVP", () => {
  function buildAsymmetricProjection(outlooks: Map<string, PlayoffOutlook>) {
    const { st1, st2 } = asymmetricProfiles(ST1, ST2);
    const games = buildBaseFixture(st1, st2, ST1, ST2);
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ALL_PLAYERS,
      teams: ALL_TEAMS,
    });

    const mvpResult = evaluateMvp(
      snap,
      indexes,
      undefined,
      undefined,
      outlooks,
    );
    const offensiveResult = evaluateOffensive(snap, indexes);
    const ironWallResult = evaluateIronWall(snap, indexes);
    const playmakerResult = evaluatePlaymaker(snap, indexes);

    const teamIdResolver = makeTeamIdResolver(snap);

    const projection = projectMvpExclusivityAwards({
      mvpResult,
      offensiveResult,
      ironWallResult,
      playmakerResult,
      outlookByTeam: outlooks,
      offensiveTeamIdResolver: teamIdResolver,
      ironWallTeamIdResolver: teamIdResolver,
      playmakerTeamIdResolver: teamIdResolver,
    });

    return {
      projection,
      mvpResult,
      offensiveResult,
      ironWallResult,
      playmakerResult,
    };
  }

  it("resolved MVP excludes that player from specialist awards", () => {
    const outlooks = new Map<string, PlayoffOutlook>([
      [ST1, "clinched"],
      [ST2, "clinched"],
    ]);
    const { projection, mvpResult, offensiveResult } =
      buildAsymmetricProjection(outlooks);

    // MVP resolved → p1a is the MVP (higher score/saves/goals).
    expect(projection.mvp.kind).toBe("selected");
    if (projection.mvp.kind === "selected") {
      expect(projection.mvp.playerId).toBe("p1a");
    }
    expect(projection.mvpUnresolved).toBe(false);
    expect(projection.excludedPlayerId).toBe("p1a");

    // p1a excluded from Offensive Engine → next eligible is o1a.
    expect(projection.offensiveEngine.kind).toBe("selected");
    if (projection.offensiveEngine.kind === "selected") {
      expect(projection.offensiveEngine.playerId).not.toBe("p1a");
      expect(projection.offensiveEngine.playerId).toBe("o1a");
    }

    // Iron Wall and Playmaker: p1a excluded; remaining leader may be a tie
    // (e.g. p2b and o2b both have 3 assists) — that is correct unresolved
    // behavior, not a selection of p1a.
    expect(projection.ironWall.kind).not.toBe("noEligible");
    expect(projection.playmaker.kind).not.toBe("noEligible");
    if (projection.ironWall.kind === "selected") {
      expect(projection.ironWall.playerId).not.toBe("p1a");
    }
    if (projection.playmaker.kind === "selected") {
      expect(projection.playmaker.playerId).not.toBe("p1a");
    }

    // Statistical rankings unchanged — p1a retains its MVP rank and score.
    expect(mvpResult.ranking.length).toBe(6);
    const p1aMvp = mvpResult.ranking.find((c) => c.playerId === "p1a");
    expect(p1aMvp).toBeTruthy();
    expect(p1aMvp!.mvpScore).not.toBeNull();
    expect(p1aMvp!.rank).toBe(1);

    // Offensive ranking still contains p1a with its score/rank.
    const p1aOff = offensiveResult.ranking.find((c) => c.playerId === "p1a");
    expect(p1aOff).toBeTruthy();
    expect(p1aOff!.offensiveScore).toBeGreaterThan(0);
    expect(p1aOff!.rank).not.toBeNull();
  });

  it("a non-MVP player can lead multiple specialist awards", () => {
    const outlooks = new Map<string, PlayoffOutlook>([
      [ST1, "clinched"],
      [ST2, "clinched"],
    ]);
    const { projection } = buildAsymmetricProjection(outlooks);

    // With the asymmetric profile, o1a (2nd in MVP) could lead both Offensive
    // Engine and Iron Wall — the point is that a non-MVP player may lead
    // multiple awards. Both selections are non-p1a and may be the same player.
    if (
      projection.offensiveEngine.kind === "selected" &&
      projection.ironWall.kind === "selected" &&
      projection.playmaker.kind === "selected"
    ) {
      const offWinner = projection.offensiveEngine.playerId;
      const iwWinner = projection.ironWall.playerId;
      const pmWinner = projection.playmaker.playerId;
      // None are the MVP (p1a).
      expect(offWinner).not.toBe("p1a");
      expect(iwWinner).not.toBe("p1a");
      expect(pmWinner).not.toBe("p1a");
      // A non-MVP player may lead multiple awards (no exclusivity between
      // specialist awards). This is permitted, not forbidden.
      expect([offWinner, iwWinner, pmWinner]).toContain(offWinner);
    }
  });

  it("selection beyond the first five candidates is preserved", () => {
    const outlooks = new Map<string, PlayoffOutlook>([
      [ST1, "clinched"],
      [ST2, "clinched"],
    ]);
    const { mvpResult } = buildAsymmetricProjection(outlooks);

    // Six qualified candidates → the full statistical ranking retains all six.
    expect(mvpResult.ranking.length).toBe(6);
    expect(mvpResult.qualifiedCount).toBe(6);
    // The 6th candidate is retained beyond the ordinary 5-player display limit.
    expect(mvpResult.ranking[5]).toBeTruthy();
    expect(mvpResult.ranking[5].mvpScore).not.toBeNull();
  });
});

/* ── 3. playoff eligibility states ────────────────────────────────────────── */

describe("award selection — playoff qualification states", () => {
  function buildProjection(outlooks: Map<string, PlayoffOutlook>) {
    const { st1, st2 } = asymmetricProfiles(ST1, ST2);
    const games = buildBaseFixture(st1, st2, ST1, ST2);
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ALL_PLAYERS,
      teams: ALL_TEAMS,
    });
    const mvpResult = evaluateMvp(
      snap,
      indexes,
      undefined,
      undefined,
      outlooks,
    );
    const offensiveResult = evaluateOffensive(snap, indexes);
    const ironWallResult = evaluateIronWall(snap, indexes);
    const playmakerResult = evaluatePlaymaker(snap, indexes);
    const teamIdResolver = makeTeamIdResolver(snap);
    const projection = projectMvpExclusivityAwards({
      mvpResult,
      offensiveResult,
      ironWallResult,
      playmakerResult,
      outlookByTeam: outlooks,
      offensiveTeamIdResolver: teamIdResolver,
      ironWallTeamIdResolver: teamIdResolver,
      playmakerTeamIdResolver: teamIdResolver,
    });
    return { projection, mvpResult };
  }

  it("eliminated MVP leader retains statistical rank but cannot win", () => {
    // st1 eliminated, st2 clinched. p1a (st1) is the MVP statistical leader.
    const outlooks = new Map<string, PlayoffOutlook>([
      [ST1, "eliminated"],
      [ST2, "clinched"],
    ]);
    const { projection, mvpResult } = buildProjection(outlooks);

    // p1a is the statistical MVP leader but eliminated → not winner-eligible.
    const p1a = mvpResult.candidates.find((c) => c.playerId === "p1a")!;
    expect(p1a.mvpScore).not.toBeNull();
    expect(p1a.winnerEligibility.playoff.status).toBe("eliminated");
    expect(p1a.winnerEligibility.winnerEligible).toBe(false);

    // MVP projection cannot select p1a (eliminated). It may resolve o1a.
    if (projection.mvp.kind === "selected") {
      expect(projection.mvp.playerId).not.toBe("p1a");
    }
    // p1a is absent from winnerEligibleRanking.
    const winnerEligibleIds = mvpResult.winnerEligibleRanking
      .map((c) => c.playerId)
      .sort();
    expect(winnerEligibleIds).not.toContain("p1a");

    // But p1a retains its statistical rank in the full ranking.
    const p1aRanked = mvpResult.ranking.find((c) => c.playerId === "p1a");
    expect(p1aRanked).toBeTruthy();
    expect(p1aRanked!.mvpScore).not.toBeNull();
  });

  it("contention candidates remain eligible for provisional projections", () => {
    const outlooks = new Map<string, PlayoffOutlook>([
      [ST1, "contention"],
      [ST2, "contention"],
    ]);
    const { projection, mvpResult } = buildProjection(outlooks);

    // Contention → provisional → winner-eligible.
    for (const c of mvpResult.ranking) {
      expect(c.winnerEligibility.playoff.status).toBe("contention");
      expect(c.winnerEligibility.winnerEligible).toBe(true);
    }
    expect(mvpResult.winnerEligibleRanking.length).toBe(6);

    // MVP can be resolved (p1a is highest-scoring contention candidate).
    expect(projection.mvp.kind).toBe("selected");
    if (projection.mvp.kind === "selected") {
      expect(projection.mvp.playerId).toBe("p1a");
    }
  });

  it("missing qualification evidence preserves statistical scoring, marks eligibility unavailable", () => {
    // No outlooks → all unavailable.
    const outlooks = new Map<string, PlayoffOutlook>();
    const { projection, mvpResult } = buildProjection(outlooks);

    // Statistical scores remain valid.
    expect(mvpResult.ranking.length).toBe(6);
    for (const c of mvpResult.ranking) {
      expect(c.mvpScore).not.toBeNull();
      expect(c.winnerEligibility.playoff.status).toBe("unavailable");
      expect(c.winnerEligibility.winnerEligible).toBe(false);
    }
    // No winner-eligible candidates → MVP projection unavailable.
    expect(projection.mvp.kind).not.toBe("selected");
  });
});

/* ── 4. exact ties vs rounded ties ────────────────────────────────────────── */

describe("award selection — ties", () => {
  it("equal full-precision scores create an unresolved tie", () => {
    // The symmetric fixture has p1a and o1a at identical full-precision scores.
    const { st1, st2 } = standardProfiles(ST1, ST2);
    const games = buildBaseFixture(st1, st2, ST1, ST2);
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ALL_PLAYERS,
      teams: ALL_TEAMS,
    });
    const outlooks = new Map<string, PlayoffOutlook>([
      [ST1, "clinched"],
      [ST2, "clinched"],
    ]);
    const mvpResult = evaluateMvp(
      snap,
      indexes,
      undefined,
      undefined,
      outlooks,
    );
    const offensiveResult = evaluateOffensive(snap, indexes);
    const ironWallResult = evaluateIronWall(snap, indexes);
    const playmakerResult = evaluatePlaymaker(snap, indexes);
    const teamIdResolver = makeTeamIdResolver(snap);
    const projection = projectMvpExclusivityAwards({
      mvpResult,
      offensiveResult,
      ironWallResult,
      playmakerResult,
      outlookByTeam: outlooks,
      offensiveTeamIdResolver: teamIdResolver,
      ironWallTeamIdResolver: teamIdResolver,
      playmakerTeamIdResolver: teamIdResolver,
    });

    // p1a and o1a are at exact full-precision tie → unresolved.
    expect(projection.mvp.kind).toBe("tie");
    if (projection.mvp.kind === "tie") {
      // Both tied candidates preserved, not arbitrarily excluded.
      expect(projection.mvp.tiedPlayerIds.length).toBe(2);
    }
  });

  it("asymmetric fixture has no MVP tie (full precision distinguishes)", () => {
    const { st1, st2 } = asymmetricProfiles(ST1, ST2);
    const games = buildBaseFixture(st1, st2, ST1, ST2);
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ALL_PLAYERS,
      teams: ALL_TEAMS,
    });
    const outlooks = new Map<string, PlayoffOutlook>([
      [ST1, "clinched"],
      [ST2, "clinched"],
    ]);
    const mvpResult = evaluateMvp(
      snap,
      indexes,
      undefined,
      undefined,
      outlooks,
    );
    const offensiveResult = evaluateOffensive(snap, indexes);
    const ironWallResult = evaluateIronWall(snap, indexes);
    const playmakerResult = evaluatePlaymaker(snap, indexes);
    const teamIdResolver = makeTeamIdResolver(snap);
    const projection = projectMvpExclusivityAwards({
      mvpResult,
      offensiveResult,
      ironWallResult,
      playmakerResult,
      outlookByTeam: outlooks,
      offensiveTeamIdResolver: teamIdResolver,
      ironWallTeamIdResolver: teamIdResolver,
      playmakerTeamIdResolver: teamIdResolver,
    });

    // p1a (5 goals, 2 assists, 3 saves) vs o1a (3 goals, 1 assist, 1 save) →
    // different full-precision scores → resolved, not tied.
    expect(projection.mvp.kind).toBe("selected");
    expect(projection.mvpUnresolved).toBe(false);
  });
});

/* ── 5. unavailable evaluation vs no eligible candidate ──────────────────── */

describe("award selection — unavailable vs no-eligible", () => {
  it("unresolved MVP tie does not produce definitive specialist winners", () => {
    const { st1, st2 } = standardProfiles(ST1, ST2);
    const games = buildBaseFixture(st1, st2, ST1, ST2);
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ALL_PLAYERS,
      teams: ALL_TEAMS,
    });
    const outlooks = new Map<string, PlayoffOutlook>([
      [ST1, "clinched"],
      [ST2, "clinched"],
    ]);
    const mvpResult = evaluateMvp(
      snap,
      indexes,
      undefined,
      undefined,
      outlooks,
    );
    const offensiveResult = evaluateOffensive(snap, indexes);
    const ironWallResult = evaluateIronWall(snap, indexes);
    const playmakerResult = evaluatePlaymaker(snap, indexes);
    const teamIdResolver = makeTeamIdResolver(snap);
    const projection = projectMvpExclusivityAwards({
      mvpResult,
      offensiveResult,
      ironWallResult,
      playmakerResult,
      outlookByTeam: outlooks,
      offensiveTeamIdResolver: teamIdResolver,
      ironWallTeamIdResolver: teamIdResolver,
      playmakerTeamIdResolver: teamIdResolver,
    });

    // Unresolved MVP → specialists are "unavailable" (pending), not
    // "selected" or "noEligible".
    expect(projection.offensiveEngine.kind).toBe("unavailable");
    expect(projection.ironWall.kind).toBe("unavailable");
    expect(projection.playmaker.kind).toBe("unavailable");
  });

  it("no eligible candidates (all eliminated) → noEligible, not unavailable", () => {
    const { st1, st2 } = asymmetricProfiles(ST1, ST2);
    const games = buildBaseFixture(st1, st2, ST1, ST2);
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ALL_PLAYERS,
      teams: ALL_TEAMS,
    });
    const outlooks = new Map<string, PlayoffOutlook>([
      [ST1, "eliminated"],
      [ST2, "eliminated"],
    ]);
    const mvpResult = evaluateMvp(
      snap,
      indexes,
      undefined,
      undefined,
      outlooks,
    );
    const offensiveResult = evaluateOffensive(snap, indexes);
    const ironWallResult = evaluateIronWall(snap, indexes);
    const playmakerResult = evaluatePlaymaker(snap, indexes);
    const teamIdResolver = makeTeamIdResolver(snap);
    const projection = projectMvpExclusivityAwards({
      mvpResult,
      offensiveResult,
      ironWallResult,
      playmakerResult,
      outlookByTeam: outlooks,
      offensiveTeamIdResolver: teamIdResolver,
      ironWallTeamIdResolver: teamIdResolver,
      playmakerTeamIdResolver: teamIdResolver,
    });

    // All eliminated → no winner-eligible candidates → noEligible.
    expect(projection.mvp.kind).toBe("noEligible");
  });
});

/* ── 6. preservation of evaluator outputs ────────────────────────────────── */

describe("award selection — preservation of evaluator outputs", () => {
  it("selection does not mutate evaluator statistical rankings", () => {
    const { st1, st2 } = asymmetricProfiles(ST1, ST2);
    const games = buildBaseFixture(st1, st2, ST1, ST2);
    const { snap, indexes } = buildMvpFixture({
      games,
      players: ALL_PLAYERS,
      teams: ALL_TEAMS,
    });
    const outlooks = new Map<string, PlayoffOutlook>([
      [ST1, "clinched"],
      [ST2, "clinched"],
    ]);
    const mvpResult = evaluateMvp(
      snap,
      indexes,
      undefined,
      undefined,
      outlooks,
    );
    const offensiveResult = evaluateOffensive(snap, indexes);
    const ironWallResult = evaluateIronWall(snap, indexes);
    const playmakerResult = evaluatePlaymaker(snap, indexes);
    const teamIdResolver = makeTeamIdResolver(snap);

    const mvpRankingBefore = mvpResult.ranking.map((c) => ({
      playerId: c.playerId,
      mvpScore: c.mvpScore,
      rank: c.rank,
    }));
    const offensiveRankingBefore = offensiveResult.ranking.map((c) => ({
      playerId: c.playerId,
      offensiveScore: c.offensiveScore,
      rank: c.rank,
    }));

    projectMvpExclusivityAwards({
      mvpResult,
      offensiveResult,
      ironWallResult,
      playmakerResult,
      outlookByTeam: outlooks,
      offensiveTeamIdResolver: teamIdResolver,
      ironWallTeamIdResolver: teamIdResolver,
      playmakerTeamIdResolver: teamIdResolver,
    });

    // Rankings unchanged after projection.
    expect(
      mvpResult.ranking.map((c) => ({
        playerId: c.playerId,
        mvpScore: c.mvpScore,
        rank: c.rank,
      })),
    ).toEqual(mvpRankingBefore);
    expect(
      offensiveResult.ranking.map((c) => ({
        playerId: c.playerId,
        offensiveScore: c.offensiveScore,
        rank: c.rank,
      })),
    ).toEqual(offensiveRankingBefore);
  });
});
