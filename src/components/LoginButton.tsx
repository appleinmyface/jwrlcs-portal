import { Link } from "react-router-dom";
import { LogIn, LayoutDashboard } from "lucide-react";
import { useAuth } from "@/lib/supabase/auth";
import { cn } from "@/lib/utils";

/**
 * Public "Log In" / "Admin Dashboard" button.
 *
 * - When no verified administrator is signed in → "Log In" → /admin/login
 * - When a verified administrator is signed in  → "Admin Dashboard" → /admin/account
 *
 * Uses only JWRLCS semantic design tokens so it matches the existing header
 * colors, typography, border radius, hover and focus states.
 */
export default function LoginButton({
  className,
  fullWidth = false,
  onClick,
}: {
  className?: string;
  fullWidth?: boolean;
  onClick?: () => void;
}) {
  const { status } = useAuth();
  const isAdmin = status === "admin";

  return (
    <Link
      to={isAdmin ? "/admin" : "/admin/login"}
      onClick={onClick}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-md border border-primary/30 bg-primary/10 px-4 py-2 text-sm font-semibold text-primary transition-colors outline-none hover:bg-primary/20 hover:border-primary/50 focus-visible:ring-2 focus-visible:ring-ring touch-target",
        fullWidth && "w-full",
        className,
      )}
      aria-label={isAdmin ? "Admin Dashboard" : "Log in to admin"}
    >
      {isAdmin ? (
        <LayoutDashboard className="h-4 w-4 shrink-0" aria-hidden="true" />
      ) : (
        <LogIn className="h-4 w-4 shrink-0" aria-hidden="true" />
      )}
      <span>{isAdmin ? "Admin Dashboard" : "Log In"}</span>
    </Link>
  );
}
