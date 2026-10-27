/**
 * Creation-profile helpers for the JWRL Overall rating.
 *
 * The "creation" profile measures playmaking. Assists/game is evidence of
 * actual production, but a raw assist share can be misleading when teammates
 * score very little: one assist on one teammate goal is 100% observed coverage
 * with a tiny sample, and zero teammate goals is an unavailable assist
 * opportunity — not 0% playmaking.
 *
 * The sample-adjusted assisted-teammate-goal share blends the player's observed
 * assist share with a league prior:
 *
 *   adjustedShare = (playerAssists + k × leagueAssistedTeammateRate) /
 *                   (teammateGoals + k)
 *
 * where k = OVERALL_CONFIG.priors.assistSharePriorGames (10). The league rate
 * is pooled: total player assists across shared games ÷ total teammate goals
 * across shared games, over eligible players with a non-null denominator.
 *
 * Zero teammate goals → unavailable (null), never 0%. Missing data is neutral,
 * never redistributed into the player's strongest statistic.
 *
 * Pure functions over the prebuilt league context. No network requests.
 */
import { OVERALL_CONFIG } from "./overallRatingConfig";
import type { ContributionContext } from "./overallContribution";
import type { OverallLeagueContext } from "./overallRatingContext";

/** Neutral score for an unavailable component. */
export const NEUTRAL = 50;

/** Tie-aware percentile (0–100) of a value in a population (ascending). */
export function percentileRank(value: number, population: number[]): number {
  if (population.length === 0) return NEUTRAL;
  let less = 0;
  let equal = 0;
  for (const v of population) {
    if (v < value) less++;
    else if (v === value) equal++;
  }
  if (equal === population.length) return NEUTRAL; // non-discriminating
  const rank = less + (equal - 1) / 2;
  return (rank / (population.length - 1)) * 100;
}

/**
 * Compute the sample-adjusted assisted-teammate-goal share for one player.
 * Returns null when teammate goals are unavailable (zero), so the component is
 * neutral rather than treated as 0% playmaking.
 */
export function adjustedAssistShare(
  contribution: ContributionContext | null,
  leagueAssistedTeammateRate: number,
): number | null {
  if (!contribution) return null;
  const teammateGoals = contribution.teammateGoals;
  if (teammateGoals == null || teammateGoals <= 0) return null;
  const k = OVERALL_CONFIG.priors.assistSharePriorGames;
  return (
    (contribution.playerAssists + k * leagueAssistedTeammateRate) /
    (teammateGoals + k)
  );
}

/**
 * Pooled league assisted-teammate-goal rate across eligible players:
 * total player assists ÷ total teammate goals, over players with a non-null
 * teammate-goal denominator. Returns 0 when no eligible player has a usable
 * denominator (the prior then pulls every adjusted share toward 0).
 */
export function leagueAssistedTeammateRate(
  ctx: OverallLeagueContext,
): number {
  let sumAssists = 0;
  let sumTeammateGoals = 0;
  for (const inp of ctx.inputsByPlayer.values()) {
    if (inp.gamesPlayed < OVERALL_CONFIG.minGames) continue;
    const c = inp.contribution;
    if (!c) continue;
    if (c.teammateGoals != null && c.teammateGoals > 0) {
      sumAssists += c.playerAssists;
      sumTeammateGoals += c.teammateGoals;
    }
  }
  return sumTeammateGoals > 0 ? sumAssists / sumTeammateGoals : 0;
}

/**
 * The creation-profile score for one player (0–100), combining assists/game,
 * the sample-adjusted assisted-teammate-goal share, and goal involvement.
 * Each sub-metric is a tie-aware percentile over the eligible population.
 * Unavailable sub-metrics are neutral 50 and are NOT redistributed.
 */
export function creationProfileScore(
  contribution: ContributionContext | null,
  ctx: OverallLeagueContext,
  adjustedShare: number | null,
): { score: number; available: boolean } {
  const { creation } = OVERALL_CONFIG.individualProfiles;
  const apgPct = percentileRank(
    contribution && contribution.sharedGames > 0
      ? contribution.playerAssists / contribution.sharedGames
      : 0,
    ctx.assistsPerGame,
  );
  const giPct =
    contribution?.goalInvolvement != null
      ? percentileRank(
          contribution.goalInvolvement,
          ctx.inputsByPlayer
            .values()
            .map((i) => i.contribution?.goalInvolvement)
            .filter((v): v is number => v != null && Number.isFinite(v)),
        )
      : NEUTRAL;
  const aasPct =
    adjustedShare != null
      ? percentileRank(adjustedShare, ctx.adjustedAssistShares)
      : NEUTRAL;
  const score =
    (apgPct * creation.assistsPerGame +
      aasPct * creation.adjustedAssistShare +
      giPct * creation.goalInvolvement) /
    100;
  // Available when the player has shared games (so assists/game is real). The
  // adjusted share may still be neutral when teammate goals are unavailable.
  const available = !!contribution && contribution.sharedGames > 0;
  return { score, available };
}