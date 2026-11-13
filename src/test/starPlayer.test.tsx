/**
 * Focused tests for the Star Player selection (per-team, per-season).
 *
 * Covers: balanced contributor beats goals-only leader, wins/MMR/captain
 * exclusion, traded-player previous-team stats excluded, season/roster context
 * respected, 4-game established threshold, provisional/empty states, missing
 * demolition data, duplicate-row dedupe, deterministic ties, regular-season
 * scope, weight sum, and the mounted team profile card. No real league results.
 *
 * Fixture builders live in ./starPlayerFixtures.
 */
import { describe, it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import {
  selectStarPlayer,
  buildStarPlayerAccumulators,
  computeStarPlayerScores,
  STAR_PLAYER_MIN_GAMES,
  STAR_PLAYER_WEIGHTS,
  starPlayerExplanation,
} from "@/lib/league/starPlayer";
import { StarPlayerCard } from "@/components/public/StarPlayerCard";
import {
  buildIndexes,
  type PublicSnapshot,
} from "@/lib/supabase/publicSnapshotTypes";
import {
  buildStarSnapshot,
  mkPlayer,
  mkTeam,
  mkSeasonTeam,
  mkMatch,
  mkGame,
  mkStat,
  mkMembership,
} from "./starPlayerFixtures";

/* ── selection ──────────────────────────────────────────────────────── */

describe("Star Player — selection", () => {
  it("a balanced contributor can beat a player who only leads in goals", () => {
    const snap = buildStarSnapshot({
      t1: [
        {
          id: "GOALONLY",
          games: 5,
          goals: 5,
          assists: 0,
          saves: 0,
          shots: 10,
          score: 200,
        },
        {
          id: "BALANCED",
          games: 5,
          goals: 2,
          assists: 3,
          saves: 4,
          shots: 6,
          score: 250,
        },
      ],
    });
    const indexes = buildIndexes(snap);
    const result = selectStarPlayer("st-T1", snap, indexes);
    expect(result.status).toBe("established");
    expect(result.player?.playerId).toBe("BALANCED");
  });

  it("changing only team wins, MMR, or captain status does not change selection", () => {
    const base = buildStarSnapshot({
      t1: [
        {
          id: "P1",
          games: 5,
          goals: 2,
          assists: 2,
          saves: 2,
          shots: 6,
          score: 200,
        },
        {
          id: "P2",
          games: 5,
          goals: 2,
          assists: 2,
          saves: 2,
          shots: 6,
          score: 200,
        },
      ],
    });
    const cap = buildStarSnapshot({
      t1: [
        {
          id: "P1",
          games: 5,
          goals: 2,
          assists: 2,
          saves: 2,
          shots: 6,
          score: 200,
          captain: true,
          mmr: 2000,
        },
        {
          id: "P2",
          games: 5,
          goals: 2,
          assists: 2,
          saves: 2,
          shots: 6,
          score: 200,
          mmr: 1000,
        },
      ],
    });
    const baseS = computeStarPlayerScores(
      buildStarPlayerAccumulators("st-T1", base, buildIndexes(base)),
    );
    const capS = computeStarPlayerScores(
      buildStarPlayerAccumulators("st-T1", cap, buildIndexes(cap)),
    );
    expect(capS.find((s) => s.playerId === "P1")!.starScore).toBeCloseTo(
      baseS.find((s) => s.playerId === "P1")!.starScore,
      10,
    );
    expect(capS.find((s) => s.playerId === "P2")!.starScore).toBeCloseTo(
      baseS.find((s) => s.playerId === "P2")!.starScore,
      10,
    );
  });

  it("a traded player's previous-team statistics are excluded", () => {
    const snap = buildStarSnapshot({
      t1: [
        {
          id: "P1",
          games: 2,
          goals: 1,
          assists: 1,
          saves: 1,
          shots: 6,
          score: 100,
        },
      ],
      tradeRows: [
        {
          playerId: "P1",
          fromTeamSt: "st-T2",
          games: 5,
          goals: 10,
          assists: 10,
          saves: 10,
          shots: 20,
          score: 500,
        },
      ],
    });
    const indexes = buildIndexes(snap);
    const accs = buildStarPlayerAccumulators("st-T1", snap, indexes);
    expect(accs.get("P1")?.games).toBe(2);
    expect(accs.get("P1")?.goals).toBe(2);
    expect(accs.get("P1")?.score).toBe(200);
  });

  it("the selected season and roster context are respected", () => {
    // LEFT has the best stats but is excluded (ended); STAY is clearly best
    // among the remaining rostered players and is selected.
    const snap = buildStarSnapshot({
      t1: [
        {
          id: "LEFT",
          games: 5,
          goals: 5,
          assists: 5,
          saves: 5,
          shots: 10,
          score: 300,
        },
        {
          id: "STAY",
          games: 5,
          goals: 5,
          assists: 5,
          saves: 5,
          shots: 10,
          score: 290,
        },
      ],
    });
    const leftMem = snap.memberships.find(
      (m) => m.player_id === "LEFT" && m.season_team_id === "st-T1",
    )!;
    leftMem.ended_at = "2026-02-01";
    const indexes = buildIndexes(snap);
    const accs = buildStarPlayerAccumulators("st-T1", snap, indexes);
    expect(accs.has("LEFT")).toBe(false);
    expect(accs.has("STAY")).toBe(true);
    expect(selectStarPlayer("st-T1", snap, indexes).player?.playerId).toBe(
      "STAY",
    );
  });

  it("four appearances produce an established selection", () => {
    const snap = buildStarSnapshot({
      t1: [
        {
          id: "P1",
          games: 4,
          goals: 2,
          assists: 2,
          saves: 2,
          shots: 6,
          score: 200,
        },
      ],
    });
    const result = selectStarPlayer("st-T1", snap, buildIndexes(snap));
    expect(result.status).toBe("established");
    expect(result.player?.metrics.games).toBe(STAR_PLAYER_MIN_GAMES);
  });

  it("fewer than four appearances produce a provisional state", () => {
    const snap = buildStarSnapshot({
      t1: [
        {
          id: "P1",
          games: 2,
          goals: 2,
          assists: 2,
          saves: 2,
          shots: 6,
          score: 200,
        },
      ],
    });
    const result = selectStarPlayer("st-T1", snap, buildIndexes(snap));
    expect(result.status).toBe("provisional");
    expect(result.note).toContain("Provisional");
    expect(result.player?.playerId).toBe("P1");
  });

  it("a team with no eligible roster members has an empty state", () => {
    const snap: PublicSnapshot = {
      seasons: [{ id: "s1", name: "S8", season_number: 8, status: "active" }],
      selectedSeasonId: "s1",
      teams: [mkTeam("T1"), mkTeam("T2")],
      seasonTeams: [mkSeasonTeam("T1"), mkSeasonTeam("T2")],
      players: [mkPlayer("F4"), mkPlayer("F5"), mkPlayer("F6")],
      accounts: [],
      memberships: [
        mkMembership("F4", "st-T2", "starter"),
        mkMembership("F5", "st-T2", "starter"),
        mkMembership("F6", "st-T2", "starter"),
      ],
      matches: [mkMatch("M1", "st-T1", "st-T2")],
      games: [mkGame("g1", "M1", "st-T1", "st-T2")],
      stats: [
        mkStat("g1", "F4", "st-T2", 1, 1, 1, 6, 100),
        mkStat("g1", "F5", "st-T2", 0, 1, 2, 6, 90),
        mkStat("g1", "F6", "st-T2", 0, 0, 1, 6, 80),
      ],
      transactions: [],
    };
    const result = selectStarPlayer("st-T1", snap, buildIndexes(snap));
    expect(result.status).toBe("empty");
    expect(result.player).toBeNull();
    expect(result.note).toBeTruthy();
  });

  it("missing demolition data does not block selection", () => {
    const snap = buildStarSnapshot({
      t1: [
        {
          id: "P1",
          games: 5,
          goals: 2,
          assists: 2,
          saves: 2,
          shots: 6,
          score: 200,
          demInf: null,
          demTak: null,
        },
      ],
    });
    const result = selectStarPlayer("st-T1", snap, buildIndexes(snap));
    expect(result.status).toBe("established");
    expect(result.player?.metrics.demolitionsInflictedPerGame).toBeNull();
  });

  it("duplicate rows do not inflate appearances", () => {
    const snap = buildStarSnapshot({
      t1: [
        {
          id: "P1",
          games: 4,
          goals: 2,
          assists: 2,
          saves: 2,
          shots: 6,
          score: 200,
        },
      ],
    });
    snap.stats.push(mkStat("g1", "P1", "st-T1", 2, 2, 2, 6, 200));
    const accs = buildStarPlayerAccumulators("st-T1", snap, buildIndexes(snap));
    expect(accs.get("P1")?.games).toBe(4);
  });

  it("ties resolve deterministically using documented performance criteria", () => {
    const snap = buildStarSnapshot({
      t1: [
        {
          id: "AAA",
          games: 5,
          goals: 2,
          assists: 2,
          saves: 2,
          shots: 6,
          score: 200,
        },
        {
          id: "BBB",
          games: 5,
          goals: 2,
          assists: 2,
          saves: 2,
          shots: 6,
          score: 200,
        },
      ],
    });
    const scored = computeStarPlayerScores(
      buildStarPlayerAccumulators("st-T1", snap, buildIndexes(snap)),
    );
    expect(scored[0].starScore).toBeCloseTo(scored[1].starScore, 10);
    // Deterministic id-asc tiebreak; tied scores are NOT invented apart.
    expect(scored[0].playerId).toBe("AAA");
    expect(scored[0].starScore).toBe(scored[1].starScore);
  });

  it("playoff phases are excluded (regular-season scope)", () => {
    const snap = buildStarSnapshot({
      t1: [
        {
          id: "P1",
          games: 5,
          goals: 5,
          assists: 5,
          saves: 5,
          shots: 10,
          score: 300,
        },
      ],
      phase: "playoff",
    });
    const accs = buildStarPlayerAccumulators("st-T1", snap, buildIndexes(snap));
    expect(accs.get("P1")?.games ?? 0).toBe(0);
  });

  it("component weights sum to 100", () => {
    expect(Object.values(STAR_PLAYER_WEIGHTS).reduce((a, b) => a + b, 0)).toBe(
      100,
    );
  });
});

/* ── explanation ─────────────────────────────────────────────────────── */

describe("Star Player — explanation", () => {
  it("only says leads when the comparison supports it", () => {
    const snap = buildStarSnapshot({
      t1: [
        {
          id: "LEADER",
          games: 5,
          goals: 5,
          assists: 4,
          saves: 3,
          shots: 10,
          score: 300,
        },
        {
          id: "OTHER",
          games: 5,
          goals: 1,
          assists: 1,
          saves: 1,
          shots: 6,
          score: 100,
        },
      ],
    });
    const result = selectStarPlayer("st-T1", snap, buildIndexes(snap));
    const text = starPlayerExplanation(result, buildIndexes(snap));
    expect(text).toContain("LEADER");
    expect(text).toContain("leads");
    expect(text).toMatch(/game/);
  });

  it("does not emit NaN for tied contributors", () => {
    const snap = buildStarSnapshot({
      t1: [
        {
          id: "AAA",
          games: 5,
          goals: 2,
          assists: 2,
          saves: 2,
          shots: 6,
          score: 200,
        },
        {
          id: "BBB",
          games: 5,
          goals: 2,
          assists: 2,
          saves: 2,
          shots: 6,
          score: 200,
        },
      ],
    });
    const result = selectStarPlayer("st-T1", snap, buildIndexes(snap));
    const text = starPlayerExplanation(result, buildIndexes(snap));
    expect(text).toContain("AAA");
    expect(text).not.toContain("NaN");
  });

  it("discloses a shared lead as a tie rather than a solo lead", () => {
    // AAA and BBB are identical on every metric → the selected player (AAA,
    // by the id tiebreak) ties for the team lead. The explanation must say
    // "ties for the team lead", not claim a solo "leads the team in".
    const snap = buildStarSnapshot({
      t1: [
        {
          id: "AAA",
          games: 5,
          goals: 2,
          assists: 2,
          saves: 2,
          shots: 6,
          score: 200,
        },
        {
          id: "BBB",
          games: 5,
          goals: 2,
          assists: 2,
          saves: 2,
          shots: 6,
          score: 200,
        },
      ],
    });
    const result = selectStarPlayer("st-T1", snap, buildIndexes(snap));
    const text = starPlayerExplanation(result, buildIndexes(snap));
    expect(text).toContain("ties for the team lead");
    expect(text).not.toContain("leads the team in");
  });

  it("omits unavailable shooting percentage cleanly (no NaN, no lead claim)", () => {
    // SHOOT0 takes zero shots → rawShootingPct is null. The explanation must
    // omit shooting percentage entirely (no NaN, no fragment), still reference
    // the games sampled, and only claim leads for the metrics it does measure.
    const snap = buildStarSnapshot({
      t1: [
        {
          id: "SHOOT0",
          games: 5,
          goals: 2,
          assists: 2,
          saves: 2,
          shots: 0,
          score: 200,
        },
        {
          id: "OTHER",
          games: 5,
          goals: 1,
          assists: 1,
          saves: 1,
          shots: 6,
          score: 100,
        },
      ],
    });
    const result = selectStarPlayer("st-T1", snap, buildIndexes(snap));
    const text = starPlayerExplanation(result, buildIndexes(snap));
    expect(text).toContain("SHOOT0");
    expect(text).not.toContain("NaN");
    // The unavailable shooting percentage is omitted, never rendered as NaN.
    expect(text).not.toMatch(/shooting percentage/);
    expect(text).toMatch(/across 5 games/);
  });

  it("produces a complete sentence with games sampled for a clear leader", () => {
    const snap = buildStarSnapshot({
      t1: [
        {
          id: "LEADER",
          games: 5,
          goals: 5,
          assists: 4,
          saves: 3,
          shots: 10,
          score: 300,
        },
        {
          id: "OTHER",
          games: 5,
          goals: 1,
          assists: 1,
          saves: 1,
          shots: 6,
          score: 100,
        },
      ],
    });
    const result = selectStarPlayer("st-T1", snap, buildIndexes(snap));
    const text = starPlayerExplanation(result, buildIndexes(snap));
    // Ends with a single terminal period (complete sentence, no dangling fragment).
    expect(text.endsWith(".")).toBe(true);
    expect(text).toMatch(/across 5 games/);
    expect(text).toContain("leads the team in");
  });
});

/* ── mounted card ────────────────────────────────────────────────────── */

describe("Star Player — mounted team profile card", () => {
  it("shows the player, working profile link, supporting statistics, and explanation", () => {
    const snap = buildStarSnapshot({
      t1: [
        {
          id: "STAR",
          games: 5,
          goals: 2,
          assists: 3,
          saves: 4,
          shots: 6,
          score: 250,
        },
      ],
    });
    const indexes = buildIndexes(snap);
    const result = selectStarPlayer("st-T1", snap, indexes);
    render(
      <MemoryRouter>
        <StarPlayerCard
          result={result}
          seasonTeamId="st-T1"
          indexes={indexes}
        />
      </MemoryRouter>,
    );

    expect(
      screen.getByRole("heading", { name: "Star Player" }),
    ).toBeInTheDocument();
    const section = screen
      .getByRole("heading", { name: "Star Player" })
      .closest("section")!;

    // Player profile link by exact name (STAR is the selected player).
    expect(within(section).getByRole("link", { name: "STAR" })).toHaveAttribute(
      "href",
      "/players/star",
    );

    // "Star Player" designation label present.
    expect(within(section).getAllByText("Star Player").length).toBeGreaterThan(
      0,
    );

    // Games played.
    expect(within(section).getByText(/5 games/i)).toBeInTheDocument();

    // Supporting statistics labels.
    expect(within(section).getByText("Score / Game")).toBeInTheDocument();
    expect(within(section).getByText("Goals / Game")).toBeInTheDocument();
    expect(within(section).getByText("Shot %")).toBeInTheDocument();

    // Impact score label (distinct from Overall / Race score).
    expect(within(section).getByText("Impact score")).toBeInTheDocument();

    // Explanation references the player (multiple matches are fine).
    expect(within(section).getAllByText(/STAR/).length).toBeGreaterThan(0);

    // No NaN anywhere.
    expect(screen.queryByText(/NaN/)).toBeNull();
  });

  it("shows the provisional label when applicable", () => {
    const snap = buildStarSnapshot({
      t1: [
        {
          id: "STAR",
          games: 2,
          goals: 2,
          assists: 2,
          saves: 2,
          shots: 6,
          score: 200,
        },
      ],
    });
    const indexes = buildIndexes(snap);
    const result = selectStarPlayer("st-T1", snap, indexes);
    expect(result.status).toBe("provisional");
    render(
      <MemoryRouter>
        <StarPlayerCard
          result={result}
          seasonTeamId="st-T1"
          indexes={indexes}
        />
      </MemoryRouter>,
    );
    // The badge text (exact) is the unique "Provisional — limited sample" chip.
    expect(
      screen.getByText("Provisional — limited sample"),
    ).toBeInTheDocument();
  });

  it("shows an empty state when no candidate has appearances", () => {
    const snap: PublicSnapshot = {
      seasons: [{ id: "s1", name: "S8", season_number: 8, status: "active" }],
      selectedSeasonId: "s1",
      teams: [mkTeam("T1")],
      seasonTeams: [mkSeasonTeam("T1")],
      players: [],
      accounts: [],
      memberships: [],
      matches: [],
      games: [],
      stats: [],
      transactions: [],
    };
    const indexes = buildIndexes(snap);
    const result = selectStarPlayer("st-T1", snap, indexes);
    render(
      <MemoryRouter>
        <StarPlayerCard
          result={result}
          seasonTeamId="st-T1"
          indexes={indexes}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText("No Star Player yet")).toBeInTheDocument();
  });
});
