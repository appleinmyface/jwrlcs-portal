/**
 * Import-readiness derivation for the replay review.
 *
 * Pure helpers that decide whether the "Import Series" button may be enabled,
 * based on the reviewed frontend state. The button is enabled only when:
 *   - all games have valid team mappings (no same-team-both-sides),
 *   - all six participant identities per game are mapped to a stable UUID
 *     (unassigned header entries and admin-excluded entries are not counted),
 *   - all warnings requiring acknowledgment are acknowledged,
 *   - no participant statistic is invalid,
 *   - no game is tied,
 *   - the series does not exceed the selected best-of,
 *   - and no import request is already running.
 *
 * Goals may exceed shots — that is never treated as a blocker here. An
 * unassigned header entry (no observed participating car) does not force a
 * false roster assignment: it may be excluded by the admin with a recorded
 * reason, and excluded/ header entries never count toward the six rows.
 */
import type { ParseSeriesResponse } from "@/lib/replay/types";
import { isParticipant } from "./ReplayPlayerMapping";
import type { GameReviewState } from "./reviewHelpers";

export interface ImportReadinessInput {
  response: ParseSeriesResponse | null;
  selectedMatch: { best_of: number } | null;
  gameStates: Record<number, GameReviewState>;
  seriesWarnings: { acknowledged: boolean }[];
  isImporting: boolean;
  phase: string;
}

export interface ImportReadiness {
  canImport: boolean;
  blockers: string[];
}

export function computeImportReadiness(
  input: ImportReadinessInput,
): ImportReadiness {
  const {
    response,
    selectedMatch,
    gameStates,
    seriesWarnings,
    isImporting,
    phase,
  } = input;
  if (!response || !selectedMatch) {
    return { canImport: false, blockers: ["No parsed series."] };
  }
  const blockers: string[] = [];
  let teamUnresolved = 0;
  let playersUnresolved = 0;
  let statRowsBad = 0;
  let tiedScore = 0;
  for (const g of response.games) {
    const st = gameStates[g.game_number];
    if (!st) {
      teamUnresolved++;
      continue;
    }
    if (!st.blueSeasonTeamId || !st.orangeSeasonTeamId) teamUnresolved++;
    if (
      st.blueSeasonTeamId &&
      st.orangeSeasonTeamId &&
      st.blueSeasonTeamId === st.orangeSeasonTeamId
    )
      teamUnresolved++;
    let mappedInGame = 0;
    const participants = g.players.filter(
      (p) =>
        isParticipant(p) && !st.players[p.replay_name]?.excludedFromGame,
    );
    for (const p of participants) {
      const ps = st.players[p.replay_name];
      if (ps?.mappedPlayerId) mappedInGame++;
      else playersUnresolved++;
      if (ps) {
        const { score, goals, assists, saves, shots } = ps.edited;
        if (
          [score, goals, assists, saves, shots].some(
            (n) => !Number.isInteger(n) || n < 0,
          )
        )
          statRowsBad++;
      }
    }
    // Exactly six participant rows per game (3v3). Unassigned header entries
    // (no observed team color) and admin-excluded entries are not counted, so a
    // 7-entry fixture with one unassigned header is valid. Excluded entries
    // remain in parser_result but never create a player_game_statistics row.
    if (participants.length !== 6) statRowsBad++;
    if (mappedInGame !== 6) playersUnresolved++;
    if (g.final_score.blue === g.final_score.orange) tiedScore++;
  }
  if (teamUnresolved > 0)
    blockers.push(`${teamUnresolved} game(s) lack team mapping.`);
  if (playersUnresolved > 0)
    blockers.push(`${playersUnresolved} player(s) lack mapping.`);
  if (tiedScore > 0) blockers.push(`${tiedScore} game(s) have a tied score.`);
  if (statRowsBad > 0)
    blockers.push(`${statRowsBad} game(s) have invalid statistics.`);
  if (seriesWarnings.some((w) => !w.acknowledged))
    blockers.push("Series warnings require confirmation.");
  if (response.games.length > selectedMatch.best_of)
    blockers.push(`The series exceeds the best-of-${selectedMatch.best_of}.`);

  const canImport = blockers.length === 0 && !isImporting && phase === "review";
  return { canImport, blockers };
}
