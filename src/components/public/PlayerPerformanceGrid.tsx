/**
 * PlayerPerformanceGrid — six performance cards in a responsive 3×2 grid.
 *
 * First row: Score, Goals, Assists. Second row: Saves, Shots, Shooting %.
 * Labels/values follow the selected StatDisplayMode. Shooting % is always
 * total goals / total shots (never averaged). No NaN/Infinity.
 */
import { cn } from "@/lib/utils";
import type { PerfStatCard } from "@/lib/league/statDisplay";

export interface PlayerPerformanceGridProps {
  cards: PerfStatCard[];
  className?: string;
}

export function PlayerPerformanceGrid({
  cards,
  className,
}: PlayerPerformanceGridProps) {
  return (
    <div className={cn("grid grid-cols-2 gap-2 sm:grid-cols-3", className)}>
      {cards.map((c) => (
        <div
          key={c.key}
          className="rounded-lg border border-border/60 bg-card-2 px-3 py-3 text-center"
        >
          <p className="text-display text-lg font-bold tnum text-foreground sm:text-xl">
            {c.value}
          </p>
          <p className="mt-0.5 text-micro text-muted">{c.label}</p>
        </div>
      ))}
    </div>
  );
}
