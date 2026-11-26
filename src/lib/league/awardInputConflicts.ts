/**
 * Shared input-conflict validation for the revised JWRLCS awards (consolidated
 * awards revision plan).
 *
 * QA-only: extracted from `mvpEvaluation.ts` so the All-Star adapter can reuse
 * the same authoritative conflict detection without duplicating logic.
 *
 * Detects conflicting duplicate (game, player) stat rows in applicable
 * regular-season published completed games BEFORE any first-occurrence
 * deduplication can hide the conflict.
 *
 *  - Identical relevant values are exact duplicates (counted once).
 *  - Different relevant values are conflicting records.
 *  - Missing and zero are not equivalent.
 *  - Transport-only identifiers (stat row `id`) and unrelated optional
 *    statistics (demolitions) are deliberately excluded — they must not
 *    independently invalidate award input.
 *  - Game-level `result_source` cannot distinguish two conflicting player rows
 *    within the same game, so conflicting input is reported as unavailable
 *    rather than resolved by array order.
 */

import type {
  PublicSnapshot,
  SnapshotIndexes,
  PubStat,
} from "@/lib/supabase/publicSnapshotTypes";
import { isCompletedGame } from "./publicStatsHelpers";
import { isRegularSeasonMatch } from "./awardRaceHelpers";

/**
 * Fields consumed by award calculations and historical team attribution.
 * Transport-only identifiers (`id`) and unrelated optional statistics
 * (demolitions) are excluded.
 */
/** All supported award-input fields. The union may include demolition
 *  value/provenance fields, but the DEFAULT selection does NOT — only awards
 *  that consume demolitions (Iron Wall) opt into them. */
const AWARD_INPUT_FIELDS = [
  "goals",
  "assists",
  "saves",
  "score",
  "shots",
  "season_team_id",
  "demolitions_inflicted",
  "demolitions_inflicted_source",
] as const;

/** A typed selection of stat fields to compare during conflict detection. */
export type AwardInputField = (typeof AWARD_INPUT_FIELDS)[number];

/** Default field set for MVP/All-Star: the six base award-relevant fields.
 *  Demolition value/provenance are NOT included — those awards do not consume
 *  demolitions, so conflicting demolition records must not invalidate them. */
export const DEFAULT_AWARD_INPUT_FIELDS: AwardInputField[] = [
  "goals",
  "assists",
  "saves",
  "score",
  "shots",
  "season_team_id",
];

/** Offensive Engine consumes only goals, assists, shots, and team affiliation. */
export const OFFENSIVE_INPUT_FIELDS: AwardInputField[] = [
  "goals",
  "assists",
  "shots",
  "season_team_id",
];

/** Iron Wall consumes saves, shots, team affiliation, and demolition
 *  value/provenance. Goals, assists, and score are unrelated. */
export const IRON_WALL_INPUT_FIELDS: AwardInputField[] = [
  "saves",
  "shots",
  "season_team_id",
  "demolitions_inflicted",
  "demolitions_inflicted_source",
];

/** Playmaker consumes assists, team affiliation, and demolition
 *  value/provenance. Goals, saves, score, and shots are unrelated. */
export const PLAYMAKER_INPUT_FIELDS: AwardInputField[] = [
  "assists",
  "season_team_id",
  "demolitions_inflicted",
  "demolitions_inflicted_source",
];

/** A detected input conflict between duplicate stat rows. */
export interface InputConflict {
  /** Game containing the conflicting duplicate rows. */
  gameId: string;
  /** Player whose rows conflict. */
  playerId: string;
  /** Award-relevant fields with differing values across the duplicate rows. */
  conflictingFields: string[];
}

/**
 * Detect conflicting duplicate (game, player) stat rows in applicable
 * regular-season published completed games before any first-occurrence
 * deduplication can hide the conflict.
 *
 * @param fields  Optional explicit field selection. Defaults to the full
 *                award-relevant field set (MVP/All-Star). Pass a narrower set
 *                (e.g. `OFFENSIVE_INPUT_FIELDS`) so unrelated statistics such
 *                as saves or score cannot invalidate an evaluation that does
 *                not consume them.
 */
export function detectInputConflicts(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
  fields: AwardInputField[] = DEFAULT_AWARD_INPUT_FIELDS,
): InputConflict[] {
  const matchesById = indexes.matchesById;

  // Determine the applicable game set (regular-season, published, completed).
  const applicableGameIds = new Set<string>();
  for (const g of snap.games) {
    if (!isCompletedGame(g)) continue;
    const m = matchesById.get(g.match_id);
    if (!m || !isRegularSeasonMatch(m)) continue;
    if ((g.publication_state ?? "").toLowerCase() !== "published") continue;
    if ((m.publication_state ?? "").toLowerCase() !== "published") continue;
    applicableGameIds.add(g.id);
  }

  // Group applicable stats by (game_id, player_id).
  const SEP = "\u0000";
  const groups = new Map<string, PubStat[]>();
  for (const s of snap.stats) {
    if (!applicableGameIds.has(s.game_id)) continue;
    const key = `${s.game_id}${SEP}${s.player_id}`;
    const list = groups.get(key) ?? [];
    list.push(s);
    groups.set(key, list);
  }

  const conflicts: InputConflict[] = [];
  for (const [key, rows] of groups) {
    if (rows.length < 2) continue;
    const [gameId, playerId] = key.split(SEP);
    const conflictingFields: string[] = [];
    for (const field of fields) {
      const seen = new Set<string>();
      for (const r of rows) {
        const v = (r as unknown as Record<string, unknown>)[field];
        // Distinguish missing (null/undefined) from zero.
        seen.add(
          v === null
            ? "\u0001null"
            : v === undefined
              ? "\u0001undef"
              : String(v),
        );
      }
      if (seen.size > 1) conflictingFields.push(field);
    }
    if (conflictingFields.length > 0) {
      conflicts.push({ gameId, playerId, conflictingFields });
    }
  }

  return conflicts;
}
