/**
 * Mixed-series payload assembly — the single source of truth for merging the
 * renumbered replay-game payloads with the serialized manual-game payloads
 * into ONE ordered array in final display order.
 *
 * The builder never appends all manual games at the end: each replay game
 * already carries its final display number (assigned from the ordered series
 * position), and each manual payload carries its display number, so sorting
 * the combined array by game_number yields the exact order the admin reviewed
 * — replay and manual games interleaved. The backend re-sorts by game_number
 * too, but the body order is correct regardless.
 *
 * Manual games intentionally omit every replay-only key of the replay import
 * payload, so the merged array is typed as unknown[].
 */

/** Merge renumbered replay payloads + manual payloads by game_number. */
export function mergeOrderedGames(
  replayGames: Array<{ game_number: number }>,
  manualPayloads: Array<{ game_number: number }>,
): unknown[] {
  return [...replayGames, ...manualPayloads].sort(
    (a, b) => a.game_number - b.game_number,
  );
}
