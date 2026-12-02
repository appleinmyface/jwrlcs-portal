import type {
  PublicSnapshot,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";
import { isRegularSeasonMatch } from "@/lib/league/awardRaceHelpers";
import { isCompletedGame } from "@/lib/league/publicStatsHelpers";
const VERIFIED_SOURCES = new Set([
  "parser_verified",
  "manual",
  "admin_corrected",
]);
export interface QaDemolitionProvenance {
  provenanceCounts: Record<string, number>;
  /** Total applicable unique (deduplicated) observations. */
  applicableObservations: number;
  verifiedObservations: number;
  verifiedDemolitions: number;
  /** Verified player-game observations (one per stat row), NOT unique games. */
  verifiedPlayerGameObservations: number;
  /** Distinct verified game IDs (unique games with verified observations). */
  distinctVerifiedGames: number;
  /** Non-null demolition value with an unverified source (administrator_entered). */
  nonNullUnverified: number;
  /** Non-null demolition value with a missing/null source. */
  nonNullMissingSource: number;
  /** Null demolition value (source "unavailable" or value absent). */
  nullValueCount: number;
  excludedAdministratorEntered: number;
}

export function analyzeDemolitionProvenance(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): QaDemolitionProvenance {
  const provenanceCounts: Record<string, number> = {};
  let applicableObs = 0;
  let verifiedObs = 0;
  let verifiedDemos = 0;
  let verifiedPlayerGameObs = 0;
  const verifiedGameIds = new Set<string>();
  let nonNullUnverified = 0;
  let nonNullMissingSource = 0;
  let nullValueCount = 0;
  let excludedAdministratorEntered = 0;

  const seen = new Set<string>();
  for (const g of snap.games) {
    if (!isCompletedGame(g)) continue;
    const m = indexes.matchesById.get(g.match_id);
    if (!m || !isRegularSeasonMatch(m)) continue;
    if ((g.publication_state ?? "").toLowerCase() !== "published") continue;
    if ((m.publication_state ?? "").toLowerCase() !== "published") continue;
    const rows = indexes.statisticsByGameId.get(g.id) ?? [];
    for (const r of rows) {
      if (r.season_team_id == null) continue;
      const key = `${r.game_id}|${r.player_id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      applicableObs++;
      const src = r.demolitions_inflicted_source ?? "null";
      provenanceCounts[src] = (provenanceCounts[src] ?? 0) + 1;
      const v = r.demolitions_inflicted;
      const sourceKnown = r.demolitions_inflicted_source ?? "";
      if (v == null) {
        // Null demolition value (source "unavailable" or value absent).
        nullValueCount++;
      } else if (VERIFIED_SOURCES.has(sourceKnown)) {
        verifiedObs++;
        verifiedDemos += v;
        verifiedPlayerGameObs++;
        verifiedGameIds.add(r.game_id);
      } else if (sourceKnown === "administrator_entered") {
        excludedAdministratorEntered++;
        nonNullUnverified++;
      } else {
        // Non-null value with a missing/null source.
        nonNullMissingSource++;
      }
    }
  }

  return {
    provenanceCounts,
    applicableObservations: applicableObs,
    verifiedObservations: verifiedObs,
    verifiedDemolitions: verifiedDemos,
    verifiedPlayerGameObservations: verifiedPlayerGameObs,
    distinctVerifiedGames: verifiedGameIds.size,
    nonNullUnverified,
    nonNullMissingSource,
    nullValueCount,
    excludedAdministratorEntered,
  };
}
