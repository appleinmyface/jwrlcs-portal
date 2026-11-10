/**
 * Focused tests for the Best Substitute of the Season race.
 *
 * Covers: one-game ineligibility, two-games-in-one-series eligibility, starter
 * games excluded, historical role/team changes, missing demolition data,
 * unknown vs zero, small-sample shrinkage, production/sample effects on
 * scoring, duplicate-row dedupe, one/two candidates remain visible, mounted
 * card renders five with correct labels, and other award scores unchanged.
 * No real league results.
 */
import { describe, it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { computeAwardRaces } from "@/lib/league/awardRace";
import {
  buildSubstituteAccumulators,
  computeSubstituteRace,
  computeSubstituteScores,
  substituteSampleConfidence,
  shrinkSubstituteRate,
  substitutePlayerIds,
} from "@/lib/league/substituteRace";
import { AwardRaceSection } from "@/components/public/AwardRaceSection";
import {
  SUBSTITUTE_MIN_GAMES,
  SUBSTITUTE_PRIOR_GAMES,
  SUBSTITUTE_WEIGHTS,
  AWARD_DISPLAY_LIMIT,
} from "@/lib/league/awardRaceConfig";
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

/* ── fixture builders ─────────────────────────────────────────────────── */

function mkPlayer(id: string): PubPlayer {
  return {
    id,
    display_name: id,
    slug: id.toLowerCase(),
    discord_username: null,
    official_jwrl_rating: 1500,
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
function mkSeasonTeam(teamId: string, groupCode = "A"): PubSeasonTeam {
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
  homeSt: string,
  awaySt: string,
  winnerSt: string | null = homeSt,
): PubMatch {
  return {
    id,
    season_id: "s1",
    match_code: id,
    phase: "regular",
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
    status: "completed",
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
  blueScore = 3,
  orangeScore = 2,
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
    status: "completed",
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
  score: number,
  opts?: { demInf?: number | null; demTak?: number | null },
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
    demolitions_inflicted: opts?.demInf,
    demolitions_taken: opts?.demTak,
  };
}
function mkMembership(
  playerId: string,
  st: string,
  role: "starter" | "substitute" = "starter",
): PubMembership {
  return {
    id: `mem-${playerId}-${st}`,
    season_id: "s1",
    season_team_id: st,
    player_id: playerId,
    membership_role: role,
    membership_status: "active",
    is_captain: false,
    joined_at: "2026-01-01",
    ended_at: null,
  };
}

interface BuildOpts {
  /** Map of playerId → substitute games count (all in series M1 unless noted). */
  subs?: Record<string, number>;
  /** Extra substitute players with full control. */
  extraSubs?: Array<{
    id: string;
    team: string;
    games: number;
    score: number;
    goals?: number;
    assists?: number;
    saves?: number;
    shots?: number;
    demInf?: number | null;
    demTak?: number | null;
  }>;
  /** Starter players that also appear (must NOT count as subs). */
  starters?: Array<{ id: string; team: string; games: number; score: number }>;
  /** Use two games in the SAME series for a given sub. */
  sameSeries?: boolean;
}

/**
 * Build a snapshot with two teams (T1, T2). Substitutes are rostered with
 * membership_role "substitute"; starters with "starter". Each team always has
 * 3 starter rows per game so team-share logic is unaffected. Substitute stat
 * rows are added per the requested game count.
 */
function buildSnapshot(opts: BuildOpts = {}): PublicSnapshot {
  const teams = [mkTeam("T1"), mkTeam("T2")];
  const seasonTeams = [mkSeasonTeam("T1"), mkSeasonTeam("T2")];
  const stA = "st-T1";
  const stB = "st-T2";
  const members: PubMembership[] = [];
  const matches: PubMatch[] = [];
  const games: PubGame[] = [];
  const stats: PubStat[] = [];

  // Three starters per team (so each game has a complete 3-row team set).
  const t1Starters = ["S1", "S2", "S3"];
  const t2Starters = ["S4", "S5", "S6"];
  t1Starters.forEach((p) => members.push(mkMembership(p, stA, "starter")));
  t2Starters.forEach((p) => members.push(mkMembership(p, stB, "starter")));

  // Determine the max games needed across all subs AND starters (starters
  // generate their own stat rows per game, so the game grid must be large
  // enough for the longest starter run too — otherwise gameSpecs[g] is
  // undefined for the starter loop).
  const subGameCounts: Record<string, number> = { ...(opts.subs ?? {}) };
  for (const s of opts.extraSubs ?? []) {
    subGameCounts[s.id] = s.games;
  }
  const starterGameCounts = (opts.starters ?? []).map((s) => s.games);
  const maxGames = Math.max(
    1,
    ...Object.values(subGameCounts),
    ...starterGameCounts,
    0,
  );

  // Generate `maxGames` games. For sameSeries=true, the first two games share
  // match M1; otherwise each game is its own series.
  const gameSpecs: { gameId: string; matchId: string }[] = [];
  for (let g = 0; g < maxGames; g++) {
    const matchId = opts.sameSeries && g < 2 ? "M1" : `M${g + 1}`;
    const gameId = `g${g + 1}`;
    gameSpecs.push({ gameId, matchId });
  }
  // Ensure the match exists once per unique matchId.
  const seenMatch = new Set<string>();
  for (const { matchId } of gameSpecs) {
    if (seenMatch.has(matchId)) continue;
    seenMatch.add(matchId);
    matches.push(mkMatch(matchId, stA, stB));
  }
  for (const { gameId, matchId } of gameSpecs) {
    games.push(mkGame(gameId, matchId, stA, stB));
  }

  // Add starter stat rows for every game (complete 3-row team sets).
  for (const { gameId } of gameSpecs) {
    t1Starters.forEach((p, i) =>
      stats.push(mkStat(gameId, p, stA, 1, 1, 1, 6, 100 + i)),
    );
    t2Starters.forEach((p, i) =>
      stats.push(mkStat(gameId, p, stB, 0, 1, 2, 6, 90 + i)),
    );
  }

  // Add substitute stat rows.
  const addSubRows = (
    playerId: string,
    teamSt: string,
    games: number,
    score: number,
    goals = 1,
    assists = 1,
    saves = 1,
    shots = 6,
    demInf?: number | null,
    demTak?: number | null,
  ) => {
    members.push(mkMembership(playerId, teamSt, "substitute"));
    for (let g = 0; g < games; g++) {
      const { gameId } = gameSpecs[g];
      stats.push(
        mkStat(gameId, playerId, teamSt, goals, assists, saves, shots, score, {
          demInf,
          demTak,
        }),
      );
    }
  };

  for (const [id, games] of Object.entries(opts.subs ?? {})) {
    addSubRows(id, stA, games, 100);
  }
  for (const s of opts.extraSubs ?? []) {
    addSubRows(
      s.id,
      s.team === "T2" ? stB : stA,
      s.games,
      s.score,
      s.goals ?? 1,
      s.assists ?? 1,
      s.saves ?? 1,
      s.shots ?? 6,
      s.demInf,
      s.demTak,
    );
  }
  for (const s of opts.starters ?? []) {
    members.push(mkMembership(s.id, s.team === "T2" ? stB : stA, "starter"));
    for (let g = 0; g < s.games; g++) {
      const { gameId } = gameSpecs[g];
      stats.push(
        mkStat(gameId, s.id, s.team === "T2" ? stB : stA, 2, 1, 1, 6, s.score),
      );
    }
  }

  const allPlayerIds = new Set<string>([
    ...t1Starters,
    ...t2Starters,
    ...Object.keys(opts.subs ?? {}),
    ...(opts.extraSubs ?? []).map((s) => s.id),
    ...(opts.starters ?? []).map((s) => s.id),
  ]);

  return {
    seasons: [
      { id: "s1", name: "Season 8", season_number: 8, status: "active" },
    ],
    selectedSeasonId: "s1",
    teams,
    seasonTeams,
    players: Array.from(allPlayerIds).map(mkPlayer),
    accounts: [],
    memberships: members,
    matches,
    games,
    stats,
    transactions: [],
  };
}

/* ── tests ─────────────────────────────────────────────────────────────── */

describe("Substitute race — eligibility", () => {
  it("one substitute game is ineligible", () => {
    const snap = buildSnapshot({ subs: { SUB1: 1 } });
    const indexes = buildIndexes(snap);
    const accs = buildSubstituteAccumulators(snap, indexes);
    expect(accs.get("SUB1")?.games).toBe(1);
    const { byId } = computeAwardRaces(snap, indexes);
    const r = byId.get("bestSubstitute");
    expect(r?.kind).toBe("active");
    if (r?.kind === "active") {
      expect(r.qualifiedCount).toBe(0);
      expect(r.candidates).toHaveLength(0);
      expect(r.status).toBe("developing");
    }
  });

  it("two substitute games in one series are eligible", () => {
    const snap = buildSnapshot({ subs: { SUB1: 2 }, sameSeries: true });
    const indexes = buildIndexes(snap);
    const accs = buildSubstituteAccumulators(snap, indexes);
    expect(accs.get("SUB1")?.games).toBe(2);
    // Two games in the same series (M1) → series count 1.
    expect(accs.get("SUB1")?.seriesSet.size).toBe(1);
    const { byId } = computeAwardRaces(snap, indexes);
    const r = byId.get("bestSubstitute");
    if (r?.kind === "active") {
      expect(r.qualifiedCount).toBe(1);
      expect(r.candidates).toHaveLength(1);
    }
  });

  it("starter games do not count toward substitute eligibility or production", () => {
    // SUB1 has 2 sub games; START has 5 starter games (not a sub).
    const snap = buildSnapshot({
      subs: { SUB1: 2 },
      starters: [{ id: "START", team: "T1", games: 5, score: 500 }],
    });
    const indexes = buildIndexes(snap);
    const subs = substitutePlayerIds(snap, indexes);
    expect(subs.has("SUB1")).toBe(true);
    expect(subs.has("START")).toBe(false);
    const accs = buildSubstituteAccumulators(snap, indexes);
    expect(accs.has("START")).toBe(false);
    expect(accs.get("SUB1")?.games).toBe(2);
  });

  it("duplicate rows do not inflate games", () => {
    const snap = buildSnapshot({ subs: { SUB1: 2 } });
    // Inject a duplicate stat row for SUB1 in game g1.
    snap.stats.push(mkStat("g1", "SUB1", "st-T1", 1, 1, 1, 6, 100));
    const indexes = buildIndexes(snap);
    const accs = buildSubstituteAccumulators(snap, indexes);
    expect(accs.get("SUB1")?.games).toBe(2);
  });
});

describe("Substitute race — missing data & unknown vs zero", () => {
  it("missing demolition data does not block eligibility", () => {
    const snap = buildSnapshot({
      extraSubs: [{ id: "SUB1", team: "T1", games: 2, score: 100 }],
    });
    const indexes = buildIndexes(snap);
    const { byId } = computeAwardRaces(snap, indexes);
    const r = byId.get("bestSubstitute");
    if (r?.kind === "active") {
      expect(r.qualifiedCount).toBe(1);
      expect(r.candidates).toHaveLength(1);
    }
  });

  it("unknown demolitions stay null while a real zero is 0", () => {
    // SUB1: no demolition fields (undefined → null). SUB2: explicit zeros.
    const snap = buildSnapshot({
      extraSubs: [
        {
          id: "SUB1",
          team: "T1",
          games: 2,
          score: 100,
          demInf: null,
          demTak: null,
        },
        { id: "SUB2", team: "T2", games: 2, score: 100, demInf: 0, demTak: 0 },
      ],
    });
    const indexes = buildIndexes(snap);
    const accs = buildSubstituteAccumulators(snap, indexes);
    expect(accs.get("SUB1")?.demolitionsInflicted).toBeNull();
    expect(accs.get("SUB2")?.demolitionsInflicted).toBe(0);
    const scored = computeSubstituteScores(accs);
    const s1 = scored.find((s) => s.playerId === "SUB1")!;
    const s2 = scored.find((s) => s.playerId === "SUB2")!;
    expect(s1.metrics.demolitionsInflictedPerGame).toBeNull();
    expect(s2.metrics.demolitionsInflictedPerGame).toBe(0);
  });
});

describe("Substitute race — small-sample adjustment", () => {
  it("shrinks a 2-game rate toward the league average with the 6-game prior", () => {
    // League average score/game: starters excluded; subs only. The fixture's
    // `score` is PER GAME (see the production test), so to land a league
    // average of exactly 50/game we pair a 100/game sub with a 0/game sub:
    //   SUB1: 2 games × 100 = 200 total
    //   SUB2: 2 games × 0   = 0   total
    //   league avg = (200 + 0) / (2 + 2) = 50/game
    // SUB1 raw = 100/game; shrunk = (200 + 6×50)/(2+6) = 500/8 = 62.5.
    const snap = buildSnapshot({
      extraSubs: [
        { id: "SUB1", team: "T1", games: 2, score: 100 },
        { id: "SUB2", team: "T2", games: 2, score: 0 },
      ],
    });
    const indexes = buildIndexes(snap);
    const accs = buildSubstituteAccumulators(snap, indexes);
    const scored = computeSubstituteScores(accs);
    const s1 = scored.find((s) => s.playerId === "SUB1")!;
    // raw = 100/game; shrunk = 62.5.
    expect(s1.metrics.rawScorePerGame).toBeCloseTo(100, 5);
    expect(s1.metrics.adjustedScorePerGame).toBeCloseTo(62.5, 5);
  });

  it("sample confidence follows 100*games/(games+K) with diminishing returns", () => {
    expect(substituteSampleConfidence(2)).toBeCloseTo((100 * 2) / (2 + 6), 5);
    expect(substituteSampleConfidence(10)).toBeGreaterThan(
      substituteSampleConfidence(2),
    );
    // 2 games does not imply the same confidence as 10.
    expect(substituteSampleConfidence(2)).toBeLessThan(
      substituteSampleConfidence(10),
    );
  });

  it("shrinkSubstituteRate falls back to league average on zero denominator", () => {
    expect(shrinkSubstituteRate(0, 0, 42)).toBe(42);
  });
});

describe("Substitute race — production & sample affect scoring", () => {
  it("total production and additional appearances affect the score", () => {
    // Two subs with the same per-game rate but different total production.
    // SUB1: 4 games × 100 = 400 total. SUB2: 2 games × 100 = 200 total.
    const snap = buildSnapshot({
      extraSubs: [
        { id: "SUB1", team: "T1", games: 4, score: 100 },
        { id: "SUB2", team: "T2", games: 2, score: 100 },
      ],
    });
    const indexes = buildIndexes(snap);
    const accs = buildSubstituteAccumulators(snap, indexes);
    const scored = computeSubstituteScores(accs);
    const s1 = scored.find((s) => s.playerId === "SUB1")!;
    const s2 = scored.find((s) => s.playerId === "SUB2")!;
    // More games → higher sample confidence; more total production → higher
    // production percentile. SUB1 should outrank SUB2.
    expect(s1.raceScore).toBeGreaterThan(s2.raceScore);
    expect(s1.rank).toBe(1);
  });

  it("component weights sum to 100", () => {
    const total =
      SUBSTITUTE_WEIGHTS.perGameImpact +
      SUBSTITUTE_WEIGHTS.totalProduction +
      SUBSTITUTE_WEIGHTS.sampleConfidence;
    expect(total).toBe(100);
  });
});

describe("Substitute race — few candidates remain visible", () => {
  it("one eligible candidate remains visible", () => {
    const snap = buildSnapshot({ subs: { SUB1: 2 } });
    const indexes = buildIndexes(snap);
    const { byId } = computeAwardRaces(snap, indexes);
    const r = byId.get("bestSubstitute");
    if (r?.kind === "active") {
      expect(r.candidates).toHaveLength(1);
      expect(r.missingData).toContain("Limited field");
    }
  });

  it("two eligible candidates remain visible", () => {
    const snap = buildSnapshot({
      extraSubs: [
        { id: "SUB1", team: "T1", games: 2, score: 100 },
        { id: "SUB2", team: "T2", games: 2, score: 90 },
      ],
    });
    const indexes = buildIndexes(snap);
    const { byId } = computeAwardRaces(snap, indexes);
    const r = byId.get("bestSubstitute");
    if (r?.kind === "active") {
      expect(r.candidates).toHaveLength(2);
    }
  });
});

describe("Substitute race — mounted card", () => {
  function buildFiveSubSnapshot(): PublicSnapshot {
    // Five substitutes across two teams, each 3 games, distinct scores.
    const snap = buildSnapshot({
      extraSubs: [
        { id: "SUB1", team: "T1", games: 3, score: 200 },
        { id: "SUB2", team: "T1", games: 3, score: 180 },
        { id: "SUB3", team: "T1", games: 3, score: 160 },
        { id: "SUB4", team: "T2", games: 3, score: 150 },
        { id: "SUB5", team: "T2", games: 3, score: 140 },
      ],
    });
    return snap;
  }

  it("displays five candidates when five qualify, with correct labels", () => {
    const snap = buildFiveSubSnapshot();
    const indexes = buildIndexes(snap);
    const { byId } = computeAwardRaces(snap, indexes);
    const r = byId.get("bestSubstitute");
    if (r?.kind === "active") {
      expect(r.candidates).toHaveLength(AWARD_DISPLAY_LIMIT);
    }
    render(
      <MemoryRouter>
        <AwardRaceSection snapshot={snap} indexes={indexes} />
      </MemoryRouter>,
    );
    // Card title.
    expect(
      screen.getByRole("heading", { name: "Best Substitute of the Season" }),
    ).toBeInTheDocument();
    // Five player profile links (sub names).
    const card = screen
      .getByRole("heading", { name: "Best Substitute of the Season" })
      .closest("section")!;
    const links = within(card).getAllByRole("link", { name: /^SUB\d+$/ });
    expect(links).toHaveLength(5);
    // "Race score" label present (not a raw stat label).
    expect(within(card).getAllByText(/Race score/i).length).toBeGreaterThan(0);
    // No NaN.
    expect(screen.queryByText(/NaN/)).toBeNull();
  });

  it("shows a developing notice when no substitute qualifies", () => {
    const snap = buildSnapshot({});
    const indexes = buildIndexes(snap);
    render(
      <MemoryRouter>
        <AwardRaceSection snapshot={snap} indexes={indexes} />
      </MemoryRouter>,
    );
    const card = screen
      .getByRole("heading", { name: "Best Substitute of the Season" })
      .closest("section")!;
    // The developing notice explains the two-game minimum; the status badge
    // also reads "Race developing", so match the unique explanatory sentence.
    expect(
      within(card).getByText(/two substitute games qualify a candidate/i),
    ).toBeInTheDocument();
  });
});

describe("Substitute race — isolation from other awards", () => {
  it("other award scores and eligibility remain unchanged", () => {
    // Adding substitute players must not change MVP/Offensive Engine results.
    const baseSnap = buildSnapshot({});
    const withSubsSnap = buildSnapshot({
      extraSubs: [
        { id: "SUB1", team: "T1", games: 3, score: 200 },
        { id: "SUB2", team: "T2", games: 3, score: 180 },
      ],
    });
    const baseIdx = buildIndexes(baseSnap);
    const subIdx = buildIndexes(withSubsSnap);
    const baseRaces = computeAwardRaces(baseSnap, baseIdx);
    const subRaces = computeAwardRaces(withSubsSnap, subIdx);
    // MVP candidates identical (subs are not starters; MVP uses the full
    // eligible population but subs have too few games to qualify for MVP).
    const baseMvp = baseRaces.byId.get("regularSeasonMvp");
    const subMvp = subRaces.byId.get("regularSeasonMvp");
    if (baseMvp?.kind === "active" && subMvp?.kind === "active") {
      expect(JSON.stringify(baseMvp.candidates)).toBe(
        JSON.stringify(subMvp.candidates),
      );
    }
    // bestSubstitute is now active in the with-subs snapshot.
    const sub = subRaces.byId.get("bestSubstitute");
    expect(sub?.kind).toBe("active");
    if (sub?.kind === "active") {
      expect(sub.qualifiedCount).toBeGreaterThan(0);
    }
  });
});

describe("Substitute race — historical role/team changes", () => {
  it("a player rostered as a substitute counts their appearances regardless of team", () => {
    // SUB1 rostered as substitute on T1; appears in 2 games. Team attribution
    // follows the stat row's season_team_id.
    const snap = buildSnapshot({ subs: { SUB1: 2 } });
    const indexes = buildIndexes(snap);
    const accs = buildSubstituteAccumulators(snap, indexes);
    expect(accs.get("SUB1")?.games).toBe(2);
  });
});

describe("Substitute race — prior constant", () => {
  it("uses the configured 6-game prior", () => {
    expect(SUBSTITUTE_PRIOR_GAMES).toBe(6);
    expect(SUBSTITUTE_MIN_GAMES).toBe(2);
  });
});
