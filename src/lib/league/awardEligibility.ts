/**
 * Shared QA candidate dataset and statistical eligibility evaluator for the
 * revised JWRLCS awards (consolidated awards revision plan).
 *
 * QA-only: NOT connected to any live award scorer, player rating, Stats
 * leaderboard, winner selection, or finalization. This is a bounded,
 * reusable primitive. Existing live scorers (e.g. `computePlayerAwardMetrics`)
 * and the existing award configs are unchanged; this module deliberately does
 * not modify them or their consumers. It does NOT reuse the old award
 * configurations as if they already represented the revised formulas.
 *
 * ── 1. Canonical participation records ────────────────────────────────────
 *
 * For each player, collect official, published, completed regular-season
 * appearances using stable player, game, match, and historical season-team
 * identifiers.
 *
 *  - Count distinct games and distinct series (matches).
 *  - Preserve authoritative corrections and deduplication (collapse duplicate
 *    (game, player) rows by keeping the first occurrence).
 *  - Exclude playoffs, exhibitions, spectators, unpublished results, and
 *    invalidated records. Publication is verified EXPLICITLY — completion alone
 *    does NOT establish publication.
 *  - Use historical appearance-team attribution (the `season_team_id` on the
 *    stat row for that game), not current roster membership.
 *  - Track recorded participation separately from usable metric observations.
 *    Missing teammate statistics must NOT erase an otherwise established player
 *    appearance.
 *  - Expose canonical appearances and series groupings for later metric
 *    assembly; this module does NOT duplicate the existing metric calculations.
 *
 * ── 2. Standard participation requirements ─────────────────────────────────
 *
 * For MVP, Offensive Engine, Iron Wall, Playmaker, Second Man, and All-Star:
 *  - At least 12 games.
 *  - At least four of five scheduled regular-season series.
 *  - At least 60% of applicable team games.
 *  - Complete, valid inputs for every metric required by that award.
 *
 * The expected season length and minimum-series requirement are configurable.
 * The intended default minimum-series threshold is the ceiling of 80% of the
 * scheduled series — it is NOT derived from how many series happen to be
 * published so far.
 *
 * There is NO minimum-shot requirement for the revised awards.
 *
 * These standard gates are NOT applied to Sub of the Season; its separate
 * participation rules remain for the substitute implementation pass.
 *
 * ── 3. Participation denominators ──────────────────────────────────────────
 *
 * For an unambiguous single-team season, the denominator is the team's
 * completed applicable regular-season games, INCLUDING games the player
 * missed. The player's own appearances are NOT used as the denominator.
 *
 * For transfers, late joins, or uncertain membership history, authoritative
 * applicable-team periods are used ONLY when the data and policy establish
 * them. Otherwise an explicit unresolved denominator/history reason is
 * returned. No transfer policy is invented and eligibility is never inferred
 * from the current roster.
 *
 * ── 4. Eligibility states and restrictions ─────────────────────────────────
 *
 * An explicit provisional/final assessment mode is used; season finality is
 * NOT inferred from today's date.
 *
 *  - "eligible"            — statistically eligible.
 *  - "notYetMet"           — not yet meeting participation requirements during
 *                            the season (provisional assessment only).
 *  - "failed"              — failing participation requirements in a final
 *                            assessment.
 *  - "unavailable"         — required data cannot be established.
 *
 * Required-metric availability is accepted explicitly per award. A successful
 * helper call does NOT necessarily mean its metric is available:
 *  - `teamImpactShare: null` remains unavailable even when the result has
 *    `kind: "ok"`.
 *  - Missing shooting inputs remain unavailable.
 *  - No individual demolition sample is acceptable when the revised adjustment
 *    supplies a verified league baseline.
 *  - No reliable league demolition baseline remains unavailable.
 *
 * Missing weights are never redistributed.
 *
 * Playoff qualification, MVP exclusivity, and Second Man designation are later
 * WINNER restrictions. They must NOT remove candidates from the statistical
 * normalization population. The three-qualified-candidate requirement
 * controls whether a competitive race can be scored; it must NOT change an
 * individual player's participation eligibility.
 */

