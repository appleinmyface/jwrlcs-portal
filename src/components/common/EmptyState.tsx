import { Inbox } from "lucide-react";
import { cn } from "@/lib/utils";

type EmptyAccent = "default" | "primary" | "purple" | "gold" | "warning";

const ACCENT_ICON: Record<EmptyAccent, string> = {
  default: "text-muted",
  primary: "text-primary",
  purple: "text-purple",
  gold: "text-gold",
  warning: "text-warning",
};

const ACCENT_GLOW: Record<EmptyAccent, string> = {
  default: "",
  primary: "light-cyan",
  purple: "light-purple",
  gold: "light-gold",
  warning: "light-danger",
};

interface EmptyStateProps {
  title: string;
  message?: string;
  icon?: React.ComponentType<{ className?: string }>;
  /** Compact variant for inline / sidebar empty states (e.g. empty Group B). */
  compact?: boolean;
  accent?: EmptyAccent;
  /** Optional contextual link rendered below the message. */
  link?: { label: string; to: string };
  className?: string;
}

/**
 * EmptyState — branded empty condition with an icon and explanatory text.
 *
 * Uses a normal-flow vertical flex layout so the icon, heading and
 * description all share the same centered horizontal axis. The icon sits in a
 * fixed square grid wrapper (display: grid; place-items: center) so it never
 * drifts off-center, regardless of message length.
 */
export default function EmptyState({
  title,
  message,
  icon: Icon = Inbox,
  compact = false,
  accent = "default",
  link,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "relative flex flex-col items-center justify-center overflow-hidden rounded-xl border border-dashed border-border bg-card/40 text-center",
        compact ? "px-5 py-8" : "px-6 py-14",
        className,
      )}
    >
      {/* Decorative accent glow */}
      <div
        className={cn(
          "pointer-events-none absolute inset-0 opacity-60",
          ACCENT_GLOW[accent],
        )}
        aria-hidden="true"
      />
      {/* Icon wrapper — fixed square, grid-centered, non-shrinking */}
      <div className="relative grid h-12 w-12 shrink-0 place-items-center">
        <Icon
          className={cn("block h-9 w-9", ACCENT_ICON[accent])}
          aria-hidden="true"
        />
      </div>
      <p className="relative mt-3 text-base font-semibold text-foreground">
        {title}
      </p>
      {message && (
        <p
          className={cn(
            "relative mx-auto mt-1.5 max-w-md text-sm text-muted",
            compact && "mt-1",
          )}
        >
          {message}
        </p>
      )}
      {link && (
        <a
          href={link.to}
          className="relative mt-3 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
        >
          {link.label}
        </a>
      )}
    </div>
  );
}
