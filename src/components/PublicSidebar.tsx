/**
 * PublicSidebar — fixed vertical navigation sidebar for public pages at
 * desktop widths (>= 1280px). Collapsible to an icon-only rail; the collapsed
 * preference persists in localStorage.
 *
 * Expanded width: 248px. Collapsed width: 76px. Larger typography and icons
 * than the previous narrow rail so it reads as a real navigation column.
 *
 * Shows: logo + wordmark, primary nav, secondary nav, a styled popover season
 * selector, Admin Dashboard (verified admins only) / Login (logged-out), and a
 * collapse toggle. Tooltips provide full labels in collapsed mode.
 */
import { NavLink, useLocation, Link } from "react-router-dom";
import { LEAGUE_CONFIG } from "@/lib/leagueConfig";
import { usePublishedSeasons } from "@/lib/usePublicSnapshot";
import { useSelectedSeason } from "@/lib/SeasonContext";
import { useAuth } from "@/lib/supabase/auth";
import { cn } from "@/lib/utils";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Trophy,
  CalendarDays,
  ListOrdered,
  Swords,
  Users,
  Home as HomeIcon,
  Info,
  ArrowRightLeft,
  BarChart3,
  Activity,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
  LogIn,
  Check,
  ChevronDown,
} from "lucide-react";

const PRIMARY_NAV = [
  { to: "/", label: "Home", icon: HomeIcon },
  { to: "/schedule", label: "Schedule", icon: CalendarDays },
  { to: "/standings", label: "Standings", icon: ListOrdered },
  { to: "/stats", label: "Stats", icon: Activity },
  { to: "/awards", label: "Awards", icon: Trophy },
  { to: "/playoffs", label: "Playoffs", icon: Swords },
];

const SECONDARY_NAV = [
  { to: "/teams", label: "Teams", icon: Users },
  { to: "/players", label: "Players", icon: Trophy },
  { to: "/power-rankings", label: "Power Rankings", icon: BarChart3 },
  { to: "/transactions", label: "Transactions", icon: ArrowRightLeft },
  { to: "/league-info", label: "League Info", icon: Info },
];

export const COLLAPSE_KEY = "jwrlcs-sidebar-collapsed";
export const EXPANDED_W = 248;
export const COLLAPSED_W = 76;

function useCollapsed() {
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(COLLAPSE_KEY) === "1";
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      window.localStorage.setItem(COLLAPSE_KEY, collapsed ? "1" : "0");
    } catch {
      /* ignore */
    }
  }, [collapsed]);
  return { collapsed, setCollapsed };
}