import type {
  PublicSnapshot,
  SnapshotIndexes,
  PubGame,
  PubMatch,
  PubStat,
} from "@/lib/supabase/publicSnapshotTypes";
import { isCompletedGame } from "./publicStatsHelpers";
import { isRegularSeasonMatch } from "./awardRaceHelpers";
import { isUnplayedCoinFlip } from "./matchRulings";

/* ── publication filter ─────────────────────────────────────────────────── */

/** A published game has publication_state "published" (case-insensitive). */
function isPublishedGame(g: PubGame): boolean {
  return (g.publication_state ?? "").toLowerCase() === "published";
}

/** A published match has publication_state "published" (case-insensitive). */
function isPublishedMatch(m: PubMatch): boolean {
  return (m.publication_state ?? "").toLowerCase() === "published";
}

/* ── canonical participation records ─────────────────────────────────────── */

/** A single canonical appearance for one player in one eligible game. */
export interface CanonicalAppearance {
  /** Stable game UUID. */
  gameId: string;
  /** Stable match (series) UUID the game belongs to. */
  matchId: string;
  /** Historical season-team the player represented in this game. */
  seasonTeamId: string;
  /** The player's deduplicated stat row for this game. */
  row: PubStat;
}

/** Canonical participation record for one player. */
export interface PlayerParticipation {
  playerId: string;
  /** Distinct eligible games the player participated in. */
  gameIds: string[];
  /** Distinct eligible series (matches) the player participated in. */
  matchIds: string[];
  /** Distinct game count. */
  gameCount: number;
  /** Distinct series count. */
  seriesCount: number;
  /** Per-game canonical appearances (for later metric assembly). */
  appearances: CanonicalAppearance[];
  /** Season-team identities the player represented across appearances. */
  seasonTeamIds: string[];
}

/**
 * Collect canonical participation records for every player across official,
 * published, completed regular-season games.
 *
 * Duplicate (game, player) rows are collapsed (first occurrence kept).
 * Spectators (no stat row) are excluded by construction. Missing teammate
 * statistics never erase an established player appearance — participation is
 * tracked from the player's own row only.
 */
export function collectParticipation(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): Map<string, PlayerParticipation> {
  const statsByGame = indexes.statisticsByGameId;
  const matchesById = indexes.matchesById;

  const byPlayer = new Map<string, PlayerParticipation>();

  const ensure = (playerId: string): PlayerParticipation => {
    let p = byPlayer.get(playerId);
    if (!p) {
      p = {
        playerId,
        gameIds: [],
        matchIds: [],
        gameCount: 0,
        seriesCount: 0,
        appearances: [],
        seasonTeamIds: [],
      };
      byPlayer.set(playerId, p);
    }
    return p;
  };

  for (const g of snap.games) {
    // Completed regular-season game.
    if (!isCompletedGame(g)) continue;
    const m = matchesById.get(g.match_id);
    if (!m || !isRegularSeasonMatch(m)) continue;
    // Explicit publication filter — completion alone is insufficient.
    if (!isPublishedGame(g)) continue;
    if (!isPublishedMatch(m)) continue;

    const rows = statsByGame.get(g.id) ?? [];
    // Collapse duplicate (game, player) rows (first occurrence kept).
    const seen = new Set<string>();
    for (const r of rows) {
      if (r.season_team_id == null) continue;
      if (seen.has(r.player_id)) continue;
      seen.add(r.player_id);

      const p = ensure(r.player_id);
      p.gameIds.push(g.id);
      p.matchIds.push(g.match_id);
      p.appearances.push({
        gameId: g.id,
        matchId: g.match_id,
        seasonTeamId: r.season_team_id,
        row: r,
      });
      if (!p.seasonTeamIds.includes(r.season_team_id)) {
        p.seasonTeamIds.push(r.season_team_id);
      }
    }
  }

  for (const p of byPlayer.values()) {
    p.gameCount = new Set(p.gameIds).size;
    p.seriesCount = new Set(p.matchIds).size;
  }

  return byPlayer;
}

/* ── participation denominators ─────────────────────────────────────────── */

