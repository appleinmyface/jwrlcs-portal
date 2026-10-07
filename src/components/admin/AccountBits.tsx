import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2, X, Pencil } from "lucide-react";
import {
  createGameAccount,
  updateGameAccount,
  setGameAccountActive,
  verifyGameAccount,
  deleteGameAccount,
  PLATFORMS,
  type PlayerGameAccount,
  type GameAccountFormValues,
  type Platform,
} from "@/lib/supabase/players";

/** Add/edit game account form. Platform account ID is the stable identity. */
export function AccountForm({
  playerId,
  editing,
  onClose,
  onSaved,
}: {
  playerId: string;
  editing: PlayerGameAccount | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [values, setValues] = useState<GameAccountFormValues>(() =>
    editing
      ? {
          platform: editing.platform,
          platform_user_id: editing.platform_user_id,
          current_username: editing.current_username,
          tracker_url: editing.tracker_url ?? "",
          is_primary: editing.is_primary,
          is_active: editing.is_active,
          is_public: editing.is_public,
          verified: !!editing.verified_at,
        }
      : {
          platform: "epic",
          platform_user_id: "",
          current_username: "",
          tracker_url: "",
          is_primary: true,
          is_active: true,
          is_public: true,
          verified: false,
        },
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof GameAccountFormValues>(
    k: K,
    v: GameAccountFormValues[K],
  ) => setValues((p) => ({ ...p, [k]: v }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    const res = editing
      ? await updateGameAccount(editing.id, playerId, values)
      : await createGameAccount(playerId, values);
    setSubmitting(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    onSaved();
  };

  return (
    <div className="rounded-lg border border-border bg-card-2 p-4">
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="acc-platform">Platform</Label>
            <Select
              value={values.platform}
              onValueChange={(v) => set("platform", v as Platform)}
            >
              <SelectTrigger
                id="acc-platform"
                disabled={submitting || !!editing}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PLATFORMS.map((p) => (
                  <SelectItem key={p} value={p} className="capitalize">
                    {p}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="acc-username">Current Username</Label>
            <Input
              id="acc-username"
              required
              value={values.current_username}
              onChange={(e) => set("current_username", e.target.value)}
              placeholder="Gamer tag (exact capitalization)"
              disabled={submitting}
            />
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="acc-id">Platform Account ID</Label>
          <Input
            id="acc-id"
            required
            value={values.platform_user_id}
            onChange={(e) => set("platform_user_id", e.target.value)}
            placeholder="Stable platform account ID"
            disabled={submitting || !!editing}
          />
          <p className="text-xs text-muted">
            Treated as the stable identity — cannot be changed after creation.
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="acc-tracker">Tracker URL</Label>
          <Input
            id="acc-tracker"
            type="url"
            value={values.tracker_url}
            onChange={(e) => set("tracker_url", e.target.value)}
            placeholder="https://rocketleague.tracker.network/…"
            disabled={submitting}
          />
        </div>

        <div className="grid grid-cols-3 gap-3">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={values.is_primary}
              onChange={(e) => set("is_primary", e.target.checked)}
              disabled={submitting}
              className="h-4 w-4 rounded border-border"
            />
            Primary
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={values.is_active}
              onChange={(e) => set("is_active", e.target.checked)}
              disabled={submitting}
              className="h-4 w-4 rounded border-border"
            />
            Active
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={values.is_public}
              onChange={(e) => set("is_public", e.target.checked)}
              disabled={submitting}
              className="h-4 w-4 rounded border-border"
            />
            Public
          </label>
        </div>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={submitting}
          >
            <X className="h-4 w-4" /> Cancel
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Saving…
              </>
            ) : (
              <>{editing ? "Save account" : "Add account"}</>
            )}
          </Button>
        </div>
      </form>
    </div>
  );
}

/** One game-account row with verify/activate/delete actions. */
export function AccountRow({
  account,
  onEdit,
  onChanged,
}: {
  account: PlayerGameAccount;
  onEdit: () => void;
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const run = async (fn: () => Promise<{ error: string | null }>) => {
    setBusy(true);
    setErr(null);
    const { error } = await fn();
    setBusy(false);
    if (error) {
      setErr(error);
      return;
    }
    onChanged();
  };

  return (
    <>
      <tr className="border-b border-border/60 last:border-0">
        <td className="px-3 py-2">
          <span className="font-semibold capitalize text-foreground">
            {account.platform}
          </span>
          {account.is_primary && (
            <span className="ml-1.5 rounded border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-[9px] font-bold uppercase text-primary">
              primary
            </span>
          )}
        </td>
        <td className="px-3 py-2 text-foreground">
          {account.current_username}
        </td>
        <td className="px-3 py-2 font-mono text-xs text-muted">
          {account.platform_user_id}
        </td>
        <td className="px-3 py-2">
          <div className="flex flex-wrap gap-1">
            <span
              className={`rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                account.is_active
                  ? "border-success/30 bg-success/10 text-success"
                  : "border-border bg-muted/30 text-muted"
              }`}
            >
              {account.is_active ? "Active" : "Inactive"}
            </span>
            {account.verified_at && (
              <span className="rounded border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-[9px] font-bold uppercase text-primary">
                verified
              </span>
            )}
          </div>
        </td>
        <td className="px-3 py-2">
          <div className="flex items-center justify-end gap-1">
            <button
              type="button"
              aria-label="Edit account"
              onClick={onEdit}
              className="touch-target inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-card-2 text-muted hover:text-foreground"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label={
                account.is_active ? "Deactivate account" : "Activate account"
              }
              disabled={busy}
              onClick={() =>
                run(() => setGameAccountActive(account.id, !account.is_active))
              }
              className="touch-target inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-card-2 text-muted hover:text-foreground disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            </button>
            <button
              type="button"
              aria-label="Verify account"
              disabled={busy || !!account.verified_at}
              onClick={() => run(() => verifyGameAccount(account.id))}
              className="touch-target inline-flex h-8 w-8 items-center justify-center rounded-md border border-primary/30 bg-primary/10 text-primary disabled:opacity-50"
            >
              ✓
            </button>
            <button
              type="button"
              aria-label="Delete account"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  if (
                    !confirm(
                      "Delete this account? If it has history, deactivate it instead.",
                    )
                  )
                    return { error: null };
                  return deleteGameAccount(account.id);
                })
              }
              className="touch-target inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-card-2 text-destructive hover:border-destructive/40 disabled:opacity-50"
            >
              ✕
            </button>
          </div>
        </td>
      </tr>
      {err && (
        <tr>
          <td colSpan={5} className="px-3 py-2">
            <Alert variant="destructive">
              <AlertDescription>{err}</AlertDescription>
            </Alert>
          </td>
        </tr>
      )}
    </>
  );
}
