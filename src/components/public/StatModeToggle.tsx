/**
 * StatModeToggle — reusable Per Game / Totals segmented control.
 *
 * Per Game is the default everywhere. A single shared vocabulary
 * ("perGame" | "totals") is used across Player Profile, Players directory,
 * and Statistics. Keyboard-operable (role="group" + aria-pressed buttons).
 */
import { cn } from "@/lib/utils";
import type { StatDisplayMode } from "@/lib/league/statDisplay";

export interface StatModeToggleProps {
  value: StatDisplayMode;
  onChange: (mode: StatDisplayMode) => void;
  label?: string;
  className?: string;
}

export function StatModeToggle({
  value,
  onChange,
  label = "Mode",
  className,
}: StatModeToggleProps) {
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <span className="hidden text-[10px] font-semibold uppercase tracking-wide text-muted sm:inline">
        {label}
      </span>
      <div
        className="inline-flex rounded-md border border-border bg-card-2 p-0.5"
        role="group"
        aria-label={label}
      >
        {(["perGame", "totals"] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => onChange(m)}
            aria-pressed={value === m}
            className={cn(
              "touch-target rounded px-3 py-1.5 text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              value === m
                ? "bg-primary text-primary-foreground"
                : "text-muted hover:text-foreground",
            )}
          >
            {m === "perGame" ? "Per Game" : "Totals"}
          </button>
        ))}
      </div>
    </div>
  );
}
