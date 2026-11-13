/**
 * TeamRatingCards — the offensive + defensive statistical rating cards for
 * TeamProfile. Two coordinated cards (Offensive Rating /100, Defensive Rating
 * /100) shown full-width below the team header.
 *
 * Visible hierarchy per card:
 *  - Rating title.
 *  - Large numerical rating with /100.
 *  - League rank and qualified-team count.
 *  - Three readable supporting statistics.
 *  - Games and series sampled.
 *  - Expandable "How this rating is calculated" disclosure (weights, metric
 *    directions, coverage, and eligibility read from the SAME config the
 *    calculation uses).
 *
 * Developing/unavailable explanations stay visible without expansion; available
 * supporting statistics remain visible when a comparative rating is developing.
 * Genuine zeros are preserved; unavailable values show "—". Uses semantic
 * design tokens only. Responsive stacking on mobile. Full precision is kept in
 * the calculation; rounding happens here for display.
 */
import { useState } from "react";
import { TrendingUp, TrendingDown, Info, Target, Shield } from "lucide-react";
import { cn } from "@/lib/utils";
import { fmtNum, fmtPct } from "@/lib/league/publicStats";
import type { TeamRatingKindResult } from "@/lib/league/teamRating";
import {
  METRIC_LABELS,
  TEAM_RATING_MIN_GAMES,
  TEAM_RATING_MIN_SERIES,
  TEAM_RATING_MIN_MEASURED_GAMES,
  TEAM_RATING_MIN_COVERAGE_PCT,
  type TeamRatingMetric,
} from "@/lib/league/teamRatingConfig";

function fmtRating(r: number | null): string {
  if (r == null || !Number.isFinite(r)) return "—";
  return fmtNum(r, 1);
}

/** One decimal for percentages, two decimals for per-game statistics. */
function fmtMetricValue(metric: TeamRatingMetric, v: number | null): string {
  if (v == null || !Number.isFinite(v)) return "—";
  if (metric === "shootingPct" || metric === "opponentShootingPct") {
    return fmtPct(v);
  }
  return fmtNum(v, 2);
}

function metricUnit(metric: TeamRatingMetric): string {
  switch (metric) {
    case "shootingPct":
    case "opponentShootingPct":
      return "%";
    default:
      return "/game";
  }
}

/** Readable direction label derived from the shared config weight. */
function directionLabel(direction: "high" | "low"): string {
  return direction === "low" ? "lower is better" : "higher is better";
}

