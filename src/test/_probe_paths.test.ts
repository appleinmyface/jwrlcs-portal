import { describe, it } from "vitest";
import { computeGroupOutlook } from "@/lib/league/playoffOutlook";
import {
  generatePositionPathExplanations,
  formatPositionPathExplanation,
} from "@/lib/league/playoffOutlookPaths";
import type { GroupStanding } from "@/lib/supabase/playoffTypes";
import {
  buildIndexes,
  type PublicSnapshot,
  type PubMatch,
  type PubSeasonTeam,
  type PubTeam,
} from "@/lib/supabase/publicSnapshotTypes";

const ST = {
  swoll: "st-swoll",
  etern: "st-etern",
  elev: "st-elev",
  byprod: "st-byprod",
  eclipse: "st-eclipse",
  nbd: "st-nbd",
} as const;
const SEASON_ID = "season-8";
function mkStanding(
  id: string,
  rank: number,
  sw: number,
  sl: number,
  gw: number,
  gl: number,
  gf: number,
  ga: number,
): GroupStanding {
  return {
    season_team_id: id,
    season_id: SEASON_ID,
    group_code: "B",
    group_rank: rank,
    qualified_for_playoffs: rank <= 4,
    series_played: sw + sl,
    series_wins: sw,
    series_losses: sl,
    series_win_percentage: sw + sl > 0 ? sw / (sw + sl) : 0,
    games_played: gw + gl,
    game_wins: gw,
    game_losses: gl,
    game_differential: gw - gl,
    game_win_percentage: gw + gl > 0 ? gw / (gw + gl) : 0,
    goals_for: gf,
    goals_against: ga,
    goal_differential: gf - ga,
  };
}
const standings: GroupStanding[] = [
  mkStanding(ST.swoll, 1, 4, 0, 16, 10, 65, 54),
  mkStanding(ST.etern, 2, 3, 1, 12, 11, 52, 52),
  mkStanding(ST.elev, 3, 3, 2, 18, 14, 69, 63),
  mkStanding(ST.byprod, 4, 2, 3, 16, 14, 76, 69),
  mkStanding(ST.eclipse, 5, 1, 3, 11, 14, 55, 54),
  mkStanding(ST.nbd, 6, 0, 4, 6, 16, 47, 72),
];
const teamNames: Record<string, string> = {
  [ST.swoll]: "Swoll Turtles",
  [ST.etern]: "Eternity",
  [ST.elev]: "Elevate",
  [ST.byprod]: "Byproduct",
  [ST.eclipse]: "Eclipse",
  [ST.nbd]: "NBD Esports",
};
const seasonTeams: PubSeasonTeam[] = Object.values(ST).map((id, i) => ({
  id,
  season_id: SEASON_ID,
  team_id: `t${i + 1}`,
  group_code: "B",
  group_seed: i + 1,
  playoff_seed: null,
}));
const teams: PubTeam[] = seasonTeams.map((st) => ({
  id: st.team_id,
  name: teamNames[st.id] ?? st.id,
  slug: st.id,
  abbreviation: (teamNames[st.id] ?? st.id).slice(0, 3).toUpperCase(),
  logo_url: null,
  primary_color: "#365B9C",
  secondary_color: null,
}));
function mkMatch(id: string, home: string, away: string): PubMatch {
  return {
    id,
    season_id: SEASON_ID,
    match_code: id,
    phase: "regular",
    group_code: "B",
    round_number: 1,
    round_name: null,
    bracket_side: null,
    bracket_position: null,
    home_season_team_id: home,
    away_season_team_id: away,
    home_source_match_id: null,
    away_source_match_id: null,
    home_source_outcome: null,
    away_source_outcome: null,
    is_bracket_reset: false,
    best_of: 7,
    scheduled_at: null,
    status: "scheduled",
    home_series_wins: null,
    away_series_wins: null,
    winner_season_team_id: null,
    publication_state: "published",
    completed_at: null,
    notes: null,
  };
}
const remainingMatches: PubMatch[] = [
  mkMatch("m-swoll-etern", ST.swoll, ST.etern),
  mkMatch("m-nbd-eclipse", ST.nbd, ST.eclipse),
];
const snapshot: PublicSnapshot = {
  seasons: [
    { id: SEASON_ID, name: "Season 8", season_number: 8, status: "active" },
  ],
  selectedSeasonId: SEASON_ID,
  teams,
  seasonTeams,
  players: [],
  accounts: [],
  memberships: [],
  matches: remainingMatches,
  games: [],
  stats: [],
  transactions: [],
};
const indexes = buildIndexes(snapshot);
function nameFor(id: string): string {
  return teamNames[id] ?? id;
}
describe("probe", () => {
  it("print", () => {
    const result = computeGroupOutlook("B", standings, remainingMatches, indexes);
    const map = new Map(result.teams.map((t) => [t.seasonTeamId, t]));
    for (const id of Object.values(ST)) {
      const t = map.get(id)!;
      const exps = generatePositionPathExplanations(
        id,
        t.collapsedPaths,
        nameFor,
      );
      console.log(
        `\n=== ${teamNames[id]} (reachable=${JSON.stringify(t.reachablePositions)} locked=${t.positionLocked}) ===`,
      );
      if (exps) {
        for (const e of exps) {
          console.log("  " + formatPositionPathExplanation(e));
        }
      } else console.log("  (null)");
    }
  });
});
