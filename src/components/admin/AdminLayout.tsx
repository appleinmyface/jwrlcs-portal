/**
 * AdminLayout — redesigned admin shell.
 *
 * Stable two-column application shell:
 *   - Left: fixed-width sidebar (264px expanded / 76px collapsed) using
 *     position: sticky + height: 100dvh so it never overlaps main content.
 *   - Right: main column (minmax(0, 1fr)) containing the sticky header and
 *     scrollable page content.
 *
 * The sidebar and main column are independent, non-overlapping stacking
 * contexts. No absolute positioning, negative margins, or translate
 * transforms are used for the primary shell structure.
 *
 * Below 1024px the desktop sidebar is removed and an off-canvas drawer is
 * used instead; the main column then uses the full viewport width.
 */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Menu,
  X,
  Home,
  RefreshCw,
  AlertTriangle,
  FlaskConical,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/supabase/auth";
import { isQaStaging } from "@/lib/qaEnv";
import { getActiveProject, getActiveProjectRef } from "@/lib/supabase/config";
import AdminSidebar, { useCollapsed } from "@/components/admin/AdminSidebar";
import AdminCommandMenu from "@/components/admin/AdminCommandMenu";
import AdminBreadcrumbs from "@/components/admin/AdminBreadcrumbs";
import AdminAccountMenu from "@/components/admin/AdminAccountMenu";

export default function AdminLayout({
  children,
  title,
  subtitle,
  actions,
  onRefresh,
}: {
  children: React.ReactNode;
  title?: string;
  subtitle?: string;
  /** Page-specific header actions (e.g. Create Season button). */
  actions?: React.ReactNode;
  /** Optional refresh handler; shows a Refresh button when provided. */
  onRefresh?: () => void;
}) {
  const { status } = useAuth();
  const { collapsed, setCollapsed } = useCollapsed();
  const [mobileOpen, setMobileOpen] = useState(false);

  const pageTitle = title ?? "Dashboard";

  // Body scroll lock for mobile drawer
  useEffect(() => {
    if (mobileOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [mobileOpen]);

  const sidebarW = collapsed ? 76 : 264;
  const project = getActiveProject();
  const isProduction = project === "production";

  return (
    <div
      className="admin-shell min-h-screen bg-app lg:grid lg:grid-cols-[var(--admin-sidebar-w)_minmax(0,1fr)]"
      style={{ ["--admin-sidebar-w" as string]: `${sidebarW}px` }}
    >
      <AdminCommandMenu />

      {/* Desktop sidebar — sticky, full height, in its own grid column */}
      <aside
        className="sticky top-0 z-30 hidden h-dvh border-r border-sidebar-border bg-sidebar-background lg:block"
        style={{ width: sidebarW }}
      >
        <AdminSidebar collapsed={collapsed} onToggleCollapse={setCollapsed} />
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-[99999] lg:hidden">
          <div
            className="absolute inset-0 bg-black/60"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <div className="absolute inset-y-0 left-0 w-72 max-w-[85vw] border-r border-sidebar-border bg-sidebar-background shadow-dialog">
            <div className="flex items-center justify-between border-b border-sidebar-border px-4 py-3">
              <span className="text-sm font-bold text-foreground">Menu</span>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation"
                className="touch-target rounded-md p-2 text-foreground hover:bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="h-[calc(100%-49px)] overflow-y-auto">
              <AdminSidebar
                collapsed={false}
                onToggleCollapse={setCollapsed}
                onNavigate={() => setMobileOpen(false)}
                mobile
              />
            </div>
          </div>
        </div>
      )}

      {/* Main column — occupies the second grid track. Never under sidebar. */}
      <div className="flex min-w-0 flex-col">
        {/* Sticky header — confined to main column. Uses min-height + vertical
            padding (not a fixed height) so the breadcrumb + title flex column
            never clips against the top edge. overflow stays visible so focus
            rings and dropdowns render correctly. */}
        <header className="sticky top-0 z-20 flex min-h-[72px] items-center justify-between gap-3 border-b border-border bg-background/90 px-4 pl-safe pr-safe pt-safe py-3 backdrop-blur-md sm:px-6">
          {/* Left: mobile menu + breadcrumb + title */}
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
              aria-expanded={mobileOpen}
              className="touch-target rounded-md p-2 text-foreground hover:bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex min-w-0 flex-col gap-1">
              <AdminBreadcrumbs />
              <h1 className="text-page-title truncate text-foreground">
                {pageTitle}
              </h1>
              {subtitle && (
                <p className="hidden truncate text-xs text-muted sm:block">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          {/* Right: contextual actions + env badge + website home + account */}
          <div className="flex shrink-0 items-center gap-2.5">
            {actions}
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                aria-label="Refresh"
                className="touch-target inline-flex items-center justify-center rounded-lg border border-border bg-elevated p-2 text-secondary transition-colors hover:border-primary/40 hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
              </button>
            )}

            {/* Compact environment badge (QA only) */}
            {isQaStaging && (
              <span
                className={cn(
                  "hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide sm:inline-flex",
                  isProduction
                    ? "border-destructive/40 bg-destructive/10 text-destructive"
                    : "border-warning/40 bg-warning/10 text-warning",
                )}
                title={`Project: ${getActiveProjectRef()}`}
              >
                {isProduction ? (
                  <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <FlaskConical className="h-3 w-3" aria-hidden="true" />
                )}
                {isProduction ? "Production" : "QA Staging"}
              </span>
            )}

            <Link
              to="/"
              className="touch-target inline-flex items-center gap-1.5 rounded-lg border border-border bg-elevated px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:border-primary/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Home className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Website Home</span>
            </Link>

            <AdminAccountMenu />
          </div>
        </header>

        {/* Main content */}
        <main className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {status === "loading" ? (
            <div className="flex items-center justify-center py-20 text-muted">
              Loading…
            </div>
          ) : (
            children
          )}
        </main>
      </div>
    </div>
  );
}
