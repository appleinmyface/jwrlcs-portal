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
 * Below 1024px the desktop sidebar is removed entirely and a FULL-SCREEN,
 * opaque AdminMobileMenu is used instead (never a narrow left drawer, an
 * icon rail, or a translated sidebar). The compact mobile header shows only
 * the JWRLCS emblem (home link), the "Admin" identity, and a labeled Menu
 * control; the full page title is rendered in the content below the header
 * so it never collides with icons.
 */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Menu, Home, RefreshCw } from "lucide-react";
import "./admin-shell.css";
import { useAuth } from "@/lib/supabase/auth";
import AdminSidebar, { useCollapsed } from "@/components/admin/AdminSidebar";
import AdminCommandMenu from "@/components/admin/AdminCommandMenu";
import AdminBreadcrumbs from "@/components/admin/AdminBreadcrumbs";
import AdminAccountMenu from "@/components/admin/AdminAccountMenu";
import AdminMobileMenu from "@/components/admin/AdminMobileMenu";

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

  // Body scroll lock for the full-screen mobile menu.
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

  // Auto-close the mobile menu when resizing up to the desktop breakpoint.
  useEffect(() => {
    const mql = window.matchMedia("(min-width: 1024px)");
    const onChange = (e: MediaQueryListEvent) => {
      if (e.matches) setMobileOpen(false);
    };
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, []);

  const sidebarW = collapsed ? 76 : 264;

  return (
    <>
      <a href="#admin-content" className="admin-skip">Skip to page content</a>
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

      {/* Full-screen opaque mobile menu (replaces the old left drawer) */}
      <AdminMobileMenu open={mobileOpen} onClose={() => setMobileOpen(false)} />

      {/* Main column — occupies the second grid track. Never under sidebar. */}
      <div className="flex min-w-0 flex-col">
        {/*
          Compact mobile header (< 1024px): emblem (home link) + Admin
          identity on the left, Menu control on the right. The full page
          title lives in the content below so it never collides with the
          icons. On >= lg the desktop title row takes over.
        */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-2 border-b border-border bg-background/90 pl-safe pr-safe pt-safe backdrop-blur-md lg:hidden">
          <Link
            to="/"
            aria-label="JWRLCS home"
            className="flex min-w-0 items-center gap-2.5 rounded-md p-1 -m-1 text-foreground transition-colors hover:bg-muted/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-md border border-primary/30 bg-elevated">
              <img
                src="/logo.svg"
                alt=""
                className="h-full w-full object-contain p-0.5"
              />
            </span>
            <span className="flex min-w-0 flex-col leading-tight">
              <span className="text-display text-sm font-bold text-foreground">
                JWRLCS
              </span>
              <span className="text-[10px] font-semibold uppercase tracking-widest text-primary">
                Admin
              </span>
            </span>
          </Link>

          <div className="flex shrink-0 items-center gap-1.5">
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                aria-label="Refresh"
                className="touch-target inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-elevated text-secondary transition-colors hover:border-primary/40 hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open admin menu"
              aria-expanded={mobileOpen}
              className="touch-target inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-elevated px-3 text-sm font-semibold text-foreground transition-colors hover:border-primary/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
              <span className="sm:hidden">Menu</span>
            </button>
          </div>
        </header>

        {/* Desktop sticky header (>= lg) — confined to the main column. */}
        <header className="sticky top-0 z-20 hidden min-h-[72px] items-center justify-between gap-3 border-b border-border bg-background/90 pl-safe pr-safe pt-safe py-3 backdrop-blur-md lg:flex">
          <div className="flex min-w-0 items-center gap-3">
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
            <Link
              to="/"
              aria-label="Website home"
              className="touch-target inline-flex items-center gap-1.5 rounded-lg border border-border bg-elevated px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:border-primary/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Home className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden xl:inline">Website Home</span>
            </Link>
            <AdminAccountMenu />
          </div>
        </header>

        {/* Main content — mobile shows the page title here; desktop title is above. */}
        <main id="admin-content" tabIndex={-1} className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-5 sm:px-6 lg:px-8 lg:py-6">
          {/* Mobile page title (lives below the compact header) */}
          <div className="mb-4 lg:hidden">
            <AdminBreadcrumbs />
            <h1 className="mt-1 text-page-title text-2xl font-bold leading-tight text-foreground">
              {pageTitle}
            </h1>
            {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
            {actions && <div className="mt-3">{actions}</div>}
          </div>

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
    </>
  );
}
