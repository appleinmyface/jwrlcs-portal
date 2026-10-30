/**
 * AdminMobileMenu — full-screen, fully opaque admin navigation surface for
 * screens below the desktop breakpoint (< 1024px).
 *
 * Replaces the old 272px left slide-out drawer. It is NOT a side panel, an
 * icon rail, or a translated desktop sidebar: it covers the entire viewport
 * with an opaque background, opens from the top, scrolls internally, and
 * closes on navigation, Escape, or when the viewport grows to desktop.
 *
 * Contents: JWRLCS emblem (home link) + close button header, an "Admin Menu"
 * heading, grouped destinations using the existing admin navigation groups,
 * active-destination indication, full-width comfortable rows, the compact
 * environment indicator (QA only), account controls, and a Website Home
 * link. Background content is fully hidden (no bleed-through, scroll, or
 * clicks).
 */
import { createPortal } from "react-dom";
import { Link, NavLink, useNavigate } from "react-router-dom";
import {
  X,
  Home,
  LogOut,
  User as UserIcon,
  Server,
  AlertTriangle,
  FlaskConical,
} from "lucide-react";
import { LEAGUE_CONFIG } from "@/lib/leagueConfig";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/supabase/auth";
import { isQaStaging } from "@/lib/qaEnv";
import { getActiveProject, getActiveProjectRef } from "@/lib/supabase/config";
import {
  OVERVIEW_ITEMS,
  ADMIN_NAV_GROUPS,
  type AdminNavItem,
} from "@/components/admin/adminNavGroups";

interface Props {
  open: boolean;
  onClose: () => void;
}

