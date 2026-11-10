/**
 * All-Star race accumulators, baselines, and shrinkage helpers.
 *
 * Pure functions over the normalized snapshot. No network requests.
 */
import type {
  PublicSnapshot,
  SnapshotIndexes,
  PubStat,
  PubGame,
} from "@/lib/supabase/publicSnapshotTypes";
import { isCompletedGame } from "@/lib/league/publicStatsHelpers";
import { shootingPercentage } from "@/lib/league/publicStatsHelpers";
import { ALL_STAR_PRIORS } from "@/lib/league/awardRaceConfig";

/* ── types ────────────────────────────────────────────────────────────────── */

/** Raw accumulator over a player's eligible regular-season appearances. */
export interface AllStarAccumulator {
  playerId: string;
  seasonTeamId: string | null;
  /** Distinct completed regular-season games played. */
  games: number;
  /** Distinct series (match IDs) the appearances span. */
  seriesSet: Set<string>;
  goals: number;
  assists: number;
  saves: number;
  shots: number;
  score: number;
  /** Sum of (player goals + player assists) over appearances. */
  goalPartNumerator: number;
  /** Sum of team goals (summed player goals) over appearances. */
  goalPartDenominator: number;
  /** Team wins in the games the player appeared in. */
  teamWins: number;
  /** Team losses in the games the player appeared in. */
  teamLosses: number;
  /** Per-game score values for consistency variance. */
  scoreSamples: number[];
  /** Demolitions inflicted (sum); null = no coverage at all. */
  demolitionsInflicted: number | null;
  demolitionsInflictedCoverage: number;
  /** Demolitions taken (sum); null = no coverage at all. */
  demolitionsTaken: number | null;
  demolitionsTakenCoverage: number;
}

/** Computed per-candidate metric set. */
export interface AllStarMetrics {
  playerId: string;
  seasonTeamId: string | null;
  games: number;
  series: number;
  /* Individual performance (40%) — shrunk per-game rates. */
  goalsPerGame: number;
  assistsPerGame: number;
  savesPerGame: number;
  scorePerGame: number;
  shootingPct: number;
  goalParticipation: number;
  /* Team performance (30%) */
  teamWinPct: number;
  teamWinContribution: number;
  /* Consistency (20%) */
  consistency: number;
  /* Role/opponent context (10%) */
  roleIndicator: number;
  /* Raw (unshrunk) values for display. */
  rawGoalsPerGame: number;
  rawAssistsPerGame: number;
  rawSavesPerGame: number;
  rawScorePerGame: number;
  rawShootingPct: number | null;
  rawGoalParticipation: number | null;
  rawTeamWinPct: number;
  /* Demolitions (context only, never scored). */
  demolitionsInflictedPerGame: number | null;
  demolitionsTakenPerGame: number | null;
}

/* ── eligible regular-season games ────────────────────────────────────────── */

const EXCLUDED_PHASES = new Set([
  "playoff",
  "playoffs",
  "exhibition",
  "exhibitions",
  "draft",
  "spectator",
  "spectators",
]);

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
    if (EXCLUDED_PHASES.has(phase)) continue;
    out.set(g.id, g);
  }
  return out;
}

/* ── accumulators ─────────────────────────────────────────────────────────── */

/**
 * Build raw per-player accumulators over eligible regular-season games.
 * Historical team attribution follows each stat row's season_team_id (a
 * mid-season trade leaves prior stats with the original team). Distinct game
 * IDs are counted; duplicate stat rows do not inflate games.
 */
export function buildAllStarAccumulators(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): Map<string, AllStarAccumulator> {
  const games = collectEligibleRegularGames(snap, indexes);
  const statsByGame = indexes.statisticsByGameId;

  const teamByPlayer = new Map<string, string | null>();
  for (const p of snap.players) {
    const mems = indexes.membershipsByPlayerId.get(p.id) ?? [];
    const active = mems
      .filter((m) => (m.membership_status ?? "").toLowerCase() === "active")
      .filter((m) => m.ended_at === null)
      .sort((a, b) => (b.joined_at ?? "").localeCompare(a.joined_at ?? ""));
    teamByPlayer.set(p.id, active[0]?.season_team_id ?? null);
  }

  const byPlayer = new Map<string, AllStarAccumulator>();
  const ensure = (playerId: string): AllStarAccumulator => {
    let acc = byPlayer.get(playerId);
    if (!acc) {
      acc = {
        playerId,
        seasonTeamId: teamByPlayer.get(playerId) ?? null,
        games: 0,
        seriesSet: new Set<string>(),
        goals: 0,
        assists: 0,
        saves: 0,
        shots: 0,
        score: 0,
        goalPartNumerator: 0,
        goalPartDenominator: 0,
        teamWins: 0,
        teamLosses: 0,
        scoreSamples: [],
        demolitionsInflicted: null,
        demolitionsInflictedCoverage: 0,
        demolitionsTaken: null,
        demolitionsTakenCoverage: 0,
      };
      byPlayer.set(playerId, acc);
    }
    return acc;
  };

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
      acc.games++;
      acc.seriesSet.add(game.match_id);
      acc.goals += r.goals;
      acc.assists += r.assists;
      acc.saves += r.saves;
      acc.shots += r.shots;
      acc.score += r.score;
      acc.scoreSamples.push(r.score);

      const tGoals = teamGoals.get(teamId) ?? 0;
      acc.goalPartNumerator += r.goals + r.assists;
      acc.goalPartDenominator += tGoals;

      if (game.winner_season_team_id === teamId) acc.teamWins++;
      else if (game.winner_season_team_id) acc.teamLosses++;

      trackDemolitions(acc, r, "inflicted");
      trackDemolitions(acc, r, "taken");
    }
  }

  return byPlayer;
}

