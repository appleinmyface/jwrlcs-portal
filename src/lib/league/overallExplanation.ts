/**
 * overallExplanation — generates the short factual "Why this rating" summary
 * and the methodology line for the JWRL Overall breakdown.
 *
 * The summary uses the player's ACTUAL strongest weighted contributions and
 * real league comparisons — never hardcoded text, never team wins/losses as a
 * driver, and never invented causal claims about positioning, communication,
 * or "carrying". When the rating is provisional it states the limited
 * evidence. Pure functions over the computed OverallRating result.
 */
import type { OverallRating } from "./overallRatingConfig";
import { OVERALL_CONFIG } from "./overallRatingConfig";

function fmtRate(n: number, decimals = 2): string {
  if (!Number.isFinite(n)) return "—";
  return n.toFixed(decimals);
}

function fmtPct(n: number): string {
  if (!Number.isFinite(n)) return "—";
  return `${n.toFixed(1)}%`;
}

/**
 * Two short sentences explaining the rating from its strongest weighted
 * contributions. Uses actual values, league comparisons, sample size, and
 * teammate-scoring context when supported. States limited evidence when
 * provisional. Never mentions team wins/losses as a driver.
 */
export function whyThisRating(rating: OverallRating): string {
  if (rating.status === "unrated") {
    return `Unrated — ${OVERALL_CONFIG.minGames} games required (${rating.gamesPlayed} played).`;
  }

  const metrics = rating.metricComparisons;
  const byLabel = (label: string) => metrics.find((m) => m.label === label);

  // Identify the player's two strongest available individual metrics by
  // percentile (the actual drivers of the individual category).
  const ranked = metrics
    .filter((m) => m.available && Number.isFinite(m.percentile))
    .slice()
    .sort((a, b) => b.percentile - a.percentile);
  const top = ranked[0];
  const second = ranked[1];

  const gp = rating.gamesPlayed;
  const bits: string[] = [];

  if (top) {
    bits.push(
      `${top.label.toLowerCase()} (${fmtRate(top.value)} vs league ${fmtRate(
        top.leagueAverage,
      )}, ${fmtPct(top.percentile)} percentile) drives this rating`,
    );
  } else {
    bits.push("individual production drives this rating");
  }

  if (second && second !== top) {
    bits.push(
      `supported by ${second.label.toLowerCase()} (${fmtPct(
        second.percentile,
      )} percentile)`,
    );
  }

  // Teammate-scoring context, when supported by the contribution data.
  const c = rating.contribution;
  if (c && c.goalInvolvement != null) {
    bits.push(
      `with ${fmtPct(c.goalInvolvement * 100)} goal involvement across ${c.sharedGames} shared games`,
    );
  }

  let sentence = `${bits.join(", ")}.`;
  // Sample-size qualifier.
  if (rating.status === "provisional") {
    sentence += ` Limited evidence — provisional across ${gp} games (full rating at ≥${OVERALL_CONFIG.provisionalGames}).`;
  } else {
    sentence += ` Sampled across ${gp} games.`;
  }

  // MMR baseline contribution (explanatory, not a play-style claim).
  if (rating.mmr?.rating != null) {
    sentence += ` Official JWRLCS MMR (${rating.mmr.rating}) contributes to the baseline.`;
  }

  return sentence;
}

/** One-line methodology summary with the current weights and model version. */
export function overallMethodologyLine(): string {
  const w = OVERALL_CONFIG.categoryWeights;
  return `Weights: Individual ${w.individual}% · Contribution ${w.contribution}% · MMR ${w.mmr}%. Team success is excluded. Model ${OVERALL_CONFIG.modelVersion}.`;
}
