import { cn } from "@/lib/utils";

/** Compact green/red result badge for last-three form (W,L). */
export default function ResultBadge({
  result,
  className,
}: {
  result: string;
  className?: string;
}) {
  const isWin = result.toUpperCase() === "W";
  return (
    <span
      className={cn(
        "inline-flex h-5 w-5 items-center justify-center rounded text-[10px] font-bold tnum font-display",
        isWin
          ? "bg-success/20 text-success"
          : "bg-destructive/20 text-destructive",
        className,
      )}
      aria-label={isWin ? "Win" : "Loss"}
    >
      {result.toUpperCase()}
    </span>
  );
}
