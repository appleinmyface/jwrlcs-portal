import type {
  PubMatch,
  SnapshotIndexes,
} from "../supabase/publicSnapshotTypes";

/** League ruling for Season 8, S8-A-R4-M2. The recorded 2–4 is a standings
 * result. A different match with no scoreboards still needs review. */
export function isUnplayedCoinFlip(
  match: PubMatch,
  indexes: SnapshotIndexes,
): boolean {
  return (
    match.season_id === "282c14ee-9b11-4287-b324-11670122157c" &&
    match.id === "6fab0e12-5a91-4b98-bf62-4e23f42ec739" &&
    match.status === "completed" &&
    match.publication_state === "published" &&
    !(indexes.gamesByMatchId.get(match.id) ?? []).some(
      (game) =>
        game.status === "completed" && game.publication_state === "published",
    )
  );
}
