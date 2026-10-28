/**
 * OverallBadge + OverallPanel — presentational components for the JWRL
 * Overall season-performance rating.
 *
 * The badge is a compact "82 OVR" style label for cards, tables, and profile
 * headers. The panel is an accessible expandable "Overall breakdown" for the
 * player profile: category scores, weights, supporting stats with league
 * benchmarks, team-contribution context, MMR source, coverage, and a plain-
 * language explanation.
 *
 * The Overall is a "Profile match"-style rating, NOT a skill rating or
 * probability. It uses existing dark/navy/cyan styling and semantic tokens.
 * 12–16px mobile gutters; keyboard/touch accessible.
 */
import { useState } from "react";
import { ChevronDown, Info } from "lucide-react";
import { cn } from "@/lib/utils";
import type { OverallRating } from "@/lib/league/overallRatingConfig";
import { OVERALL_CONFIG } from "@/lib/league/overallRatingConfig";
import {
  whyThisRating,
  overallMethodologyLine,
} from "@/lib/league/overallExplanation";

/* ── Badge ───────────────────────────────────────────────────────────── */

export interface OverallBadgeProps {
  rating: OverallRating | null;
  /** "sm" for table rows / compact cards, "md" for profile header. */
  size?: "sm" | "md";
  className?: string;
}

/** Compact "82 OVR" badge. Unrated → muted "Unrated". Provisional → small tag. */
export function OverallBadge({
  rating,
  size = "sm",
  className,
}: OverallBadgeProps) {
  if (!rating || rating.status === "unrated") {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1 rounded-md border border-border bg-muted/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted",
          className,
        )}
        title={rating ? rating.eligibilityNote : "Unrated — 4 games required"}
      >
        Unrated
      </span>
    );
  }
  const provisional = rating.status === "provisional";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-bold tnum",
        size === "md" ? "text-sm" : "text-[11px]",
        provisional
          ? "border-warning/40 bg-warning/10 text-warning"
          : "border-primary/40 bg-primary/10 text-cyan-bright",
        className,
      )}
      title={`JWRL Overall: ${rating.overall} (${rating.eligibilityNote})`}
    >
      <span>{rating.overall}</span>
      <span className="text-[9px] font-medium uppercase tracking-wide opacity-80">
        OVR
      </span>
      {provisional && (
        <span className="text-[8px] font-medium uppercase opacity-70">
          prov.
        </span>
      )}
    </span>
  );
}

/* ── Panel ───────────────────────────────────────────────────────────── */

