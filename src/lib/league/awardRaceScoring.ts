/**
 * Award Race scoring model — improved MVP / All-Star / Second-Man / Substitute.
 *
 * This module implements the NEW performance model requested for the Awards
 * Race redesign:
 *
 *  - MVP represents INDIVIDUAL performance and contribution to the team.
 *    Team wins, standings, teammate MMR, and the player's own MMR never add
 *    points to this score (they are excluded from the weighted model).
 *  - Components use league-relative, tie-aware percentiles so identical
 *    populations are neutral, not artificially exceptional.
 *  - Per-game rates are shrunk toward a league baseline (8 player-games prior)
 *    so one strong game does not outrank sustained performance. Shooting
 *    efficiency is shrunk toward the league pooled shooting % using a 20-shot
 *    prior. Ratio components (goal participation, share of teammate goals
 *    assisted) use an opportunity-based prior.
 *  - All metric populations are the full eligible regular-season population —
 *    search, team filter, and week filter must not change these scores.
 *
 * Pure functions over the normalized snapshot. No network requests. Full
 * precision is kept until display; rounding happens in the UI only.
 */
import type {
  PublicSnapshot,
  SnapshotIndexes,
  PubGame,
} from "@/lib/supabase/publicSnapshotTypes";
import { isCompletedGame } from "./publicStatsHelpers";
import { shootingPercentage } from "./publicStatsHelpers";
import { tieAwarePercentile } from "./awardRace";

/* ── configuration (transparent, tunable) ─────────────────────────────── */

/**
 * MVP component weights (the requested starting model). They sum to 100.
 * Goal participation uses (player goals + player assists) / team goals in
 * games the player appeared in. Share of teammate goals assisted uses
 * player assists / (team goals − player goals) over those same appearances.
 */
export const MVP_WEIGHTS = {
  goalsPerGame: 22,
  assistsPerGame: 16,
  savesPerGame: 15,
  scorePerGame: 12,
  shootingPct: 10,
  goalParticipation: 15,
  shareTeammateAssists: 10,
} as const;

/** Shrinkage priors (player-games / opportunities). Tunable, kept here. */
export const MVP_PRIORS = {
  /** Per-game rate prior: shrink toward the league pooled rate using N games. */
  gamesPrior: 8,
  /** Shooting-efficiency prior: shrink toward the league shooting % using N shots. */
  shotsPrior: 20,
  /** Opportunity prior for share-of-teammate-assists (teammate goals denominator). */
  teammateGoalsOpportunityPrior: 4,
} as const;

export const MVP_MIN_GAMES = 8;
export const MVP_MIN_SERIES = 3;

/* ── raw per-player accumulators over eligible regular-season games ──── */

export interface MvpAccumulator {
  playerId: string;
  /** Current active membership season_team_id (for group resolution). */
  seasonTeamId: string | null;
  appearances: number;
  seriesSet: Set<string>;
  goals: number;
  assists: number;
  saves: number;
  shots: number;
  score: number;
  /**
   * Sum, over games the player appeared in, of (player goals + player assists)
   * and the matching team goal denominator. Used for goal participation.
   */
  goalPartNumerator: number;
  goalPartDenominator: number;
  /**
   * Sum, over games the player appeared in, of player assists and the matching
   * (team goals − player goals) denominator. Used for share-of-teammate-assists.
   * A zero-opportunity game contributes 0 to the denominator but is NOT
   * treated as an observed zero ratio.
   */
  teammateAssistNumerator: number;
  teammateAssistDenominator: number;
  /** Games where the teammate-goal opportunity denominator was > 0. */
  teammateAssistOpportunityGames: number;
}

export function collectEligibleRegularGames(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): Map<string, PubGame> {
  const out = new Map<string, PubGame>();
  for (const g of snap.games) {
    if (!isCompletedGame(g)) continue;
    const m = indexes.matchesById.get(g.match_id);
    if (!m) continue;
    const phase = (m.phase ?? "").trim().toLowerCase();
    if (phase === "playoff" || phase === "playoffs") continue;
    if (phase === "exhibition" || phase === "exhibitions") continue;
    if (phase === "draft") continue;
    if (phase === "spectator" || phase === "spectators") continue;
    out.set(g.id, g);
  }
  return out;
}

