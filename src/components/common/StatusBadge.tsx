/**
 * StatusBadge — standardized pill badge with semantic variants. Used for
 * match status, publication state, win/loss, qualification, and bracket
 * status. Always pairs text with color (never color alone).
 */
import { cn } from "@/lib/utils";

export type BadgeVariant =
  | "default"
  | "primary"
  | "success"
  | "warning"
  | "gold"
  | "destructive"
  | "muted";

const VARIANTS: Record<BadgeVariant, string> = {
  default: "border-border bg-card-2 text-secondary",
  primary: "border-primary/30 bg-primary/10 text-primary",
  success: "border-success/30 bg-success/15 text-success",
  warning: "border-warning/30 bg-warning/10 text-warning",
  gold: "border-gold/40 bg-gold/15 text-gold",
  destructive: "border-destructive/30 bg-destructive/10 text-destructive",
  muted: "border-border bg-muted/30 text-muted",
};

export interface StatusBadgeProps {
  children: React.ReactNode;
  variant?: BadgeVariant;
  className?: string;
}

export function StatusBadge({
  children,
  variant = "default",
  className,
}: StatusBadgeProps) {
  return (
    <span className={cn("badge", VARIANTS[variant], className)}>
      {children}
    </span>
  );
}

export default StatusBadge;
