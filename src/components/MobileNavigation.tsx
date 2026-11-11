import { createPortal } from "react-dom";
import { NavLink, Link } from "react-router-dom";
import { LEAGUE_CONFIG } from "@/lib/leagueConfig";
import { cn } from "@/lib/utils";
import { X, ShieldCheck } from "lucide-react";
import LoginButton from "@/components/LoginButton";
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
} from "lucide-react";

export const PRIMARY_NAV = [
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

export interface MobileNavigationProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Fully opaque, fixed, full-viewport mobile navigation overlay (ported to body
 * so it is never trapped inside a transformed/overflow-hidden ancestor).
 */
export default function MobileNavigation({
  open,
  onClose,
}: MobileNavigationProps) {
  if (!open) return null;

  return createPortal(
    <div
      style={{
        position: "fixed",
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        inset: 0,
        width: "100vw",
        height: "100dvh",
        zIndex: 99999,
        opacity: 1,
        isolation: "isolate",
        mixBlendMode: "normal",
        backgroundColor: "#05080f",
        backdropFilter: "none",
        WebkitBackdropFilter: "none",
        overflowY: "auto",
        overflowX: "hidden",
        overscrollBehavior: "none",
        paddingTop: "max(16px, env(safe-area-inset-top))",
        paddingBottom: "max(24px, env(safe-area-inset-bottom))",
        paddingLeft: "env(safe-area-inset-left)",
        paddingRight: "env(safe-area-inset-right)",
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Site navigation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex min-h-full flex-col">
        <header className="flex items-center justify-between gap-3 border-b border-sidebar-border px-4 py-4">
          <Link
            to="/"
            aria-label="JWRLCS home"
            onClick={onClose}
            className="flex min-w-0 items-center gap-3 rounded-md p-1 -m-1 transition-colors hover:bg-sidebar-accent/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-md border border-primary/20 bg-elevated">
              <img
                src={LEAGUE_CONFIG.logoPath}
                alt={`${LEAGUE_CONFIG.leagueName} logo`}
                className="h-full w-full object-contain p-0.5"
              />
            </div>
            <div className="min-w-0">
              <p className="text-display text-base font-bold leading-tight text-foreground">
                {LEAGUE_CONFIG.abbreviation}
              </p>
              <p className="truncate text-xs text-muted">
                {LEAGUE_CONFIG.currentSeason}
              </p>
            </div>
          </Link>
          <button
            type="button"
            onClick={onClose}
            autoFocus
            className="touch-target rounded-md p-2 text-foreground hover:bg-sidebar-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        <nav className="flex-1 px-3 py-3" aria-label="Mobile navigation">
          <p className="section-label mb-2 px-3">Main</p>
          <ul className="mb-4 space-y-1">
            {PRIMARY_NAV.map((item) => (
              <MobileLink key={item.to} item={item} onClose={onClose} />
            ))}
          </ul>
          <p className="section-label mb-2 px-3">More</p>
          <ul className="space-y-1">
            {SECONDARY_NAV.map((item) => (
              <MobileLink key={item.to} item={item} onClose={onClose} />
            ))}
          </ul>
        </nav>

        <div className="px-3 pb-3">
          <LoginButton fullWidth onClick={onClose} />
        </div>

        <footer className="border-t border-sidebar-border px-5 py-4">
          <div className="flex items-center gap-2 text-xs text-muted">
            <ShieldCheck className="h-4 w-4 text-success" aria-hidden="true" />
            <span>Official League Information</span>
          </div>
        </footer>
      </div>
    </div>,
    document.body,
  );
}

function MobileLink({
  item,
  onClose,
}: {
  item: {
    to: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  };
  onClose: () => void;
}) {
  const Icon = item.icon;
  return (
    <li>
      <NavLink
        to={item.to}
        onClick={onClose}
        end={item.to === "/"}
        className={({ isActive }) =>
          cn(
            "flex w-full items-center gap-3 rounded-md px-3 text-[15px] font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring",
            "min-h-[52px]",
            isActive
              ? "bg-sidebar-accent text-foreground glow-cyan"
              : "text-sidebar-foreground hover:bg-sidebar-accent/50 hover:text-foreground",
          )
        }
      >
        <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
        <span className="truncate">{item.label}</span>
      </NavLink>
    </li>
  );
}
