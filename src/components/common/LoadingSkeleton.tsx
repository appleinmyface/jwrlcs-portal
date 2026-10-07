import { cn } from "@/lib/utils";

/**
 * LoadingSkeleton — branded skeleton matching final layouts.
 * Prevents blank pages during loading. aria-busy + aria-live.
 */
export default function LoadingSkeleton({
  className,
  rows = 6,
}: {
  className?: string;
  rows?: number;
}) {
  return (
    <div
      className={cn("space-y-3", className)}
      aria-busy="true"
      aria-live="polite"
    >
      <div className="h-8 w-48 animate-pulse rounded-md bg-muted/70" />
      <div className="space-y-2">
        {Array.from({ length: rows }).map((_, i) => (
          <div
            key={i}
            className="h-14 w-full animate-pulse rounded-md bg-muted/50"
          />
        ))}
      </div>
    </div>
  );
}
