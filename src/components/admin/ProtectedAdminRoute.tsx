/**
 * Protected admin route wrapper — authorization only.
 *
 * This wrapper does NOT render a sidebar, header, or AdminLayout. Each admin
 * page renders its own single AdminLayout with the correct page title. This
 * prevents the duplicate-shell bug (two sidebars / two headers).
 *
 * Authorization is enforced by Row Level Security in the database; this wrapper
 * only gates the UI. A user may access admin routes only when:
 *   1. Supabase is configured.
 *   2. The user is authenticated.
 *   3. A matching `administrator_profiles` row exists.
 *   4. administrator_role is 'owner' or 'administrator'.
 *   5. is_verified = true, verified_at is not null, disabled_at is null.
 *
 * - Logged-out → redirect to /admin/login
 * - Unverified / disabled / non-admin → Unauthorized screen
 * - Supabase not configured → Database Setup Required screen
 */
import { Navigate, Link } from "react-router-dom";
import { useAuth } from "@/lib/supabase/auth";
import { getActiveProject, isSupabaseConfigured, setActiveProject } from "@/lib/supabase/config";
import { ShieldAlert, Lock, Database } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { LEAGUE_CONFIG } from "@/lib/leagueConfig";

export default function ProtectedAdminRoute({
  children,
}: {
  children: React.ReactNode;
}) {
  const { status } = useAuth();

  if (!isSupabaseConfigured) {
    return <DatabaseSetupNotice />;
  }

  if (status === "loading") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-app text-muted">
        <ShieldAlert className="mr-2 h-5 w-5 animate-pulse" /> Verifying access…
      </div>
    );
  }

  if (status === "anonymous") {
    return <Navigate to="/admin/login" replace />;
  }

  if (status === "unconfigured") {
    return <DatabaseSetupNotice />;
  }

  if (status === "authenticated-non-admin") {
    return <UnauthorizedNotice />;
  }

  return <>{children}</>;
}

function UnauthorizedNotice() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-app px-4 py-10">
      <Card className="w-full max-w-md border-border bg-card-grad card-edge">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Lock className="h-5 w-5 text-destructive" /> Access denied
          </CardTitle>
          <CardDescription>
            Your account is not a verified administrator.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-secondary">
            You are signed in, but your account is not verified or has been
            disabled. Contact an owner if you believe this is an error.
          </p>
          <Link to="/admin/login">
            <Button variant="outline" className="w-full">
              Back to sign in
            </Button>
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}

export function DatabaseSetupNotice() {
  const staging = getActiveProject() === "qa";
  return (
    <div className="flex min-h-screen items-center justify-center bg-app px-4 py-10">
      <Card className="w-full max-w-lg border-border bg-card-grad card-edge">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Database className="h-5 w-5 text-primary" /> Database Setup
            Required
          </CardTitle>
          <CardDescription>
            Administrator features require a connected Supabase project.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-secondary">
          <p>{staging
            ? "QA staging is unavailable. Check its project URL and publishable key, or switch back to Production."
            : "Connect the database to use the admin dashboard."}</p>
          <p>Required configuration (publishable values only):</p>
          <pre className="overflow-x-auto rounded-md border border-border bg-card-2 p-3 text-xs text-foreground">
            {`VITE_SUPABASE_URL
VITE_SUPABASE_PUBLISHABLE_KEY`}
          </pre>
          <p className="text-xs text-muted">
            See <code className="text-foreground">SUPABASE_SETUP.md</code> for
            the full setup and deployment guide.
          </p>
          <div className="flex flex-wrap gap-2 pt-2">
            {staging && (
              <Button size="sm" onClick={() => {
                setActiveProject("production");
                window.location.reload();
              }}>Switch to Production</Button>
            )}
            <Button asChild variant="outline" size="sm">
              <Link to="/">Back to {LEAGUE_CONFIG.abbreviation}</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
