/**
 * Award Race scoring selectors (pure, no network requests).
 *
 * Statistical award CANDIDATES — never official winners. Final winners are
 * selected by league administrators; these selectors only compute a live,
 * scoreboard-based race from published, completed regular-season games.
 *
 * Data scope:
 *  - Only published, completed regular-season games (phase is not playoff /
 *    exhibition / draft / spectator). The public snapshot already restricts
 *    to published matches + published games; these selectors further restrict
 *    to completed games on regular-phase matches.
 *  - Approved manual results and corrections are included automatically — they
 *    arrive through the same normalized `player_game_statistics` rows.
 *  - Historical team attribution follows the `season_team_id` on each stat row
 *    (a mid-season trade leaves prior stats with the original team).
 *  - Team-share metrics require a COMPLETE official team stat row set for the
 *    appearance (3 participant rows per team); incomplete appearances never
 *    inflate a share. Zero-denominator shares are unavailable (never 0).
 */
import type {
  PublicSnapshot,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";
import { fmtNum, fmtPct } from "./publicStatsHelpers";
import {
  ACTIVE_AWARDS,
  INFORMATIONAL_AWARDS,
  AWARD_RACE_VERSION,
  ALL_STAR_SLOTS,
  AWARD_DISPLAY_LIMIT,
  type AwardId,
  type AwardMetricKey,
  type AwardMetric,
  type ActiveAwardDef,
  type InformationalAwardDef,
  type AwardDef,
} from "./awardRaceConfig";
import { computeSecondManRace } from "./secondManRace";
import { computeAllStarClassRace } from "./allStarRace";
import type { AllStarRaceResult } from "./allStarRace";
import { computeSubstituteRace } from "./substituteRace";
import { AWARD_DEMOLITION_COVERAGE_THRESHOLD } from "./awardRaceCoverage";

// Shared helpers + the per-player accumulator live in focused modules so the
// barrel stays lean. Re-exported here for backwards-compatible imports.
export {
  AWARD_TEAM_SIZE,
  isRegularSeasonMatch,
  isCompleteTeamAppearance,
  collectEligibleGames,
  type PlayerAwardMetrics,
} from "./awardRaceHelpers";
export { computePlayerAwardMetrics } from "./awardRaceMetrics";

import {
  AWARD_TEAM_SIZE,
  isRegularSeasonMatch,
  isCompleteTeamAppearance,
  collectEligibleGames,
  type PlayerAwardMetrics,
} from "./awardRaceHelpers";
import { computePlayerAwardMetrics } from "./awardRaceMetrics";

/** Resolve a metric value for a key; null means unavailable. */
export function getMetricValue(
  m: PlayerAwardMetrics,
  key: AwardMetricKey,
): number | null {
  switch (key) {
    case "goalsPerGame":
      return m.goalsPerGame;
    case "assistsPerGame":
      return m.assistsPerGame;
    case "savesPerGame":
      return m.savesPerGame;
    case "shotsPerGame":
      return m.shotsPerGame;
    case "scorePerGame":
      return m.scorePerGame;
    case "shootingPct":
      return m.shootingPct;
    case "shareTeamGoalsAssists":
      return m.shareTeamGoalsAssists;
    case "shareTeamAssists":
      return m.shareTeamAssists;
    case "shareTeamSaves":
      return m.shareTeamSaves;
    case "teamWinPct":
      return m.teamWinPct;
    case "teamGoalsConcededPerGame":
      return m.teamGoalsConcededPerGame;
    case "teamGoalsPerGame":
      return m.teamGoalsPerGame;
    case "teamGoalsAssistedPct":
      return m.teamGoalsAssistedPct;
    case "savesPer100OpponentShots":
      return m.savesPer100OpponentShots;
    case "demolitionsInflictedPerGame":
      return m.demolitionsInflictedPerGame;
    default:
      return null;
  }
}

/** Sample count for a metric's `minSamples` gate. */
function metricSampleCount(m: PlayerAwardMetrics, key: AwardMetricKey): number {
  switch (key) {
    case "shootingPct":
      return m.totalShots;
    case "shareTeamGoalsAssists":
    case "shareTeamAssists":
    case "shareTeamSaves":
      return m.completeShareAppearances;
    case "teamGoalsAssistedPct":
      return m.teamGoalsAssistedGames;
    case "savesPer100OpponentShots":
      return m.savesPer100OpponentShotsGames;
    case "demolitionsInflictedPerGame":
      return m.demolitionsInflictedGames;
    default:
      return m.appearances;
  }
}

/**
 * Tie-aware percentile within a population.
 *
 * For N > 1: 100 × (countStrictlyBelow + (countEqual − 1) / 2) / (N − 1).
 * An identical-value population is neutral at 50. N ≤ 1 → 50.
 */
export function tieAwarePercentile(values: number[], v: number): number {
  const n = values.length;
  if (n <= 1) return 50;
  let below = 0;
  let equal = 0;
  for (const x of values) {
    if (x < v) below++;
    else if (x === v) equal++;
  }
  return (100 * (below + (equal - 1) / 2)) / (n - 1);
}

export interface AwardCandidate {
  playerId: string;
  /** Shared-rank number (1, 2, 2, 4…). */
  rank: number;
  /** Unrounded race score (0–100). */
  raceScore: number;
  /** Strongest weighted components for the deterministic explanation. */
  topContributors: {
    label: string;
    weight: number;
    value: number;
    pct: number;
  }[];
  games: number;
  series: number;
}

export type ActiveRaceStatus = "active" | "developing" | "eligibility-required";

export interface ActiveRaceResult {
  kind: "active";
  award: ActiveAwardDef;
  status: ActiveRaceStatus;
  candidates: AwardCandidate[];
  qualifiedCount: number;
  populationSize: number;
  tiedAtCutoff: number;
  missingData: string | null;
  /**
   * The metric set actually used to score this race (fullMetrics with the 5%
   * demolition component when demolition coverage is sufficient, otherwise the
   * shared no-demolition fallback `metrics`). Present so the card's scoring
   * disclosure shows the weights actually used. Defaults to `award.metrics`.
   */
  raceMetrics: AwardMetric[];
  /** Whether the 5% demolition component was included in this race's score. */
  includesDemos: boolean;
  /**
   * The FULL ranked candidate list (shared ranks, full precision) BEFORE the
   * display limit is applied. Present so per-player rating consumers (e.g. the
   * player profile) can read a qualified player's rating even when they fall
   * outside the five displayed award candidates. Same authoritative scoring as
   * `candidates`; never a second formula. Optional because the All-Star,
   * Second-Man, and Substitute scorers use their own candidate shapes; the
   * ordinary ranked races (MVP, Offensive Engine, Defensive Player, Best
   * Playmaker) populate it. Empty/absent when the race is developing.
   */
  fullRanked?: AwardCandidate[];
}

export interface InformationalRaceResult {
  kind: "informational";
  award: InformationalAwardDef;
}

export type AwardRaceResult = ActiveRaceResult | InformationalRaceResult;

/** Does a player's metrics satisfy an active award's eligibility gates? */
export function qualifiesForAward(
  metrics: PlayerAwardMetrics,
  award: ActiveAwardDef,
): boolean {
  if (metrics.appearances < award.minGames) return false;
  if (metrics.seriesCount < award.minSeries) return false;
  for (const metric of award.metrics) {
    const v = getMetricValue(metrics, metric.key);
    if (v == null) return false;
    const samples = metricSampleCount(metrics, metric.key);
    if (metric.minSamples && samples < metric.minSamples) return false;
    // Appearance-matched ratio metrics require their measured-game count to
    // meet the award's minimum games gate. The demolition metric never sets
    // this — demolition availability never excludes an otherwise qualified
    // candidate (it only affects whether the 5% component is included).
    if (metric.minMeasuredGames && samples < award.minGames) return false;
  }
  return true;
}

/** Assign shared ranks (1, 2, 2, 4…) by descending score. */
function assignRanks<T extends { raceScore: number; playerId: string }>(
  sorted: T[],
): (T & { rank: number })[] {
  let prevScore: number | null = null;
  let prevRank = 0;
  return sorted.map((row, i) => {
    if (prevScore === null || Math.abs(row.raceScore - prevScore) > 1e-12) {
      prevRank = i + 1;
      prevScore = row.raceScore;
    }
    return { ...row, rank: prevRank };
  });
}

/**
 * Whether the demolition component may be included for this race. The gate is
 * applied across the WHOLE qualified population: every qualified candidate
 * must (a) meet the award's minimum measured-game count for demolitions and
 * (b) have verified demolition data covering ≥ AWARD_DEMOLITION_COVERAGE_THRESHOLD
 * of their appearances. Otherwise the race uses the shared no-demolition
 * fallback so all candidates stay on the same scoring model — demolition
 * availability never excludes an otherwise qualified candidate, and zero
 * demos are never substituted for an individual player.
 */
export function demolitionCoverageEnabled(
  award: ActiveAwardDef,
  qualified: PlayerAwardMetrics[],
): boolean {
  if (!award.fullMetrics) return false;
  for (const m of qualified) {
    if (m.demolitionsInflictedGames < award.minGames) return false;
    if (
      m.appearances > 0 &&
      m.demolitionsInflictedGames / m.appearances <
        AWARD_DEMOLITION_COVERAGE_THRESHOLD
    )
      return false;
  }
  return true;
}

/**
 * The metric set actually used to score this race: `fullMetrics` (with the 5%
 * demolition component) when every qualified candidate has sufficient verified
 * demolition coverage, otherwise the shared no-demolition `metrics` fallback.
 */
export function resolveRaceMetrics(
  award: ActiveAwardDef,
  qualified: PlayerAwardMetrics[],
): AwardMetric[] {
  if (demolitionCoverageEnabled(award, qualified)) {
    return award.fullMetrics!;
  }
  return award.metrics;
}

/**
 * A short, per-player reason a comparative rating is developing, derived from
 * the SAME eligibility gates used by `qualifiesForAward`. Returns null when the
 * player is qualified. Reused by the player-rating selector so a profile card's
 * developing explanation matches the award engine's gates exactly — never a
 * second set of rules.
 */
export function developingReasonForAward(
  metrics: PlayerAwardMetrics,
  award: ActiveAwardDef,
): string | null {
  if (
    metrics.appearances >= award.minGames &&
    metrics.seriesCount >= award.minSeries
  ) {
    return null;
  }
  if (metrics.appearances < award.minGames) {
    return `Fewer than ${award.minGames} eligible games`;
  }
  return `Fewer than ${award.minSeries} distinct series`;
}

/** Compute one active (non-Second-Man) award race. */
function computeActiveRace(
  award: ActiveAwardDef,
  metricsByPlayer: Map<string, PlayerAwardMetrics>,
): ActiveRaceResult {
  const qualified: PlayerAwardMetrics[] = [];
  for (const m of metricsByPlayer.values()) {
    if (qualifiesForAward(m, award)) qualified.push(m);
  }

  if (qualified.length < 3) {
    return {
      kind: "active",
      award,
      status: "developing",
      candidates: [],
      qualifiedCount: qualified.length,
      populationSize: qualified.length,
      tiedAtCutoff: 0,
      missingData: null,
      raceMetrics: award.metrics,
      includesDemos: false,
      fullRanked: [],
    };
  }

  // The metric set actually used: fullMetrics (with the 5% demolition
  // component) when every qualified candidate has sufficient verified
  // demolition coverage, otherwise the shared no-demolition fallback.
  const raceMetrics = resolveRaceMetrics(award, qualified);
  const includesDemos =
    raceMetrics === award.fullMetrics && award.fullMetrics != null;

  const popValues = new Map<AwardMetricKey, number[]>();
  for (const metric of raceMetrics) {
    popValues.set(
      metric.key,
      qualified.map((m) => getMetricValue(m, metric.key) ?? 0),
    );
  }

  const scored = qualified.map((m) => {
    let raceScore = 0;
    const contributors: {
      label: string;
      weight: number;
      value: number;
      pct: number;
    }[] = [];
    for (const metric of raceMetrics) {
      const v = getMetricValue(m, metric.key) ?? 0;
      let pct = tieAwarePercentile(popValues.get(metric.key)!, v);
      if (metric.direction === "lower") pct = 100 - pct;
      raceScore += (pct * metric.weight) / 100;
      contributors.push({
        label: metric.label,
        weight: metric.weight,
        value: v,
        pct,
      });
    }
    contributors.sort((a, b) => {
      const ca = (b.pct * b.weight) / 100;
      const cb = (a.pct * a.weight) / 100;
      if (ca !== cb) return ca - cb;
      return a.label.localeCompare(b.label);
    });
    return {
      playerId: m.playerId,
      raceScore,
      games: m.appearances,
      series: m.seriesCount,
      topContributors: contributors.slice(0, 2),
    };
  });

  scored.sort((a, b) => {
    if (Math.abs(b.raceScore - a.raceScore) > 1e-12)
      return b.raceScore - a.raceScore;
    return a.playerId.localeCompare(b.playerId);
  });

  const ranked = assignRanks(scored);
  // fullRanked is the authoritative full ranked output BEFORE the display
  // limit. Per-player rating consumers read from this; the award card reads
  // the display-limited `top` below. Same scores, same ranks — one formula.
  const fullRanked = ranked.map((r) => ({
    playerId: r.playerId,
    rank: r.rank,
    raceScore: r.raceScore,
    topContributors: r.topContributors,
    games: r.games,
    series: r.series,
  }));
  const top = ranked.slice(0, AWARD_DISPLAY_LIMIT);
  const cutoffScore =
    top.length === AWARD_DISPLAY_LIMIT
      ? top[AWARD_DISPLAY_LIMIT - 1].raceScore
      : null;
  const tiedAtCutoff =
    cutoffScore == null
      ? 0
      : ranked
          .slice(AWARD_DISPLAY_LIMIT)
          .filter((r) => Math.abs(r.raceScore - cutoffScore) < 1e-12).length;

  return {
    kind: "active",
    award,
    status: "active",
    candidates: top,
    qualifiedCount: qualified.length,
    populationSize: qualified.length,
    tiedAtCutoff,
    missingData: null,
    includesDemos,
    raceMetrics,
    fullRanked,
  };
}

/** Compute every award race result for a snapshot (one pass). */
export function computeAwardRaces(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): {
  version: string;
  byId: Map<AwardId, AwardRaceResult>;
} {
  const metricsByPlayer = computePlayerAwardMetrics(snap, indexes);
  const byId = new Map<AwardId, AwardRaceResult>();

  for (const award of INFORMATIONAL_AWARDS) {
    byId.set(award.id, { kind: "informational", award });
  }

  const mvpAward = ACTIVE_AWARDS.find((a) => a.id === "regularSeasonMvp")!;
  const mvpResult = computeActiveRace(mvpAward, metricsByPlayer);
  byId.set(mvpAward.id, mvpResult);

  // JWRLCS All-Star Class: one league-wide ranking, up to 20 projected
  // All-Stars. First Team (1–5) and Second Team (6–10) are tiers derived from
  // that same ordering; positions 11–20 are All-Stars without a team
  // designation. There is no one-player-per-team restriction.
  const allStarClassAward = ACTIVE_AWARDS.find((a) => a.id === "allStarClass");
  if (allStarClassAward) {
    byId.set(
      allStarClassAward.id,
      computeAllStarClassRace(
        allStarClassAward,
        mvpAward,
        metricsByPlayer,
        mvpResult.populationSize,
        qualifiesForAward,
        snap,
        indexes,
      ),
    );
  }

  for (const award of ACTIVE_AWARDS) {
    if (award.id === "regularSeasonMvp") continue;
    if (award.id === "bestSecondMan") {
      byId.set(
        award.id,
        computeSecondManRace(
          award,
          mvpAward,
          metricsByPlayer,
          mvpResult.populationSize,
          qualifiesForAward,
          snap,
          indexes,
        ),
      );
      continue;
    }
    if (award.variant === "allStarClass") continue; // handled above
    if (award.variant === "substitute") {
      byId.set(award.id, computeSubstituteRace(award, snap, indexes));
      continue;
    }
    byId.set(award.id, computeActiveRace(award, metricsByPlayer));
  }

  return { version: AWARD_RACE_VERSION, byId };
}

/* ── display helpers ── */

/** Format a metric value for display. */
export function formatMetricValue(
  key: AwardMetricKey,
  value: number | null,
): string {
  if (value == null || !Number.isFinite(value)) return "—";
  switch (key) {
    case "shootingPct":
    case "shareTeamGoalsAssists":
    case "shareTeamAssists":
    case "shareTeamSaves":
    case "teamWinPct":
      return fmtPct(value);
    case "goalsPerGame":
    case "assistsPerGame":
    case "savesPerGame":
    case "shotsPerGame":
    case "scorePerGame":
    case "teamGoalsConcededPerGame":
    case "teamGoalsPerGame":
      return fmtNum(value, 2);
    default:
      return fmtNum(value, 2);
  }
}

/** The three highest-weight metrics for an award card's stat row. */
export function displayMetricsForAward(
  award: ActiveAwardDef,
): { key: AwardMetricKey; label: string; weight: number }[] {
  return [...award.metrics]
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 3)
    .map((m) => ({ key: m.key, label: m.label, weight: m.weight }));
}

/** Format a race score for display (one decimal). */
export function formatRaceScore(score: number): string {
  if (!Number.isFinite(score)) return "—";
  return fmtNum(score, 1);
}

/** All award definitions in display order (active, then informational). */
export function allAwardDefs(): AwardDef[] {
  return [...ACTIVE_AWARDS, ...INFORMATIONAL_AWARDS];
}

export type { AwardId, AwardMetricKey, ActiveAwardDef, InformationalAwardDef };
export { AWARD_RACE_VERSION, ALL_STAR_SLOTS, AWARD_DISPLAY_LIMIT };
