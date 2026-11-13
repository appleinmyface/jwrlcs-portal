/**
 * Team rating comparison-population + independent-availability tests.
 *
 * Verifies that metric availability is separated from comparative-rating
 * availability:
 *  - One qualified team: supporting metrics remain available, but rating and
 *    rank stay "developing — awaiting another qualified team" (no neutral
 *    50/100 is published as an established comparative rating).
 *  - Two qualified teams: comparative ratings become available.
 *  - Identical qualified teams: neutral scores and shared tied ranks.
 *  - Offensive and defensive availability remain independent.
 *  - The mounted rating component shows the developing explanation without a
 *    numerical rating.
 *
 * `buildLeague` always produces complete 3v3 games, so it cannot express "one
 * side complete, the other incomplete." These tests build explicit game sets
 * via the helpers below.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { buildIndexes } from "@/lib/supabase/publicSnapshotTypes";
import { computeTeamRatings } from "@/lib/league/teamRating";
import { TeamRatingCards } from "@/components/public/TeamRatingCards";
import {
  OFFENSIVE_WEIGHTS,
  DEFENSIVE_WEIGHTS,
} from "@/lib/league/teamRatingConfig";
import { buildSnapshot, line } from "./teamRatingFixtures";
import type { TeamGameInput } from "./teamRatingFixtures";
import type { PublicSnapshot } from "@/lib/supabase/publicSnapshotTypes";
import type { TeamRatingKindResult } from "@/lib/league/teamRating";

const mk3 = (t: string) => [`${t}P1`, `${t}P2`, `${t}P3`];
function membershipsFor(teams: string[]): Record<string, string> {
  const m: Record<string, string> = {};
  for (const t of teams) mk3(t).forEach((p) => (m[p] = `st-${t}`));
  return m;
}

function snapOf(games: TeamGameInput[], teams: string[]): PublicSnapshot {
  const players: string[] = [];
  for (const t of teams) mk3(t).forEach((p) => players.push(p));
  return buildSnapshot(games, players, teams, membershipsFor(teams));
}

/** A fully complete 3v3 game (both sides measured). */
function completeGame(
  id: string,
  matchId: string,
  blue: string,
  orange: string,
  blueScore: number,
  orangeScore: number,
): TeamGameInput {
  return {
    id,
    matchId,
    blueTeam: blue,
    orangeTeam: orange,
    blueScore,
    orangeScore,
    stats: [
      line(`${blue}P1`, blue, blueScore, 0, 0, 6),
      line(`${blue}P2`, blue, 0, 0, 0, 0),
      line(`${blue}P3`, blue, 0, 0, 0, 0),
      line(`${orange}P1`, orange, orangeScore, 0, 0, 5),
      line(`${orange}P2`, orange, 0, 0, 0, 0),
      line(`${orange}P3`, orange, 0, 0, 0, 0),
    ],
  };
}

/** A game where `complete` has all 3 rows but `incomplete` has only 2 — so the
 *  incomplete side's team shots are not measured, and the complete side's
 *  opponent shots are not measured. */
function halfCompleteGame(
  id: string,
  matchId: string,
  complete: string,
  incomplete: string,
  completeScore: number,
  incompleteScore: number,
  completeIsBlue = true,
): TeamGameInput {
  const blue = completeIsBlue ? complete : incomplete;
  const orange = completeIsBlue ? incomplete : complete;
  const blueScore = completeIsBlue ? completeScore : incompleteScore;
  const orangeScore = completeIsBlue ? incompleteScore : completeScore;
  return {
    id,
    matchId,
    blueTeam: blue,
    orangeTeam: orange,
    blueScore,
    orangeScore,
    stats: [
      line(`${complete}P1`, complete, completeScore, 0, 0, 6),
      line(`${complete}P2`, complete, 0, 0, 0, 0),
      line(`${complete}P3`, complete, 0, 0, 0, 0),
      line(`${incomplete}P1`, incomplete, incompleteScore, 0, 0, 5),
      line(`${incomplete}P2`, incomplete, 0, 0, 0, 0),
      // incomplete's P3 missing → incomplete team appearance not measured.
    ],
  };
}