/** A team's completed applicable regular-season game count. */
export interface TeamGameDenominator {
  seasonTeamId: string;
  /** Distinct completed, published, regular-season games for this team. */
  teamGameCount: number;
}

/**
 * Count each team's completed applicable regular-season games (the
 * participation denominator). Each game is counted once per team that
 * participated. Includes games a player may have missed.
 */
export function collectTeamGameDenominators(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): Map<string, TeamGameDenominator> {
  const matchesById = indexes.matchesById;
  const out = new Map<string, TeamGameDenominator>();

  const ensure = (teamId: string): TeamGameDenominator => {
    let d = out.get(teamId);
    if (!d) {
      d = { seasonTeamId: teamId, teamGameCount: 0 };
      out.set(teamId, d);
    }
    return d;
  };

  const perMatch = new Map<string, number>();
  const seenGame = new Set<string>();
  for (const g of snap.games) {
    if (!isCompletedGame(g)) continue;
    const m = matchesById.get(g.match_id);
    if (!m || !isRegularSeasonMatch(m)) continue;
    if (!isPublishedGame(g)) continue;
    if (!isPublishedMatch(m)) continue;
    // Each game counted once per team.
    if (seenGame.has(g.id)) continue;
    seenGame.add(g.id);
    perMatch.set(g.match_id, (perMatch.get(g.match_id) ?? 0) + 1);
    if (g.blue_season_team_id) ensure(g.blue_season_team_id).teamGameCount++;
    if (g.orange_season_team_id)
      ensure(g.orange_season_team_id).teamGameCount++;
  }

  // Certified series scores establish played games even before individual
  // scoreboards arrive. They never establish who played those missing games.
  for (const m of snap.matches) {
    const home = m.home_series_wins,
      away = m.away_series_wins;
    if (
      m.season_id !== snap.selectedSeasonId ||
      isUnplayedCoinFlip(m, indexes) ||
      !isRegularSeasonMatch(m) ||
      !isPublishedMatch(m) ||
      m.status !== "completed" ||
      home == null ||
      away == null ||
      !Number.isInteger(home) ||
      !Number.isInteger(away) ||
      home === away ||
      Math.min(home, away) < 0
    )
      continue;
    const missing = Math.max(0, home + away - (perMatch.get(m.id) ?? 0));
    if (m.home_season_team_id)
      ensure(m.home_season_team_id).teamGameCount += missing;
    if (m.away_season_team_id)
      ensure(m.away_season_team_id).teamGameCount += missing;
  }
  return out;
}

/** Result of resolving a player's participation denominator. */
export interface ParticipationDenominator {
  /** Player's distinct eligible appearances (numerator). */
  playerGameCount: number;
  /** Applicable team games (denominator). */
  teamGameCount: number;
  /** playerGameCount / teamGameCount (full precision). */
  fraction: number;
  /** Applicable team identities used for the denominator. */
  seasonTeamIds: string[];
  /** Whether the denominator could be established unambiguously. */
  resolved: boolean;
  /** When unresolved, the reason (transfer/late-join/uncertain history). */
  unresolvedReason?: string;
}

/**
 * Resolve a player's participation denominator.
 *
 * For an unambiguous single-team season, the denominator is the team's
 * completed applicable regular-season games (including games the player
 * missed). For transfers, late joins, or uncertain membership history, an
 * explicit unresolved reason is returned unless the data and policy
 * establish authoritative applicable-team periods.
 *
 * `allowAmbiguousTeams` controls whether a player who represented multiple
 * teams is treated as resolved (summing those teams' games) or unresolved.
 * The default (false) returns unresolved for multi-team histories because no
 * transfer policy has been finalized.
 */
