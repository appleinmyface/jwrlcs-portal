/**
 * Series MVP / Series SVP awards — derived, frontend-only, no DB writes.
 *
 * For each completed, published series:
 *   - Series MVP  = highest weighted-contribution eligible player on the
 *                  WINNING team (by the official series result).
 *   - Series SVP  = highest weighted-contribution eligible player on the
 *                  LOSING team.
 *
 * The winner/loser come from the official `winner_season_team_id` on the
 * match (the existing result-resolution logic), NOT from total goals across
 * the series. MVP and SVP always come from different teams. Only players with
 * an official participating statistics row are candidates; substitutes remain
 * eligible. The contribution score uses each player's CUMULATIVE series totals
 * against their team's series totals, so one strong cameo is not treated as a
 * full-series performance.
 *
 * Weighted contribution score (configurable via AwardWeights):
 *   player share = player series total / team series total
 *   contribution = Σ(weight_k * share_k)
 *
 * Rules:
 *   - Compare the SAME available metrics for every candidate on a team.
 *   - If a metric's team total is 0, that metric is removed from scoring and
 *     the remaining weights are proportionally normalized for EVERYONE on that
 *     team (never separately per player).
 *   - The demolition-inflicted component is used only when inflicted coverage
 *     is COMPLETE for the team's participating appearances (every team game
 *     has complete inflicted coverage); otherwise it is removed for the whole
 *     team. Demolitions TAKEN is never used as a penalty.
 *   - Core scoreboard statistics (score, goals, assists, saves, shots) must be
 *     present for a final award; missing core stats are not treated as zero. A
 *     candidate with no scoring evidence (all-zero core) is excluded.
 *   - Shooting % is not a large bonus and never rewards tiny shot samples.
 *   - MMR/Overall, standings, historical awards, and game-MVP counts are never
 *     part of the score.
 *
 * Tiebreakers (applied in order, on the UNROUNDED contribution score):
 *   1. higher total Score
 *   2. higher Goals + Assists
 *   3. higher Saves
 *   4. higher Goals
 *   5. stable player id (deterministic final fallback)
 *
 * Full precision is kept until display. When a tiebreaker decides the award,
 * it is exposed via `tiebreaker` so the UI can state it factually.
 */
import type { PubMatch } from "@/lib/supabase/publicSnapshotTypes";
import type { MatchGameStatRow } from "@/lib/league/publicStats";
import { isCompletedMatch } from "@/lib/league/publicStatsHelpers";
import {
  computeSeriesSummary,
  type SeriesPlayerTotals,
  type SeriesTeamTotals,
} from "./seriesSummary";

export interface AwardWeights {
  goals: number;
  assists: number;
  saves: number;
  score: number;
  demolitionsInflicted: number;
}

export const DEFAULT_AWARD_WEIGHTS: AwardWeights = {
  goals: 0.3,
  assists: 0.25,
  saves: 0.25,
  score: 0.15,
  demolitionsInflicted: 0.05,
};

export interface SeriesAwardCandidate {
  playerId: string;
  seasonTeamId: string | null;
  score: number;
  goals: number;
  assists: number;
  saves: number;
  shots: number;
  demolitionsInflicted: number | null;
  gamesPlayed: number;
  /** Unrounded weighted contribution score (0..1). */
  contribution: number;
  /** Whether the demolition-inflicted component was part of the score. */
  demoComponentUsed: boolean;
  /** Which tiebreaker rule decided the selection, if any. */
  tiebreaker: string | null;
}

export interface SeriesAward {
  kind: "mvp" | "svp";
  label: string;
  playerId: string;
  seasonTeamId: string | null;
  teamId: string;
  contribution: number;
  tiebreaker: string | null;
  weights: AwardWeights;
  demoComponentUsed: boolean;
  /** Actual series totals used in the explanation. */
  totals: SeriesPlayerTotals;
}

export interface SeriesAwardsResult {
  mvp: SeriesAward | null;
  svp: SeriesAward | null;
  /** "available" | "unavailable" reasons for the UI pending state. */
  reason: string | null;
}

export interface SeriesAwardsInput {
  match: PubMatch;
  games: import("@/lib/league/publicStats").ResolvedMatchGame[];
  homeSeasonTeamId: string;
  awaySeasonTeamId: string;
  weights?: AwardWeights;
}

