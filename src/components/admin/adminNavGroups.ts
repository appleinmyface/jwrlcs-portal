/**
 * Admin navigation configuration — grouped into collapsible sections.
 *
 * Groups follow the normal league-management workflow:
 *   1. Build the season          → League Setup
 *   2. Configure teams/players   → League Setup
 *   3. Build rosters             → League Setup
 *   4. Create the schedule       → Competition
 *   5. Import or enter results   → Competition
 *   6. Review statistics         → Competition
 *   7. Manage league operations  → League Operations
 *   8. Inspect system history    → System
 *
 * Route paths are never changed here — only labels and grouping.
 */
import {
  LayoutDashboard,
  Trophy,
  Users,
  UserCog,
  ClipboardList,
  CalendarDays,
  FileVideo,
  Trophy as ResultIcon,
  BarChart3,
  ArrowRightLeft,
  Megaphone,
  Trophy as PowerIcon,
  History,
  ShieldAlert,
} from "lucide-react";

export interface AdminNavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  end?: boolean;
}

export interface AdminNavGroup {
  id: string;
  label: string;
  items: AdminNavItem[];
}

/** Overview is always visible (not collapsible). */
export const OVERVIEW_ITEMS: AdminNavItem[] = [
  { to: "/admin", label: "Dashboard", icon: LayoutDashboard, end: true },
];

export const ADMIN_NAV_GROUPS: AdminNavGroup[] = [
  {
    id: "league-setup",
    label: "League Setup",
    items: [
      { to: "/admin/seasons", label: "Seasons", icon: Trophy },
      { to: "/admin/teams", label: "Teams", icon: Users },
      { to: "/admin/players", label: "Players", icon: UserCog },
      { to: "/admin/rosters", label: "Rosters", icon: ClipboardList },
    ],
  },
  {
    id: "competition",
    label: "Competition",
    items: [
      { to: "/admin/schedule", label: "Schedule", icon: CalendarDays },
      { to: "/admin/replay-import", label: "Replay Import", icon: FileVideo },
      { to: "/admin/results", label: "Enter Match Result", icon: ResultIcon },
      { to: "/admin/statistics", label: "Game Statistics", icon: BarChart3 },
    ],
  },
  {
    id: "league-operations",
    label: "League Operations",
    items: [
      {
        to: "/admin/transactions",
        label: "Transactions",
        icon: ArrowRightLeft,
      },
      {
        to: "/admin/announcements",
        label: "Announcements & Events",
        icon: Megaphone,
      },
      {
        to: "/admin/power-rankings",
        label: "Power Rankings",
        icon: PowerIcon,
      },
      { to: "/admin/playoffs", label: "Playoffs", icon: Trophy },
    ],
  },
  {
    id: "system",
    label: "System",
    items: [
      { to: "/admin/audit", label: "Audit Log", icon: History },
      { to: "/admin/account", label: "Account", icon: ShieldAlert },
    ],
  },
];

/** Flat list of every admin route (used by command menu + tests). */
export const ALL_ADMIN_NAV_ITEMS: AdminNavItem[] = [
  ...OVERVIEW_ITEMS,
  ...ADMIN_NAV_GROUPS.flatMap((g) => g.items),
];

/** Find the group id that contains a given pathname. */
export function groupForPath(pathname: string): string | null {
  // Overview (Dashboard) has no collapsible group.
  for (const group of ADMIN_NAV_GROUPS) {
    if (group.items.some((item) => item.to === pathname)) {
      return group.id;
    }
  }
  return null;
}

/** Find the nav item label for a given pathname (for breadcrumbs). */
export function labelForPath(pathname: string): string | null {
  const all = ALL_ADMIN_NAV_ITEMS;
  // Exact match first.
  const exact = all.find((i) => i.to === pathname);
  if (exact) return exact.label;
  // Prefix match for nested routes (e.g. /admin/players/123).
  const prefix = all
    .filter((i) => !i.end && pathname.startsWith(i.to + "/"))
    .sort((a, b) => b.to.length - a.to.length)[0];
  return prefix?.label ?? null;
}

/** Find the group label for breadcrumbs. */
export function groupLabelForPath(pathname: string): string | null {
  const gid = groupForPath(pathname);
  if (!gid) return null;
  return ADMIN_NAV_GROUPS.find((g) => g.id === gid)?.label ?? null;
}
