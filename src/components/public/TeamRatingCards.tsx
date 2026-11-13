/**
 * TeamRatingCards — the offensive + defensive statistical rating cards for
 * TeamProfile. Two coordinated cards (Offensive Rating /100, Defensive Rating
 * /100) showing the rating to one decimal, the three supporting statistics,
 * games + series sampled, coverage, and an expandable weights/eligibility
 * explanation that reads the SAME config the calculation uses.
 *
 * Uses semantic design tokens only. Responsive stacking on mobile. Full
 * precision is kept in the calculation; rounding happens here for display.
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

function fmtMetricValue(metric: TeamRatingMetric, v: number | null): string {
  if (v == null || !Number.isFinite(v)) return "—";
  if (
    metric === "shootingPct" ||
    metric === "opponentShootingPct"
  ) {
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

function RatingCard({ result }: { result: TeamRatingKindResult }) {
  const [open, setOpen] = useState(false);
  const isOffense = result.kind === "offensive";
  const Icon = isOffense ? Target : Shield;

  return (
    <section className="rounded-lg border border-border bg-card-grad card-edge p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Icon className="h-4 w-4 text-primary" aria-hidden="true" />
          <h3 className="text-display text-sm font-bold text-foreground">
            {isOffense ? "Offensive Rating" : "Defensive Rating"}
          </h3>
        </div>
        <span className="text-[10px] uppercase tracking-wide text-muted">
          /100
        </span>
      </div>

      {result.status === "rated" && result.rating != null ? (
        <>
          <p className="text-display text-3xl font-bold tnum text-foreground">
            {fmtRating(result.rating)}
          </p>
          {result.rank != null && result.qualifiedPopulation > 0 && (
            <p className="mt-0.5 text-[11px] text-muted">
              Rank {result.rank} of {result.qualifiedPopulation} qualified teams
            </p>
          )}

          {/* Three supporting statistics. */}
          <dl className="mt-3 grid grid-cols-3 gap-2">
            {result.weights.map((w) => {
              const v = result.values[w.metric];
              return (
                <div
                  key={w.metric}
                  className="rounded-md border border-border/60 bg-card-2 px-2 py-1.5 text-center"
                >
                  <p className="text-display text-sm font-bold tnum text-foreground">
                    {fmtMetricValue(w.metric, v)}
                  </p>
                  <p className="text-[9px] uppercase tracking-wide text-muted">
                    {METRIC_LABELS[w.metric]}
                  </p>
                  <p className="mt-0.5 inline-flex items-center gap-0.5 text-[9px] text-secondary">
                    {w.direction === "low" ? (
                      <TrendingDown className="h-2.5 w-2.5" />
                    ) : (
                      <TrendingUp className="h-2.5 w-2.5" />
                    )}
                    w{w.weight}
                  </p>
                </div>
              );
            })}
          </dl>

          {/* Sample + coverage. */}
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-muted">
            <span>Games: {result.gamesPlayed}</span>
            <span>Series: {result.seriesPlayed}</span>
            {result.weights.map((w) => {
              const cov = result.coveragePct[w.metric];
              const partial = cov < 100;
              return (
                <span
                  key={w.metric}
                  title={`Coverage: ${result.measuredGames[w.metric]} of ${result.gamesPlayed} eligible games`}
                  className={partial ? "text-warning" : undefined}
                >
                  {METRIC_LABELS[w.metric]}: {fmtNum(cov, 0)}%
                </span>
              );
            })}
          </div>
        </>
      ) : (
        <div className="py-2">
          <p className="text-display text-3xl font-bold tnum text-muted">
            —
          </p>
          <p className="mt-1 text-xs text-muted">
            {result.reason ?? "Rating developing"}
          </p>
          {result.gamesPlayed > 0 && (
            <p className="mt-1 text-[10px] text-muted">
              Games: {result.gamesPlayed} · Series: {result.seriesPlayed}
            </p>
          )}
        </div>
      )}

      {/* Expandable explanation — reads the same config the calculation uses. */}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="mt-3 flex w-full items-center justify-between gap-2 border-t border-border/50 pt-2 text-[11px] font-semibold text-foreground/90 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-expanded={open}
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
        <div className="mt-2 space-y-1.5 text-[11px] leading-relaxed text-muted">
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
            metrics invert the percentile; identical values are neutral at 50.
            A higher score is better for both ratings.
          </p>
          <ul className="space-y-0.5 pl-3">
            {result.weights.map((w) => (
              <li key={w.metric}>
                {METRIC_LABELS[w.metric]} — {w.weight}% ·{" "}
                {w.direction === "low" ? "lower is better" : "higher is better"}
              </li>
            ))}
          </ul>
          <p>
            Eligibility requires ≥{TEAM_RATING_MIN_GAMES} games across ≥
            {TEAM_RATING_MIN_SERIES} distinct series, with every weighted metric
            measured in ≥{TEAM_RATING_MIN_MEASURED_GAMES} games and ≥
            {TEAM_RATING_MIN_COVERAGE_PCT}% coverage of eligible games.
            Offensive and defensive availability are evaluated independently.
            Missing data is never replaced with zero and weights are never
            redistributed.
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
