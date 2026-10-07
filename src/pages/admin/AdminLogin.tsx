import { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useAuth } from "@/lib/supabase/auth";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { requestPasswordReset } from "@/lib/supabase/accounts";
import { LEAGUE_CONFIG } from "@/lib/leagueConfig";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/admin/PasswordInput";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Loader2, KeyRound, Mail, ArrowLeft, CheckCircle2 } from "lucide-react";

type Mode = "login" | "forgot";

export default function AdminLogin() {
  const navigate = useNavigate();
  const { signIn, status } = useAuth();

  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forgotSent, setForgotSent] = useState(false);

  // If already signed in as admin, go to the dashboard.
  useEffect(() => {
    if (status === "admin") {
      navigate("/admin", { replace: true });
    }
  }, [status, navigate]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    const { error } = await signIn(email.trim(), password);
    setSubmitting(false);
    if (error) {
      setError(error);
      return;
    }
    navigate("/admin", { replace: true });
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    await requestPasswordReset(email.trim());
    setSubmitting(false);
    setForgotSent(true);
  };

  if (!isSupabaseConfigured) {
    return <DatabaseSetupNotice />;
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-app px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 flex h-14 w-14 items-center justify-center overflow-hidden rounded-md border border-primary/20 bg-elevated">
            <img
              src={LEAGUE_CONFIG.logoPath}
              alt={`${LEAGUE_CONFIG.leagueName} logo`}
              className="h-full w-full object-contain p-1"
            />
          </div>
          <h1 className="text-display text-xl font-bold text-foreground">
            {LEAGUE_CONFIG.abbreviation} Admin
          </h1>
          <p className="text-xs text-muted">Authorized administrators only</p>
        </div>

        <Card className="border-border bg-card-grad card-edge">
          <CardHeader>
            <CardTitle className="text-lg">
              {mode === "login" ? "Sign in" : "Reset password"}
            </CardTitle>
            <CardDescription>
              {mode === "login"
                ? "Enter your administrator credentials."
                : "Enter your email to receive a reset link."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {mode === "login" ? (
              <form onSubmit={handleLogin} className="space-y-4" noValidate>
                <div className="space-y-2">
                  <Label htmlFor="email">Email</Label>
                  <div className="relative">
                    <Mail
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                      aria-hidden="true"
                    />
                    <Input
                      id="email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="pl-9"
                      placeholder="admin@example.com"
                      disabled={submitting}
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="password">Password</Label>
                  <PasswordInput
                    id="password"
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    disabled={submitting}
                  />
                </div>

                {error && (
                  <Alert variant="destructive">
                    <AlertDescription>{error}</AlertDescription>
                  </Alert>
                )}

                <Button
                  type="submit"
                  className="w-full"
                  disabled={submitting || !email || !password}
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" /> Signing in…
                    </>
                  ) : (
                    <>
                      <KeyRound className="h-4 w-4" /> Sign in
                    </>
                  )}
                </Button>

                <button
                  type="button"
                  onClick={() => {
                    setMode("forgot");
                    setError(null);
                    setForgotSent(false);
                  }}
                  className="w-full text-center text-xs font-medium text-muted hover:text-primary"
                >
                  Forgot password?
                </button>
              </form>
            ) : (
              <form onSubmit={handleForgot} className="space-y-4" noValidate>
                {forgotSent ? (
                  <Alert className="border-success/30 bg-success/10">
                    <CheckCircle2 className="h-4 w-4 text-success" />
                    <AlertDescription className="text-secondary">
                      If an administrator account exists for that email, a reset
                      link has been sent. Check your inbox.
                    </AlertDescription>
                  </Alert>
                ) : (
                  <div className="space-y-2">
                    <Label htmlFor="forgot-email">Email</Label>
                    <div className="relative">
                      <Mail
                        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                        aria-hidden="true"
                      />
                      <Input
                        id="forgot-email"
                        type="email"
                        autoComplete="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="pl-9"
                        placeholder="admin@example.com"
                        disabled={submitting}
                      />
                    </div>
                  </div>
                )}

                {error && (
                  <Alert variant="destructive">
                    <AlertDescription>{error}</AlertDescription>
                  </Alert>
                )}

                <Button
                  type="submit"
                  className="w-full"
                  disabled={submitting || !email}
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" /> Sending…
                    </>
                  ) : (
                    "Send reset link"
                  )}
                </Button>

                <button
                  type="button"
                  onClick={() => {
                    setMode("login");
                    setError(null);
                    setForgotSent(false);
                  }}
                  className="flex w-full items-center justify-center gap-1 text-xs font-medium text-muted hover:text-primary"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Back to sign in
                </button>
              </form>
            )}
          </CardContent>
        </Card>

        <div className="mt-4 text-center">
          <button
            type="button"
            onClick={() => navigate("/")}
            className="text-xs text-muted hover:text-primary"
          >
            ← Back to {LEAGUE_CONFIG.abbreviation}
          </button>
        </div>
      </div>
    </div>
  );
}

function DatabaseSetupNotice() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-app px-4 py-10">
      <Card className="w-full max-w-lg border-border bg-card-grad card-edge">
        <CardHeader>
          <CardTitle className="text-lg">Database Setup Required</CardTitle>
          <CardDescription>
            Administrator sign-in requires a connected Supabase project.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-secondary">
          <p>
            The public website continues to run on its existing CSV data, but
            admin account features need a live Supabase connection.
          </p>
          <p>Required configuration (publishable values only):</p>
          <pre className="overflow-x-auto rounded-md border border-border bg-card-2 p-3 text-xs text-foreground">
            {`VITE_SUPABASE_URL
VITE_SUPABASE_PUBLISHABLE_KEY`}
          </pre>
          <p className="text-xs text-muted">
            See <code className="text-foreground">SUPABASE_SETUP.md</code> for
            the full setup and deployment guide.
          </p>
          <div className="pt-2">
            <Link to="/">
              <Button variant="outline" size="sm">
                Back to site
              </Button>
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