/**
 * Build raw per-player accumulators over eligible regular-season games.
 *
 * Goal participation and share-of-teammate-assists are accumulated per
 * appearance: team goals in a game = summed player goals for that team in
 * that game (an authoritative-team-goal proxy available from player_game
 * stats). A player's OWN goals are excluded from the teammate-assist
 * denominator so a player who scores most of their team's goals is not judged
 * as having had the same assist opportunities as someone whose teammates
 * score frequently.
 */
export function buildMvpAccumulators(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): Map<string, MvpAccumulator> {
  const games = collectEligibleRegularGames(snap, indexes);
  const statsByGame = indexes.statisticsByGameId;

  // Current active membership → season team, for each player.
  const teamByPlayer = new Map<string, string | null>();
  for (const p of snap.players) {
    const mems = indexes.membershipsByPlayerId.get(p.id) ?? [];
    const active = mems
      .filter((m) => (m.membership_status ?? "").toLowerCase() === "active")
      .filter((m) => m.ended_at === null)
      .sort((a, b) => (b.joined_at ?? "").localeCompare(a.joined_at ?? ""));
    teamByPlayer.set(p.id, active[0]?.season_team_id ?? null);
  }

  const ensure = (playerId: string): MvpAccumulator => {
    let acc = byPlayer.get(playerId);
    if (!acc) {
      acc = {
        playerId,
        seasonTeamId: teamByPlayer.get(playerId) ?? null,
        appearances: 0,
        seriesSet: new Set<string>(),
        goals: 0,
        assists: 0,
        saves: 0,
        shots: 0,
        score: 0,
        goalPartNumerator: 0,
        goalPartDenominator: 0,
        teammateAssistNumerator: 0,
        teammateAssistDenominator: 0,
        teammateAssistOpportunityGames: 0,
      };
      byPlayer.set(playerId, acc);
    }
    return acc;
  };

  const byPlayer = new Map<string, MvpAccumulator>();

  for (const [, game] of games) {
    const rows = statsByGame.get(game.id) ?? [];
    // Per-team summed goals for this game (team-goal proxy).
    const teamGoals = new Map<string, number>();
    for (const r of rows) {
      if (r.season_team_id == null) continue;
      teamGoals.set(
        r.season_team_id,
        (teamGoals.get(r.season_team_id) ?? 0) + r.goals,
      );
    }

    const seen = new Set<string>();
    for (const r of rows) {
      if (seen.has(r.player_id)) continue;
      seen.add(r.player_id);
      const teamId = r.season_team_id;
      if (teamId == null) continue;
      const isBlue = teamId === game.blue_season_team_id;
      const isOrange = teamId === game.orange_season_team_id;
      if (!isBlue && !isOrange) continue;

      const acc = ensure(r.player_id);
      acc.appearances++;
      acc.seriesSet.add(game.match_id);
      acc.goals += r.goals;
      acc.assists += r.assists;
      acc.saves += r.saves;
      acc.shots += r.shots;
      acc.score += r.score;

      const tGoals = teamGoals.get(teamId) ?? 0;
      acc.goalPartNumerator += r.goals + r.assists;
      acc.goalPartDenominator += tGoals;

      const teammateGoals = Math.max(tGoals - r.goals, 0);
      if (teammateGoals > 0) {
        acc.teammateAssistNumerator += r.assists;
        acc.teammateAssistDenominator += teammateGoals;
        acc.teammateAssistOpportunityGames++;
      }
    }
  }

  return byPlayer;
}

/* ── shrinkage helpers ────────────────────────────────────────────────── */

/**
 * Shrink a per-game rate toward `leagueBaseline` using a `priorGames` prior.
 * Returns the adjusted rate. A player with 1 game is pulled strongly toward
 * the league baseline; a player with many games barely moves.
 */
export function shrinkRate(
  playerRate: number,
  games: number,
  leagueBaseline: number,
  priorGames = MVP_PRIORS.gamesPrior,
): number {
  if (games + priorGames <= 0) return leagueBaseline;
  return (
    (playerRate * games + leagueBaseline * priorGames) / (games + priorGames)
  );
}

/**
 * Shrink a shooting percentage (0–100) toward the league pooled shooting %.
 */
export function shrinkShooting(
  goals: number,
  shots: number,
  leagueBaselinePct: number,
  priorShots = MVP_PRIORS.shotsPrior,
): number {
  if (shots + priorShots <= 0) return leagueBaselinePct;
  const observed = shootingPercentage(goals, shots);
  return (
    (observed * shots + leagueBaselinePct * priorShots) / (shots + priorShots)
  );
}