function fmtNum(n: number, decimals = 1): string {
  if (!Number.isFinite(n)) return "—";
  return n.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function fmtPct(n: number): string {
  if (!Number.isFinite(n)) return "—";
  return `${n.toFixed(1)}%`;
}

function fmtShare(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  return `${(n * 100).toFixed(1)}%`;
}

export interface OverallPanelProps {
  rating: OverallRating;
}

/** Accessible expandable breakdown of the Overall rating. */
export function OverallPanel({ rating }: OverallPanelProps) {
  const [open, setOpen] = useState(false);
  const provisional = rating.status === "provisional";

  return (
    <section className="rounded-lg border border-border bg-card-grad card-edge">
      <div className="flex items-center justify-between gap-2 px-4 py-3">
        <div className="flex items-center gap-2">
          <h3 className="text-display text-sm font-bold text-foreground">
            JWRL Overall
          </h3>
          <OverallBadge rating={rating} size="md" />
          {provisional && (
            <span className="text-[10px] font-medium uppercase tracking-wide text-warning">
              Provisional
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls="overall-breakdown"
          className="inline-flex items-center gap-1 rounded text-[11px] font-medium text-muted transition-colors hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronDown
            className={cn(
              "h-3.5 w-3.5 transition-transform",
              open && "rotate-180",
            )}
            aria-hidden="true"
          />
          {open ? "Hide breakdown" : "How this is determined"}
        </button>
      </div>

      <div className="px-4 pb-3 text-xs text-secondary">
        {/* Short factual "Why this rating" — built from the player's actual
            strongest weighted contributions. Never mentions team wins/losses. */}
        <p className="font-medium leading-relaxed text-foreground">
          {whyThisRating(rating)}
        </p>
        <p className="mt-1.5 leading-relaxed">
          A transparent weighted rating of season performance on a 50–100 scale.
          League-average play is around 75. It is a{" "}
          <strong className="text-foreground">Profile match</strong>, not a
          skill rating or probability.
          {rating.poolLimited && (
            <>
              {" "}
              <span className="text-warning">
                Comparison pool is limited ({rating.poolSize} eligible players);
                league-relative scores are neutral.
              </span>
            </>
          )}
        </p>
      </div>

      {open && (
        <div id="overall-breakdown" className="space-y-4 px-4 pb-4">
          {/* Category scores */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {rating.categories.map((cat) => (
              <div
                key={cat.key}
                className="rounded-md border border-border/60 bg-card-2 px-3 py-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">
                    {cat.label}
                  </span>
                  <span className="text-display text-sm font-bold tnum text-cyan-bright">
                    {cat.available ? fmtNum(cat.score, 1) : "—"}
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <span className="text-[10px] uppercase tracking-wide text-muted">
                    Weight {cat.weight}%
                  </span>
                  <span className="text-[10px] text-muted">{cat.note}</span>
                </div>
              </div>
            ))}
          </div>

          {/* Composite + overall */}
          <div className="flex items-center justify-between gap-2 rounded-md border border-primary/30 bg-primary/5 px-3 py-2">
            <span className="text-xs font-semibold text-foreground">
              Composite (unrounded)
            </span>
            <span className="text-display text-sm font-bold tnum text-foreground">
              {fmtNum(rating.composite, 2)}
            </span>
          </div>

          {/* Supporting stats with league benchmarks */}
          {rating.metricComparisons.length > 0 && (
            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted">
                Individual metrics vs league
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {rating.metricComparisons.map((m) => (
                  <div
                    key={m.label}
                    className="rounded-md border border-border/60 bg-card-2 px-2.5 py-1.5"
                  >
                    <p className="text-display text-sm font-bold tnum text-foreground">
                      {m.available ? fmtNum(m.value, 2) : "—"}
                    </p>
                    <p className="text-[9px] uppercase tracking-wide text-muted">
                      {m.label}
                    </p>
                    <p className="mt-0.5 text-[10px] text-secondary">
                      {m.available
                        ? `Avg ${fmtNum(m.leagueAverage, 2)} · ${fmtNum(m.percentile, 0)}pct`
                        : "No data"}
                      {m.available && m.qualifiedCount > 0
                        ? ` · ${m.qualifiedCount}`
                        : ""}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Team contribution */}
          {rating.contribution && (
            <div>
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted">
                Team contribution
              </p>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-secondary">
                <span>
                  Goal involvement:{" "}
                  <strong className="text-foreground">
                    {fmtShare(rating.contribution.goalInvolvement)}
                  </strong>
                </span>
                <span>
                  Goal share:{" "}
                  <strong className="text-foreground">
                    {fmtShare(rating.contribution.goalShare)}
                  </strong>
                </span>
                <span>
                  Assist share:{" "}
                  <strong className="text-foreground">
                    {fmtShare(rating.contribution.assistShare)}
                  </strong>
                </span>
                <span>
                  Save share:{" "}
                  <strong className="text-foreground">
                    {fmtShare(rating.contribution.saveShare)}
                  </strong>
                </span>
              </div>
              <p className="mt-1 text-[10px] text-muted">
                {rating.contribution.note}
              </p>
            </div>
          )}

          {/* MMR source */}
          {rating.mmr && (
            <div>
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted">
                MMR baseline
              </p>
              <p className="text-xs text-secondary">
                {rating.mmr.rating != null ? (
                  <>
                    Rating{" "}
                    <strong className="text-foreground">
                      {rating.mmr.rating}
                    </strong>{" "}
                    · {fmtNum(rating.mmr.percentile, 0)}pct of{" "}
                    {rating.mmr.qualifiedCount} rated players.
                  </>
                ) : (
                  "No official JWRL rating on record."
                )}
                {rating.mmr.ratedTeammates > 0 && rating.mmr.position && (
                  <>
                    {" "}
                    {rating.mmr.position === "highest" &&
                      "Highest-rated teammate."}
                    {rating.mmr.position === "joint-highest" &&
                      "Joint highest-rated teammate."}
                    {rating.mmr.position === "middle" &&
                      "Middle-rated teammate."}
                    {rating.mmr.position === "lowest" &&
                      "Lowest-rated teammate."}
                  </>
                )}
                <span className="block text-[10px] text-muted">
                  {rating.mmr.baseline === "current"
                    ? "Current MMR baseline (authoritative JWRL rating)."
                    : "Missing baseline."}{" "}
                  MMR is explanatory only and does not dictate play style.
                </span>
              </p>
            </div>
          )}

          {/* Coverage & sample */}
          <div>
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted">
              Sample & coverage
            </p>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-secondary">
              <span>Games: {rating.coverage.gamesPlayed}</span>
              <span>Series: {rating.coverage.seriesPlayed}</span>
              <span>
                Shooting% eligible:{" "}
                {rating.coverage.shootingEligible ? "Yes" : "No (<20 shots)"}
              </span>
              {rating.coverage.demoInflictedCoverage != null && (
                <span>
                  Demos inflicted: {rating.coverage.demoInflictedKnownGames}{" "}
                  games
                  {rating.coverage.demoInflictedCoverage < 1
                    ? ` (${Math.round(rating.coverage.demoInflictedCoverage * 100)}% coverage)`
                    : ""}
                </span>
              )}
              {rating.coverage.demoTakenCoverage != null && (
                <span>
                  Demos taken: {rating.coverage.demoTakenKnownGames} games
                  {rating.coverage.demoTakenCoverage < 1
                    ? ` (${Math.round(rating.coverage.demoTakenCoverage * 100)}% coverage)`
                    : ""}
                </span>
              )}
            </div>
          </div>

          {/* Methodology */}
          <div className="rounded-md border border-border/50 bg-muted/10 px-3 py-2">
            <p className="flex items-start gap-1.5 text-[10px] leading-relaxed text-muted">
              <Info className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
              <span>
                {overallMethodologyLine()} Individual combines Attack
                (goals/shots/shooting%), Creation (assists/goal involvement),
                and Defensive/physical (saves/demos) profiles. Per-game rates
                use a 5-game league prior; shooting % uses an attempt-based
                prior; assisted-teammate-goal share uses a 10-game prior. League
                comparisons use tie-aware percentiles over the full eligible
                population. Missing data is neutral, never zero. Sort uses the
                unrounded composite; the displayed Overall is rounded. Rating
                scale 50–100; model {OVERALL_CONFIG.modelVersion}.
              </span>
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
