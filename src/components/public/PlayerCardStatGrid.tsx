/**
 * PlayerCardStatGrid — compact 3×2 performance grid for player cards.
 *
 * Shows Score/G, Goals/G, Assists/G, Saves/G, Shots/G, Shot % in per-game
 * mode, or the totals equivalents in totals mode. Games Played is a small
 * context label above the grid, not one of the six cells.
 */
import { cn } from "@/lib/utils";
import type { PerfStatCard } from "@/lib/league/statDisplay";

export interface PlayerCardStatGridProps {
  cards: PerfStatCard[];
  className?: string;
}

export function PlayerCardStatGrid({
  cards,
  className,
}: PlayerCardStatGridProps) {
  return (
    <div
      className={cn(
        "grid grid-cols-3 gap-px overflow-hidden border-y border-border bg-border/40",
        className,
      )}
    >
      {cards.map((c) => (
        <div key={c.key} className="bg-card-grad px-2 py-2 text-center">
          <p className="text-display text-sm font-bold tnum text-foreground">
            {c.value}
          </p>
          <p className="text-micro text-muted">{c.label}</p>
        </div>
      ))}
    </div>
  );
}
