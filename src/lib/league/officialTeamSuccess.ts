import type {
  PublicSnapshot,
  SnapshotIndexes,
} from "../supabase/publicSnapshotTypes";
import { isRegularSeasonMatch } from "./awardRaceHelpers";
import { isUnplayedCoinFlip } from "./matchRulings";

/** Official series results remain valid even when the scoreboards are pending.
 * Completed games in a series still underway count only toward the game rate. */
export function officialTeamSuccess(
  snap: PublicSnapshot,
  ix: SnapshotIndexes,
  id: string,
) {
  let sw = 0,
    series = 0,
    gw = 0,
    games = 0;
  let seriesKnown = true,
    gamesKnown = true;
  for (const m of snap.matches) {
    if (
      m.publication_state !== "published" ||
      !isRegularSeasonMatch(m) ||
      ["cancelled", "canceled", "void", "overturned", "invalidated"].includes(
        m.status,
      )
    )
      continue;
    const home = m.home_season_team_id === id;
    if (!home && m.away_season_team_id !== id) continue;
    const ours = home ? m.home_series_wins : m.away_series_wins;
    const theirs = home ? m.away_series_wins : m.home_series_wins;
    const complete = m.status === "completed";
    const official =
      complete &&
      ours != null &&
      theirs != null &&
      Number.isInteger(ours) &&
      Number.isInteger(theirs) &&
      Math.min(ours, theirs) >= 0 &&
      ours !== theirs;
    if (complete) {
      const winner =
        m.winner_season_team_id ??
        (official
          ? ours! > theirs!
            ? id
            : home
              ? m.away_season_team_id
              : m.home_season_team_id
          : null);
      if (
        !winner ||
        (winner !== m.home_season_team_id &&
          winner !== m.away_season_team_id) ||
        (official && (winner === id) !== ours! > theirs!)
      )
        seriesKnown = false;
      else {
        series++;
        if (winner === id) sw++;
      }
    }
    if (isUnplayedCoinFlip(m, ix)) continue;
    if (official) {
      gw += ours!;
      games += ours! + theirs!;
      continue;
    }
    const played = (ix.gamesByMatchId.get(m.id) ?? []).filter(
      (g) => g.status === "completed" && g.publication_state === "published",
    );
    if (complete && !played.length) gamesKnown = false;
    for (const g of played) {
      if (
        !g.winner_season_team_id ||
        ![g.blue_season_team_id, g.orange_season_team_id].includes(
          g.winner_season_team_id,
        )
      )
        gamesKnown = false;
      else {
        games++;
        if (g.winner_season_team_id === id) gw++;
      }
    }
  }
  return {
    seriesWinPct: seriesKnown && series ? sw / series : null,
    gameWinPct: gamesKnown && games ? gw / games : null,
  };
}
