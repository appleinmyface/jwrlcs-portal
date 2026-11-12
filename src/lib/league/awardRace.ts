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
  type ActiveAwardDef,
  type InformationalAwardDef,
  type AwardDef,
} from "./awardRaceConfig";
import { computeSecondManRace } from "./secondManRace";
import { computeAllStarClassRace } from "./allStarRace";
import type { AllStarRaceResult } from "./allStarRace";
import { computeSubstituteRace } from "./substituteRace";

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


export interface PlayerAwardMetrics {
  playerId: string;
  /** Eligible completed regular-season appearances. */
  appearances: number;
  seriesCount: number;
  goalsPerGame: number;
  assistsPerGame: number;
  savesPerGame: number;
  shotsPerGame: number;
  scorePerGame: number;
  totalShots: number;
  totalGoals: number;
  /** null when no recorded shots (unavailable, never 0). */
  shootingPct: number | null;
  /** null when no complete-team appearance with a nonzero denominator. */
  shareTeamGoalsAssists: number | null;
  shareTeamAssists: number | null;
  shareTeamSaves: number | null;
  teamWinPct: number;
  /** Lower is better. */
  teamGoalsConcededPerGame: number;
  teamGoalsPerGame: number;
  /** Appearances where the team had a complete (3-row) stat set. */
  completeShareAppearances: number;
  /**
   * 100 × (player assists) / (authoritative team final score), aggregated
   * over appearance games with a valid team-score denominator. null when no
   * appearance had a positive team-score denominator (unavailable, never 0).
   * The denominator follows the team represented in each appearance (a
   * transferred player's denominator follows the team in that game).
   */
  teamGoalsAssistedPct: number | null;
  /** Appearance games with a valid team-score denominator for the ratio above. */
  teamGoalsAssistedGames: number;
  /**
   * 100 × (player saves) / (opposing team shots), aggregated over appearance
   * games with a valid opponent-shot denominator. A team-opportunity measure
   * — not an individual goalkeeper save %. null when no appearance had a
   * positive opponent-shot denominator (unavailable, never 0).
   */
  savesPer100OpponentShots: number | null;
  /** Appearance games with a valid opponent-shot denominator for the ratio above. */
  savesPer100OpponentShotsGames: number;
  /**
   * Demolitions inflicted per appearance game with verified demolition data.
   * null when no appearance carried verified demolition data (unavailable).
   * Demolition availability never excludes an otherwise qualified candidate.
   */
  demolitionsInflictedPerGame: number | null;
  /** Appearance games with verified demolition data. */
  demolitionsInflictedGames: number;
}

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

