import { describe, expect, it } from "vitest";
import { postseasonFixture } from "./postseasonFixture";
import { buildIndexes } from "@/lib/supabase/publicSnapshotTypes";
import type { PlayoffMatchRow } from "@/lib/supabase/playoffTypes";
import { resolveBracket } from "@/lib/league/playoffSelectors";
import { evaluateSeasonAwards } from "@/lib/league/seasonAwards";
import { evaluateAdditional } from "@/lib/league/additionalAwards";
import { leaders } from "@/lib/league/additionalScoring";

describe("Finals MVP", () => {
  function fixture() {
    const { snap, ix, standings } = postseasonFixture();
    const primary = evaluateSeasonAwards(snap, ix, standings);
    const first = snap.matches[0];
    const games = snap.games.filter((g) => g.match_id === first.id);
    const finals: PlayoffMatchRow[] = [];
    function addFinal(round: number, homeWins: boolean) {
      const id = "GF" + round;
      const winner = homeWins
        ? first.home_season_team_id
        : first.away_season_team_id;
      const match: PlayoffMatchRow = {
        ...first,
        id,
        phase: "playoff",
        bracket_side: "grand_final",
        round_number: round,
        bracket_position: 1,
        winner_season_team_id: winner,
        home_series_wins: homeWins ? 4 : 0,
        away_series_wins: homeWins ? 0 : 4,
        home_source_outcome: null,
        away_source_outcome: null,
        published_at: first.completed_at,
        is_bracket_reset: round === 2,
      };
      finals.push(match);
      snap.matches.push({ ...match, group_code: null, notes: null });
      games.forEach((g, i) => {
        const game = {
          ...g,
          id: id + "-" + i,
          game_number: i + 1,
          match_id: id,
          winner_season_team_id: winner,
        };
        snap.games.push(game);
        const rows = snap.stats.filter((row) => row.game_id === g.id);
        snap.stats.push(
          ...rows.map((row) => ({ ...row, id: id + row.id, game_id: game.id })),
        );
      });
    }
    const result = () =>
      evaluateAdditional(
        snap,
        buildIndexes(snap),
        primary,
        standings,
        resolveBracket(finals, standings),
        [],
      ).races.finalsMvp;
    return { snap, first, addFinal, result };
  }
  it("counts both Finals series after the lower entrant forces a reset", () => {
    const { first, addFinal, result } = fixture();
    addFinal(1, false);
    expect(result().rows).toEqual([]);
    addFinal(2, true);
    const race = result();
    expect(race.rows).toHaveLength(6);
    expect(race.rows.every((r) => r.games === 8 && r.series === 2)).toBe(true);
    expect(race.rows.filter((r) => r.restriction)).toHaveLength(3);
    expect(
      leaders(race.rows).every((r) => r.team === first.home_season_team_id),
    ).toBe(true);
  });
  it("requires verified order and game records for a single-series championship", () => {
    const { snap, addFinal, result } = fixture();
    addFinal(1, true);
    expect(result().rows).toHaveLength(6);
    snap.games.find(
      (g) => g.match_id === "GF1" && g.game_number === 4,
    )!.winner_season_team_id = null;
    expect(result().rows).toEqual([]);
    expect(result().pending).toMatch(/Incomplete/);
  });
});