export function resolveParticipationDenominator(
  participation: PlayerParticipation,
  teamDenominators: Map<string, TeamGameDenominator>,
  allowAmbiguousTeams = false,
): ParticipationDenominator {
  const teamIds = participation.seasonTeamIds;

  if (teamIds.length === 0) {
    return {
      playerGameCount: participation.gameCount,
      teamGameCount: 0,
      fraction: 0,
      seasonTeamIds: [],
      resolved: false,
      unresolvedReason: "no established appearance-team history",
    };
  }

  if (teamIds.length > 1 && !allowAmbiguousTeams) {
    return {
      playerGameCount: participation.gameCount,
      teamGameCount: 0,
      fraction: 0,
      seasonTeamIds: teamIds,
      resolved: false,
      unresolvedReason:
        "ambiguous multi-team history; transfer/late-join policy not finalized",
    };
  }

  let teamGameCount = 0;
  for (const t of teamIds) {
    const d = teamDenominators.get(t);
    if (d) teamGameCount += d.teamGameCount;
  }

  const fraction =
    teamGameCount > 0 ? participation.gameCount / teamGameCount : 0;

  return {
    playerGameCount: participation.gameCount,
    teamGameCount,
    fraction,
    seasonTeamIds: teamIds,
    resolved: true,
  };
}

/* ── standard participation requirements ────────────────────────────────── */

/** Configurable standard participation requirements. */
export interface StandardRequirementsConfig {
  /** Minimum distinct games (default 12). */
  minGames: number;
  /** Number of scheduled regular-season series in the season. */
  scheduledSeries: number;
  /**
   * Minimum distinct series. When omitted, defaults to the ceiling of 80% of
   * `scheduledSeries`. This threshold is NOT derived from how many series are
   * published so far.
   */
  minSeries?: number;
  /** Minimum fraction of applicable team games (default 0.60). */
  minTeamGameFraction: number;
}

/** Default minimum games for the revised standard awards. */
export const DEFAULT_MIN_GAMES = 12;

/** Default minimum team-game fraction (60%). */
export const DEFAULT_MIN_TEAM_GAME_FRACTION = 0.6;

/** The intended series baseline fraction (80%). */
export const SERIES_BASELINE_FRACTION = 0.8;

/**
 * Resolve the minimum-series requirement. Defaults to the ceiling of 80% of
 * the scheduled series. Not derived from published-so-far counts.
 */
export function resolveMinSeries(config: StandardRequirementsConfig): number {
  if (config.minSeries !== undefined) return config.minSeries;
  return Math.ceil(SERIES_BASELINE_FRACTION * config.scheduledSeries);
}

/** Award categories subject to the standard participation requirements. */
export type StandardAwardCategory =
  | "mvp"
  | "offensiveEngine"
  | "ironWall"
  | "playmaker"
  | "secondMan"
  | "allStar";

/* ── required-metric availability ────────────────────────────────────────── */

/**
 * Required-metric availability for one award. Each entry is accepted
 * explicitly; a successful helper call does NOT imply availability.
 *
 *  - `teamImpactShare` is unavailable when null even if the helper returned
 *    `kind: "ok"`.
 *  - Missing shooting inputs remain unavailable.
 *  - No individual demolition sample is acceptable when the revised adjustment
 *    supplies a verified league baseline (`demolitionBaselineAvailable` true).
 *  - No reliable league demolition baseline remains unavailable.
 */
export interface RequiredMetricAvailability {
  /** Team Impact Share fraction, or null when unavailable. */
  teamImpactShare: number | null;
  /**
   * Share of Team Goals fraction (player goals / official team goals during
   * appearances), or null when unavailable (zero aggregate denominator or
   * missing official scores). Distinct from Team Impact Share.
   */
  teamGoalShare: number | null;
  /** Whether the adjusted shooting rate is available for this player. */
  adjustedShootingAvailable: boolean;
  /** Whether a verified league demolition baseline exists. */
  demolitionBaselineAvailable: boolean;
  /** Whether the player has an individual verified demolition sample. */
  hasIndividualDemolitionSample: boolean;
}

/** The set of metric keys an award requires, for availability checks. */
export interface AwardRequiredMetrics {
  /** True when the award requires Team Impact Share. */
  teamImpactShare: boolean;
  /** True when the award requires Share of Team Goals (Offensive Engine). */
  teamGoalShare: boolean;
  /** True when the award requires adjusted shooting. */
  adjustedShooting: boolean;
  /** True when the award requires demolition data. */
  demolitions: boolean;
}

