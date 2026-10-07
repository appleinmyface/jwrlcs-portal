/**
 * SkeletonCard — branded skeleton matching surface-card dimensions.
 * Prevents layout shift during loading. aria-busy + aria-live.
 */
import { cn } from "@/lib/utils";

export interface SkeletonCardProps {
  className?: string;
  /** Show a header bar + rows to mimic a list/card. */
  rows?: number;
}

export function SkeletonCard({ className, rows = 3 }: SkeletonCardProps) {
  return (
    <div
      className={cn("surface-card p-4", className)}
      aria-busy="true"
      aria-live="polite"
    >
      <div className="mb-3 h-5 w-32 animate-pulse rounded bg-muted/70" />
      <div className="space-y-2">
        {Array.from({ length: rows }).map((_, i) => (
          <div
            key={i}
            className="h-10 w-full animate-pulse rounded-md bg-muted/50"
          />
        ))}
      </div>
    </div>
  );
}

export default SkeletonCard;