/** True when a player has any core scoring evidence (non-zero core stat). */
function hasCoreEvidence(p: SeriesPlayerTotals): boolean {
  return (
    p.score > 0 || p.goals > 0 || p.assists > 0 || p.saves > 0 || p.shots > 0
  );
}

/**
 * Compute one team's award candidate (highest weighted contribution), or null
 * when no eligible candidate exists. Eligible = official participating stat
 * row + core scoreboard evidence.
 */
function pickTeamCandidate(
  players: SeriesPlayerTotals[],
  team: SeriesTeamTotals,
  teamId: string,
  weights: AwardWeights,
): SeriesAwardCandidate | null {
  const eligible = players.filter(
    (p) => p.seasonTeamId === teamId && hasCoreEvidence(p) && p.gamesPlayed > 0,
  );
  if (eligible.length === 0) return null;

  // Determine which metrics are available for THIS team.
  const hasGoals = team.goals > 0;
  const hasAssists = team.assists > 0;
  const hasSaves = team.saves > 0;
  const hasScore = team.score > 0;
  // Demolition component only when complete inflicted coverage exists for the
  // team's participating appearances (every team game had complete coverage).
  const demoComplete =
    team.games > 0 &&
    team.gamesWithCompleteInflicted === team.games &&
    team.demolitionsInflicted !== null;

  // Build the active weight set; normalize so removed weights redistribute.
  const active: { key: keyof AwardWeights; w: number }[] = [];
  if (hasScore) active.push({ key: "score", w: weights.score });
  if (hasGoals) active.push({ key: "goals", w: weights.goals });
  if (hasAssists) active.push({ key: "assists", w: weights.assists });
  if (hasSaves) active.push({ key: "saves", w: weights.saves });
  if (demoComplete)
    active.push({
      key: "demolitionsInflicted",
      w: weights.demolitionsInflicted,
    });
  const weightSum = active.reduce((a, m) => a + m.w, 0);
  const normalize = (w: number) => (weightSum > 0 ? w / weightSum : 0);

  const teamTotal = (key: keyof AwardWeights): number => {
    switch (key) {
      case "score":
        return team.score;
      case "goals":
        return team.goals;
      case "assists":
        return team.assists;
      case "saves":
        return team.saves;
      case "demolitionsInflicted":
        return team.demolitionsInflicted ?? 0;
      default:
        return 0;
    }
  };
  const playerTotal = (
    p: SeriesPlayerTotals,
    key: keyof AwardWeights,
  ): number => {
    switch (key) {
      case "score":
        return p.score;
      case "goals":
        return p.goals;
      case "assists":
        return p.assists;
      case "saves":
        return p.saves;
      case "demolitionsInflicted":
        return p.demolitionsInflicted ?? 0;
      default:
        return 0;
    }
  };

  const scored = eligible.map((p) => {
    let contribution = 0;
    for (const { key, w } of active) {
      const tt = teamTotal(key);
      if (tt <= 0) continue;
      contribution += normalize(w) * (playerTotal(p, key) / tt);
    }
    return { p, contribution };
  });

  // Select highest unrounded contribution, applying tiebreakers.
  let best = scored[0];
  let tiebreaker: string | null = null;
  for (let i = 1; i < scored.length; i++) {
    const cur = scored[i];
    const cmp = compareCandidates(cur, best);
    if (cmp < 0) {
      best = cur;
      tiebreaker = null;
    } else if (cmp === 0) {
      // Tie on contribution — resolve with the ordered tiebreakers.
      const tb = resolveTie(cur.p, best.p);
      if (tb < 0) {
        best = cur;
        tiebreaker = tiebreakerLabel(cur.p, best.p);
      } else if (tb === 0) {
        // Deterministic final fallback: stable id ascending.
        if (cur.p.playerId < best.p.playerId) {
          best = cur;
          tiebreaker = "stable player id (deterministic fallback)";
        }
      }
    }
  }

  return {
    playerId: best.p.playerId,
    seasonTeamId: best.p.seasonTeamId,
    score: best.p.score,
    goals: best.p.goals,
    assists: best.p.assists,
    saves: best.p.saves,
    shots: best.p.shots,
    demolitionsInflicted: best.p.demolitionsInflicted,
    gamesPlayed: best.p.gamesPlayed,
    contribution: best.contribution,
    demoComponentUsed: demoComplete,
    tiebreaker,
  };
}