/**
 * Shrink a ratio (0–100) toward a neutral 50% baseline using an
 * opportunity-based prior. A player assisting 1 of 1 teammate goals is not
 * awarded the same confidence as 20 of 20. `opportunities` is the observed
 * denominator; `opportunityPrior` is the model's prior. The prior is a MODEL
 * ESTIMATE, never displayed as an actual percentage.
 */
export function shrinkRatio(
  numerator: number,
  opportunities: number,
  opportunityPrior = MVP_PRIORS.teammateGoalsOpportunityPrior,
): number {
  if (opportunities + opportunityPrior <= 0) return 50;
  const observed = (numerator / opportunities) * 100;
  return (
    (observed * opportunities + 50 * opportunityPrior) /
    (opportunities + opportunityPrior)
  );
}

/* ── computed MVP metric set + score ──────────────────────────────────── */

export interface MvpMetrics {
  playerId: string;
  seasonTeamId: string | null;
  appearances: number;
  seriesCount: number;
  /** Adjusted (shrunk) values used in scoring — full precision. */
  goalsPerGame: number;
  assistsPerGame: number;
  savesPerGame: number;
  scorePerGame: number;
  shootingPct: number;
  goalParticipation: number;
  shareTeammateAssists: number;
  /** Raw (unshrunk) values preserved for separate UI display. */
  rawGoalsPerGame: number;
  rawAssistsPerGame: number;
  rawSavesPerGame: number;
  rawScorePerGame: number;
  rawShootingPct: number | null;
  rawGoalParticipation: number | null;
  rawShareTeammateAssists: number | null;
}

export interface MvpScored {
  playerId: string;
  seasonTeamId: string | null;
  raceScore: number;
  componentPcts: { label: string; weight: number; pct: number }[];
  metrics: MvpMetrics;
}

/** League pooled baselines for shrinkage. */
export interface LeagueBaselines {
  goalsPerGame: number;
  assistsPerGame: number;
  savesPerGame: number;
  scorePerGame: number;
  shootingPct: number;
}

/** Compute league pooled baselines from eligible accumulators. */
export function computeLeagueBaselines(
  accs: Map<string, MvpAccumulator>,
): LeagueBaselines {
  let games = 0;
  let goals = 0;
  let assists = 0;
  let saves = 0;
  let score = 0;
  let totalShots = 0;
  let totalGoals = 0;
  for (const a of accs.values()) {
    if (a.appearances <= 0) continue;
    games += a.appearances;
    goals += a.goals;
    assists += a.assists;
    saves += a.saves;
    score += a.score;
    totalShots += a.shots;
    totalGoals += a.goals;
  }
  return {
    goalsPerGame: games > 0 ? goals / games : 0,
    assistsPerGame: games > 0 ? assists / games : 0,
    savesPerGame: games > 0 ? saves / games : 0,
    scorePerGame: games > 0 ? score / games : 0,
    shootingPct: totalShots > 0 ? (totalGoals / totalShots) * 100 : 0,
  };
}

/**
 * Compute the per-player MVP metric set + race score for the full eligible
 * population. Eligibility (min games/series) is applied by the caller; this
 * function computes metrics for any accumulator with appearances > 0.
 *
 * The race score is the weighted sum of tie-aware percentile ranks of the
 * (shrunken) components across the eligible population.
 */