/** Default required-metric sets for the standard award categories. */
export const STANDARD_AWARD_REQUIRED_METRICS: Record<
  StandardAwardCategory,
  AwardRequiredMetrics
> = {
  mvp: {
    teamImpactShare: true,
    teamGoalShare: false,
    adjustedShooting: true,
    demolitions: false,
  },
  offensiveEngine: {
    teamImpactShare: false,
    teamGoalShare: true,
    adjustedShooting: true,
    demolitions: false,
  },
  ironWall: {
    teamImpactShare: false,
    teamGoalShare: false,
    adjustedShooting: false,
    demolitions: true,
  },
  playmaker: {
    teamImpactShare: false,
    teamGoalShare: false,
    adjustedShooting: false,
    demolitions: true,
  },
  secondMan: {
    teamImpactShare: true,
    teamGoalShare: false,
    adjustedShooting: true,
    demolitions: false,
  },
  allStar: {
    teamImpactShare: true,
    teamGoalShare: false,
    adjustedShooting: true,
    demolitions: false,
  },
};

/**
 * Evaluate whether every metric required by an award is available for a
 * player. Missing weights are never redistributed; an unavailable required
 * metric makes the player ineligible on metric grounds.
 */
export function evaluateMetricAvailability(
  required: AwardRequiredMetrics,
  avail: RequiredMetricAvailability,
): { available: boolean; missing: string[] } {
  const missing: string[] = [];
  if (required.teamImpactShare && avail.teamImpactShare === null) {
    missing.push("teamImpactShare");
  }
  if (required.teamGoalShare && avail.teamGoalShare === null) {
    missing.push("teamGoalShare");
  }
  if (required.adjustedShooting && !avail.adjustedShootingAvailable) {
    missing.push("adjustedShooting");
  }
  if (required.demolitions) {
    // No individual demolition sample is acceptable when the revised
    // adjustment supplies a verified league baseline. No reliable league
    // baseline remains unavailable.
    if (!avail.demolitionBaselineAvailable) {
      missing.push("demolitionBaseline");
    }
  }
  return { available: missing.length === 0, missing };
}

/* ── eligibility states ─────────────────────────────────────────────────── */

/** Assessment mode: provisional (season ongoing) or final. */
export type AssessmentMode = "provisional" | "final";

/** Eligibility state for one player under one award. */
export type EligibilityState =
  | "eligible"
  | "notYetMet"
  | "failed"
  | "unavailable";

/** Full eligibility assessment for one player under one award. */
export interface AwardEligibility {
  playerId: string;
  category: StandardAwardCategory;
  state: EligibilityState;
  /** Distinct games participated in. */
  gameCount: number;
  /** Distinct series participated in. */
  seriesCount: number;
  /** Minimum games required. */
  minGames: number;
  /** Minimum series required. */
  minSeries: number;
  /** Participation fraction (player games / applicable team games). */
  participationFraction: number;
  /** Minimum participation fraction required. */
  minTeamGameFraction: number;
  /** Whether the participation denominator was resolved. */
  denominatorResolved: boolean;
  /** Unresolved denominator reason, if any. */
  unresolvedReason?: string;
  /** Required metrics that are unavailable. */
  missingMetrics: string[];
  /** Per-requirement pass/fail detail. */
  checks: {
    games: boolean;
    series: boolean;
    participation: boolean;
    metrics: boolean;
  };
  /** Human-readable explanation. */
  reason: string;
}

/**
 * Assess one player's eligibility for one standard award.
 *
 * @param participation   The player's canonical participation record.
 * @param denominator     The player's resolved participation denominator.
 * @param requiredMetrics The award's required-metric set.
 * @param metricAvail     The player's required-metric availability.
 * @param config          Standard participation requirements config.
 * @param mode            Provisional or final assessment.
 */
