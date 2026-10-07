/**
 * MetricCard — compact context metric (label + big value + optional icon).
 * Used for season snapshot counts, profile context cards, etc. Supports an
 * accent color (primary, purple, gold, electric-blue) for visual distinction.
 *
 * Visual 2.0: colored icon container, gradient top-edge accent, soft radial
 * glow, and a visible hover response.
 */
import { cn } from "@/lib/utils";

type MetricAccent =
  | "primary"
  | "purple"
  | "gold"
  | "electric-blue"
  | "success"
  | "warning"
  | "default";

const ACCENTS: Record<MetricAccent, string> = {
  primary: "text-primary",
  purple: "text-purple",
  gold: "text-gold",
  "electric-blue": "text-electric-blue",
  success: "text-success",
  warning: "text-warning",
  default: "text-foreground",
};

const ICON_BG: Record<MetricAccent, string> = {
  primary: "bg-primary/15 text-primary",
  purple: "bg-purple/15 text-purple",
  gold: "bg-gold/15 text-gold",
  "electric-blue": "bg-electric-blue/15 text-electric-blue",
  success: "bg-success/15 text-success",
  warning: "bg-warning/15 text-warning",
  default: "bg-muted/30 text-muted",
};

const EDGE: Record<MetricAccent, string> = {
  primary: "edge-accent-cyan",
  purple: "edge-accent-purple",
  gold: "edge-accent-gold",
  "electric-blue": "edge-accent-blue",
  success: "edge-accent-green",
  warning: "edge-accent-gold",
  default: "",
};

export interface MetricCardProps {
  label: string;
  value: string | number;
  icon?: React.ComponentType<{ className?: string }>;
  iconClass?: string;
  className?: string;
  accent?: MetricAccent;
}

export function MetricCard({
  label,
  value,
  icon: Icon,
  iconClass,
  className,
  accent = "default",
}: MetricCardProps) {
  return (
    <div
      className={cn(
        "group relative overflow-hidden rounded-lg border border-border/60 bg-card-2 px-3.5 py-3 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/30",
        EDGE[accent],
        className,
      )}
    >
      <dt className="flex items-center gap-2 text-micro text-muted">
        {Icon && (
          <span
            className={cn(
              "inline-flex h-6 w-6 items-center justify-center rounded-md",
              ICON_BG[accent],
            )}
          >
            <Icon className={cn("h-3.5 w-3.5", iconClass)} aria-hidden="true" />
          </span>
        )}
        {label}
      </dt>
      <dd
        className={cn(
          "mt-1.5 text-display text-xl font-bold tnum sm:text-2xl",
          "animate-value-pop",
          ACCENTS[accent],
        )}
      >
        {value}
      </dd>
    </div>
  );
}

export default MetricCard;
