/**
 * PlayerRatingCards — Offensive / Defensive / Playmaker rating cards (/100) for
 * PlayerProfile. Three coordinated cards shown full-width near the player's
 * season summary.
 *
 * Reuses the shared award scoring (via `computePlayerRatings`) — no second
 * formula. Each rating maps to its corresponding award race and reads the
 * effective weights, demolition mode, and supporting metrics from the shared
 * result.
 *
 * Visible hierarchy per card:
 *  - Rating title.
 *  - Large numerical rating with /100.
 *  - League rank and qualified-player count.
 *  - Games and series sampled.
 *  - A few readable supporting statistics.
 *  - Expandable "How this rating is calculated" disclosure (weights, metric
 *    directions, demolition mode, and eligibility read from the SAME config the
 *    calculation uses).
 *
 * Developing/unavailable explanations stay visible without expansion; available
 * supporting statistics remain visible when a comparative rating is developing.
 * Genuine zeros are preserved; unavailable values show "—". "Saves per 100
 * opponent shots" is labeled accurately — it is not an individual save %.
 * Uses semantic design tokens only. Three cards where space permits, stacked on
 * smaller screens. Full precision is kept in the calculation; rounding happens
 * here for display.
 */
import { useState } from "react";
import { Info, Target, Shield, Zap } from "lucide-react";
import { cn } from "@/lib/utils";
import { fmtNum, fmtPct } from "@/lib/league/publicStatsHelpers";
import {
  computePlayerRatings,
  PLAYER_RATING_CATEGORIES,
  type PlayerRatingCategory,
  type PlayerRatingResult,
  type PlayerRatingSupportStat,
} from "@/lib/league/playerRating";
import type { AwardMetricKey } from "@/lib/league/awardRaceConfig";
import type {
  PublicSnapshot,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";

function fmtRating(r: number | null): string {
  if (r == null || !Number.isFinite(r)) return "—";
  return fmtNum(r, 1);
}

/**
 * Format a supporting-stat value with its actual units. Percentages use one
 * decimal; per-game rates use two decimals; "Saves per 100 Opponent Shots" is a
 * ratio expressed without a unit suffix (it is not an individual save %).
 */
function fmtStatValue(key: AwardMetricKey, v: number | null): string {
  if (v == null || !Number.isFinite(v)) return "—";
  switch (key) {
    case "shootingPct":
    case "shareTeamGoalsAssists":
    case "shareTeamAssists":
    case "shareTeamSaves":
    case "teamWinPct":
    case "teamGoalsAssistedPct":
      return fmtPct(v);
    default:
      return fmtNum(v, 2);
  }
}

/** Map a metric key to its unit suffix for the supporting-stat display. */
function statUnit(key: AwardMetricKey): string {
  switch (key) {
    case "shootingPct":
    case "shareTeamGoalsAssists":
    case "shareTeamAssists":
    case "shareTeamSaves":
    case "teamWinPct":
    case "teamGoalsAssistedPct":
      return "%";
    case "savesPer100OpponentShots":
      // A team-opportunity ratio, not an individual save %. No unit suffix.
      return "";
    default:
      return "/game";
  }
}

/** Resolve the metric key for a support stat from its label + effective set. */
function keyForStat(
  stat: PlayerRatingSupportStat,
  result: PlayerRatingResult,
): AwardMetricKey | null {
  const match = result.effectiveMetrics.find((m) => m.label === stat.label);
  return match ? match.key : null;
}

function directionLabel(direction: "higher" | "lower"): string {
  return direction === "lower" ? "lower is better" : "higher is better";
}

function categoryIcon(category: PlayerRatingCategory) {
  switch (category) {
    case "offensive":
      return Target;
    case "defensive":
      return Shield;
    case "playmaker":
      return Zap;
  }
}

function RatingCard({ result }: { result: PlayerRatingResult }) {
  const [open, setOpen] = useState(false);
  const def = PLAYER_RATING_CATEGORIES.find(
    (c) => c.category === result.category,
  )!;
  const Icon = categoryIcon(result.category);
  const rated = result.status === "rated" && result.rating != null;
  const hasSample = result.games > 0;

  return (
    <section className="rounded-lg border border-border bg-card-grad card-edge p-4 sm:p-5">
      {/* Title */}
      <div className="mb-3 flex items-center gap-2">
        <Icon className="h-4 w-4 text-primary" aria-hidden="true" />
        <h3 className="text-display text-sm font-bold text-foreground sm:text-base">
          {def.title}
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

      {/* League rank and qualified-player count */}
      {rated && result.rank != null && result.qualifiedPopulation > 0 ? (
        <p className="mt-1 text-xs text-muted">
          Rank {result.rank} of {result.qualifiedPopulation} qualified players
        </p>
      ) : (
        <p className="mt-1 text-xs leading-relaxed text-muted">
          {result.reason ?? "Rating developing"}
        </p>
      )}

      {/* Games and series sampled */}
      {hasSample && (
        <p className="mt-2 text-[11px] text-muted">
          {result.games} games · {result.series} series sampled
        </p>
      )}

      {/* Readable supporting statistics (visible whenever there is a sample,
          even when the comparative rating is developing). */}
      {hasSample && result.supportStats.length > 0 && (
        <dl className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
          {result.supportStats.map((stat) => {
            const key = keyForStat(stat, result);
            return (
              <div
                key={stat.label}
                className="rounded-md border border-border/60 bg-card-2 px-3 py-2"
              >
                <p className="text-[10px] uppercase tracking-wide text-muted">
                  {stat.label}
                </p>
                <p className="mt-0.5 text-display text-base font-bold tnum text-foreground">
                  {key ? fmtStatValue(key, stat.value) : "—"}
                  {key && statUnit(key) && (
                    <span className="ml-1 text-[10px] font-normal text-muted">
                      {statUnit(key)}
                    </span>
                  )}
                </p>
              </div>
            );
          })}
        </dl>
      )}

      {/* Expandable "How this rating is calculated" disclosure — weights,
          metric directions, demolition mode, and eligibility live here. */}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="mt-3 flex w-full items-center justify-between gap-2 border-t border-border/50 pt-2 text-[11px] font-semibold text-foreground/90 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-expanded={open}
        aria-controls={`player-rating-${result.category}-scoring`}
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
          id={`player-rating-${result.category}-scoring`}
          className="mt-2 space-y-1.5 text-[11px] leading-relaxed text-muted"
        >
          <p>{def.description}</p>
          <p>
            A relative statistical rating from published, completed
            regular-season games only (playoffs, exhibitions, draft, and
            spectator matches are excluded). Each game is counted once. Ratings
            compare qualified players across the selected season — they are not
            opponent-adjusted ratings or percentages of games won. The
            team-relative Star Player score is a separate calculation and does
            not supply this rating.
          </p>
          <p>
            The rating is a weighted sum of tie-aware percentiles within the
            league-wide qualified population (both groups). Lower-is-better
            metrics invert the percentile; identical values are neutral at 50. A
            higher score is better for all three ratings.
          </p>
          <p className="font-semibold text-foreground/90">
            Weighted metrics (sum to 100)
            {result.includesDemos ? " — demolition component included" : ""}
          </p>
          <ul className="space-y-0.5 pl-3">
            {result.effectiveMetrics.map((m) => (
              <li key={m.key}>
                {m.label} — {m.weight}% weight · {directionLabel(m.direction)}
              </li>
            ))}
          </ul>
          <p>
            Eligibility requires ≥{def.category === "playmaker" ? 10 : 10} games
            across ≥3 distinct series, plus each category's additional
            shot-volume, measured-data, and comparison-population requirements.
            The three ratings are evaluated independently — a player can qualify
            for one while another stays developing. Missing data is never
            replaced with zero and weights are never redistributed.
          </p>
          {result.category === "defensive" && (
            <p>
              "Saves per 100 opponent shots" is a team-opportunity measure
              (player saves ÷ opposing team shots), not an individual goalkeeper
              save percentage. Saves and team defensive stats are statistical
              indicators — they do not isolate individual defensive quality.
            </p>
          )}
        </div>
      )}
    </section>
  );
}

export interface PlayerRatingCardsProps {
  playerId: string;
  snapshot: PublicSnapshot;
  indexes: SnapshotIndexes;
}

/**
 * Compute the three ratings from the shared award scoring and render the cards.
 * Kept as a self-contained component so PlayerProfile mounts it with just the
 * player id + snapshot; the calculation is memoized inside.
 */
export function PlayerRatingCards({
  playerId,
  snapshot,
  indexes,
}: PlayerRatingCardsProps) {
  const ratings = computePlayerRatings(playerId, snapshot, indexes);
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
      {ratings.map((r) => (
        <RatingCard key={r.category} result={r} />
      ))}
    </div>
  );
}
