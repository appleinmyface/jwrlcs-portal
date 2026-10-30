/**
 * Layout — global public shell.
 *
 * Desktop (>= 1280px): a fixed vertical sidebar (PublicSidebar) on the left
 * with primary + secondary navigation, season selector, and Admin/Login
 * access. Page content is offset by the sidebar width and centered within
 * the remaining viewport.
 *
 * Tablet/mobile (< 1280px): a compact sticky top header (logo + season
 * selector + menu button); navigation slides out as a full-screen opaque
 * overlay (MobileNavigation).
 *
 * QA staging controls, project references, and diagnostics are NEVER rendered
 * here — they live only inside the protected AdminLayout. One page-level H1
 * is owned by each page's hero/header; the shell renders no duplicate title.
 */
import { NavLink, useLocation, Link } from "react-router-dom";
import { LEAGUE_CONFIG } from "@/lib/leagueConfig";
import { usePublishedSeasons } from "@/lib/usePublicSnapshot";
import { useSelectedSeason } from "@/lib/SeasonContext";
import { cn } from "@/lib/utils";
import {
  Trophy,
  CalendarDays,
  ListOrdered,
  Swords,
  Users,
  Menu,
  ShieldCheck,
  Home as HomeIcon,
  Info,
  ArrowRightLeft,
  BarChart3,
  Activity,
  MoreHorizontal,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import MobileNavigation from "@/components/MobileNavigation";
import LoginButton from "@/components/LoginButton";
import PublicSidebar, { COLLAPSE_KEY } from "@/components/PublicSidebar";

/** Primary navigation shown inline on tablet header. */
export const PRIMARY_NAV = [
  { to: "/", label: "Home", icon: HomeIcon },
  { to: "/schedule", label: "Schedule", icon: CalendarDays },
  { to: "/standings", label: "Standings", icon: ListOrdered },
  { to: "/stats", label: "Stats", icon: Activity },
  { to: "/playoffs", label: "Playoffs", icon: Swords },
];

/** Secondary navigation collapsed into "More". */
export const SECONDARY_NAV = [
  { to: "/teams", label: "Teams", icon: Users },
  { to: "/players", label: "Players", icon: Trophy },
  { to: "/power-rankings", label: "Power Rankings", icon: BarChart3 },
  { to: "/transactions", label: "Transactions", icon: ArrowRightLeft },
  { to: "/league-info", label: "League Info", icon: Info },
];

function SeasonSelector() {
  const seasonsQuery = usePublishedSeasons();
  const seasons = seasonsQuery.data?.seasons ?? [];
  const { selectedSeasonId, setSelectedSeasonId } = useSelectedSeason();

  useEffect(() => {
    if (seasons.length === 0) return;
    const isValid =
      !selectedSeasonId || seasons.some((s) => s.id === selectedSeasonId);
    if (!isValid) setSelectedSeasonId(null);
  }, [seasons, selectedSeasonId, setSelectedSeasonId]);

  const effectiveValue =
    selectedSeasonId && seasons.some((s) => s.id === selectedSeasonId)
      ? selectedSeasonId
      : "";

  return (
    <div className="flex min-w-0 items-center gap-2">
      <label htmlFor="season-select" className="sr-only">
        Select season
      </label>
      <select
        id="season-select"
        value={effectiveValue}
        onChange={(e) => setSelectedSeasonId(e.target.value || null)}
        disabled={seasons.length === 0}
        className="max-w-[160px] truncate rounded-md border border-border bg-elevated px-2.5 py-1.5 text-xs font-medium text-secondary focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed"
        aria-label="Season selector"
      >
        {seasons.length === 0 && <option>{LEAGUE_CONFIG.currentSeason}</option>}
        {seasons.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Inline tablet nav link with active indicator. */
function TopNavLink({
  to,
  label,
  icon: Icon,
  onNavigate,
}: {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  onNavigate?: () => void;
}) {
  return (
    <NavLink
      to={to}
      onClick={onNavigate}
      end={to === "/"}
      className={({ isActive }) =>
        cn(
          "relative inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
          isActive
            ? "text-primary"
            : "text-secondary hover:text-foreground hover:bg-muted/40",
        )
      }
    >
      {({ isActive }) => (
        <>
          <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="hidden lg:inline">{label}</span>
          {isActive && (
            <span
              className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-gradient-primary shadow-glow"
              aria-hidden="true"
            />
          )}
        </>
      )}
    </NavLink>
  );
}

/** "More" dropdown for secondary navigation (tablet). */
function MoreNav() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  const location = useLocation();

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  const activeSecondary = SECONDARY_NAV.some((n) =>
    n.to === "/"
      ? location.pathname === "/"
      : location.pathname.startsWith(n.to),
  );

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        className={cn(
          "relative inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
          activeSecondary
            ? "text-primary"
            : "text-secondary hover:text-foreground hover:bg-muted/40",
        )}
      >
        <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
        <span className="hidden lg:inline">More</span>
        {activeSecondary && (
          <span
            className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-gradient-primary shadow-glow"
            aria-hidden="true"
          />
        )}
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 z-50 mt-2 w-52 overflow-hidden rounded-lg border border-border bg-popover shadow-elevated"
        >
          {SECONDARY_NAV.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setOpen(false)}
                className={({ isActive }) =>
                  cn(
                    "flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium transition-colors",
                    isActive
                      ? "bg-primary/10 text-primary"
                      : "text-secondary hover:bg-muted/40 hover:text-foreground",
                  )
                }
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                {item.label}
              </NavLink>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function Layout({ children }: { children: React.ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const location = useLocation();
  const hamburgerRef = useRef<HTMLButtonElement | null>(null);
  const mainRef = useRef<HTMLDivElement | null>(null);
  const scrollYRef = useRef(0);

  // Track sidebar collapsed state so the content offset updates live.
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(COLLAPSE_KEY) === "1";
    } catch {
      return false;
    }
  });
  useEffect(() => {
    const onStorage = () => {
      try {
        setSidebarCollapsed(window.localStorage.getItem(COLLAPSE_KEY) === "1");
      } catch {
        /* ignore */
      }
    };
    window.addEventListener("storage", onStorage);
    // Poll briefly to catch same-tab toggles from the sidebar component.
    const id = window.setInterval(onStorage, 300);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.clearInterval(id);
    };
  }, []);

  // Reflect sidebar width into a CSS var so main/footer can pad-left by it
  // while still centering their inner max-width column with mx-auto. Only
  // applied at desktop (>= 1280px); below that the sidebar is hidden.
  useEffect(() => {
    const apply = () => {
      const desktop = window.matchMedia("(min-width: 1280px)").matches;
      const w = desktop ? (sidebarCollapsed ? 76 : 248) : 0;
      document.documentElement.style.setProperty("--sidebar-pad", `${w}px`);
    };
    apply();
    const mql = window.matchMedia("(min-width: 1280px)");
    mql.addEventListener("change", apply);
    return () => mql.removeEventListener("change", apply);
  }, [sidebarCollapsed]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (mobileOpen) {
      scrollYRef.current = window.scrollY;
      const html = document.documentElement;
      const body = document.body;
      html.style.overflow = "hidden";
      body.style.overflow = "hidden";
      body.style.overscrollBehavior = "none";
      if (mainRef.current) mainRef.current.setAttribute("inert", "");
      return () => {
        html.style.overflow = "";
        body.style.overflow = "";
        body.style.overscrollBehavior = "";
        if (mainRef.current) mainRef.current.removeAttribute("inert");
        window.scrollTo(0, scrollYRef.current);
      };
    }
  }, [mobileOpen]);

  useEffect(() => {
    if (!mobileOpen) {
      const id = window.requestAnimationFrame(() =>
        hamburgerRef.current?.focus(),
      );
      return () => window.cancelAnimationFrame(id);
    }
  }, [mobileOpen]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileOpen]);

  // Auto-close drawer when viewport grows to desktop sidebar width.
  useEffect(() => {
    const mql = window.matchMedia("(min-width: 1280px)");
    const onChange = (e: MediaQueryListEvent) => {
      if (e.matches) setMobileOpen(false);
    };
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  // Sidebar width drives the content offset. Content is centered within the
  // REMAINING viewport (viewport - sidebar) using a flex parent + mx-auto on
  // the inner max-width container, so there is never a giant empty right gap.
  const sidebarW = sidebarCollapsed ? 76 : 248;

  return (
    <div className="flex min-h-screen bg-app">
      <MobileNavigation
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
      />

      {/* Desktop sidebar (>= 1280px) */}
      <PublicSidebar />

      {/* Content region — offset by sidebar on desktop via flex, so inner
          mx-auto centers within the available width (not the full viewport). */}
      <div
        className="relative flex min-w-0 flex-1 flex-col"
        ref={mainRef}
        style={{ marginLeft: 0 }}
      >
        {/* Subtle masked watermark */}
        <img
          src={LEAGUE_CONFIG.logoPath}
          alt=""
          aria-hidden="true"
          className="watermark-logo"
        />

        {/* Compact tablet/mobile header (< 1280px) */}
        <header
          className={cn(
            "sticky top-0 z-40 border-b border-border backdrop-blur supports-[backdrop-filter]:bg-background/75 transition-all duration-200 xl:hidden",
            scrolled
              ? "bg-background/95 border-border/80 shadow-[0_6px_24px_-12px_rgba(0,0,0,0.6)]"
              : "bg-background/85",
          )}
        >
          <div className="mx-auto flex h-14 max-w-[1480px] items-center justify-between gap-3 px-4 pl-safe pr-safe sm:px-6">
            <Link
              to="/"
              aria-label="JWRLCS home"
              className="flex min-w-0 shrink-0 items-center gap-2.5 rounded-md p-1 -m-1 transition-colors hover:bg-muted/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <div className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-md border border-primary/30 bg-elevated">
                <div
                  className="absolute inset-0 animate-light-sweep bg-gradient-to-r from-transparent via-primary/25 to-transparent"
                  aria-hidden="true"
                />
                <img
                  src={LEAGUE_CONFIG.logoPath}
                  alt={`${LEAGUE_CONFIG.leagueName} logo`}
                  className="relative h-full w-full object-contain p-0.5"
                />
              </div>
              <span className="hidden text-display text-base font-bold text-gradient-primary sm:block">
                {LEAGUE_CONFIG.abbreviation}
              </span>
            </Link>

            {/* Tablet inline nav — only shows icon+label when there is room */}
            <nav
              className="hidden min-w-0 items-center gap-0.5 md:flex xl:hidden"
              aria-label="Primary"
            >
              {PRIMARY_NAV.map((item) => (
                <TopNavLink key={item.to} {...item} />
              ))}
              <MoreNav />
            </nav>

            <div className="flex min-w-0 shrink items-center gap-2">
              <div className="hidden min-w-0 shrink sm:block">
                <SeasonSelector />
              </div>
              <div className="hidden shrink-0 md:block xl:hidden">
                <LoginButton />
              </div>
              <button
                ref={hamburgerRef}
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-expanded={mobileOpen}
                aria-controls="mobile-navigation"
                aria-label="Open navigation"
                className="touch-target shrink-0 rounded-md p-2 text-foreground hover:bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-ring md:hidden"
              >
                <Menu className="h-5 w-5" />
              </button>
            </div>
          </div>
        </header>

        {/* Standardized page container — centered within available width.
            The desktop sidebar is a fixed element, so the whole content
            column is offset past it via marginLeft (not by stealing main's
            left padding). main keeps symmetric px gutters on every breakpoint,
            so phones get a real 16px gutter on BOTH sides. */}
        <div
          className="flex-1 transition-[margin] duration-200 ease-out"
          style={{ marginLeft: "var(--sidebar-pad, 0px)" }}
        >
          <main
            key={location.pathname}
            className="relative z-10 mx-auto w-full max-w-[1480px] animate-enter-up px-4 py-5 sm:px-6 sm:py-6 lg:px-10 xl:px-12"
          >
            {children}
          </main>
        </div>

        <footer
          className="relative z-10 border-t border-border px-4 pb-safe pl-safe pr-safe py-4 text-center text-xs text-muted transition-[margin] duration-200 ease-out sm:px-6 lg:px-10"
          style={{ marginLeft: `var(--sidebar-pad, 0px)` }}
        >
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck
              className="h-3.5 w-3.5 text-success"
              aria-hidden="true"
            />
            {LEAGUE_CONFIG.leagueName} · {LEAGUE_CONFIG.currentSeason} ·
            Official Public League Information
          </span>
        </footer>
      </div>
    </div>
  );
}
