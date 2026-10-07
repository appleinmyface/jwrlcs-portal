/**
 * RankMovementBadge — animated +1 / -2 rank-position indicator for the Stats
 * leaderboard cards.
 *
 * Tracks each player/team's rank position within a single category across
 * renders. When the sorted order changes (filters, sort direction, mode
 * toggle, or a data refresh after an admin import), the delta is shown with a
 * one-shot pop animation. Positive delta = moved up (success); negative =
 * moved down (destructive). New entries and no-change positions render
 * nothing. Honors prefers-reduced-motion via the global CSS rule.
 *
 * Uses semantic design tokens only (text-success / text-destructive). No raw
 * colors. Pure presentation + a small position-tracking hook; no network.
 */
import { useEffect, useRef, useState } from "react";
import { TrendingUp, TrendingDown } from "lucide-react";
import { cn } from "@/lib/utils";

export interface RankMovement {
  /** positive = improved (moved up), negative = moved down, 0 = unchanged/new */
  delta: number;
  currentRank: number;
  previousRank: number | null;
}

/**
 * Track per-entry rank movements across renders for one ranked list.
 *
 * @param listKey  Stable key that invalidates the tracker when the list
 *                 identity changes (e.g. the category key or entity). When it
 *                 changes, previous positions are cleared so deltas reset.
 * @param rankedIds  The ids of the ranked entries in rank order (1st first).
 * @returns Map<id, RankMovement>. New entries have delta 0.
 */
export function useRankMovements(
  listKey: string,
  rankedIds: string[],
): Map<string, RankMovement> {
  const prevRef = useRef<Map<string, number>>(new Map());
  const [movements, setMovements] = useState<Map<string, RankMovement>>(
    new Map(),
  );

  useEffect(() => {
    const prev = prevRef.current;
    const next = new Map<string, number>();
    const out = new Map<string, RankMovement>();
    rankedIds.forEach((id, idx) => {
      const currentRank = idx + 1;
      next.set(id, currentRank);
      const previousRank = prev.has(id) ? prev.get(id)! : null;
      const delta = previousRank == null ? 0 : previousRank - currentRank;
      out.set(id, { delta, currentRank, previousRank });
    });
    prevRef.current = next;
    setMovements(out);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listKey, rankedIds.join("|")]);

  return movements;
}

export interface RankMovementBadgeProps {
  movement: RankMovement | undefined;
  className?: string;
}

export function RankMovementBadge({
  movement,
  className,
}: RankMovementBadgeProps) {
  if (!movement || movement.delta === 0) return null;
  const up = movement.delta > 0;
  const label = up
    ? `Up ${movement.delta} position${movement.delta === 1 ? "" : "s"}`
    : `Down ${-movement.delta} position${movement.delta === -1 ? "" : "s"}`;
  return (
    <span
      key={`${movement.currentRank}-${movement.delta}`}
      className={cn(
        "inline-flex items-center gap-0.5 rounded px-1 py-px text-[10px] font-bold tnum animate-rank-pop",
        up
          ? "bg-success/10 text-success"
          : "bg-destructive/10 text-destructive",
        className,
      )}
      role="img"
      aria-label={label}
      title={label}
    >
      {up ? (
        <TrendingUp className="h-2.5 w-2.5" aria-hidden="true" />
      ) : (
        <TrendingDown className="h-2.5 w-2.5" aria-hidden="true" />
      )}
      {up ? `+${movement.delta}` : movement.delta}
    </span>
  );
}
