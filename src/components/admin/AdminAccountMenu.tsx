/**
 * AdminAccountMenu — compact account dropdown shown in the admin header.
 *
 * Shows: avatar/initials, user name, role badge, chevron.
 * Menu contents: Connected status, Account, Website Home, Sign out.
 */
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ChevronDown,
  LogOut,
  User as UserIcon,
  Home,
  Check,
} from "lucide-react";
import { useAuth } from "@/lib/supabase/auth";
import { cn } from "@/lib/utils";

export default function AdminAccountMenu() {
  const { user, profile, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  const name =
    profile?.display_name || user?.email?.split("@")[0] || "Administrator";
  const role = profile?.administrator_role ?? "admin";
  const initials = name
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (
        menuRef.current &&
        !menuRef.current.contains(e.target as Node) &&
        btnRef.current &&
        !btnRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        btnRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const handleSignOut = async () => {
    setOpen(false);
    await signOut();
    navigate("/admin/login");
  };

  return (
    <div className="relative">
      <button
        ref={btnRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Account menu: ${name}, ${role}`}
        className="flex min-h-[44px] items-center gap-2 rounded-lg border border-border bg-elevated px-2.5 py-1.5 text-sm transition-colors hover:border-primary/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-primary to-primary-glow text-xs font-bold text-primary-foreground">
          {initials || <UserIcon className="h-3.5 w-3.5" aria-hidden="true" />}
        </span>
        <span className="hidden text-left sm:block">
          <span className="block max-w-[120px] truncate text-xs font-semibold leading-tight text-foreground">
            {name}
          </span>
          <span className="block text-[10px] uppercase tracking-wide text-primary">
            {role}
          </span>
        </span>
        <ChevronDown
          className={cn(
            "h-4 w-4 text-muted transition-transform",
            open && "rotate-180",
          )}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          ref={menuRef}
          role="menu"
          className="absolute right-0 top-full z-50 mt-1.5 w-56 overflow-hidden rounded-lg border border-border bg-popover shadow-dialog"
        >
          <div className="border-b border-border px-3 py-2.5">
            <p className="text-sm font-semibold text-foreground">{name}</p>
            <p className="flex items-center gap-1 text-[11px] text-muted">
              <Check className="h-3 w-3 text-success" aria-hidden="true" />
              Connected · {role}
            </p>
          </div>
          <Link
            to="/admin/account"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2.5 px-3 py-2.5 text-sm text-secondary transition-colors hover:bg-sidebar-accent hover:text-foreground"
          >
            <UserIcon className="h-4 w-4 text-muted" aria-hidden="true" />
            Account
          </Link>
          <Link
            to="/"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2.5 px-3 py-2.5 text-sm text-secondary transition-colors hover:bg-sidebar-accent hover:text-foreground"
          >
            <Home className="h-4 w-4 text-muted" aria-hidden="true" />
            Website Home
          </Link>
          <button
            type="button"
            role="menuitem"
            onClick={handleSignOut}
            className="flex w-full items-center gap-2.5 border-t border-border px-3 py-2.5 text-left text-sm text-destructive transition-colors hover:bg-destructive/10"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}
