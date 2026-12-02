import type {
  PubMatch,
  PublicSnapshot,
  SnapshotIndexes,
} from "../supabase/publicSnapshotTypes";
import type { GroupStandingsResponse } from "../supabase/playoffTypes";
import { computeGroupOutlook, type PlayoffOutlook } from "./playoffOutlook";
import { isRegularSeasonMatch } from "./awardRaceHelpers";
import { isUnplayedCoinFlip } from "./matchRulings";

export function activeGroupMatch(m: PubMatch) {
  return (
    isRegularSeasonMatch(m) &&
    m.publication_state === "published" &&
    !["cancelled", "canceled", "void", "invalidated", "overturned"].includes(
      m.status.toLowerCase(),
    )
  );
}

export function seasonReadiness(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
  standings: GroupStandingsResponse | null,
) {
  const matches = snap.matches.filter(
    (m) => m.season_id === snap.selectedSeasonId && activeGroupMatch(m),
  );
  const remaining = matches.filter((m) => m.status !== "completed");
  const completed = matches.filter((m) => m.status === "completed");
  const coinFlips = completed.filter((m) => isUnplayedCoinFlip(m, indexes));
  const coverage = completed.flatMap((match) => {
    if (isUnplayedCoinFlip(match, indexes)) return [];
    const games = (indexes.gamesByMatchId.get(match.id) ?? []).filter(
      (g) => g.status === "completed" && g.publication_state === "published",
    );
    const expected =
      match.home_series_wins != null && match.away_series_wins != null
        ? match.home_series_wins + match.away_series_wins
        : null;
    const incomplete = games.filter((g) => {
      const rows = indexes.statisticsByGameId.get(g.id) ?? [];
      return (
        !g.blue_season_team_id ||
        !g.orange_season_team_id ||
        [g.blue_season_team_id, g.orange_season_team_id].some(
          (team) =>
            new Set(
              rows
                .filter((r) => r.season_team_id === team)
                .map((r) => r.player_id),
            ).size !== 3,
        )
      );
    }).length;
    return !games.length ||
      (expected !== null && expected !== games.length) ||
      incomplete
      ? [{ match, expected, recorded: games.length, incomplete }]
      : [];
  });
  const outlook = new Map<string, PlayoffOutlook>();
  const locked = new Set<string>();
  const consistent = standings && standings.season_id === snap.selectedSeasonId;
  if (consistent) {
    for (const group of ["A", "B"] as const) {
      const rows = group === "A" ? standings.group_a : standings.group_b;
      const groupTeams = snap.seasonTeams.filter(
        (t) => t.season_id === snap.selectedSeasonId && t.group_code === group,
      );
      // Season 8 is a single round robin in each group. A missing fixture is
      // not evidence that there are no games left to alter the standings.
      if (
        snap.seasons.find((s) => s.id === snap.selectedSeasonId)
          ?.season_number === 8
      ) {
        const teamIds = new Set(groupTeams.map((t) => t.id));
        const schedule = matches.filter(
          (m) =>
            teamIds.has(m.home_season_team_id) &&
            teamIds.has(m.away_season_team_id),
        );
        const pairs = new Set(
          schedule.flatMap((m) =>
            m.home_season_team_id !== m.away_season_team_id
              ? [
                  JSON.stringify(
                    [m.home_season_team_id, m.away_season_team_id].sort(),
                  ),
                ]
              : [],
          ),
        );
        if (
          groupTeams.length !== 6 ||
          pairs.size !== 15 ||
          schedule.length !== 15
        )
          continue;
      }
      // A partial/stale standings response cannot establish a berth or a seed.
      if (
        !groupTeams.length ||
        rows.length !== groupTeams.length ||
        !groupTeams.every((t) => rows.some((r) => r.season_team_id === t.id)) ||
        !rows.every(
          (r) =>
            r.series_played ===
            completed.filter(
              (m) =>
                m.home_season_team_id === r.season_team_id ||
                m.away_season_team_id === r.season_team_id,
            ).length,
        )
      )
        continue;
      const teams = computeGroupOutlook(
        group,
        rows,
        matches,
        indexes,
        4,
        false,
      ).teams;
      for (const t of teams) {
        outlook.set(t.seasonTeamId, t.outlook);
        if (
          t.positionLocked &&
          t.reachablePositions?.[0] ===
            rows.find((r) => r.season_team_id === t.seasonTeamId)?.group_rank
        )
          locked.add(t.seasonTeamId);
      }
    }
  }
  const lockedStandings = consistent
    ? {
        ...standings,
        group_a: standings.group_a.filter((r) => locked.has(r.season_team_id)),
        group_b: standings.group_b.filter((r) => locked.has(r.season_team_id)),
      }
    : null;
  return {
    matches,
    remaining,
    completed,
    coverage,
    coinFlips,
    outlook,
    lockedStandings,
  };
}
