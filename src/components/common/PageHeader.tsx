import { cn } from "@/lib/utils";

interface PageHeaderProps {
  title: string;
  description?: string;
  eyebrow?: string;
  actions?: React.ReactNode;
  className?: string;
}

/**
 * PageHeader — the single page-level H1 for each route. The global shell no
 * longer renders a duplicate title, so this owns the one H1 per page.
 *
 * Visual 2.0: open composition with a localized cyan→purple light behind the
 * title and a thin gradient divider, rather than another full card rectangle.
 * Entrance animation is applied by the page container.
 */
export default function PageHeader({
  title,
  description,
  eyebrow,
  actions,
  className,
}: PageHeaderProps) {
  return (
    <div className={cn("relative mb-6 sm:mb-8", className)}>
      {/* Localized lighting behind the heading — open, not a card */}
      <div
        className="pointer-events-none absolute -inset-x-4 -top-4 bottom-0 -z-10 opacity-70"
        aria-hidden="true"
      >
        <div className="absolute inset-0 bg-hero-glow" />
      </div>
      <div className="flex flex-col gap-3 pb-5 sm:pb-6 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          {eyebrow && <p className="section-label mb-2">{eyebrow}</p>}
          <h1 className="text-page-title text-foreground">{title}</h1>
          {description && (
            <p className="mt-1.5 max-w-2xl text-sm text-muted">{description}</p>
          )}
        </div>
        {actions && (
          <div className="flex flex-wrap items-center gap-2">{actions}</div>
        )}
      </div>
      {/* Thin gradient divider */}
      <div
        className="h-px w-full bg-gradient-to-r from-primary/40 via-purple/20 to-transparent"
        aria-hidden="true"
      />
    </div>
  );
}
