/**
 * Import-readiness derivation for the replay review.
 *
 * Pure helpers that decide whether the "Import Series" button may be enabled,
 * based on the reviewed frontend state. The ordered mixed series
 * (replay + manual games) is the authoritative collection of games; a
 * CSV-only series (zero replays) is valid once its manual games satisfy the
 * real field, mapping, lineup, score, timestamp, and best-of requirements —
 * it does NOT require at least one parsed replay, and no parser response or
 * replay object is fabricated.
 *
 * The button is enabled only when:
 *   - at least one game is in the reviewed series (replay OR manual),
 *   - every replay game has valid team mappings, six distinct participants
 *     (3 per team), no unassigned/unexcluded entry, valid stats, no tie,
 *   - every manual game passes validateManualGame (teams, scores, timezone,
 *     reason, six distinct eligible players 3 per team, whole stats),
 *   - the ordered series does not exceed the configured best-of,
 *   - no games are played after the series was clinched,
 *   - all acknowledged warnings are confirmed,
 *   - and no import request is already running.
 */
import type { ParseSeriesResponse, ReplayGame } from "@/lib/replay/types";
import {
  categorizeEntry,
  hasObservedCar,
  trimmedReason,
} from "./reviewCategorization";
import type { GameReviewState } from "./reviewHelpers";
import {
  validateManualGame,
  validateSeriesOrder,
  type SeriesGame,
} from "@/lib/replay/mixedSeries";

