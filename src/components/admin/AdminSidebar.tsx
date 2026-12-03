/**
 * AdminSidebar — grouped, collapsible admin navigation sidebar.
 *
 * Sections:
 *   Overview (always visible)
 *   League Setup (collapsible)
 *   Competition (collapsible)
 *   League Operations (collapsible)
 *   System (collapsible)
 *
 * Expanded: readable group headings, navigation labels, environment details,
 * and account controls.
 *
 * Collapsed: a deliberate compact rail (~76px). All icons are centered in
 * equal-sized buttons; labels and group-heading text are hidden with subtle
 * group separators retained. Tooltips appear on hover and keyboard focus. The
 * brand logo stays visible and links to Website Home. The environment card is
 * replaced by a compact status control whose accessible label identifies
 * Production or QA, with full information + project-switch action in an
 * accessible popover. Account text is replaced by an avatar/account-menu
 * button. The Expand control is centered at the bottom.
 *
 * Structure: brand at top → scrollable navigation (min-height: 0) → compact
 * environment/account controls at the bottom. No navigation item is hidden
 * behind the bottom controls. The active group auto-expands on load.
 */
import { useEffect, useRef, useState } from "react";
import { NavLink, Link, useLocation } from "react-router-dom";
import {
  ChevronDown,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Home,
  AlertTriangle,
  FlaskConical,
  ArrowRightLeft,
  Server,
} from "lucide-react";
import { LEAGUE_CONFIG } from "@/lib/leagueConfig";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/supabase/auth";
import { isQaStaging } from "@/lib/qaEnv";
import {
  getActiveProject,
  getActiveProjectRef,
  setActiveProject,
  type ProjectMode,
} from "@/lib/supabase/config";
import {
  OVERVIEW_ITEMS,
  ADMIN_NAV_GROUPS,
  groupForPath,
  type AdminNavItem,
} from "@/components/admin/adminNavGroups";
import EnvironmentPanel from "@/components/admin/EnvironmentPanel";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

const COLLAPSE_KEY = "jwrlcs-admin-sidebar-collapsed";
const EXPANDED_GROUPS_KEY = "jwrlcs-admin-expanded-groups";