export default function AdminMobileMenu({ open, onClose }: Props) {
  const { user, profile, signOut } = useAuth();
  const navigate = useNavigate();

  if (!open) return null;

  const name =
    profile?.display_name || user?.email?.split("@")[0] || "Administrator";
  const role = profile?.administrator_role ?? "admin";

  const handleSignOut = async () => {
    onClose();
    await signOut();
    navigate("/admin/login");
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Admin menu"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
      style={{
        position: "fixed",
        inset: 0,
        width: "100vw",
        height: "100dvh",
        zIndex: 100000,
        backgroundColor: "#05080f",
        backdropFilter: "none",
        WebkitBackdropFilter: "none",
        overscrollBehavior: "none",
        overflowY: "auto",
        overflowX: "hidden",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {/* Top bar: JWRLCS emblem (home link) + close button */}
      <header
        className="flex items-center justify-between gap-3 border-b border-sidebar-border pl-safe pr-safe pt-safe"
        style={{ paddingTop: "max(12px, env(safe-area-inset-top))" }}
      >
        <Link
          to="/"
          aria-label="JWRLCS home"
          onClick={onClose}
          className="flex min-w-0 items-center gap-2.5 px-4 py-3 text-foreground transition-colors hover:bg-muted/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-md border border-primary/30 bg-elevated">
            <img
              src={LEAGUE_CONFIG.logoPath}
              alt=""
              aria-hidden="true"
              className="h-full w-full object-contain p-0.5"
            />
          </span>
          <span className="flex min-w-0 flex-col leading-tight">
            <span className="text-display text-base font-bold text-foreground">
              {LEAGUE_CONFIG.abbreviation}
            </span>
            <span className="text-[10px] font-semibold uppercase tracking-widest text-primary">
              Admin
            </span>
          </span>
        </Link>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close admin menu"
          autoFocus
          className="touch-target m-2 inline-flex h-11 w-11 items-center justify-center rounded-md text-foreground transition-colors hover:bg-muted/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </header>

      {/* Scrollable menu body */}
      <nav
        className="min-h-0 flex-1 overflow-y-auto px-4 py-4 pb-safe"
        aria-label="Admin navigation"
        style={{ paddingBottom: "max(16px, env(safe-area-inset-bottom))" }}
      >
        <p className="mb-3 text-display text-lg font-bold text-foreground">
          Admin Menu
        </p>

        {/* Overview (Dashboard) — always visible, not in a collapsible group */}
        <ul className="mb-4 space-y-1">
          {OVERVIEW_ITEMS.map((item) => (
            <li key={item.to}>
              <MenuRow item={item} onClose={onClose} />
            </li>
          ))}
        </ul>

        {ADMIN_NAV_GROUPS.map((group) => (
          <div key={group.id} className="mb-4">
            <p className="mb-1.5 mt-1 px-1 text-[11px] font-bold uppercase tracking-wider text-muted">
              {group.label}
            </p>
            <ul className="space-y-1">
              {group.items.map((item) => (
                <li key={item.to}>
                  <MenuRow item={item} onClose={onClose} />
                </li>
              ))}
            </ul>
          </div>
        ))}

        {/* Environment indicator (QA staging only) */}
        {isQaStaging && (
          <div className="mb-4 mt-2 rounded-lg border border-border bg-card-2 px-3 py-2.5">
            <p className="text-[10px] font-bold uppercase tracking-wide text-muted">
              Environment
            </p>
            <div className="mt-1.5 flex items-center gap-2">
              {getActiveProject() === "production" ? (
                <AlertTriangle
                  className="h-4 w-4 shrink-0 text-destructive"
                  aria-hidden="true"
                />
              ) : (
                <FlaskConical
                  className="h-4 w-4 shrink-0 text-warning"
                  aria-hidden="true"
                />
              )}
              <span
                className={cn(
                  "text-xs font-bold uppercase tracking-wide",
                  getActiveProject() === "production"
                    ? "text-destructive"
                    : "text-warning",
                )}
              >
                {getActiveProject() === "production"
                  ? "Production"
                  : "QA Staging"}
              </span>
            </div>
            <p className="mt-1 flex items-center gap-1.5 text-[11px] text-muted">
              <Server className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="tnum break-all">{getActiveProjectRef()}</span>
            </p>
            <p className="mt-1 text-[10px] text-muted">
              Switch environments from the Account page.
            </p>
          </div>
        )}
      </nav>

      {/* Footer: account + website home */}
      <footer className="border-t border-sidebar-border pl-safe pr-safe pb-safe">
        <div
          className="px-4 py-3"
          style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}
        >
          <div className="mb-2 flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary to-primary-glow text-xs font-bold text-primary-foreground">
              {name
                .split(/\s+/)
                .map((p) => p[0])
                .slice(0, 2)
                .join("")
                .toUpperCase() || "A"}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-foreground">
                {name}
              </p>
              <p className="text-[10px] uppercase tracking-wide text-muted">
                {role}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Link
              to="/admin/account"
              onClick={onClose}
              className="touch-target inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-border bg-elevated px-3 text-sm font-semibold text-foreground transition-colors hover:border-primary/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <UserIcon className="h-4 w-4" aria-hidden="true" />
              Account
            </Link>
            <Link
              to="/"
              onClick={onClose}
              className="touch-target inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-border bg-elevated px-3 text-sm font-semibold text-foreground transition-colors hover:border-primary/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Home className="h-4 w-4" aria-hidden="true" />
              Website Home
            </Link>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="touch-target mt-2 inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 text-sm font-semibold text-destructive transition-colors hover:bg-destructive/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Sign out
          </button>
        </div>
      </footer>
    </div>,
    document.body,
  );
}

function MenuRow({
  item,
  onClose,
}: {
  item: AdminNavItem;
  onClose: () => void;
}) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      end={item.end}
      onClick={onClose}
      className={({ isActive }) =>
        cn(
          "flex min-h-[52px] w-full items-center gap-3 rounded-lg px-3 py-3 text-base font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
          isActive
            ? "bg-sidebar-accent text-foreground shadow-[inset_3px_0_0_0_hsl(var(--primary))]"
            : "text-sidebar-foreground hover:bg-sidebar-accent/60 hover:text-foreground",
        )
      }
    >
      <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
      <span className="truncate">{item.label}</span>
    </NavLink>
  );
}