function RatingCard({ result }: { result: TeamRatingKindResult }) {
  const [open, setOpen] = useState(false);
  const isOffense = result.kind === "offensive";
  const Icon = isOffense ? Target : Shield;
  const rated = result.status === "rated" && result.rating != null;
  const hasMetrics = result.gamesPlayed > 0;

  return (
    <section className="rounded-lg border border-border bg-card-grad card-edge p-4 sm:p-5">
      {/* Title */}
      <div className="mb-3 flex items-center gap-2">
        <Icon className="h-4 w-4 text-primary" aria-hidden="true" />
        <h3 className="text-display text-sm font-bold text-foreground sm:text-base">
          {isOffense ? "Offensive Rating" : "Defensive Rating"}
        </h3>
      </div>

      {/* Large numerical rating with /100 */}
      <div className="flex items-baseline gap-1.5">
        <p
          className={cn(
            "text-display text-4xl font-bold tnum",
            rated ? "text-foreground" : "text-muted",
          )}
        >
          {fmtRating(result.rating)}
        </p>
        <span className="text-sm font-semibold text-muted">/100</span>
      </div>

      {/* League rank and qualified-team count */}
      {rated && result.rank != null && result.qualifiedPopulation > 0 ? (
        <p className="mt-1 text-xs text-muted">
          Rank {result.rank} of {result.qualifiedPopulation} qualified teams
        </p>
      ) : (
        <p className="mt-1 text-xs leading-relaxed text-muted">
          {result.reason ?? "Rating developing"}
        </p>
      )}

      {/* Three readable supporting statistics (visible whenever there is a
          sample, even when the comparative rating is developing). */}
      {hasMetrics && (
        <dl className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
          {result.weights.map((w) => {
            const v = result.values[w.metric];
            return (
              <div
                key={w.metric}
                className="rounded-md border border-border/60 bg-card-2 px-3 py-2"
              >
                <p className="text-[10px] uppercase tracking-wide text-muted">
                  {METRIC_LABELS[w.metric]}
                </p>
                <p className="mt-0.5 text-display text-base font-bold tnum text-foreground">
                  {fmtMetricValue(w.metric, v)}
                  <span className="ml-1 text-[10px] font-normal text-muted">
                    {metricUnit(w.metric)}
                  </span>
                </p>
              </div>
            );
          })}
        </dl>
      )}

      {/* Games and series sampled */}
      {hasMetrics && (
        <p className="mt-2 text-[11px] text-muted">
          {result.gamesPlayed} games · {result.seriesPlayed} series sampled
        </p>
      )}

      {/* Expandable "How this rating is calculated" disclosure — weights,
          metric directions, coverage, and eligibility live here. */}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="mt-3 flex w-full items-center justify-between gap-2 border-t border-border/50 pt-2 text-[11px] font-semibold text-foreground/90 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-expanded={open}
        aria-controls={`team-rating-${result.kind}-scoring`}
      >
        <span className="inline-flex items-center gap-1.5">
          <Info className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          How this rating is calculated
        </span>
        <span className="text-[10px] font-medium text-muted">
          {open ? "Hide" : "Show"}
        </span>
      </button>
      {open && (
        <div
          id={`team-rating-${result.kind}-scoring`}
          className="mt-2 space-y-1.5 text-[11px] leading-relaxed text-muted"
        >
          <p>
            A relative statistical rating from published, completed
            regular-season games only (playoffs, exhibitions, draft, and
            spectator matches are excluded). Each game is counted once. It is
            not opponent-adjusted and does not measure every aspect of team
            play.
          </p>
          <p>
            The rating is a weighted sum of tie-aware percentiles within the
            league-wide qualified population (both groups). Lower-is-better
            metrics invert the percentile; identical values are neutral at 50. A
            higher score is better for both ratings.
          </p>
          <p className="font-semibold text-foreground/90">
            Weighted metrics (sum to 100)
          </p>
          <ul className="space-y-0.5 pl-3">
            {result.weights.map((w) => (
              <li key={w.metric}>
                {METRIC_LABELS[w.metric]} — {w.weight}% weight ·{" "}
                {directionLabel(w.direction)}
              </li>
            ))}
          </ul>
          <p className="font-semibold text-foreground/90">Coverage</p>
          <ul className="space-y-0.5 pl-3">
            {result.weights.map((w) => {
              const cov = result.coveragePct[w.metric];
              const measured = result.measuredGames[w.metric];
              const partial = cov < 100;
              return (
                <li key={w.metric}>
                  {METRIC_LABELS[w.metric]}: {fmtNum(cov, 0)}% coverage ·{" "}
                  {measured} of {result.gamesPlayed} eligible games
                  {partial ? " (partial)" : ""}
                </li>
              );
            })}
          </ul>
          <p>
            Eligibility requires ≥{TEAM_RATING_MIN_GAMES} games across ≥
            {TEAM_RATING_MIN_SERIES} distinct series, with every weighted metric
            measured in ≥{TEAM_RATING_MIN_MEASURED_GAMES} games and ≥
            {TEAM_RATING_MIN_COVERAGE_PCT}% coverage of eligible games.
            Offensive and defensive availability are evaluated independently. A
            comparative rating additionally requires at least two qualified
            teams league-wide; with only one, supporting statistics remain
            available but the rating and rank stay developing. Missing data is
            never replaced with zero and weights are never redistributed.
          </p>
          {!isOffense && (
            <p>
              Saves are not weighted in the defensive formula — high save counts
              alone do not distinguish strong defense from sustained pressure.
            </p>
          )}
        </div>
      )}
    </section>
  );
}

export function TeamRatingCards({
  offensive,
  defensive,
}: {
  offensive: TeamRatingKindResult;
  defensive: TeamRatingKindResult;
}) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <RatingCard result={offensive} />
      <RatingCard result={defensive} />
    </div>
  );
}