export function assessAwardEligibility(
  playerId: string,
  category: StandardAwardCategory,
  participation: PlayerParticipation,
  denominator: ParticipationDenominator,
  requiredMetrics: AwardRequiredMetrics,
  metricAvail: RequiredMetricAvailability,
  config: StandardRequirementsConfig,
  mode: AssessmentMode,
): AwardEligibility {
  const minSeries = resolveMinSeries(config);

  // Unresolved denominator or unavailable required data → unavailable.
  if (!denominator.resolved) {
    return {
      playerId,
      category,
      state: "unavailable",
      gameCount: participation.gameCount,
      seriesCount: participation.seriesCount,
      minGames: config.minGames,
      minSeries,
      participationFraction: 0,
      minTeamGameFraction: config.minTeamGameFraction,
      denominatorResolved: false,
      unresolvedReason: denominator.unresolvedReason,
      missingMetrics: [],
      checks: {
        games: false,
        series: false,
        participation: false,
        metrics: false,
      },
      reason: `unavailable: ${denominator.unresolvedReason ?? "denominator unresolved"}`,
    };
  }

  const metricCheck = evaluateMetricAvailability(requiredMetrics, metricAvail);
  if (!metricCheck.available) {
    return {
      playerId,
      category,
      state: "unavailable",
      gameCount: participation.gameCount,
      seriesCount: participation.seriesCount,
      minGames: config.minGames,
      minSeries,
      participationFraction: denominator.fraction,
      minTeamGameFraction: config.minTeamGameFraction,
      denominatorResolved: true,
      missingMetrics: metricCheck.missing,
      checks: {
        games: participation.gameCount >= config.minGames,
        series: participation.seriesCount >= minSeries,
        participation: denominator.fraction >= config.minTeamGameFraction,
        metrics: false,
      },
      reason: `unavailable: missing required metric(s) ${metricCheck.missing.join(", ")}`,
    };
  }

  const gamesOk = participation.gameCount >= config.minGames;
  const seriesOk = participation.seriesCount >= minSeries;
  const participationOk = denominator.fraction >= config.minTeamGameFraction;

  const checks = {
    games: gamesOk,
    series: seriesOk,
    participation: participationOk,
    metrics: true,
  };

  const allMet = gamesOk && seriesOk && participationOk;

  if (allMet) {
    return {
      playerId,
      category,
      state: "eligible",
      gameCount: participation.gameCount,
      seriesCount: participation.seriesCount,
      minGames: config.minGames,
      minSeries,
      participationFraction: denominator.fraction,
      minTeamGameFraction: config.minTeamGameFraction,
      denominatorResolved: true,
      missingMetrics: [],
      checks,
      reason:
        "eligible: meets games, series, participation, and metric requirements",
    };
  }

  // Not all met. In provisional mode this is "not yet met"; in final mode
  // it is a definitive "failed".
  const failedParts: string[] = [];
  if (!gamesOk)
    failedParts.push(`games ${participation.gameCount}/${config.minGames}`);
  if (!seriesOk)
    failedParts.push(`series ${participation.seriesCount}/${minSeries}`);
  if (!participationOk)
    failedParts.push(
      `participation ${(denominator.fraction * 100).toFixed(1)}%/${(config.minTeamGameFraction * 100).toFixed(0)}%`,
    );

  const state: EligibilityState =
    mode === "provisional" ? "notYetMet" : "failed";
  return {
    playerId,
    category,
    state,
    gameCount: participation.gameCount,
    seriesCount: participation.seriesCount,
    minGames: config.minGames,
    minSeries,
    participationFraction: denominator.fraction,
    minTeamGameFraction: config.minTeamGameFraction,
    denominatorResolved: true,
    missingMetrics: [],
    checks,
    reason: `${state}: ${failedParts.join(", ")}`,
  };
}

/* ── race population sufficiency ─────────────────────────────────────────── */

/**
 * Whether a competitive race can be scored. The three-qualified-candidate
 * requirement controls whether a race can be scored; it must NOT change an
 * individual player's participation eligibility.
 */
export const MIN_QUALIFIED_CANDIDATES = 3;

/**
 * Determine whether a race population is sufficient to score competitively.
 * This is a race-level check, separate from individual eligibility.
 */
export function isRacePopulationSufficient(eligibleCount: number): boolean {
  return eligibleCount >= MIN_QUALIFIED_CANDIDATES;
}
