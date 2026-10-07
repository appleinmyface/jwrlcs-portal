/**
 * ResponsiveTable — wrapper that provides horizontal scrolling only for the
 * table itself on narrow viewports, without page-level overflow.
 * Sticky header support via the `stickyHeader` prop.
 */
import { cn } from "@/lib/utils";

export interface ResponsiveTableProps {
  children: React.ReactNode;
  className?: string;
  stickyHeader?: boolean;
}

export function ResponsiveTable({
  children,
  className,
  stickyHeader = false,
}: ResponsiveTableProps) {
  return (
    <div className={cn("scroll-x rounded-lg border border-border", className)}>
      <table
        className={cn(
          "w-full border-collapse text-sm",
          stickyHeader && "[&_thead_th]:sticky [&_thead_th]:top-0",
        )}
      >
        {children}
      </table>
    </div>
  );
}

export default ResponsiveTable;