/** Compute per-player raw award metrics over eligible regular-season games. */
export function computePlayerAwardMetrics(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): Map<string, PlayerAwardMetrics> {
  const eligibleGames = collectEligibleGames(snap, indexes);
  const statsByGame = indexes.statisticsByGameId;

  // Accumulators held separately to keep PlayerAwardMetrics flat. The map
  // stores Acc objects during accumulation; a clean PlayerAwardMetrics map is
  // returned at the end.
  interface Acc {
    m: PlayerAwardMetrics;
    seriesSet: Set<string>;
    playerGA: number;
    teamGA: number;
    playerA: number;
    teamA: number;
    playerSv: number;
    teamSv: number;
    assistedGoalsNumerator: number;
    assistedGoalsDenominator: number;
    savesOppShotsNumerator: number;
    savesOppShotsDenominator: number;
    demolitionsInflicted: number | null;
    demolitionsInflictedGames: number;
  }
  const byPlayer = new Map<string, Acc>();

  const ensure = (playerId: string): Acc => {
    let acc = byPlayer.get(playerId);
    if (!acc) {
      acc = {
        m: {
          playerId,
          appearances: 0,
          seriesCount: 0,
          goalsPerGame: 0,
          assistsPerGame: 0,
          savesPerGame: 0,
          shotsPerGame: 0,
          scorePerGame: 0,
          totalShots: 0,
          totalGoals: 0,
          shootingPct: null,
          shareTeamGoalsAssists: null,
          shareTeamAssists: null,
          shareTeamSaves: null,
          teamWinPct: 0,
          teamGoalsConcededPerGame: 0,
          teamGoalsPerGame: 0,
          completeShareAppearances: 0,
          teamGoalsAssistedPct: null,
          teamGoalsAssistedGames: 0,
          savesPer100OpponentShots: null,
          savesPer100OpponentShotsGames: 0,
          demolitionsInflictedPerGame: null,
          demolitionsInflictedGames: 0,
        },
        seriesSet: new Set<string>(),
        playerGA: 0,
        teamGA: 0,
        playerA: 0,
        teamA: 0,
        playerSv: 0,
        teamSv: 0,
        assistedGoalsNumerator: 0,
        assistedGoalsDenominator: 0,
        savesOppShotsNumerator: 0,
        savesOppShotsDenominator: 0,
        demolitionsInflicted: null,
        demolitionsInflictedGames: 0,
      };
      byPlayer.set(playerId, acc);
    }
    return acc;
  };

  for (const [, game] of eligibleGames) {
    const rows = statsByGame.get(game.id) ?? [];
    const teamRowCount = new Map<string, number>();
    for (const s of rows) {
      if (s.season_team_id == null) continue;
      teamRowCount.set(
        s.season_team_id,
        (teamRowCount.get(s.season_team_id) ?? 0) + 1,
      );
    }

    // Per-team summed shots (opponent-shot denominator). Dedupe by player so
    // duplicate stat rows never inflate the denominator; spectators (no row)
    // are excluded by construction.
    const teamShots = new Map<string, number>();
    {
      const seenShots = new Set<string>();
      for (const r of rows) {
        if (r.season_team_id == null) continue;
        if (seenShots.has(r.player_id)) continue;
        seenShots.add(r.player_id);
        teamShots.set(
          r.season_team_id,
          (teamShots.get(r.season_team_id) ?? 0) + r.shots,
        );
      }
    }

    const seenPlayer = new Set<string>();
    for (const s of rows) {
      if (seenPlayer.has(s.player_id)) continue;
      seenPlayer.add(s.player_id);
      const teamId = s.season_team_id;
      if (teamId == null) continue;
      const isBlue = teamId === game.blue_season_team_id;
      const isOrange = teamId === game.orange_season_team_id;
      if (!isBlue && !isOrange) continue;

      const acc = ensure(s.player_id);
      acc.m.appearances++;
      acc.seriesSet.add(game.match_id);

      const teamScore = isBlue
        ? (game.blue_score ?? 0)
        : (game.orange_score ?? 0);
      const oppScore = isBlue
        ? (game.orange_score ?? 0)
        : (game.blue_score ?? 0);
      acc.m.teamGoalsConcededPerGame += oppScore;
      acc.m.teamGoalsPerGame += teamScore;
      if (game.winner_season_team_id === teamId) acc.m.teamWinPct += 1;

      acc.m.goalsPerGame += s.goals;
      acc.m.assistsPerGame += s.assists;
      acc.m.savesPerGame += s.saves;
      acc.m.shotsPerGame += s.shots;
      acc.m.scorePerGame += s.score;
      acc.m.totalShots += s.shots;
      acc.m.totalGoals += s.goals;

      if (isCompleteTeamAppearance(rows, teamId)) {
        acc.m.completeShareAppearances++;
        let tGA = 0;
        let tA = 0;
        let tSv = 0;
        for (const r of rows) {
          if (r.season_team_id !== teamId) continue;
          tGA += r.goals + r.assists;
          tA += r.assists;
          tSv += r.saves;
        }
        acc.playerGA += s.goals + s.assists;
        acc.teamGA += tGA;
        acc.playerA += s.assists;
        acc.teamA += tA;
        acc.playerSv += s.saves;
        acc.teamSv += tSv;
      }
    }
  }

  const out = new Map<string, PlayerAwardMetrics>();
  for (const acc of byPlayer.values()) {
    const m = acc.m;
    const ap = m.appearances;
    m.seriesCount = acc.seriesSet.size;
    if (ap > 0) {
      m.goalsPerGame = m.goalsPerGame / ap;
      m.assistsPerGame = m.assistsPerGame / ap;
      m.savesPerGame = m.savesPerGame / ap;
      m.shotsPerGame = m.shotsPerGame / ap;
      m.scorePerGame = m.scorePerGame / ap;
      m.teamGoalsConcededPerGame = m.teamGoalsConcededPerGame / ap;
      m.teamGoalsPerGame = m.teamGoalsPerGame / ap;
      m.teamWinPct = (m.teamWinPct / ap) * 100;
    }
    m.shootingPct =
      m.totalShots > 0 ? (m.totalGoals / m.totalShots) * 100 : null;
    m.shareTeamGoalsAssists =
      acc.teamGA > 0 ? (acc.playerGA / acc.teamGA) * 100 : null;
    m.shareTeamAssists = acc.teamA > 0 ? (acc.playerA / acc.teamA) * 100 : null;
    m.shareTeamSaves =
      acc.teamSv > 0 ? (acc.playerSv / acc.teamSv) * 100 : null;
    out.set(m.playerId, m);
  }

  return out;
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
    };
  }

  const popValues = new Map<AwardMetricKey, number[]>();
  for (const metric of award.metrics) {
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
    for (const metric of award.metrics) {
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