/** Compare by contribution descending (negative = a is better). */
function compareCandidates(
  a: { p: SeriesPlayerTotals; contribution: number },
  b: { p: SeriesPlayerTotals; contribution: number },
): number {
  if (a.contribution > b.contribution) return -1;
  if (a.contribution < b.contribution) return 1;
  return 0;
}

/** Ordered tiebreakers returning -1/0/1 (a vs b). */
function resolveTie(a: SeriesPlayerTotals, b: SeriesPlayerTotals): number {
  if (a.score !== b.score) return b.score - a.score;
  const aGa = a.goals + a.assists;
  const bGa = b.goals + b.assists;
  if (aGa !== bGa) return bGa - aGa;
  if (a.saves !== b.saves) return b.saves - a.saves;
  if (a.goals !== b.goals) return b.goals - a.goals;
  return a.playerId.localeCompare(b.playerId);
}

function tiebreakerLabel(
  winner: SeriesPlayerTotals,
  loser: SeriesPlayerTotals,
): string {
  if (winner.score > loser.score) return "higher total Score";
  if (winner.goals + winner.assists > loser.goals + loser.assists)
    return "higher Goals + Assists";
  if (winner.saves > loser.saves) return "higher Saves";
  if (winner.goals > loser.goals) return "higher Goals";
  return "stable player id (deterministic fallback)";
}

export function computeSeriesAwards({
  match,
  games,
  homeSeasonTeamId,
  awaySeasonTeamId,
  weights = DEFAULT_AWARD_WEIGHTS,
}: SeriesAwardsInput): SeriesAwardsResult {
  // Winner/loser from the OFFICIAL series result, never from total goals.
  if (!isCompletedMatch(match)) {
    return { mvp: null, svp: null, reason: "Series not completed" };
  }
  const winnerId = match.winner_season_team_id;
  if (!winnerId) {
    return {
      mvp: null,
      svp: null,
      reason: "Series result unresolved (tied or disputed)",
    };
  }
  if (winnerId !== homeSeasonTeamId && winnerId !== awaySeasonTeamId) {
    return { mvp: null, svp: null, reason: "Series winner not in this match" };
  }
  const loserId =
    winnerId === homeSeasonTeamId ? awaySeasonTeamId : homeSeasonTeamId;

  const summary = computeSeriesSummary({
    games,
    homeSeasonTeamId,
    awaySeasonTeamId,
  });

  const mvpCandidate = pickTeamCandidate(
    summary.players,
    summary.homeTeam.seasonTeamId === homeSeasonTeamId
      ? summary.homeTeam
      : summary.awayTeam,
    winnerId,
    weights,
  );
  const svpCandidate = pickTeamCandidate(
    summary.players,
    summary.homeTeam.seasonTeamId === homeSeasonTeamId
      ? summary.homeTeam
      : summary.awayTeam,
    loserId,
    weights,
  );

  if (!mvpCandidate || !svpCandidate) {
    return {
      mvp: null,
      svp: null,
      reason: "Insufficient scoring statistics to evaluate an award",
    };
  }

  const findTotals = (c: SeriesAwardCandidate): SeriesPlayerTotals =>
    summary.players.find((p) => p.playerId === c.playerId)!;

  const mvp: SeriesAward = {
    kind: "mvp",
    label: "Series MVP",
    playerId: mvpCandidate.playerId,
    seasonTeamId: mvpCandidate.seasonTeamId,
    teamId: winnerId,
    contribution: mvpCandidate.contribution,
    tiebreaker: mvpCandidate.tiebreaker,
    weights,
    demoComponentUsed: mvpCandidate.demoComponentUsed,
    totals: findTotals(mvpCandidate),
  };
  const svp: SeriesAward = {
    kind: "svp",
    label: "Series SVP",
    playerId: svpCandidate.playerId,
    seasonTeamId: svpCandidate.seasonTeamId,
    teamId: loserId,
    contribution: svpCandidate.contribution,
    tiebreaker: svpCandidate.tiebreaker,
    weights,
    demoComponentUsed: svpCandidate.demoComponentUsed,
    totals: findTotals(svpCandidate),
  };

  return { mvp, svp, reason: null };
}
