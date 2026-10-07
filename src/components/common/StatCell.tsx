/**
 * StatCell — a single performance statistic cell (label + value).
 * Compact, centered, used inside performance grids and leaderboard cards.
 */
import { cn } from "@/lib/utils";

export interface StatCellProps {
  label: string;
  value: string;
  className?: string;
  accent?: boolean;
}

export function StatCell({
  label,
  value,
  className,
  accent = false,
}: StatCellProps) {
  return (
    <div
      className={cn(
        "rounded-md border border-border/60 bg-card-2 px-2.5 py-2 text-center",
        className,
      )}
    >
      <p
        className={cn(
          "text-display text-base font-bold tnum sm:text-lg",
          accent ? "text-primary" : "text-foreground",
        )}
      >
        {value}
      </p>
      <p className="mt-0.5 text-micro text-muted">{label}</p>
    </div>
  );
}

export default StatCell;
