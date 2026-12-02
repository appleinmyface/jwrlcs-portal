import {
  buildMvpFixture,
  uniform,
  type GameSpec,
  type TeamGameSpec,
} from "./mvpEvaluationFixtures";
import { buildIndexes } from "@/lib/supabase/publicSnapshotTypes";
import type {
  GroupStanding,
  GroupStandingsResponse,
} from "@/lib/supabase/playoffTypes";

/** A full group schedule with six teams per group. A5's star leads on individual
 * production but its team loses every series. Each pair plays a four-game sweep. */
export function postseasonFixture() {
  const teams: string[] = [],
    players: string[] = [],
    games: GameSpec[] = [];
  const standings: GroupStandingsResponse = {
    season_id: "s1",
    ranking_order: [],
    source_match_count: 30,
    group_a: [],
    group_b: [],
  };
  for (const group of ["A", "B"] as const) {
    const rows: GroupStanding[] = [];
    const sides: TeamGameSpec[] = Array.from({ length: 6 }, (_, i) => {
      const team = group + i;
      teams.push(team);
      const ratings = Array.from({ length: 3 }, (_, j) => {
        const id = team + "-" + j;
        players.push(id);
        const power =
          j === 0 && group === "A" && i === 5
            ? 8
            : j === 0 && group === "A" && i === 0
              ? 6
              : 1;
        return uniform(
          id,
          power,
          power,
          power,
          power * 100,
          power * 3,
          1,
          "manual",
        );
      });
      const wins = 5 - i,
        losses = i;
      rows.push({
        season_team_id: team,
        season_id: "s1",
        group_code: group,
        group_rank: i + 1,
        qualified_for_playoffs: i < 4,
        series_played: 5,
        series_wins: wins,
        series_losses: losses,
        series_win_percentage: wins / 5,
        games_played: 20,
        game_wins: 4 * wins,
        game_losses: 4 * losses,
        game_differential: 4 * (wins - losses),
        game_win_percentage: wins / 5,
        goals_for: 240,
        goals_against: 240,
        goal_differential: 0,
      });
      return { team, stats: [ratings[0], ratings[1], ratings[2]] };
    });
    for (let i = 0; i < 6; i++)
      for (let j = i + 1; j < 6; j++)
        for (let game = 0; game < 4; game++)
          games.push({
            matchId: group + "-" + i + "-" + j,
            blue: sides[i],
            orange: sides[j],
            blueScore: 13,
            orangeScore: 12,
            winner: "blue",
          });
    standings[group === "A" ? "group_a" : "group_b"] = rows;
  }
  const { snap } = buildMvpFixture({ games, teams, players });
  for (const m of snap.matches) {
    m.phase = "group";
    m.group_code = m.id[0];
    m.completed_at = "2026-10-19T02:00:00Z";
  }
  for (const s of snap.seasonTeams) {
    s.group_code = s.id[0];
    s.group_seed = Number(s.id.slice(1)) + 1;
  }
  return { snap, ix: buildIndexes(snap), standings };
}