export interface ImportReadinessInput {
  response: ParseSeriesResponse | null;
  selectedMatch: { best_of: number } | null;
  gameStates: Record<number, GameReviewState>;
  seriesWarnings: { acknowledged: boolean }[];
  isImporting: boolean;
  phase: string;
  /** The authoritative ordered mixed series (replay + manual games). */
  series?: SeriesGame[];
  /** Eligible roster player ids for the two match teams — used to validate
   *  manual-game player mappings (historical eligibility incl. substitutes). */
  eligiblePlayerIds?: Set<string>;
  /** Home/away season team ids for the selected matchup — used by the series
   *  clinch check so manual games map wins to home/away correctly. */
  homeSeasonTeamId?: string | null;
  awaySeasonTeamId?: string | null;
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
    series,
    eligiblePlayerIds,
    homeSeasonTeamId,
    awaySeasonTeamId,
  } = input;
  if (!selectedMatch) {
    return { canImport: false, blockers: ["No selected match."] };
  }

  // The ordered mixed series is the authoritative collection of games. A
  // CSV-only series (zero replays) is valid once its manual games satisfy the
  // real requirements — it does NOT require at least one parsed replay.
  const activeGamesCount = series
    ? series.length
    : (response?.games.length ?? 0);
  if (activeGamesCount === 0) {
    return {
      canImport: false,
      blockers: [
        series
          ? "Add at least one reviewed game (replay or manual) before importing."
          : "No games in series.",
      ],
    };
  }

  const blockers: string[] = [];
  let teamUnresolved = 0;
  let tiedScore = 0;

  // ── Manual games: validate with real eligible ids + series order. ──
  if (series && series.length > 0) {
    const elig = eligiblePlayerIds ?? new Set<string>();
    series.forEach((sg, i) => {
      const displayNumber = i + 1;
      if (sg.kind === "manual") {
        const probs = validateManualGame(sg.manual, elig, {
          blue: sg.manual.blue_season_team_id,
          orange: sg.manual.orange_season_team_id,
        });
        for (const p of probs) {
          blockers.push(`Game ${displayNumber} (Manual): ${p.message}`);
        }
        if (
          Number.isFinite(sg.manual.blue_score) &&
          Number.isFinite(sg.manual.orange_score) &&
          sg.manual.blue_score === sg.manual.orange_score
        ) {
          tiedScore++;
        }
      }
    });

    // Ordered-series checks: best-of, ties, games after clinch. Manual games
    // map wins to home/away by their entered blue/orange team ids; replay games
    // use the reviewed team mapping via gameStates. Home/away ids are required
    // so the clinch check attributes wins to the correct side.
    const orderProblems = validateSeriesOrder(
      series,
      gameStates,
      selectedMatch.best_of,
      homeSeasonTeamId ?? null,
      awaySeasonTeamId ?? null,
    );
    for (const op of orderProblems) blockers.push(op.message);
  }

  // ── Replay games: existing team/player/lineup/stat validation. ──
  if (response && response.games.length > 0) {
    for (const g of response.games as ReplayGame[]) {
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

      const blueCount = { n: 0 };
      const orangeCount = { n: 0 };
      const seenAccounts = new Map<string, string>();
      const seenPlayers = new Map<string, string>();
      let gameUnassigned = 0;
      let gameExcludedNoReason = 0;
      let gameMissingMapping = 0;
      let gameMissingParticipation = 0;
      let gameDuplicate = 0;
      let gameTeamMismatch = 0;
      let gameStatInvalid = 0;

      for (const p of g.players) {
        const ps = st.players[p.replay_name];
        const cat = categorizeEntry(p, ps);

        if (cat === "excluded") {
          const reason = trimmedReason(ps);
          if (reason.length < 1 || reason.length > 2000) gameExcludedNoReason++;
          continue;
        }
        if (cat === "spectator") continue;
        if (cat === "unassigned") {
          gameUnassigned++;
          continue;
        }

        if (p.team_color === "blue") blueCount.n++;
        else if (p.team_color === "orange") orangeCount.n++;

        if (!ps?.mappedPlayerId) gameMissingMapping++;
        if (!hasObservedCar(p)) gameMissingParticipation++;

        if (p.platform_user_id) {
          const prev = seenAccounts.get(p.platform_user_id);
          if (prev && prev !== p.replay_name) gameDuplicate++;
          else seenAccounts.set(p.platform_user_id, p.replay_name);
        }
        if (ps?.mappedPlayerId) {
          const prev = seenPlayers.get(ps.mappedPlayerId);
          if (prev && prev !== p.replay_name) {
            gameDuplicate++;
            gameTeamMismatch++;
          } else {
            seenPlayers.set(ps.mappedPlayerId, p.replay_name);
          }
        }

        if (ps) {
          const { score, goals, assists, saves, shots } = ps.edited;
          if (
            [score, goals, assists, saves, shots].some(
              (n) => !Number.isInteger(n) || n < 0,
            )
          )
            gameStatInvalid++;
        }
      }

      if (blueCount.n !== 3 || orangeCount.n !== 3)
        blockers.push(
          `Game ${g.game_number}: lineup is ${blueCount.n} blue / ${orangeCount.n} orange participants — 3 per team required (spectators excluded).`,
        );
      if (gameUnassigned > 0)
        blockers.push(
          `Game ${g.game_number}: ${gameUnassigned} unassigned entr${gameUnassigned === 1 ? "y" : "ies"} — review required (mark as spectator or exclude).`,
        );
      if (gameExcludedNoReason > 0)
        blockers.push(
          `Game ${g.game_number}: ${gameExcludedNoReason} excluded entr${gameExcludedNoReason === 1 ? "y" : "ies"} lack a reason.`,
        );
      if (gameMissingMapping > 0)
        blockers.push(
          `Game ${g.game_number}: ${gameMissingMapping} participant(s) lack a player mapping.`,
        );
      if (gameMissingParticipation > 0)
        blockers.push(
          `Game ${g.game_number}: ${gameMissingParticipation} participant(s) lack observed-car evidence.`,
        );
      if (gameDuplicate > 0)
        blockers.push(
          `Game ${g.game_number}: ${gameDuplicate} duplicate account/player mapping(s).`,
        );
      if (gameTeamMismatch > 0)
        blockers.push(
          `Game ${g.game_number}: ${gameTeamMismatch} team mismatch(es).`,
        );
      if (gameStatInvalid > 0)
        blockers.push(
          `Game ${g.game_number}: ${gameStatInvalid} invalid statistic(s).`,
        );
      if (g.final_score.blue === g.final_score.orange) tiedScore++;
    }
  }

  if (teamUnresolved > 0)
    blockers.push(`${teamUnresolved} game(s) lack team mapping.`);
  if (tiedScore > 0) blockers.push(`${tiedScore} game(s) have a tied score.`);
  if (seriesWarnings.some((w) => !w.acknowledged))
    blockers.push("Series warnings require confirmation.");
  if (activeGamesCount > selectedMatch.best_of)
    blockers.push(`The series exceeds the best-of-${selectedMatch.best_of}.`);

  const canImport = blockers.length === 0 && !isImporting && phase === "review";
  return { canImport, blockers };
}

// Re-exported series-clinch helper used by the review summary to compute the
// mapped score over the ordered mixed series (CSV-only or mixed).
export { computeMixedSeriesScore } from "@/lib/replay/mixedSeries";