export function computeMvpScores(
  accs: Map<string, MvpAccumulator>,
  eligiblePlayerIds: Set<string>,
): MvpScored[] {
  const baseline = computeLeagueBaselines(accs);

  // First pass: compute the metric set for each eligible player.
  const metrics: MvpMetrics[] = [];
  for (const a of accs.values()) {
    if (!eligiblePlayerIds.has(a.playerId)) continue;
    if (a.appearances <= 0) continue;
    const ap = a.appearances;
    const gpg = a.goals / ap;
    const apg = a.assists / ap;
    const spg = a.saves / ap;
    const scpg = a.score / ap;
    const shooting =
      a.shots > 0
        ? shrinkShooting(a.goals, a.shots, baseline.shootingPct)
        : baseline.shootingPct;
    const goalPart =
      a.goalPartDenominator > 0
        ? (a.goalPartNumerator / a.goalPartDenominator) * 100
        : 50; // no team goals → neutral prior (model estimate)
    const shareAssist =
      a.teammateAssistOpportunityGames > 0
        ? shrinkRatio(a.teammateAssistNumerator, a.teammateAssistDenominator)
        : 50; // no teammate-goal opportunities → neutral prior

    metrics.push({
      playerId: a.playerId,
      seasonTeamId: a.seasonTeamId,
      appearances: ap,
      seriesCount: a.seriesSet.size,
      goalsPerGame: shrinkRate(gpg, ap, baseline.goalsPerGame),
      assistsPerGame: shrinkRate(apg, ap, baseline.assistsPerGame),
      savesPerGame: shrinkRate(spg, ap, baseline.savesPerGame),
      scorePerGame: shrinkRate(scpg, ap, baseline.scorePerGame),
      shootingPct: shooting,
      goalParticipation: goalPart,
      shareTeammateAssists: shareAssist,
      rawGoalsPerGame: gpg,
      rawAssistsPerGame: apg,
      rawSavesPerGame: spg,
      rawScorePerGame: scpg,
      rawShootingPct: a.shots > 0 ? shootingPercentage(a.goals, a.shots) : null,
      rawGoalParticipation:
        a.goalPartDenominator > 0
          ? (a.goalPartNumerator / a.goalPartDenominator) * 100
          : null,
      rawShareTeammateAssists:
        a.teammateAssistOpportunityGames > 0
          ? (a.teammateAssistNumerator / a.teammateAssistDenominator) * 100
          : null,
    });
  }

  if (metrics.length === 0) return [];

  // Build populations for each component.
  const pops: Record<keyof typeof MVP_WEIGHTS, number[]> = {
    goalsPerGame: metrics.map((m) => m.goalsPerGame),
    assistsPerGame: metrics.map((m) => m.assistsPerGame),
    savesPerGame: metrics.map((m) => m.savesPerGame),
    scorePerGame: metrics.map((m) => m.scorePerGame),
    shootingPct: metrics.map((m) => m.shootingPct),
    goalParticipation: metrics.map((m) => m.goalParticipation),
    shareTeammateAssists: metrics.map((m) => m.shareTeammateAssists),
  };

  const labelFor: Record<keyof typeof MVP_WEIGHTS, string> = {
    goalsPerGame: "Goals / Game",
    assistsPerGame: "Assists / Game",
    savesPerGame: "Saves / Game",
    scorePerGame: "Score / Game",
    shootingPct: "Shooting %",
    goalParticipation: "Goal Participation",
    shareTeammateAssists: "Share of Teammate Goals Assisted",
  };

  // Score each player.
  const scored: MvpScored[] = metrics.map((m) => {
    let raceScore = 0;
    const componentPcts: { label: string; weight: number; pct: number }[] = [];
    (Object.keys(MVP_WEIGHTS) as (keyof typeof MVP_WEIGHTS)[]).forEach(
      (key) => {
        const w = MVP_WEIGHTS[key];
        const pct = tieAwarePercentile(pops[key], m[key]);
        raceScore += (pct * w) / 100;
        componentPcts.push({ label: labelFor[key], weight: w, pct });
      },
    );
    componentPcts.sort((a, b) => {
      const ca = (b.pct * b.weight) / 100;
      const cb = (a.pct * a.weight) / 100;
      return ca - cb;
    });
    return {
      playerId: m.playerId,
      seasonTeamId: m.seasonTeamId,
      raceScore,
      componentPcts,
      metrics: m,
    };
  });

  // Sort by race score desc, then deterministic id asc for stable ties.
  scored.sort((a, b) => {
    if (Math.abs(b.raceScore - a.raceScore) > 1e-12)
      return b.raceScore - a.raceScore;
    return a.playerId.localeCompare(b.playerId);
  });

  return scored;
}

/* ── eligibility helpers ──────────────────────────────────────────────── */

/** Determine the set of MVP-eligible player ids (min games + min series). */
export function mvpEligibleIds(
  accs: Map<string, MvpAccumulator>,
  minGames = MVP_MIN_GAMES,
  minSeries = MVP_MIN_SERIES,
): Set<string> {
  const out = new Set<string>();
  for (const a of accs.values()) {
    if (a.appearances >= minGames && a.seriesSet.size >= minSeries) {
      out.add(a.playerId);
    }
  }
  return out;
}
