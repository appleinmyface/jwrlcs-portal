/**
 * TeamPerformanceGrid — six team performance cards in a responsive 3×2 grid.
 *
 * First row: Combined Score, Goals For, Goals Against.
 * Second row: Assists, Saves, Shots.
 * Shooting Percentage is rendered as a separate context card (always total
 * goals / total shots, never averaged). Labels/values follow the selected
 * StatDisplayMode. Goals For/Against use authoritative game scores.
 */
import { cn } from "@/lib/utils";
import type { PerfStatCard } from "@/lib/league/statDisplay";

export interface TeamPerformanceGridProps {
  cards: PerfStatCard[];
  shootingPct: PerfStatCard;
  className?: string;
}

export function TeamPerformanceGrid({
  cards,
  shootingPct,
  className,
}: TeamPerformanceGridProps) {
  return (
    <div className={cn("grid grid-cols-2 gap-2 sm:grid-cols-3", className)}>
      {cards.map((c) => (
        <div
          key={c.key}
          className="rounded-md border border-border/60 bg-card-2 px-3 py-2.5"
        >
          <p className="text-[10px] uppercase tracking-wide text-muted">
            {c.label}
          </p>
          <p className="text-display text-lg font-bold tnum text-foreground">
            {c.value}
          </p>
        </div>
      ))}
      <div className="rounded-md border border-primary/30 bg-primary/10 px-3 py-2.5">
        <p className="text-[10px] uppercase tracking-wide text-primary">
          {shootingPct.label}
        </p>
        <p className="text-display text-lg font-bold tnum text-cyan-bright">
          {shootingPct.value}
        </p>
      </div>
    </div>
  );
}