function trackDemolitions(
  acc: AllStarAccumulator,
  r: PubStat,
  dim: "inflicted" | "taken",
): void {
  const value =
    dim === "inflicted" ? r.demolitions_inflicted : r.demolitions_taken;
  if (value === undefined || value === null) return;
  const sumKey =
    dim === "inflicted" ? "demolitionsInflicted" : "demolitionsTaken";
  const covKey =
    dim === "inflicted"
      ? "demolitionsInflictedCoverage"
      : "demolitionsTakenCoverage";
  if (acc[sumKey] === null) acc[sumKey] = 0;
  (acc[sumKey] as number) += value;
  (acc[covKey] as number) += 1;
}

/* ── league baselines (totals / exposure, not average of averages) ──────── */

export interface AllStarLeagueBaselines {
  goalsPerGame: number;
  assistsPerGame: number;
  savesPerGame: number;
  scorePerGame: number;
  shootingPct: number;
  teamWinPct: number;
}

export function computeAllStarLeagueBaselines(
  accs: Map<string, AllStarAccumulator>,
): AllStarLeagueBaselines {
  let games = 0;
  let goals = 0;
  let assists = 0;
  let saves = 0;
  let score = 0;
  let totalShots = 0;
  let totalGoals = 0;
  let teamWins = 0;
  let teamDecided = 0;
  for (const a of accs.values()) {
    if (a.games <= 0) continue;
    games += a.games;
    goals += a.goals;
    assists += a.assists;
    saves += a.saves;
    score += a.score;
    totalShots += a.shots;
    totalGoals += a.goals;
    teamWins += a.teamWins;
    teamDecided += a.teamWins + a.teamLosses;
  }
  return {
    goalsPerGame: games > 0 ? goals / games : 0,
    assistsPerGame: games > 0 ? assists / games : 0,
    savesPerGame: games > 0 ? saves / games : 0,
    scorePerGame: games > 0 ? score / games : 0,
    shootingPct: totalShots > 0 ? (totalGoals / totalShots) * 100 : 0,
    teamWinPct: teamDecided > 0 ? (teamWins / teamDecided) * 100 : 50,
  };
}

/* ── shrinkage ──────────────────────────────────────────────────────────── */

export function shrinkRate(
  playerRate: number,
  games: number,
  leagueBaseline: number,
  priorGames = ALL_STAR_PRIORS.gamesPrior,
): number {
  if (games + priorGames <= 0) return leagueBaseline;
  return (
    (playerRate * games + leagueBaseline * priorGames) / (games + priorGames)
  );
}

export function shrinkShooting(
  goals: number,
  shots: number,
  leagueBaselinePct: number,
  priorShots = ALL_STAR_PRIORS.shotsPrior,
): number {
  if (shots + priorShots <= 0) return leagueBaselinePct;
  const observed = shootingPercentage(goals, shots);
  return (
    (observed * shots + leagueBaselinePct * priorShots) / (shots + priorShots)
  );
}

export function shrinkRatio(
  numerator: number,
  opportunities: number,
  opportunityPrior = ALL_STAR_PRIORS.opportunityPrior,
): number {
  if (opportunities + opportunityPrior <= 0) return 50;
  const observed = (numerator / opportunities) * 100;
  return (
    (observed * opportunities + 50 * opportunityPrior) /
    (opportunities + opportunityPrior)
  );
}

/**
 * Consistency score from per-game score samples.
 *
 * Rewards sustained useful performance: a high mean with low variance.
 * A consistently unproductive player (low/mean negative) does not get a
 * high consistency score from low variance alone. The score is the mean
 * multiplied by (1 − coefficient of variation), clamped to [0, 100].
 * When the mean is ≤ 0, consistency is 0.
 */
export function consistencyScore(samples: number[], mean: number): number {
  if (samples.length === 0) return 0;
  if (mean <= 0) return 0;
  const n = samples.length;
  let variance = 0;
  for (const s of samples) {
    variance += (s - mean) * (s - mean);
  }
  variance /= n;
  const std = Math.sqrt(variance);
  const cv = mean > 0 ? std / mean : 1;
  const raw = mean * (1 - Math.min(cv, 1));
  return Math.max(0, Math.min(100, raw));
}
