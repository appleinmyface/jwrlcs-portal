import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getSupabaseClient } from "@/lib/supabase/client";
import {
  validatePassword,
  updatePassword,
  MIN_PASSWORD_LENGTH,
} from "@/lib/supabase/accounts";
import { LEAGUE_CONFIG } from "@/lib/leagueConfig";
import { Button } from "@/components/ui/button";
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
import {
  Loader2,
  CheckCircle2,
  ShieldCheck,
  AlertTriangle,
} from "lucide-react";

type Phase = "checking" | "invalid" | "ready" | "success";

export default function AdminResetPassword() {
  const [phase, setPhase] = useState<Phase>("checking");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Wait for Supabase to restore the recovery/invitation session.
  useEffect(() => {
    if (!isSupabaseConfigured) {
      setPhase("invalid");
      return;
    }
    const supabase = getSupabaseClient();
    if (!supabase) {
      setPhase("invalid");
      return;
    }

    let active = true;
    let unsub: (() => void) | null = null;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        if (data.session?.user) {
          setPhase("ready");
          return;
        }
        // Listen for the session that arrives from the recovery link.
        const { data: sub } = supabase.auth.onAuthStateChange(
          (_event, session) => {
            if (session?.user) {
              setPhase("ready");
            }
          },
        );
        unsub = () => sub.subscription.unsubscribe();
        // Give it a moment; if nothing arrives, mark invalid.
        timeoutId = setTimeout(() => {
          setPhase((p) => (p === "checking" ? "invalid" : p));
        }, 4000);
      })
      .catch(() => {
        if (active) setPhase("invalid");
      });

    return () => {
      active = false;
      if (timeoutId) clearTimeout(timeoutId);
      if (unsub) unsub();
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    const validationError = validatePassword(password, confirm);
    if (validationError) {
      setError(validationError);
      return;
    }
    setSubmitting(true);
    const { error } = await updatePassword(password);
    setSubmitting(false);
    if (error) {
      setError(error);
      return;
    }
    setPassword("");
    setConfirm("");
    setPhase("success");
  };

  if (!isSupabaseConfigured) {
    return <UnconfiguredNotice />;
  }

  if (phase === "checking") {
    return (
      <Centered>
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
        <p className="mt-3 text-sm text-muted">Verifying your link…</p>
      </Centered>
    );
  }

  if (phase === "invalid") {
    return (
      <Centered>
        <Card className="w-full max-w-md border-border bg-card-grad card-edge">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <AlertTriangle className="h-5 w-5 text-warning" /> Invalid or
              expired link
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-secondary">
              This password-reset link is invalid or has expired. Please request
              a new one.
            </p>
            <Link to="/admin/login">
              <Button className="w-full">Back to sign in</Button>
            </Link>
          </CardContent>
        </Card>
      </Centered>
    );
  }

  if (phase === "success") {
    return (
      <Centered>
        <Card className="w-full max-w-md border-border bg-card-grad card-edge">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <CheckCircle2 className="h-5 w-5 text-success" /> Password updated
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-secondary">
              Your password has been updated successfully. You can now sign in
              with your new password.
            </p>
            <Link to="/admin/login">
              <Button className="w-full">Back to sign in</Button>
            </Link>
          </CardContent>
        </Card>
      </Centered>
    );
  }

  return (
    <Centered>
      <div className="mb-6 flex flex-col items-center text-center">
        <div className="mb-3 flex h-14 w-14 items-center justify-center overflow-hidden rounded-md border border-primary/20 bg-elevated">
          <img
            src={LEAGUE_CONFIG.logoPath}
            alt={`${LEAGUE_CONFIG.leagueName} logo`}
            className="h-full w-full object-contain p-1"
          />
        </div>
        <h1 className="text-display text-xl font-bold text-foreground">
          Set your password
        </h1>
        <p className="text-xs text-muted">
          Choose a strong password for your administrator account
        </p>
      </div>

      <Card className="w-full max-w-md border-border bg-card-grad card-edge">
        <CardHeader>
          <CardTitle className="text-lg">New password</CardTitle>
          <CardDescription>
            At least {MIN_PASSWORD_LENGTH} characters. Password managers and
            paste are supported.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div className="space-y-2">
              <Label htmlFor="new-password">New password</Label>
              <PasswordInput
                id="new-password"
                autoComplete="new-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 12 characters"
                disabled={submitting}
                toggleLabel="Show new password"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirm-password">Confirm password</Label>
              <PasswordInput
                id="confirm-password"
                autoComplete="new-password"
                required
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder="Re-enter your new password"
                disabled={submitting}
                toggleLabel="Show confirm password"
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
              disabled={submitting || !password || !confirm}
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Updating…
                </>
              ) : (
                <>
                  <ShieldCheck className="h-4 w-4" /> Update password
                </>
              )}
            </Button>
          </form>
        </CardContent>
      </Card>
    </Centered>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-app px-4 py-10">
      <div className="w-full max-w-md">{children}</div>
    </div>
  );
}

function UnconfiguredNotice() {
  return (
    <Centered>
      <Card className="w-full max-w-md border-border bg-card-grad card-edge">
        <CardHeader>
          <CardTitle className="text-lg">Database Setup Required</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-secondary">
          <p>
            Password reset requires a connected Supabase project. The public
            website remains operational through its CSV data.
          </p>
          <Link to="/">
            <Button variant="outline" size="sm">
              Back to site
            </Button>
          </Link>
        </CardContent>
      </Card>
    </Centered>
  );
}