function useCollapsed() {
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(COLLAPSE_KEY) === "1";
    } catch {
      return false;
    }
  });
  const toggle = () => {
    setCollapsed((c) => {
      const next = !c;
      try {
        localStorage.setItem(COLLAPSE_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  };
  return { collapsed, setCollapsed: toggle };
}

function useExpandedGroups() {
  const location = useLocation();
  const activeGroup = groupForPath(location.pathname);
  const [expanded, setExpanded] = useState<Record<string, boolean>>(() => {
    try {
      const saved = JSON.parse(
        localStorage.getItem(EXPANDED_GROUPS_KEY) || "{}",
      ) as Record<string, boolean>;
      return { competition: true, ...saved };
    } catch {
      return {};
    }
  });

  // Ensure the active group is expanded on load / route change.
  useEffect(() => {
    if (activeGroup) {
      setExpanded((prev) =>
        prev[activeGroup] ? prev : { ...prev, [activeGroup]: true },
      );
    }
  }, [activeGroup]);

  const toggleGroup = (id: string) => {
    setExpanded((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      try {
        localStorage.setItem(EXPANDED_GROUPS_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  return { expanded, toggleGroup, activeGroup };
}

/** A single nav link — works in both expanded and collapsed (icon-only) modes. */
function NavItemLink({
  item,
  collapsed,
  onNavigate,
}: {
  item: AdminNavItem;
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const Icon = item.icon;
  const link = (
    <NavLink
      to={item.to}
      end={item.end}
      aria-label={collapsed ? item.label : undefined}
      onClick={onNavigate}
      className={({ isActive }) =>
        cn(
          "flex min-h-[44px] items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all outline-none focus-visible:ring-2 focus-visible:ring-ring",
          collapsed && "justify-center px-0",
          isActive
            ? "bg-sidebar-accent text-foreground shadow-[inset_3px_0_0_0_hsl(var(--primary))]"
            : "text-sidebar-foreground hover:bg-sidebar-accent/50 hover:text-foreground",
        )
      }
    >
      <Icon
        className={cn("h-[18px] w-[18px] shrink-0", collapsed && "mx-auto")}
        aria-hidden="true"
      />
      {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
    </NavLink>
  );

  if (collapsed) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>{link}</TooltipTrigger>
        <TooltipContent side="right" sideOffset={8}>
          {item.label}
        </TooltipContent>
      </Tooltip>
    );
  }
  return link;
}

/** A collapsible group header + its items. */
function NavGroupSection({
  groupId,
  label,
  items,
  collapsed,
  expanded,
  activeGroup,
  toggleGroup,
  onNavigate,
}: {
  groupId: string;
  label: string;
  items: AdminNavItem[];
  collapsed: boolean;
  expanded: Record<string, boolean>;
  activeGroup: string | null;
  toggleGroup: (id: string) => void;
  onNavigate?: () => void;
}) {
  const isOpen = expanded[groupId] ?? false;
  const containsActive = activeGroup === groupId;
  const panelId = `admin-group-${groupId}`;

  if (collapsed) {
    // Collapsed: show icons only with tooltips, plus a subtle divider.
    return (
      <div className="py-1">
        <div className="mx-3 my-2 border-t border-sidebar-border" />
        <ul className="space-y-1 px-2">
          {items.map((item) => (
            <li key={item.to}>
              <NavItemLink item={item} collapsed onNavigate={onNavigate} />
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <div className="py-1">
      <button
        type="button"
        onClick={() => toggleGroup(groupId)}
        aria-expanded={isOpen}
        aria-controls={panelId}
        className={cn(
          "flex min-h-[36px] w-full items-center gap-2 rounded-md px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
          containsActive ? "text-primary" : "text-muted hover:text-secondary",
        )}
      >
        <span className="flex-1 text-left">{label}</span>
        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 shrink-0 transition-transform duration-200",
            isOpen && "rotate-180",
          )}
          aria-hidden="true"
        />
      </button>
      {isOpen && (
        <ul id={panelId} className="mt-1 space-y-0.5 px-1">
          {items.map((item) => (
            <li key={item.to}>
              <NavItemLink
                item={item}
                collapsed={false}
                onNavigate={onNavigate}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Clickable brand area linking to public home. */
function BrandLink({ collapsed }: { collapsed: boolean }) {
  return (
    <Link
      to="/"
      aria-label="Go to JWRLCS website home"
      className={cn(
        "group flex items-center gap-3 border-b border-sidebar-border transition-colors hover:bg-sidebar-accent/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        collapsed ? "justify-center px-0 py-4" : "px-5 py-4",
      )}
    >
      <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-primary/20 bg-elevated transition-shadow group-hover:shadow-[0_0_16px_-2px_hsl(var(--primary)/0.5)]">
        <img
          src={LEAGUE_CONFIG.logoPath}
          alt={`${LEAGUE_CONFIG.leagueName} logo`}
          className="h-full w-full object-contain p-0.5"
        />
      </div>
      {!collapsed && (
        <div className="min-w-0">
          <p className="text-display text-base font-bold leading-tight text-foreground">
            {LEAGUE_CONFIG.abbreviation}
          </p>
          <p className="text-[10px] font-semibold uppercase tracking-widest text-primary">
            Admin
          </p>
        </div>
      )}
    </Link>
  );
}

/** Compact account summary at the sidebar bottom (expanded only). */
function SidebarAccountSummary() {
  const { profile } = useAuth();
  const name = profile?.display_name ?? "Administrator";
  const role = profile?.administrator_role ?? "Admin";
  return (
    <div className="border-t border-sidebar-border px-4 py-3">
      <p className="truncate text-xs font-semibold text-foreground">{name}</p>
      <p className="mt-0.5 text-[10px] uppercase tracking-wide text-muted">
        {role}
      </p>
    </div>
  );
}

/** Collapsed avatar button that opens the account menu link. */
function CollapsedAccountButton() {
  const { profile, user } = useAuth();
  const name =
    profile?.display_name || user?.email?.split("@")[0] || "Administrator";
  const initials = name
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Link
          to="/admin/account"
          aria-label={`Account: ${name}`}
          className="flex min-h-[44px] w-full items-center justify-center rounded-lg border border-border bg-elevated py-2 transition-colors hover:border-primary/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-primary to-primary-2 text-xs font-bold text-primary-foreground">
            {initials || "A"}
          </span>
        </Link>
      </TooltipTrigger>
      <TooltipContent side="right" sideOffset={8}>
        {name}
      </TooltipContent>
    </Tooltip>
  );
}

/**
 * Compact environment status control for the collapsed rail. Shows a single
 * icon button whose accessible label identifies Production or QA. Full
 * information + the project-switch action live in an accessible popover.
 */
function CollapsedEnvironmentControl() {
  const [confirming, setConfirming] = useState(false);
  if (!isQaStaging) return null;
  const project = getActiveProject();
  const isProduction = project === "production";
  const ref = getActiveProjectRef();
  const next: ProjectMode = project === "qa" ? "production" : "qa";

  const handleConfirm = () => {
    setActiveProject(next);
    setConfirming(false);
    window.location.reload();
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Environment: ${isProduction ? "Production" : "QA Staging"}. Open environment details.`}
          className={cn(
            "flex min-h-[44px] w-full items-center justify-center rounded-lg border py-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            isProduction
              ? "border-destructive/40 bg-destructive/10 text-destructive hover:border-destructive/60"
              : "border-warning/40 bg-warning/10 text-warning hover:border-warning/60",
          )}
        >
          {isProduction ? (
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          ) : (
            <FlaskConical className="h-5 w-5" aria-hidden="true" />
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent side="right" sideOffset={8} className="w-64">
        <p className="text-[10px] font-bold uppercase tracking-wide text-muted">
          Environment
        </p>
        <div
          className={cn(
            "mt-2 flex items-center gap-2 rounded-lg border px-3 py-2.5",
            isProduction
              ? "border-destructive/40 bg-destructive/10"
              : "border-warning/40 bg-warning/10",
          )}
        >
          {isProduction ? (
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
              isProduction ? "text-destructive" : "text-warning",
            )}
          >
            {isProduction ? "Production" : "QA Staging"}
          </span>
        </div>
        <p className="mt-2 flex items-center gap-1.5 text-[11px] text-muted">
          <Server className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span className="tnum break-all">{ref}</span>
        </p>
        {confirming ? (
          <div className="mt-3 space-y-2">
            <p className="text-xs text-secondary">
              {isProduction
                ? "Switch to QA Staging? The page will reload."
                : "Switch to Production? The page will reload."}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setConfirming(false)}
                className="flex-1 rounded-md border border-border bg-card-2 px-3 py-2 text-xs font-semibold text-foreground hover:border-primary/40"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                className={cn(
                  "flex-1 rounded-md px-3 py-2 text-xs font-bold text-white",
                  isProduction
                    ? "bg-warning hover:bg-warning/90"
                    : "bg-destructive hover:bg-destructive/90",
                )}
              >
                Switch
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-border bg-card-2 px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:border-primary/40"
          >
            <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Switch to {isProduction ? "QA Staging" : "Production"}
          </button>
        )}
      </PopoverContent>
    </Popover>
  );
}

interface AdminSidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  onNavigate?: () => void;
  /** When true, renders as a full-height mobile drawer (no collapse toggle). */
  mobile?: boolean;
}

export default function AdminSidebar({
  collapsed,
  onToggleCollapse,
  onNavigate,
  mobile = false,
}: AdminSidebarProps) {
  const { expanded, toggleGroup, activeGroup } = useExpandedGroups();
  const isCollapsed = collapsed && !mobile;

  return (
    <TooltipProvider delayDuration={200}>
      <div className="flex h-full flex-col bg-sidebar-background">
        <BrandLink collapsed={isCollapsed} />

        {/* Search trigger */}
        <div
          className={cn(
            !isCollapsed && "px-3 pt-3",
            isCollapsed && "px-2 pt-3",
          )}
        >
          <AdminSearchTrigger collapsed={isCollapsed} />
        </div>

        {/* Navigation — scrolls independently; scrollbar hidden for a clean rail */}
        <nav
          className="scrollbar-hidden min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-2 py-3"
          aria-label="Admin navigation"
        >
          {/* Overview — always visible */}
          <ul className="space-y-0.5 px-1">
            {OVERVIEW_ITEMS.map((item) => (
              <li key={item.to}>
                <NavItemLink
                  item={item}
                  collapsed={isCollapsed}
                  onNavigate={onNavigate}
                />
              </li>
            ))}
          </ul>

          {/* Collapsible groups */}
          {ADMIN_NAV_GROUPS.map((group) => (
            <NavGroupSection
              key={group.id}
              groupId={group.id}
              label={group.label}
              items={group.items}
              collapsed={isCollapsed}
              expanded={expanded}
              activeGroup={activeGroup}
              toggleGroup={toggleGroup}
              onNavigate={onNavigate}
            />
          ))}
        </nav>

        {/* Bottom: environment + account + collapse */}
        <div className="shrink-0">
          {isCollapsed ? <CollapsedEnvironmentControl /> : <EnvironmentPanel />}

          {isCollapsed ? (
            <div className="border-t border-sidebar-border px-2 py-3">
              <CollapsedAccountButton />
            </div>
          ) : (
            <SidebarAccountSummary />
          )}

          {!mobile && (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className={cn(
                "flex min-h-[44px] w-full items-center gap-3 border-t border-sidebar-border py-2.5 text-xs font-semibold text-muted transition-colors hover:bg-sidebar-accent/30 hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                collapsed ? "justify-center px-0" : "px-4",
              )}
            >
              {collapsed ? (
                <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
              ) : (
                <>
                  <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
                  <span>Collapse</span>
                </>
              )}
            </button>
          )}
          {mobile && (
            <Link
              to="/"
              onClick={onNavigate}
              className="flex min-h-[44px] items-center gap-3 border-t border-sidebar-border px-4 py-2.5 text-sm font-semibold text-secondary transition-colors hover:bg-sidebar-accent/30 hover:text-foreground"
            >
              <Home className="h-4 w-4" aria-hidden="true" />
              Website Home
            </Link>
          )}
        </div>
      </div>
    </TooltipProvider>
  );
}

/** Small trigger that opens the command menu (Ctrl/Cmd+K). */
function AdminSearchTrigger({ collapsed = false }: { collapsed?: boolean }) {
  const btnRef = useRef<HTMLButtonElement>(null);
  const openCommandMenu = () => {
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: "k", metaKey: true, ctrlKey: true }),
    );
  };

  if (collapsed) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            ref={btnRef}
            type="button"
            onClick={openCommandMenu}
            aria-label="Search admin (Ctrl+K)"
            className="flex min-h-[44px] w-full items-center justify-center rounded-lg border border-border bg-elevated text-muted transition-colors hover:border-primary/40 hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="right" sideOffset={8}>
          Search admin (Ctrl+K)
        </TooltipContent>
      </Tooltip>
    );
  }

  return (
    <button
      ref={btnRef}
      type="button"
      onClick={openCommandMenu}
      className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg border border-border bg-elevated px-3 py-2 text-xs text-muted transition-colors hover:border-primary/40 hover:text-secondary focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Search className="h-3.5 w-3.5" aria-hidden="true" />
      <span className="flex-1 text-left">Search admin…</span>
      <kbd className="rounded border border-border px-1.5 py-0.5 text-[9px] font-semibold text-muted">
        ⌘K
      </kbd>
    </button>
  );
}

export { useCollapsed, COLLAPSE_KEY, EXPANDED_GROUPS_KEY };
