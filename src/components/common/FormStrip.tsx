/**
 * FormStrip — compact last-five W/L result strip. Encodes result with both
 * color and the W/L letter (never color alone). Reused on player cards, team
 * cards, standings, and profiles.
 */
import { cn } from "@/lib/utils";

export interface FormStripProps {
  results: ("W" | "L")[];
  className?: string;
  size?: "sm" | "md";
}

export function FormStrip({ results, className, size = "sm" }: FormStripProps) {
  if (results.length === 0) return null;
  const cell = size === "md" ? "h-6 w-6 text-[11px]" : "h-5 w-5 text-[10px]";
  return (
    <div className={cn("flex items-center gap-1", className)}>
      {results.map((r, i) => (
        <span
          key={i}
          className={cn(
            "inline-flex items-center justify-center rounded font-bold tnum",
            cell,
            r === "W"
              ? "bg-success/20 text-success"
              : "bg-destructive/20 text-destructive",
          )}
          aria-label={r === "W" ? "Win" : "Loss"}
        >
          {r}
        </span>
      ))}
    </div>
  );
}

export default FormStrip;
