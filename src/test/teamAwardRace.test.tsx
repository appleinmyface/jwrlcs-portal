/**
 * Team award race selector + mounted Awards-page tests.
 *
 * Verifies the "Most Offensive Team" / "Most Defensive Team" races reuse the
 * shared `computeTeamRatings` output (no recalculation), apply the per-kind
 * eligibility/coverage/comparison-population requirements, and display correctly
 * through the production selector and the mounted Awards page.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { buildIndexes } from "@/lib/supabase/publicSnapshotTypes";
import { computeTeamRatings } from "@/lib/league/teamRating";
import {
  computeTeamAwardRaces,
  TEAM_AWARD_DISPLAY_LIMIT,
} from "@/lib/league/teamAwardRace";
import { TeamAwardsSection } from "@/components/public/TeamAwardsSection";
import {
  buildLeague,
  buildSnapshot,
  line,
  stFor,
  type TeamGameInput,
} from "./teamRatingFixtures";

const mk3 = (t: string) => [`${t}P1`, `${t}P2`, `${t}P3`];
function membershipsFor(teams: string[]): Record<string, string> {
  const m: Record<string, string> = {};
  for (const t of teams) mk3(t).forEach((p) => (m[p] = stFor(t)));
  return m;
}
function snapOf(games: TeamGameInput[], teams: string[]) {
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
  blueShots = 6,
  orangeShots = 5,
): TeamGameInput {
  return {
    id,
    matchId,
    blueTeam: blue,
    orangeTeam: orange,
    blueScore,
    orangeScore,
    stats: [
      line(`${blue}P1`, blue, blueScore, 0, 0, blueShots),
      line(`${blue}P2`, blue, 0, 0, 0, 0),
      line(`${blue}P3`, blue, 0, 0, 0, 0),
      line(`${orange}P1`, orange, orangeScore, 0, 0, orangeShots),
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

describe("teamAwardRace: selector reuses shared team ratings", () => {
  it("displayed ratings match the shared team-rating output without recalculation", () => {
    // 6 teams round-robin, 6 games per matchup → each team plays 30 games / 5
    // series, all complete 3v3. Distinct scoring rates produce a clear order.
    const snap = buildLeague({
      teamCount: 6,
      gamesPerMatchup: 6,
      teamGoals: [5, 4, 3, 2, 1, 0],
      teamShots: [10, 8, 6, 5, 4, 3],
    });
    const indexes = buildIndexes(snap);
    const ratings = computeTeamRatings(snap, indexes);
    const races = computeTeamAwardRaces(snap, indexes);

    const off = races.get("offensiveTeamOfSeason")!;
    expect(off.status).toBe("active");
    expect(off.candidates).toHaveLength(TEAM_AWARD_DISPLAY_LIMIT);

    // Each displayed rating equals the shared rating for that team.
    for (const c of off.candidates) {
      const shared = ratings.get(c.seasonTeamId)!.offensive;
      expect(shared.status).toBe("rated");
      expect(c.rating).toBeCloseTo(shared.rating!, 9);
    }
    // T1 (most goals/shots) leads the offensive race.
    expect(off.candidates[0].seasonTeamId).toBe("st-T1");
    expect(off.candidates[0].rank).toBe(1);
  });

  it("more than five qualified teams produces exactly five after eligibility filtering", () => {
    const snap = buildLeague({
      teamCount: 8,
      gamesPerMatchup: 6,
      teamGoals: [5, 4, 3, 3, 2, 2, 1, 1],
      teamShots: [10, 8, 7, 6, 5, 5, 4, 3],
    });
    const races = computeTeamAwardRaces(snap, buildIndexes(snap));
    const off = races.get("offensiveTeamOfSeason")!;
    expect(off.status).toBe("active");
    expect(off.candidates).toHaveLength(5);
    expect(off.qualifiedPopulation).toBe(8);
    // Ranks are shared-rank (1..5 here, all distinct).
    expect(off.candidates.map((c) => c.rank)).toEqual([1, 2, 3, 4, 5]);
  });

  it("offensive and defensive availability remain independent", () => {
    // T1 is always complete but its opponents (T2, T3) are incomplete in T1's
    // games → T1 has no opponent-shot measurement → defense developing, but
    // offense qualified. T2/T3/T4 play each other fully complete, providing a
    // ≥2-team comparison population for BOTH ratings.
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
    const races = computeTeamAwardRaces(snap, buildIndexes(snap));
    const off = races.get("offensiveTeamOfSeason")!;
    const def = races.get("defensiveTeamOfSeason")!;

    // Offensive race is active and includes T1 (offense qualified).
    expect(off.status).toBe("active");
    expect(off.candidates.some((c) => c.seasonTeamId === "st-T1")).toBe(true);
    // Defensive race is active (T2/T3/T4 qualify) but T1 is NOT in it (defense
    // developing for T1).
    expect(def.status).toBe("active");
    expect(def.candidates.some((c) => c.seasonTeamId === "st-T1")).toBe(false);
    expect(def.qualifiedPopulation).toBeGreaterThanOrEqual(2);
  });
});

describe("teamAwardRace: developing + fewer-than-five + cutoff ties", () => {
  it("fewer than two qualified teams shows the developing state", () => {
    // Only T1 has complete team appearances; T2/T3 are incomplete on their own
    // side everywhere → offensive qualified population = {T1} only.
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
    const races = computeTeamAwardRaces(snap, buildIndexes(snap));
    const off = races.get("offensiveTeamOfSeason")!;
    expect(off.status).toBe("developing");
    expect(off.candidates).toHaveLength(0);
    expect(off.qualifiedPopulation).toBe(1);
    expect(off.reason).toContain("awaiting another qualified team");
  });

  it("two to four qualified teams shows those teams and notes fewer than five", () => {
    // T1 and T2 complete everywhere; T3 incomplete on its own side → offensive
    // qualified population = {T1, T2} (exactly two).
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
    const races = computeTeamAwardRaces(snap, buildIndexes(snap));
    const off = races.get("offensiveTeamOfSeason")!;
    expect(off.status).toBe("active");
    expect(off.candidates).toHaveLength(2);
    expect(off.qualifiedPopulation).toBe(2);
    // The mounted card surfaces the "fewer than five" note (checked below).
  });

  it("a tie extending beyond the fifth entry is disclosed without expanding the list", () => {
    // 7 teams where T6 and T7 are identical and tie with the 5th-place score.
    // Build a league where the bottom three teams share identical profiles so a
    // tie sits at/after the cutoff. Use identical goals/shots for T5,T6,T7.
    const snap = buildLeague({
      teamCount: 7,
      gamesPerMatchup: 6,
      teamGoals: [5, 4, 3, 2, 1, 1, 1],
      teamShots: [10, 8, 6, 5, 4, 4, 4],
    });
    const races = computeTeamAwardRaces(snap, buildIndexes(snap));
    const off = races.get("offensiveTeamOfSeason")!;
    expect(off.candidates).toHaveLength(5);
    // T5/T6/T7 are identical → at least one tied team beyond the cutoff.
    expect(off.tiedAtCutoff).toBeGreaterThanOrEqual(1);
  });

  it("identical qualified populations receive shared tied ranks", () => {
    // Two identical teams (both 2 goals, 6 shots) plus an incomplete T3 for a
    // second series → both neutral 50, shared rank 1.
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
    for (let g = 0; g < 3; g++)
      games.push(
        halfCompleteGame(`h${++gc}`, "m-T1T3", "T1", "T3", 2, 1, true),
      );
    for (let g = 0; g < 3; g++)
      games.push(
        halfCompleteGame(`h${++gc}`, "m-T2T3", "T2", "T3", 2, 1, true),
      );
    const snap = snapOf(games, ["T1", "T2", "T3"]);
    const races = computeTeamAwardRaces(snap, buildIndexes(snap));
    const off = races.get("offensiveTeamOfSeason")!;
    expect(off.status).toBe("active");
    expect(off.candidates).toHaveLength(2);
    expect(off.candidates[0].rating).toBeCloseTo(50, 6);
    expect(off.candidates[1].rating).toBeCloseTo(50, 6);
    expect(off.candidates[0].rank).toBe(1);
    expect(off.candidates[1].rank).toBe(1);
  });
});

describe("TeamAwardsSection mount", () => {
  function renderSection(snap: ReturnType<typeof buildLeague>) {
    const indexes = buildIndexes(snap);
    return render(
      <MemoryRouter>
        <TeamAwardsSection snapshot={snap} indexes={indexes} />
      </MemoryRouter>,
    );
  }

  it("renders both team award races with correct labels and team-profile links", () => {
    const snap = buildLeague({
      teamCount: 6,
      gamesPerMatchup: 6,
      teamGoals: [5, 4, 3, 2, 1, 0],
      teamShots: [10, 8, 6, 5, 4, 3],
    });
    renderSection(snap);

    expect(
      screen.getByRole("heading", { name: "Team Award Races" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Most Offensive Team" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Most Defensive Team" }),
    ).toBeInTheDocument();

    // Rating labels appear.
    expect(screen.getAllByText("Offensive Rating").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Defensive Rating").length).toBeGreaterThan(0);

    // Team-profile links point at /teams/<slug>.
    const teamLinks = screen.getAllByRole("link", { name: "T1" });
    expect(teamLinks.length).toBeGreaterThan(0);
    expect(teamLinks.some((a) => a.getAttribute("href") === "/teams/t1")).toBe(
      true,
    );
  });

  it("displays exactly five when more than five qualify, with the developing explanation absent", () => {
    const snap = buildLeague({
      teamCount: 8,
      gamesPerMatchup: 6,
      teamGoals: [5, 4, 3, 3, 2, 2, 1, 1],
      teamShots: [10, 8, 7, 6, 5, 5, 4, 3],
    });
    renderSection(snap);
    // Five ranked rows per race → "Rank 1".."Rank 5" badges appear.
    expect(screen.getAllByLabelText("Rank 1").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByLabelText("Rank 5").length).toBeGreaterThanOrEqual(2);
    // No developing notice.
    expect(screen.queryByText("Race developing")).toBeNull();
  });

  it("shows the developing explanation without a numerical rating for <2 qualified", () => {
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
    const indexes = buildIndexes(snap);
    render(
      <MemoryRouter>
        <TeamAwardsSection snapshot={snap} indexes={indexes} />
      </MemoryRouter>,
    );
    expect(screen.getAllByText("Race developing").length).toBeGreaterThan(0);
    expect(
      screen.getAllByText(/awaiting another qualified team/i).length,
    ).toBeGreaterThan(0);
    // No rank badges.
    expect(screen.queryByLabelText("Rank 1")).toBeNull();
  });

  it("notes fewer than five currently qualify for a 2-team population", () => {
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
    const indexes = buildIndexes(snap);
    render(
      <MemoryRouter>
        <TeamAwardsSection snapshot={snap} indexes={indexes} />
      </MemoryRouter>,
    );
    expect(
      screen.getAllByText(/fewer than 5 currently qualify/i).length,
    ).toBeGreaterThan(0);
  });
});
