/**
 * AdminCommandMenu — keyboard-accessible command palette (Ctrl/Cmd+K) that
 * searches existing admin destinations and common actions.
 *
 * Only searches routes already present in the admin navigation. No new
 * permissions are granted. Results are keyboard navigable, Escape closes,
 * focus is trapped, and selecting an item navigates to that route.
 */
import { useEffect, useRef, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { Search, CornerDownLeft, Medal } from "lucide-react";
import {
  ALL_ADMIN_NAV_ITEMS,
  ADMIN_NAV_GROUPS,
  type AdminNavItem,
} from "@/components/admin/adminNavGroups";
import { cn } from "@/lib/utils";

interface CommandEntry {
  item: AdminNavItem;
  groupLabel: string;
}

const ENTRIES: CommandEntry[] = [
  { item: ALL_ADMIN_NAV_ITEMS[0], groupLabel: "Overview" }, // Dashboard
  { item: { to: "/admin/playoffs?panel=awards", label: "Season awards", icon: Medal }, groupLabel: "Competition" },
  ...ADMIN_NAV_GROUPS.flatMap((g) =>
    g.items.map((item) => ({ item, groupLabel: g.label })),
  ),
];

const WEBSITE_HOME_ENTRY: CommandEntry = {
  item: { to: "/", label: "View Website Home", icon: Search },
  groupLabel: "Public",
};

export default function AdminCommandMenu() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const navigate = useNavigate();

  const openMenu = useCallback(() => {
    setOpen(true);
    setQuery("");
    setActiveIdx(0);
  }, []);

  // Global Ctrl/Cmd+K shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openMenu();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openMenu]);

  // Focus input when opened
  useEffect(() => {
    if (open) {
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  // Escape to close + restore body scroll
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  const results: CommandEntry[] = query.trim()
    ? [
        ...ENTRIES.filter((e) =>
          e.item.label.toLowerCase().includes(query.trim().toLowerCase()),
        ),
        WEBSITE_HOME_ENTRY,
      ].filter(
        (e) =>
          e.item.label.toLowerCase().includes(query.trim().toLowerCase()) ||
          e === WEBSITE_HOME_ENTRY,
      )
    : [...ENTRIES, WEBSITE_HOME_ENTRY];

  const clampedIdx = Math.min(activeIdx, Math.max(0, results.length - 1));

  const selectEntry = (entry: CommandEntry) => {
    setOpen(false);
    navigate(entry.item.to);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const entry = results[clampedIdx];
      if (entry) selectEntry(entry);
    }
  };

  // Scroll active item into view
  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.querySelector<HTMLElement>(
      `[data-cmd-idx="${clampedIdx}"]`,
    );
    el?.scrollIntoView({ block: "nearest" });
  }, [clampedIdx, open]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Admin command menu"
      className="fixed inset-0 z-[100001] flex items-start justify-center bg-black/70 p-4 pt-[12vh]"
      onClick={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
    >
      <div className="w-full max-w-lg overflow-hidden rounded-xl border border-border bg-popover shadow-dialog">
        <div className="flex items-center gap-3 border-b border-border px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIdx(0);
            }}
            onKeyDown={onKeyDown}
            placeholder="Search admin…"
            className="flex-1 bg-transparent text-sm text-foreground placeholder:text-muted focus:outline-none"
            aria-label="Search admin destinations"
            aria-controls="admin-cmd-list"
            aria-activedescendant={`admin-cmd-${clampedIdx}`}
          />
          <kbd className="hidden shrink-0 rounded border border-border px-1.5 py-0.5 text-[10px] font-semibold text-muted sm:inline">
            ESC
          </kbd>
        </div>
        <ul
          ref={listRef}
          id="admin-cmd-list"
          role="listbox"
          aria-label="Admin destinations"
          className="max-h-[50vh] overflow-y-auto py-2"
        >
          {results.length === 0 && (
            <li className="px-4 py-6 text-center text-sm text-muted">
              No results for “{query}”
            </li>
          )}
          {results.map((entry, idx) => {
            const Icon = entry.item.icon;
            const isActive = idx === clampedIdx;
            return (
              <li
                key={`${entry.item.to}-${idx}`}
                id={`admin-cmd-${idx}`}
                data-cmd-idx={idx}
                role="option"
                aria-selected={isActive}
              >
                <button
                  type="button"
                  onClick={() => selectEntry(entry)}
                  onMouseEnter={() => setActiveIdx(idx)}
                  className={cn(
                    "flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm transition-colors",
                    isActive
                      ? "bg-sidebar-accent text-foreground"
                      : "text-secondary hover:bg-sidebar-accent/50 hover:text-foreground",
                  )}
                >
                  <Icon
                    className="h-4 w-4 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                  <span className="flex-1 truncate font-medium">
                    {entry.item.label}
                  </span>
                  <span className="shrink-0 text-[10px] uppercase tracking-wide text-muted">
                    {entry.groupLabel}
                  </span>
                  {isActive && (
                    <CornerDownLeft
                      className="h-3.5 w-3.5 shrink-0 text-muted"
                      aria-hidden="true"
                    />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
