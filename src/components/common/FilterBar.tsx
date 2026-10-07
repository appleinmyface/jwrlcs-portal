/**
 * FilterBar — compact responsive toolbar for search + filters + sort.
 *
 * Desktop: single-row toolbar; search gets the most width, filters sized to
 * content, sort on the right. Clear Filters appears only when active.
 * Mobile: search remains visible; a "Filters" button toggles a collapsible
 * panel for secondary controls. 44px mobile targets, opaque dropdowns.
 */
import { useState, type ReactNode } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import { cn } from "@/lib/utils";

export interface FilterBarProps {
  /** Primary search input (rendered inline, always visible). */
  search?: ReactNode;
  /** Inline filter controls shown on desktop, collapsed on mobile. */
  inlineControls?: ReactNode;
  /** Sort control, always visible on the right. */
  sort?: ReactNode;
  /** Clear-filters action, shown only when filters are active. */
  onClear?: () => void;
  /** Active filter count for the mobile badge. */
  activeCount?: number;
  className?: string;
}

export function FilterBar({
  search,
  inlineControls,
  sort,
  onClear,
  activeCount = 0,
  className,
}: FilterBarProps) {
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const hasInline = !!inlineControls;

  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex flex-wrap items-center gap-2">
        {search && <div className="min-w-[180px] flex-1">{search}</div>}
        {/* Desktop inline controls */}
        {hasInline && (
          <div className="hidden flex-wrap items-center gap-2 lg:flex">
            {inlineControls}
          </div>
        )}
        <div className="flex items-center gap-2">
          {sort}
          {/* Mobile filters toggle */}
          {hasInline && (
            <button
              type="button"
              onClick={() => setMobileFiltersOpen((v) => !v)}
              aria-expanded={mobileFiltersOpen}
              className="touch-target inline-flex items-center gap-1.5 rounded-md border border-border bg-card-2 px-3 py-1.5 text-xs font-semibold text-secondary hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Filters
              {activeCount > 0 && (
                <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
                  {activeCount}
                </span>
              )}
            </button>
          )}
          {onClear && activeCount > 0 && (
            <button
              type="button"
              onClick={onClear}
              className="touch-target inline-flex items-center gap-1 rounded-md border border-border bg-card-2 px-2.5 py-1.5 text-xs font-medium text-muted hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="h-3 w-3" /> Clear
            </button>
          )}
        </div>
      </div>
      {/* Mobile collapsible filters */}
      {hasInline && mobileFiltersOpen && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card-2 p-3 lg:hidden">
          {inlineControls}
        </div>
      )}
    </div>
  );
}

export default FilterBar;
