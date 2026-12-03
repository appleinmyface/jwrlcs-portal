import { INFORMATIONAL_AWARDS } from "./awardRaceConfig";
import { activeGroupMatch } from "./seasonReadiness";
import type { PublicSnapshot } from "../supabase/publicSnapshotTypes";

export const manualHonors = [
  ...INFORMATIONAL_AWARDS.map(({ id, name }) => ({ id, name })),
  { id: "finalsMvp", name: "Finals MVP" },
];

export function regularAwardsFinal(snapshot: PublicSnapshot) {
  const matches = snapshot.matches.filter((m) => m.season_id === snapshot.selectedSeasonId && activeGroupMatch(m));
  if (!matches.length || matches.some((m) => m.status !== "completed")) return false;
  // Season 8 has two six-team round robins. A missing published fixture must not close the race.
  if (snapshot.seasons.find((s) => s.id === snapshot.selectedSeasonId)?.season_number !== 8) return true;
  return matches.length === 30 && ["A", "B"].every((group) => {
    const teams = new Set(snapshot.seasonTeams.filter((t) => t.season_id === snapshot.selectedSeasonId && t.group_code === group).map((t) => t.id));
    const pairs = matches.filter((m) => m.home_season_team_id && m.away_season_team_id &&
      teams.has(m.home_season_team_id) && teams.has(m.away_season_team_id) && m.home_season_team_id !== m.away_season_team_id);
    return teams.size === 6 && new Set(pairs.map((m) => [m.home_season_team_id, m.away_season_team_id].sort().join("/"))).size === 15;
  });
}