describe("teamRating: independent offensive/defensive availability", () => {
  it("offense rated while defense developing (missing opponent shots)", () => {
    // T1 is always complete but its opponents (T2, T3) are incomplete in T1's
    // games → T1 has no opponent-shot measurement → defense developing. T2,
    // T3, T4 play each other fully complete, so the league has ≥2 offensively
    // AND defensively qualified teams for comparison.
    const games: TeamGameInput[] = [];
    let gc = 0;
    for (let g = 0; g < 3; g++)
      games.push(
        halfCompleteGame(`a${++gc}`, "m-T1T2", "T1", "T2", 2, 1, true),
      );
    for (let g = 0; g < 3; g++)
      games.push(
        halfCompleteGame(`a${++gc}`, "m-T1T3", "T1", "T3", 2, 1, true),
      );
    for (const [b, o] of [
      ["T2", "T3"],
      ["T2", "T4"],
      ["T3", "T4"],
    ] as const)
      for (let g = 0; g < 6; g++)
        games.push(completeGame(`b${++gc}`, `m-${b}${o}`, b, o, 2, 1));

    const snap = snapOf(games, ["T1", "T2", "T3", "T4"]);
    const out = computeTeamRatings(snap, buildIndexes(snap));
    const t1 = out.get("st-T1")!;
    // T1 offense: 6 games, 2 series, team shots measured 6/6 → qualified.
    expect(t1.offensive.status).toBe("rated");
    expect(t1.offensive.rating).not.toBeNull();
    expect(t1.offensive.qualifiedPopulation).toBeGreaterThanOrEqual(2);
    // T1 defense: opponent shots never measured → developing.
    expect(t1.defensive.status).toBe("developing");
    expect(t1.defensive.rating).toBeNull();
    expect(t1.defensive.reason).toContain("Opponent Shots");
  });

  it("defense rated while offense developing (missing team shots)", () => {
    // Mirror: T1 is always INCOMPLETE (no team shots) but its opponents are
    // complete → T1 opponent shots measured → defense qualified. T2/T3/T4
    // complete among themselves provide the comparison population.
    const games: TeamGameInput[] = [];
    let gc = 0;
    for (let g = 0; g < 3; g++)
      games.push(
        halfCompleteGame(`c${++gc}`, "m-T1T2", "T2", "T1", 2, 1, false),
      );
    for (let g = 0; g < 3; g++)
      games.push(
        halfCompleteGame(`c${++gc}`, "m-T1T3", "T3", "T1", 2, 1, false),
      );
    for (const [b, o] of [
      ["T2", "T3"],
      ["T2", "T4"],
      ["T3", "T4"],
    ] as const)
      for (let g = 0; g < 6; g++)
        games.push(completeGame(`d${++gc}`, `m-${b}${o}`, b, o, 2, 1));

    const snap = snapOf(games, ["T1", "T2", "T3", "T4"]);
    const out = computeTeamRatings(snap, buildIndexes(snap));
    const t1 = out.get("st-T1")!;
    // T1 offense: team shots never measured → developing.
    expect(t1.offensive.status).toBe("developing");
    expect(t1.offensive.rating).toBeNull();
    expect(t1.offensive.reason).toContain("Shots / Game");
    // T1 defense: opponent shots measured 6/6 → qualified.
    expect(t1.defensive.status).toBe("rated");
    expect(t1.defensive.rating).not.toBeNull();
    expect(t1.defensive.qualifiedPopulation).toBeGreaterThanOrEqual(2);
  });
});