/** Styled popover season selector (no native <select>). Keyboard accessible. */
function SeasonSelector({ collapsed }: { collapsed: boolean }) {
  const seasonsQuery = usePublishedSeasons();
  const seasons = useMemo(() => seasonsQuery.data?.seasons ?? [], [seasonsQuery.data]);
  const { selectedSeasonId, setSelectedSeasonId } = useSelectedSeason();
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const activeIdx = useRef(0);

  useEffect(() => {
    if (seasons.length === 0) return;
    const isValid =
      !selectedSeasonId || seasons.some((s) => s.id === selectedSeasonId);
    if (!isValid) setSelectedSeasonId(null);
  }, [seasons, selectedSeasonId, setSelectedSeasonId]);

  const current = seasons.find((s) => s.id === selectedSeasonId);
  const label = current?.name ?? LEAGUE_CONFIG.currentSeason;

  // Close on outside click / Escape; restore focus.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (
        btnRef.current?.contains(e.target as Node) ||
        listRef.current?.contains(e.target as Node)
      )
        return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        btnRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const choose = (id: string | null) => {
    setSelectedSeasonId(id);
    setOpen(false);
    btnRef.current?.focus();
  };

  const onListKey = (e: React.KeyboardEvent) => {
    if (!seasons.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      activeIdx.current = Math.min(activeIdx.current + 1, seasons.length - 1);
      focusItem(activeIdx.current);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      activeIdx.current = Math.max(activeIdx.current - 1, 0);
      focusItem(activeIdx.current);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      choose(seasons[activeIdx.current]?.id ?? null);
    }
  };
  const focusItem = (i: number) => {
    const el =
      listRef.current?.querySelectorAll<HTMLButtonElement>(
        "[data-season-item]",
      )[i];
    el?.focus();
  };

  // Collapsed: icon button that opens a flyout to the right.
  if (collapsed) {
    return (
      <div className="relative">
        <button
          ref={btnRef}
          type="button"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label={`Season: ${label}`}
          onClick={() => setOpen((v) => !v)}
          className="flex w-full items-center justify-center rounded-md border border-border bg-elevated py-2.5 text-secondary hover:border-primary/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Trophy className="h-5 w-5" aria-hidden="true" />
        </button>
        {open && (
          <div className="absolute bottom-0 left-full z-50 ml-2 w-56 rounded-lg border border-border bg-popover p-1.5 shadow-elevated">
            <SeasonList
              seasons={seasons}
              selectedId={selectedSeasonId ?? ""}
              listRef={listRef}
              onKey={onListKey}
              onChoose={choose}
              activeIdx={activeIdx}
            />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="w-full">
      <p className="section-label mb-1.5 px-1 text-[11px] uppercase tracking-wider text-muted">
        Season
      </p>
      <button
        ref={btnRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        title={label}
        className="flex w-full items-center justify-between gap-2 rounded-md border border-border bg-elevated px-3 py-2.5 text-sm font-medium text-foreground transition-colors hover:border-primary/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <ChevronDown
          className={cn(
            "h-4 w-4 shrink-0 text-muted transition-transform",
            open && "rotate-180",
          )}
          aria-hidden="true"
        />
      </button>
      {open && (
        <div className="relative">
          <div className="absolute bottom-full left-0 z-50 mb-1 w-full rounded-lg border border-border bg-popover p-1.5 shadow-elevated">
            <div className="max-h-64 overflow-y-auto">
              <SeasonList
                seasons={seasons}
                selectedId={selectedSeasonId ?? ""}
                listRef={listRef}
                onKey={onListKey}
                onChoose={choose}
                activeIdx={activeIdx}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SeasonList({
  seasons,
  selectedId,
  listRef,
  onKey,
  onChoose,
  activeIdx,
}: {
  seasons: { id: string; name: string }[];
  selectedId: string;
  listRef: React.RefObject<HTMLUListElement | null>;
  onKey: (e: React.KeyboardEvent) => void;
  onChoose: (id: string | null) => void;
  activeIdx: React.MutableRefObject<number>;
}) {
  if (seasons.length === 0) {
    return (
      <p className="px-3 py-2 text-xs text-muted">
        {LEAGUE_CONFIG.currentSeason}
      </p>
    );
  }
  return (
    <ul ref={listRef} role="listbox" onKeyDown={onKey} className="space-y-0.5">
      {seasons.map((s, i) => (
        <li key={s.id} role="option" aria-selected={s.id === selectedId}>
          <button
            type="button"
            data-season-item
            tabIndex={i === activeIdx.current ? 0 : -1}
            onClick={() => onChoose(s.id)}
            className={cn(
              "flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-sm transition-colors",
              s.id === selectedId
                ? "bg-primary/15 text-foreground"
                : "text-secondary hover:bg-muted hover:text-foreground",
            )}
          >
            <span className="min-w-0 flex-1 truncate">{s.name}</span>
            {s.id === selectedId && (
              <Check
                className="h-4 w-4 shrink-0 text-primary"
                aria-hidden="true"
              />
            )}
          </button>
        </li>
      ))}
    </ul>
  );
}

function SidebarLink({
  to,
  label,
  icon: Icon,
  collapsed,
  end,
}: {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  collapsed: boolean;
  end?: boolean;
}) {
  return (
    <div className="relative group/item">
      <NavLink
        to={to}
        end={end}
        className={({ isActive }) =>
          cn(
            "flex items-center gap-3 rounded-md px-3 py-3 text-[15px] font-medium transition-all outline-none focus-visible:ring-2 focus-visible:ring-ring touch-target",
            collapsed && "justify-center px-0",
            isActive
              ? "bg-sidebar-accent text-foreground glow-cyan border-l-2 border-primary"
              : "text-sidebar-foreground hover:bg-sidebar-accent/50 hover:text-foreground hover:translate-x-0.5",
          )
        }
      >
        <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
        {!collapsed && <span className="flex-1 truncate">{label}</span>}
      </NavLink>
      {collapsed && (
        <span
          role="tooltip"
          className="pointer-events-none absolute left-full top-1/2 z-50 ml-2 -translate-y-1/2 whitespace-nowrap rounded-md border border-border bg-popover px-2.5 py-1.5 text-xs font-medium text-foreground opacity-0 shadow-elevated transition-opacity group-hover/item:opacity-100"
        >
          {label}
        </span>
      )}
    </div>
  );
}

export default function PublicSidebar() {
  const { collapsed, setCollapsed } = useCollapsed();
  const { status } = useAuth();
  const location = useLocation();
  const isAdmin = status === "admin";

  return (
    <aside
      className={cn(
        "fixed inset-y-0 left-0 z-40 hidden shrink-0 flex-col border-r border-sidebar-border bg-sidebar-background xl:flex",
        "transition-[width] duration-200 ease-out shadow-[6px_0_24px_-18px_rgba(0,0,0,0.8)]",
      )}
      style={{ width: collapsed ? COLLAPSED_W : EXPANDED_W }}
      aria-label="Primary navigation"
    >
      {/* Logo + wordmark — links to public home */}
      <Link
        to="/"
        aria-label="JWRLCS home"
        className={cn(
          "flex items-center gap-3 border-b border-sidebar-border py-4 transition-colors hover:bg-sidebar-accent/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          collapsed ? "justify-center px-2" : "px-5",
        )}
      >
        <div className="relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-md border border-primary/30 bg-elevated">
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
        {!collapsed && (
          <div className="min-w-0">
            <p className="text-display text-lg font-bold leading-tight text-gradient-primary">
              {LEAGUE_CONFIG.abbreviation}
            </p>
            <p className="truncate text-xs text-muted">
              {LEAGUE_CONFIG.currentSeason}
            </p>
          </div>
        )}
      </Link>

      {/* Navigation */}
      <nav
        className="scrollbar-hidden flex-1 overflow-y-auto px-3 py-4"
        aria-label="Main"
      >
        {!collapsed && (
          <p className="section-label mb-2 px-3 text-[11px] uppercase tracking-wider text-muted">
            Main
          </p>
        )}
        <ul className="space-y-1">
          {PRIMARY_NAV.map((item) => (
            <li key={item.to}>
              <SidebarLink
                {...item}
                collapsed={collapsed}
                end={item.to === "/"}
              />
            </li>
          ))}
        </ul>
        {!collapsed && (
          <p className="section-label mb-2 mt-5 px-3 text-[11px] uppercase tracking-wider text-muted">
            More
          </p>
        )}
        <ul className={cn("space-y-1", !collapsed && "mt-1")}>
          {SECONDARY_NAV.map((item) => (
            <li key={item.to}>
              <SidebarLink {...item} collapsed={collapsed} />
            </li>
          ))}
        </ul>
      </nav>

      {/* Bottom: season + admin + collapse */}
      <div className="border-t border-sidebar-border px-3 py-3">
        <div className={cn("mb-2", collapsed && "px-0")}>
          <SeasonSelector collapsed={collapsed} />
        </div>

        {isAdmin ? (
          <div className="relative group/admin">
            <Link
              to="/admin"
              className={cn(
                "flex items-center gap-2.5 rounded-md border border-primary/30 bg-primary/10 px-3 py-2.5 text-sm font-semibold text-primary transition-colors hover:bg-primary/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring touch-target",
                collapsed && "justify-center px-0",
              )}
            >
              <ShieldCheck className="h-5 w-5 shrink-0" aria-hidden="true" />
              {!collapsed && <span>Admin Dashboard</span>}
            </Link>
            {collapsed && (
              <span
                role="tooltip"
                className="pointer-events-none absolute left-full top-1/2 z-50 ml-2 -translate-y-1/2 whitespace-nowrap rounded-md border border-border bg-popover px-2.5 py-1.5 text-xs font-medium text-foreground opacity-0 shadow-elevated transition-opacity group-hover/admin:opacity-100"
              >
                Admin Dashboard
              </span>
            )}
          </div>
        ) : (
          <div className="relative group/login">
            <Link
              to="/admin/login"
              className={cn(
                "flex items-center gap-2.5 rounded-md border border-border bg-card-2 px-3 py-2.5 text-sm font-medium text-secondary transition-colors hover:border-primary/40 hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring touch-target",
                collapsed && "justify-center px-0",
              )}
            >
              <LogIn className="h-5 w-5 shrink-0" aria-hidden="true" />
              {!collapsed && <span>Sign In</span>}
            </Link>
            {collapsed && (
              <span
                role="tooltip"
                className="pointer-events-none absolute left-full top-1/2 z-50 ml-2 -translate-y-1/2 whitespace-nowrap rounded-md border border-border bg-popover px-2.5 py-1.5 text-xs font-medium text-foreground opacity-0 shadow-elevated transition-opacity group-hover/login:opacity-100"
              >
                Sign In
              </span>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!collapsed}
          className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-md border border-border bg-transparent px-3 py-2 text-xs font-medium text-muted transition-colors hover:border-primary/40 hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring touch-target"
        >
          {collapsed ? (
            <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
          ) : (
            <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
          )}
          {!collapsed && <span>Collapse</span>}
        </button>
      </div>
    </aside>
  );
}

/** The left margin to apply to public content at desktop widths. */
export function useSidebarOffset() {
  const { collapsed } = useCollapsed();
  return collapsed ? `xl:ml-[${COLLAPSED_W}px]` : `xl:ml-[${EXPANDED_W}px]`;
}
