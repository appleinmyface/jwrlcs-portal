/**
 * Shared Team Impact Share calculation (section 14 of the consolidated
 * JWRLCS awards revision plan).
 *
 * QA-only: NOT connected to any live award scorer, player rating, Stats
 * leaderboard, winner selection, or finalization. This is a bounded,
 * reusable primitive. Existing live scorers (e.g. `computePlayerAwardMetrics`)
 * are unchanged; this module deliberately does not modify them or their
 * consumers.
 *
 * Contract
 * --------
 * For the player's included appearances, aggregate four team-relative shares:
 *  - Score Share     = player score / combined team player score.
 *  - Offensive Share = (player goals + assists) / combined team (goals + assists).
 *  - Save Share      = player saves / combined team saves.
 *  - Shot Share      = player shots / combined team shots.
 * Team Impact Share is the equally-weighted average of those four shares.
 *
 * Shares are returned as fractions (0–1) with full precision; percentage
 * formatting belongs to presentation.
 *
 * Appearance sample
 * ------------------
 * Use only official, published, completed regular-season appearances (reuses
 * `collectEligibleGames`, which is the existing authoritative pipeline —
 * completed games, regular-season phase). Each included game must contain
 * exactly three distinct official participants for the player's appearance
 * team (including the player) with valid values for every required statistic
 * (score, goals, assists, saves, shots). A common set of complete
 * appearances is used for all four shares; an appearance with a missing or
 * invalid required statistic is excluded from all four and reported.
 *
 * Team affiliation is taken from the recorded `season_team_id` on the stat
 * row for that game — never inferred from the current roster. Games the
 * player missed never enter their team denominators. Substitute appearances
 * count when the player actually participated (has a stat row).
 *
 * Deduplication / authoritative corrections
 * ------------------------------------------
 * Duplicate stat rows for the same (game, player) are collapsed by keeping
 * the first occurrence (matching the existing `computePlayerAwardMetrics`
 * pattern). Original and duplicate records are never counted together.
 * Per-stat-row provenance is not part of the published data model —
 * `result_source` is a game-level field — so authoritative correction is
 * established at the game level (the corrected game's stats replace the
 * original), not by resolving conflicting stat rows arbitrarily here.
 *
 * Missing-data / zero behavior
 * ----------------------------
 *  - Genuine zero statistics are valid and remain in the sample.
 *  - A game with a zero category total may remain in the sample; division
 *    happens only after aggregating.
 *  - A zero aggregate denominator makes that component unavailable (null),
 *    which prevents a complete Team Impact Share. An unavailable component
 *    is never replaced with zero, and the remaining components are never
 *    averaged alone.
 *  - No complete appearances → the whole result is unavailable.
 *
 * This helper does NOT introduce a coverage threshold or decide award
 * eligibility. Coverage (included/excluded counts, exclusion reasons) is
 * exposed so a later eligibility pass can evaluate it explicitly.
 *
 * Scope note
 * ----------
 * The offensive denominator uses summed individual (goals + assists), NOT
 * official scoreboard goals. Scoreboard goals belong to other award metrics.
 */

import type {
  PublicSnapshot,
  SnapshotIndexes,
  PubStat,
} from "@/lib/supabase/publicSnapshotTypes";
import { collectEligibleGames } from "./awardRaceHelpers";

/** A required statistic value is a finite, non-negative number. */
function validStat(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v) && v >= 0;
}

export interface TeamImpactComponent {
  /** Player's aggregated numerator across included appearances. */
  numerator: number;
  /** Team's aggregated denominator across included appearances. */
  denominator: number;
  /** numerator / denominator as a fraction (0–1), or null when the aggregate
   *  denominator is zero (unavailable). */
  share: number | null;
}

export interface TeamImpactShareResult {
  kind: "ok";
  playerId: string;
  /** Distinct included (complete) appearances. */
  includedAppearances: number;
  /** Appearances excluded for incompleteness or invalid data. */
  excludedAppearances: number;
  /** Human-readable exclusion reasons (one per excluded appearance). */
  exclusionReasons: string[];
  score: TeamImpactComponent;
  offensive: TeamImpactComponent;
  save: TeamImpactComponent;
  shot: TeamImpactComponent;
  /** Equally-weighted average of the four shares (fraction, 0–1). null when
   *  any component is unavailable. */
  teamImpactShare: number | null;
}

export type TeamImpactShareOutput =
  TeamImpactShareResult | { kind: "unavailable"; reason: string };

/**
 * Compute Team Impact Share for one player over the selected season.
 *
 * @param snap      Normalized public snapshot for the selected season.
 * @param indexes    Prebuilt snapshot indexes.
 * @param playerId   Stable player UUID.
 */