describe("teamRating: comparison population gate", () => {
  it("one qualified team: metrics available but rating/rank developing", () => {
    // Only T1 has complete team appearances; T2 and T3 are incomplete on their
    // own side everywhere → offensive qualified population = {T1} only.
    const games: TeamGameInput[] = [];
    let gc = 0;
    for (let g = 0; g < 3; g++)
      games.push(
        halfCompleteGame(`e${++gc}`, "m-T1T2", "T1", "T2", 2, 1, true),
      );
    for (let g = 0; g < 3; g++)
      games.push(
        halfCompleteGame(`e${++gc}`, "m-T1T3", "T1", "T3", 2, 1, true),
      );
    const snap = snapOf(games, ["T1", "T2", "T3"]);
    const t1 = computeTeamRatings(snap, buildIndexes(snap)).get("st-T1")!;
    // T1 meets its own offensive sample/coverage requirements…
    expect(t1.offensive.values.goalsScoredPerGame).not.toBeNull();
    expect(t1.offensive.values.shotsPerGame).not.toBeNull();
    expect(t1.offensive.values.shootingPct).not.toBeNull();
    // …but with no other qualified team the rating stays developing.
    expect(t1.offensive.status).toBe("developing");
    expect(t1.offensive.rating).toBeNull();
    expect(t1.offensive.rank).toBeNull();
    expect(t1.offensive.qualifiedPopulation).toBe(1);
    expect(t1.offensive.reason).toContain("awaiting another qualified team");
  });

  it("two qualified teams: comparative ratings become available", () => {
    // T1 and T2 are complete everywhere; T3 is incomplete on its own side →
    // offensive qualified population = {T1, T2} (exactly two).
    const games: TeamGameInput[] = [];
    let gc = 0;
    for (let g = 0; g < 6; g++)
      games.push(completeGame(`f${++gc}`, "m-T1T2", "T1", "T2", 3, 1));
    for (let g = 0; g < 3; g++)
      games.push(
        halfCompleteGame(`f${++gc}`, "m-T1T3", "T1", "T3", 2, 1, true),
      );
    for (let g = 0; g < 3; g++)
      games.push(
        halfCompleteGame(`f${++gc}`, "m-T2T3", "T2", "T3", 2, 1, true),
      );
    const snap = snapOf(games, ["T1", "T2", "T3"]);
    const out = computeTeamRatings(snap, buildIndexes(snap));
    const t1 = out.get("st-T1")!;
    const t2 = out.get("st-T2")!;
    expect(t1.offensive.status).toBe("rated");
    expect(t2.offensive.status).toBe("rated");
    expect(t1.offensive.qualifiedPopulation).toBe(2);
    // T1 scores more (3 vs T2's 1) → higher offensive rating, rank 1.
    expect(t1.offensive.rating!).toBeGreaterThan(t2.offensive.rating!);
    expect(t1.offensive.rank).toBe(1);
    expect(t2.offensive.rank).toBe(2);
  });

  it("identical qualified teams: neutral scores and shared tied ranks", () => {
    // Two teams with identical complete profiles → both 50, shared rank 1.
    // Use symmetric shots (both sides shoot 6) so the two teams are truly
    // identical across their shared games.
    const games: TeamGameInput[] = [];
    let gc = 0;
    for (let g = 0; g < 6; g++) {
      const id = `h${++gc}`;
      games.push({
        id,
        matchId: "m-T1T2",
        blueTeam: "T1",
        orangeTeam: "T2",
        blueScore: 2,
        orangeScore: 2,
        stats: [
          line("T1P1", "T1", 2, 0, 0, 6),
          line("T1P2", "T1", 0, 0, 0, 0),
          line("T1P3", "T1", 0, 0, 0, 0),
          line("T2P1", "T2", 2, 0, 0, 6),
          line("T2P2", "T2", 0, 0, 0, 0),
          line("T2P3", "T2", 0, 0, 0, 0),
        ],
      });
    }
    // Give each a second series vs an incomplete T3 so series ≥ 2. T1 and T2
    // both shoot 6 / score 2 in these games, keeping their profiles identical.
    for (let g = 0; g < 3; g++)
      games.push(
        halfCompleteGame(`h${++gc}`, "m-T1T3", "T1", "T3", 2, 1, true),
      );
    for (let g = 0; g < 3; g++)
      games.push(
        halfCompleteGame(`h${++gc}`, "m-T2T3", "T2", "T3", 2, 1, true),
      );
    const snap = snapOf(games, ["T1", "T2", "T3"]);
    const out = computeTeamRatings(snap, buildIndexes(snap));
    const t1 = out.get("st-T1")!;
    const t2 = out.get("st-T2")!;
    expect(t1.offensive.status).toBe("rated");
    expect(t2.offensive.status).toBe("rated");
    expect(t1.offensive.values.shotsPerGame).toBeCloseTo(
      t2.offensive.values.shotsPerGame!,
      9,
    );
    expect(t1.offensive.rating).toBeCloseTo(50, 6);
    expect(t2.offensive.rating).toBeCloseTo(50, 6);
    expect(t1.offensive.rank).toBe(1);
    expect(t2.offensive.rank).toBe(1);
  });
});

/* ── mount: developing-with-comparison state ──────────────────────────── */

function developingResult(
  kind: "offensive" | "defensive",
  reason: string,
  gamesPlayed: number,
): TeamRatingKindResult {
  return {
    kind,
    status: "developing",
    rating: null,
    rank: null,
    qualifiedPopulation: 1,
    gamesPlayed,
    seriesPlayed: 2,
    values: {
      goalsScoredPerGame: kind === "offensive" ? 2.0 : null,
      shotsPerGame: kind === "offensive" ? 6.0 : null,
      shootingPct: kind === "offensive" ? 33.3 : null,
      goalsConcededPerGame: kind === "defensive" ? 1.0 : null,
      opponentShotsPerGame: null,
      opponentShootingPct: null,
    },
    measuredGames: {
      goalsScoredPerGame: gamesPlayed,
      shotsPerGame: kind === "offensive" ? gamesPlayed : 0,
      shootingPct: kind === "offensive" ? gamesPlayed : 0,
      goalsConcededPerGame: gamesPlayed,
      opponentShotsPerGame: 0,
      opponentShootingPct: 0,
    },
    coveragePct: {
      goalsScoredPerGame: 100,
      shotsPerGame: kind === "offensive" ? 100 : 0,
      shootingPct: kind === "offensive" ? 100 : 0,
      goalsConcededPerGame: 100,
      opponentShotsPerGame: 0,
      opponentShootingPct: 0,
    },
    weights: kind === "offensive" ? OFFENSIVE_WEIGHTS : DEFENSIVE_WEIGHTS,
    reason,
  };
}

describe("TeamRatingCards mount: comparison-developing state", () => {
  it("shows the awaiting-another-team reason and no numerical rating", () => {
    const off = developingResult(
      "offensive",
      "Rating developing — awaiting another qualified team",
      6,
    );
    const def = developingResult(
      "defensive",
      "Rating developing — awaiting another qualified team",
      6,
    );
    render(
      <MemoryRouter>
        <TeamRatingCards offensive={off} defensive={def} />
      </MemoryRouter>,
    );
    expect(
      screen.getAllByText("Rating developing — awaiting another qualified team")
        .length,
    ).toBe(2);
    // No numerical rating is shown for a developing card.
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
    expect(screen.queryByText(/Rank \d of \d/)).toBeNull();
  });
});
