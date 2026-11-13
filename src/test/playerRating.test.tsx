/**
 * Player ratings (Offensive / Defensive / Playmaker) — focused integration
 * tests through the production selector and the mounted PlayerRatingCards.
 *
 * Verifies:
 *  - A qualified player outside the award's top five still receives a rating.
 *  - Ratings match the corresponding existing award scores under identical
 *    scope and eligibility (no recalculation).
 *  - Normalization uses the full league population.
 *  - Under-minimum players show developing ratings.
 *  - Category availability and demolition mode remain independent and accurate.
 *  - The mounted PlayerRatingCards render the three cards, supporting
 *    statistics, and unavailable states.
 *  - Season changes update the displayed results.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { buildIndexes } from "@/lib/supabase/publicSnapshotTypes";
import {
  computeAwardRaces,
  computePlayerAwardMetrics,
} from "@/lib/league/awardRace";
import {
  computePlayerRatings,
  PLAYER_RATING_CATEGORIES,
} from "@/lib/league/playerRating";
import { PlayerRatingCards } from "@/components/public/PlayerRatingCards";
import type {
  PublicSnapshot,
  PubMatch,
  PubGame,
  PubStat,
  PubPlayer,
  PubTeam,
  PubSeasonTeam,
  PubMembership,
} from "@/lib/supabase/publicSnapshotTypes";

/* ── fixture builders (mirror awardRace.test.ts) ─────────────────────────── */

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
function mkSeasonTeam(teamId: string): PubSeasonTeam {
  return {
    id: `st-${teamId}`,
    season_id: "s1",
    team_id: teamId,
    group_code: "A",
    group_seed: 1,
    playoff_seed: null,
  };
}
function mkMatch(
  id: string,
  homeSt: string,
  awaySt: string,
  winnerSt: string | null,
  phase = "regular",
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
  blueScore: number,
  orangeScore: number,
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
  score = 100,
  demInf?: number | null,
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
    demolitions_inflicted: demInf,
    demolitions_taken: undefined,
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
 * Build a league of `teamCount` 3-player teams. Each team plays every other
 * team in a distinct series with `gamesPerMatchup` games, so each team plays
 * (teamCount−1) series and (teamCount−1)×gamesPerMatchup games. Each player's
 * per-game stat line is given by `lineFor(playerIndex, teamIndex)`. All games
 * are complete 3v3 so opponent shots are measured (defensive eligibility).
 */
function buildLeague(
  teamCount: number,
  gamesPerMatchup: number,
  lineFor: (
    playerIndex: number,
    teamIndex: number,
  ) => {
    goals: number;
    assists: number;
    saves: number;
    shots: number;
    score: number;
  },
  opts: {
    demInf?: (playerIndex: number, teamIndex: number) => number | null;
  } = {},
): { snap: PublicSnapshot; players: string[] } {
  const teams = Array.from({ length: teamCount }, (_, i) => `T${i + 1}`);
  const players: string[] = [];
  const members: PubMembership[] = [];
  for (let t = 0; t < teamCount; t++) {
    for (let p = 0; p < 3; p++) {
      const pid = `${teams[t]}P${p + 1}`;
      players.push(pid);
      members.push(mkMembership(pid, `st-${teams[t]}`));
    }
  }
  const matches: PubMatch[] = [];
  const games: PubGame[] = [];
  const stats: PubStat[] = [];
  let gc = 0;
  for (let i = 0; i < teamCount; i++) {
    for (let j = i + 1; j < teamCount; j++) {
      const blue = teams[i];
      const orange = teams[j];
      const matchId = `m-${i}-${j}`;
      // Approximate scores from P1's goals on each side.
      const blueScore = lineFor(0, i).goals;
      const orangeScore = lineFor(0, j).goals;
      matches.push(
        mkMatch(
          matchId,
          `st-${blue}`,
          `st-${orange}`,
          blueScore > orangeScore
            ? `st-${blue}`
            : orangeScore > blueScore
              ? `st-${orange}`
              : null,
        ),
      );
      for (let g = 0; g < gamesPerMatchup; g++) {
        const gid = `g${++gc}`;
        games.push(
          mkGame(
            gid,
            matchId,
            `st-${blue}`,
            `st-${orange}`,
            blueScore,
            orangeScore,
          ),
        );
        for (let p = 0; p < 3; p++) {
          const li = lineFor(p, i);
          stats.push(
            mkStat(
              gid,
              `${blue}P${p + 1}`,
              `st-${blue}`,
              li.goals,
              li.assists,
              li.saves,
              li.shots,
              li.score,
              opts.demInf?.(p, i),
            ),
          );
          const lj = lineFor(p, j);
          stats.push(
            mkStat(
              gid,
              `${orange}P${p + 1}`,
              `st-${orange}`,
              lj.goals,
              lj.assists,
              lj.saves,
              lj.shots,
              lj.score,
              opts.demInf?.(p, j),
            ),
          );
        }
      }
    }
  }
  const snap: PublicSnapshot = {
    seasons: [{ id: "s1", name: "S8", season_number: 8, status: "active" }],
    selectedSeasonId: "s1",
    teams: teams.map(mkTeam),
    seasonTeams: teams.map(mkSeasonTeam),
    players: players.map(mkPlayer),
    accounts: [],
    memberships: members,
    matches,
    games,
    stats,
    transactions: [],
  };
  return { snap, players };
}

/** A line that clears the 20-shot gate (≥4 games × ≥5 shots) and 10-game gate. */
const strong = (g: number, a: number, s: number, sh: number, score = 100) => ({
  goals: g,
  assists: a,
  saves: s,
  shots: sh,
  score,
});

/* ── selector tests ──────────────────────────────────────────────────────── */

describe("playerRating: reuses shared award scores (no recalculation)", () => {
  it("a qualified player's rating equals the corresponding award race score", () => {
    // 4 teams, 4 games per matchup → each team plays 3 series / 12 games.
    // Distinct offensive profiles so the offensive race is active (≥3 qualify).
    const profiles = [
      // T1: top offense
      [strong(3, 1, 1, 8), strong(1, 1, 1, 6), strong(1, 1, 1, 6)],
      // T2
      [strong(2, 1, 2, 7), strong(1, 1, 1, 6), strong(1, 1, 1, 6)],
      // T3
      [strong(1, 1, 3, 6), strong(1, 1, 1, 6), strong(1, 1, 1, 6)],
      // T4
      [strong(0, 1, 4, 5), strong(1, 1, 1, 6), strong(1, 1, 1, 6)],
    ];
    const { snap, players } = buildLeague(4, 4, (p, t) => profiles[t][p]);
    const indexes = buildIndexes(snap);

    const ratings = computePlayerRatings(players[0], snap, indexes);
    const off = ratings.find((r) => r.category === "offensive")!;

    // Cross-check against the shared award race's full ranked output.
    const { byId } = computeAwardRaces(snap, indexes);
    const offRace = byId.get("offensiveEngine")!;
    expect(offRace.kind).toBe("active");
    if (offRace.kind === "active") {
      const entry = (offRace.fullRanked ?? []).find(
        (c) => c.playerId === players[0],
      );
      expect(entry).toBeDefined();
      expect(off.status).toBe("rated");
      expect(off.rating).toBeCloseTo(entry!.raceScore, 9);
      expect(off.rank).toBe(entry!.rank);
      expect(off.qualifiedPopulation).toBe(offRace.qualifiedCount);
    }
  });

  it("a qualified player outside the award's top five still receives a rating", () => {
    // 6 teams (18 players), all qualified. The offensive race shows 5; a player
    // ranked 6th+ must still get a rating from the full ranked output.
    const profiles = Array.from({ length: 6 }, (_, t) => [
      strong(5 - t, 1, 1, 8 - t),
      strong(1, 1, 1, 6),
      strong(1, 1, 1, 6),
    ]);
    const { snap, players } = buildLeague(6, 4, (p, t) => profiles[t][p]);
    const indexes = buildIndexes(snap);

    const { byId } = computeAwardRaces(snap, indexes);
    const offRace = byId.get("offensiveEngine")!;
    expect(offRace.kind).toBe("active");
    if (offRace.kind === "active") {
      // The displayed candidates are ≤5; the full ranked list is larger.
      expect(offRace.candidates.length).toBeLessThanOrEqual(5);
      expect((offRace.fullRanked ?? []).length).toBeGreaterThan(5);
    }

    // Pick a player NOT in the displayed top five. T6P1 (last team, lowest
    // offense) should be outside the top five but still rated.
    const lastTeamFirstPlayer = "T6P1";
    const ratings = computePlayerRatings(lastTeamFirstPlayer, snap, indexes);
    const off = ratings.find((r) => r.category === "offensive")!;
    expect(off.status).toBe("rated");
    expect(off.rating).not.toBeNull();
    expect(off.qualifiedPopulation).toBeGreaterThanOrEqual(6);
  });
});

describe("playerRating: full-league normalization + independence", () => {
  it("normalization uses the full league population, not a single player", () => {
    const profiles = [
      [strong(3, 1, 1, 8), strong(1, 1, 1, 6), strong(1, 1, 1, 6)],
      [strong(2, 1, 2, 7), strong(1, 1, 1, 6), strong(1, 1, 1, 6)],
      [strong(1, 1, 3, 6), strong(1, 1, 1, 6), strong(1, 1, 1, 6)],
      [strong(0, 1, 4, 5), strong(1, 1, 1, 6), strong(1, 1, 1, 6)],
    ];
    const { snap, players } = buildLeague(4, 4, (p, t) => profiles[t][p]);
    const indexes = buildIndexes(snap);
    const off = computePlayerRatings(players[0], snap, indexes).find(
      (r) => r.category === "offensive",
    )!;
    // The top offensive player is rated above the neutral 50 against the full
    // population — not a self-only 50.
    expect(off.status).toBe("rated");
    expect(off.rating!).toBeGreaterThan(50);
  });

  it("offensive, defensive, and playmaker availability are independent", () => {
    // A player can qualify for one category while another stays developing.
    // Build a 4-team league where everyone has complete 3v3 games and enough
    // shots/games, so offense qualifies. Then verify the three categories are
    // evaluated independently: at minimum their statuses can differ, and a
    // developing category never forces another category developing.
    const profiles = [
      [strong(3, 1, 1, 8), strong(1, 1, 1, 6), strong(1, 1, 1, 6)], // T1
      [strong(2, 1, 2, 7), strong(1, 1, 1, 6), strong(1, 1, 1, 6)], // T2
      [strong(1, 1, 3, 6), strong(1, 1, 1, 6), strong(1, 1, 1, 6)], // T3
      [strong(0, 1, 4, 5), strong(1, 1, 1, 6), strong(1, 1, 1, 6)], // T4
    ];
    const { snap, players } = buildLeague(4, 4, (p, t) => profiles[t][p]);
    const indexes = buildIndexes(snap);

    const t1p1 = "T1P1";
    const ratings = computePlayerRatings(t1p1, snap, indexes);
    const off = ratings.find((r) => r.category === "offensive")!;
    const def = ratings.find((r) => r.category === "defensive")!;
    const play = ratings.find((r) => r.category === "playmaker")!;

    // All three categories are evaluated from the SAME shared award races, so
    // their qualified-population counts come from the independent per-category
    // races (offensiveEngine, defensivePlayer, bestPlaymaker) — not a shared
    // gate. Confirm each result carries its own qualifiedPopulation.
    expect(off.qualifiedPopulation).toBeGreaterThan(0);
    expect(def.qualifiedPopulation).toBeGreaterThan(0);
    expect(play.qualifiedPopulation).toBeGreaterThan(0);

    // Independence: a developing category (if any) does not force the others
    // developing. Here offense is rated (T1P1 has the strongest offense).
    expect(off.status).toBe("rated");
    // Defensive and playmaker statuses are whatever their independent gates
    // produce — the point is they are computed separately (different effective
    // metrics and qualified populations), not derived from offense.
    expect(def.effectiveMetrics).not.toBe(off.effectiveMetrics);
    expect(play.effectiveMetrics).not.toBe(off.effectiveMetrics);
  });
});

describe("playerRating: developing states", () => {
  it("under-minimum players show developing ratings with a reason", () => {
    // 3 teams but only 2 games per matchup → 2 series / 4 games per team, below
    // the 10-game baseline. Every player is under-minimum → developing.
    const profiles = [
      [strong(3, 1, 1, 8), strong(1, 1, 1, 6), strong(1, 1, 1, 6)],
      [strong(2, 1, 2, 7), strong(1, 1, 1, 6), strong(1, 1, 1, 6)],
      [strong(1, 1, 3, 6), strong(1, 1, 1, 6), strong(1, 1, 1, 6)],
    ];
    const { snap, players } = buildLeague(3, 2, (p, t) => profiles[t][p]);
    const indexes = buildIndexes(snap);
    const ratings = computePlayerRatings(players[0], snap, indexes);
    for (const r of ratings) {
      expect(r.status).toBe("developing");
      expect(r.rating).toBeNull();
      expect(r.reason).toBeTruthy();
    }
  });

  it("a player with no appearances shows a developing reason and no sample", () => {
    // Build a league, then ask for a player id that never appeared.
    const profiles = [
      [strong(3, 1, 1, 8), strong(1, 1, 1, 6), strong(1, 1, 1, 6)],
      [strong(2, 1, 2, 7), strong(1, 1, 1, 6), strong(1, 1, 1, 6)],
      [strong(1, 1, 3, 6), strong(1, 1, 1, 6), strong(1, 1, 1, 6)],
      [strong(0, 1, 4, 5), strong(1, 1, 1, 6), strong(1, 1, 1, 6)],
    ];
    const { snap } = buildLeague(4, 4, (p, t) => profiles[t][p]);
    const indexes = buildIndexes(snap);
    const ratings = computePlayerRatings("nonexistent-player", snap, indexes);
    for (const r of ratings) {
      expect(r.status).toBe("developing");
      expect(r.rating).toBeNull();
      expect(r.games).toBe(0);
    }
  });
});

describe("playerRating: demolition mode independence", () => {
  it("reports includesDemos accurately per category from the shared race", () => {
    // Provide verified demolition data for every appearance so the demolition
    // component may be included when coverage is sufficient.
    const profiles = [
      [strong(3, 2, 1, 8), strong(1, 1, 1, 6), strong(1, 1, 1, 6)],
      [strong(2, 2, 2, 7), strong(1, 1, 1, 6), strong(1, 1, 1, 6)],
      [strong(1, 3, 3, 6), strong(1, 1, 1, 6), strong(1, 1, 1, 6)],
      [strong(0, 4, 4, 5), strong(1, 1, 1, 6), strong(1, 1, 1, 6)],
    ];
    const { snap, players } = buildLeague(4, 4, (p, t) => profiles[t][p], {
      demInf: () => 2,
    });
    const indexes = buildIndexes(snap);
    const ratings = computePlayerRatings(players[0], snap, indexes);

    // Cross-check: the defensive + playmaker races' includesDemos must match the
    // shared award race result (the authoritative demolition-mode decision).
    const { byId } = computeAwardRaces(snap, indexes);
    const defRace = byId.get("defensivePlayer")!;
    const playRace = byId.get("bestPlaymaker")!;
    if (defRace.kind === "active") {
      const def = ratings.find((r) => r.category === "defensive")!;
      expect(def.includesDemos).toBe(defRace.includesDemos);
    }
    if (playRace.kind === "active") {
      const play = ratings.find((r) => r.category === "playmaker")!;
      expect(play.includesDemos).toBe(playRace.includesDemos);
    }
    // Offensive engine has no demolition component by config.
    const off = ratings.find((r) => r.category === "offensive")!;
    expect(off.includesDemos).toBe(false);
  });
});

/* ── mounted component ──────────────────────────────────────────────────── */

describe("PlayerRatingCards mount", () => {
  function renderCards(playerId: string, snap: PublicSnapshot) {
    const indexes = buildIndexes(snap);
    return render(
      <MemoryRouter>
        <PlayerRatingCards
          playerId={playerId}
          snapshot={snap}
          indexes={indexes}
        />
      </MemoryRouter>,
    );
  }

  it("renders all three rating cards with titles and /100", () => {
    const profiles = [
      [strong(3, 1, 1, 8), strong(1, 1, 1, 6), strong(1, 1, 1, 6)],
      [strong(2, 1, 2, 7), strong(1, 1, 1, 6), strong(1, 1, 1, 6)],
      [strong(1, 1, 3, 6), strong(1, 1, 1, 6), strong(1, 1, 1, 6)],
      [strong(0, 1, 4, 5), strong(1, 1, 1, 6), strong(1, 1, 1, 6)],
    ];
    const { snap, players } = buildLeague(4, 4, (p, t) => profiles[t][p]);
    renderCards(players[0], snap);

    expect(screen.getByText("Offensive Rating")).toBeInTheDocument();
    expect(screen.getByText("Defensive Rating")).toBeInTheDocument();
    expect(screen.getByText("Playmaker Rating")).toBeInTheDocument();
    // /100 suffix appears on each card.
    expect(screen.getAllByText("/100").length).toBe(3);
    // Disclosure controls appear on each card.
    expect(screen.getAllByText("How this rating is calculated").length).toBe(3);
  });

  it("shows the developing state without a fabricated numerical rating", () => {
    // Under-minimum league → all developing.
    const profiles = [
      [strong(3, 1, 1, 8), strong(1, 1, 1, 6), strong(1, 1, 1, 6)],
      [strong(2, 1, 2, 7), strong(1, 1, 1, 6), strong(1, 1, 1, 6)],
      [strong(1, 1, 3, 6), strong(1, 1, 1, 6), strong(1, 1, 1, 6)],
    ];
    const { snap, players } = buildLeague(3, 2, (p, t) => profiles[t][p]);
    renderCards(players[0], snap);
    // Each card shows a developing reason (em-dash rating present).
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
    // No rank text fabricated.
    expect(screen.queryByText(/Rank \d+ of/)).toBeNull();
  });

  it("labels Saves per 100 Opponent Shots accurately on the defensive card", () => {
    const profiles = [
      [strong(3, 1, 1, 8), strong(1, 1, 1, 6), strong(1, 1, 1, 6)],
      [strong(2, 1, 2, 7), strong(1, 1, 1, 6), strong(1, 1, 1, 6)],
      [strong(1, 1, 3, 6), strong(1, 1, 1, 6), strong(1, 1, 1, 6)],
      [strong(0, 1, 4, 5), strong(1, 1, 1, 6), strong(1, 1, 1, 6)],
    ];
    const { snap, players } = buildLeague(4, 4, (p, t) => profiles[t][p]);
    renderCards(players[0], snap);
    // The defensive supporting stat label appears (it is a team-opportunity
    // measure, not an individual save %).
    expect(
      screen.getAllByText("Saves per 100 Opponent Shots").length,
    ).toBeGreaterThan(0);
  });
});

/* ── season-change updates ──────────────────────────────────────────────── */

describe("playerRating: season changes update results", () => {
  it("produces different results for different season snapshots", () => {
    // Two snapshots with different offensive profiles for the same player id.
    const profilesA = [
      [strong(3, 1, 1, 8), strong(1, 1, 1, 6), strong(1, 1, 1, 6)],
      [strong(2, 1, 2, 7), strong(1, 1, 1, 6), strong(1, 1, 1, 6)],
      [strong(1, 1, 3, 6), strong(1, 1, 1, 6), strong(1, 1, 1, 6)],
      [strong(0, 1, 4, 5), strong(1, 1, 1, 6), strong(1, 1, 1, 6)],
    ];
    const profilesB = [
      [strong(0, 1, 4, 5), strong(1, 1, 1, 6), strong(1, 1, 1, 6)],
      [strong(1, 1, 3, 6), strong(1, 1, 1, 6), strong(1, 1, 1, 6)],
      [strong(2, 1, 2, 7), strong(1, 1, 1, 6), strong(1, 1, 1, 6)],
      [strong(3, 1, 1, 8), strong(1, 1, 1, 6), strong(1, 1, 1, 6)],
    ];
    const a = buildLeague(4, 4, (p, t) => profilesA[t][p]);
    const b = buildLeague(4, 4, (p, t) => profilesB[t][p]);
    const ia = buildIndexes(a.snap);
    const ib = buildIndexes(b.snap);

    const ra = computePlayerRatings(a.players[0], a.snap, ia).find(
      (r) => r.category === "offensive",
    )!;
    const rb = computePlayerRatings(a.players[0], b.snap, ib).find(
      (r) => r.category === "offensive",
    )!;
    // In snapshot A, T1P1 is the top offense (3 goals). In snapshot B, the
    // same id is the WORST offense (0 goals) — so the rating must change.
    expect(ra.rating).not.toBeCloseTo(rb.rating!, 6);
  });
});

/* ── config sanity ─────────────────────────────────────────────────────── */

describe("playerRating: category mapping", () => {
  it("maps the three categories to the correct awards", () => {
    const map = Object.fromEntries(
      PLAYER_RATING_CATEGORIES.map((c) => [c.category, c.awardId]),
    );
    expect(map.offensive).toBe("offensiveEngine");
    expect(map.defensive).toBe("defensivePlayer");
    expect(map.playmaker).toBe("bestPlaymaker");
  });
});
