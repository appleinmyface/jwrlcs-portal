import { useCallback, useEffect, useState } from "react";

import AdminLayout from "@/components/admin/AdminLayout";
import {
  loadAccountAccess,
  updatePassword,
  inviteAdministrator,
  validatePassword,
  MIN_PASSWORD_LENGTH,
  type AccountAccess,
} from "@/lib/supabase/accounts";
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
import {
  Loader2,
  KeyRound,
  UserPlus,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";

export default function AdminAccount() {
  const [access, setAccess] = useState<AccountAccess | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    const a = await loadAccountAccess();
    setAccess(a);
    setLoading(false);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  if (loading) {
    return (
      <AdminLayout title="Account">
        <div className="flex items-center justify-center py-20 text-muted">
          <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading account…
        </div>
      </AdminLayout>
    );
  }

  if (access?.status !== "access" || !access.profile) {
    return (
      <AdminLayout title="Account">
        <p className="text-sm text-muted">Unable to load account details.</p>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout title="Account">
      <div className="space-y-6">
        {/* Account summary */}
        <Card className="border-border bg-card-grad card-edge">
          <CardHeader>
            <CardTitle className="text-lg">Administrator Account</CardTitle>
            <CardDescription>
              Signed in as {access.profile.display_name}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <dt className="text-xs text-muted">Display name</dt>
                <dd className="text-sm font-semibold text-foreground">
                  {access.profile.display_name}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Role</dt>
                <dd className="text-sm font-semibold capitalize text-foreground">
                  {access.profile.administrator_role}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Status</dt>
                <dd className="flex items-center gap-1.5 text-sm font-semibold text-success">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Verified
                </dd>
              </div>
            </dl>
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <ChangePasswordCard />
          {access.isOwner && <InviteAdministratorCard onSuccess={refresh} />}
        </div>
      </div>
    </AdminLayout>
  );
}

function ChangePasswordCard() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSuccess(false);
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
    setSuccess(true);
  };

  return (
    <Card className="border-border bg-card-grad card-edge">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <KeyRound className="h-4 w-4 text-primary" /> Change My Password
        </CardTitle>
        <CardDescription>
          At least {MIN_PASSWORD_LENGTH} characters.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="space-y-2">
            <Label htmlFor="acct-new-password">New password</Label>
            <PasswordInput
              id="acct-new-password"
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
            <Label htmlFor="acct-confirm-password">Confirm password</Label>
            <PasswordInput
              id="acct-confirm-password"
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
          {success && (
            <Alert className="border-success/30 bg-success/10">
              <CheckCircle2 className="h-4 w-4 text-success" />
              <AlertDescription className="text-secondary">
                Your password has been updated.
              </AlertDescription>
            </Alert>
          )}

          <Button
            type="submit"
            disabled={submitting || !password || !confirm}
            className="w-full sm:w-auto"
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
  );
}

function InviteAdministratorCard({ onSuccess }: { onSuccess: () => void }) {
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const handleInvite = async () => {
    if (submitting) return;
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    const result = await inviteAdministrator(email.trim(), displayName.trim());
    setSubmitting(false);
    setConfirmOpen(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    setSuccess(`Invitation sent to ${email.trim()}.`);
    setDisplayName("");
    setEmail("");
    onSuccess();
  };

  return (
    <Card className="border-border bg-card-grad card-edge">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <UserPlus className="h-4 w-4 text-primary" /> Invite New Administrator
        </CardTitle>
        <CardDescription>
          Owners only. The invitee sets their own password via email.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (displayName.trim() && email.trim()) setConfirmOpen(true);
          }}
          className="space-y-4"
          noValidate
        >
          <div className="space-y-2">
            <Label htmlFor="invite-name">Display name</Label>
            <Input
              id="invite-name"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Administrator name"
              disabled={submitting}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="invite-email">Email address</Label>
            <Input
              id="invite-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@example.com"
              disabled={submitting}
            />
          </div>

          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          {success && (
            <Alert className="border-success/30 bg-success/10">
              <CheckCircle2 className="h-4 w-4 text-success" />
              <AlertDescription className="text-secondary">
                {success}
              </AlertDescription>
            </Alert>
          )}

          {confirmOpen ? (
            <div className="space-y-3 rounded-md border border-warning/30 bg-warning/10 p-3">
              <p className="flex items-start gap-2 text-xs text-secondary">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                Send an administrator invitation to{" "}
                <strong className="text-foreground">{email.trim()}</strong> (
                {displayName.trim()})? They will receive an email to set their
                password.
              </p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Button
                  type="button"
                  onClick={handleInvite}
                  disabled={submitting}
                  className="w-full sm:w-auto"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" /> Sending…
                    </>
                  ) : (
                    "Confirm & send"
                  )}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setConfirmOpen(false)}
                  disabled={submitting}
                  className="w-full sm:w-auto"
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <Button
              type="submit"
              disabled={submitting || !displayName.trim() || !email.trim()}
              className="w-full sm:w-auto"
            >
              <UserPlus className="h-4 w-4" /> Send invitation
            </Button>
          )}
        </form>
      </CardContent>
    </Card>
  );
}