export function computeTeamImpactShare(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
  playerId: string,
  /**
   * Optional scope: when supplied, only eligible appearances whose game ID is
   * in this set are included. An empty set includes nothing (never "all
   * games"). When omitted, all eligible appearances are considered (existing
   * behavior). Out-of-scope games are not missing-data exclusions; the filter
   * restricts appearances, not teammate rows within an in-scope game.
   */
  allowedGameIds?: ReadonlySet<string>,
): TeamImpactShareOutput {
  const eligibleGames = collectEligibleGames(snap, indexes);
  const statsByGame = indexes.statisticsByGameId;

  let included = 0;
  let excluded = 0;
  const exclusionReasons: string[] = [];

  let scoreNum = 0;
  let scoreDen = 0;
  let offNum = 0;
  let offDen = 0;
  let saveNum = 0;
  let saveDen = 0;
  let shotNum = 0;
  let shotDen = 0;

  for (const [, game] of eligibleGames) {
    // Apply the optional appearance scope. An empty set includes nothing
    // (never "all games"); out-of-scope games are simply not appearances,
    // not missing-data exclusions. Teammate rows within an in-scope game
    // are retained fully for correct denominators.
    if (allowedGameIds !== undefined && !allowedGameIds.has(game.id)) {
      continue;
    }
    const allRows = statsByGame.get(game.id) ?? [];

    // Collapse duplicate (game, player) rows by keeping the first occurrence
    // (matching the existing `computePlayerAwardMetrics` pattern). Per-stat-row
    // provenance is not part of the published data model.
    const byPlayer = new Map<string, PubStat>();
    for (const r of allRows) {
      if (r.season_team_id == null) continue;
      if (!byPlayer.has(r.player_id)) byPlayer.set(r.player_id, r);
    }

    // The player's authoritative row determines their team for this game.
    const playerRow = byPlayer.get(playerId);
    if (!playerRow) {
      // Player did not participate in this eligible game — not an appearance.
      continue;
    }
    const teamId = playerRow.season_team_id;
    if (teamId == null) continue;

    // Collect the team's distinct participants for this game.
    const teamRows: PubStat[] = [];
    for (const r of byPlayer.values()) {
      if (r.season_team_id === teamId) teamRows.push(r);
    }

    const hasPlayer = teamRows.some((r) => r.player_id === playerId);
    if (teamRows.length !== 3 || !hasPlayer) {
      excluded++;
      exclusionReasons.push(
        `game ${game.id}: incomplete team appearance (${teamRows.length} participants)`,
      );
      continue;
    }

    // Require valid values for every required statistic across all three.
    const allValid = teamRows.every(
      (r) =>
        validStat(r.score) &&
        validStat(r.goals) &&
        validStat(r.assists) &&
        validStat(r.saves) &&
        validStat(r.shots),
    );
    if (!allValid) {
      excluded++;
      exclusionReasons.push(
        `game ${game.id}: invalid or missing required statistic`,
      );
      continue;
    }

    // Aggregate over the common included set (divide only after aggregating).
    included++;
    let tScore = 0;
    let tGA = 0;
    let tSaves = 0;
    let tShots = 0;
    for (const r of teamRows) {
      tScore += r.score;
      tGA += r.goals + r.assists;
      tSaves += r.saves;
      tShots += r.shots;
    }
    scoreNum += playerRow.score;
    scoreDen += tScore;
    offNum += playerRow.goals + playerRow.assists;
    offDen += tGA;
    saveNum += playerRow.saves;
    saveDen += tSaves;
    shotNum += playerRow.shots;
    shotDen += tShots;
  }

  if (included === 0) {
    return { kind: "unavailable", reason: "no complete appearances" };
  }

  const scoreShare = scoreDen > 0 ? scoreNum / scoreDen : null;
  const offensiveShare = offDen > 0 ? offNum / offDen : null;
  const saveShare = saveDen > 0 ? saveNum / saveDen : null;
  const shotShare = shotDen > 0 ? shotNum / shotDen : null;

  const shares = [scoreShare, offensiveShare, saveShare, shotShare];
  const teamImpactShare = shares.every((v) => v !== null)
    ? shares.reduce<number>((acc, v) => acc + (v as number), 0) / 4
    : null;

  return {
    kind: "ok",
    playerId,
    includedAppearances: included,
    excludedAppearances: excluded,
    exclusionReasons,
    score: { numerator: scoreNum, denominator: scoreDen, share: scoreShare },
    offensive: {
      numerator: offNum,
      denominator: offDen,
      share: offensiveShare,
    },
    save: { numerator: saveNum, denominator: saveDen, share: saveShare },
    shot: { numerator: shotNum, denominator: shotDen, share: shotShare },
    teamImpactShare,
  };
}
