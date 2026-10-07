import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Gamepad2, Loader2 } from "lucide-react";
import {
  fetchPrimaryAccount,
  PLATFORMS,
  type GameAccountFormValues,
  type Platform,
  type PlayerGameAccount,
} from "@/lib/supabase/players";

const EMPTY_ACCOUNT: GameAccountFormValues = {
  platform: "epic",
  platform_user_id: "",
  current_username: "",
  tracker_url: "",
  is_primary: true,
  is_active: true,
  is_public: true,
  verified: false,
};

/**
 * Section 2 of the player form: the primary Rocket League game account.
 * When editing, loads the existing primary account and pre-populates the
 * fields. When the player has no account, offers an "Add" button. When
 * creating, the section is enabled by default but can be disabled.
 */
export function PlayerAccountSection({
  playerId,
  isEdit,
  submitting,
  addAccount,
  setAddAccount,
  account,
  setAccount,
}: {
  playerId: string | null;
  isEdit: boolean;
  submitting: boolean;
  addAccount: boolean;
  setAddAccount: (v: boolean) => void;
  account: GameAccountFormValues;
  setAccount: React.Dispatch<React.SetStateAction<GameAccountFormValues>>;
}) {
  const [existingAccount, setExistingAccount] =
    useState<PlayerGameAccount | null>(null);
  const [loading, setLoading] = useState(isEdit);

  useEffect(() => {
    let active = true;
    if (!playerId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    fetchPrimaryAccount(playerId).then((acct) => {
      if (!active) return;
      setExistingAccount(acct);
      if (acct) {
        setAddAccount(true);
        setAccount({
          platform: acct.platform,
          platform_user_id: acct.platform_user_id,
          current_username: acct.current_username,
          tracker_url: acct.tracker_url ?? "",
          is_primary: acct.is_primary,
          is_active: acct.is_active,
          is_public: acct.is_public,
          verified: !!acct.verified_at,
        });
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playerId]);

  function setAcct<K extends keyof GameAccountFormValues>(
    k: K,
    v: GameAccountFormValues[K],
  ) {
    setAccount((p) => ({ ...p, [k]: v }));
  }

  return (
    <fieldset className="space-y-4 rounded-lg border border-border bg-card-2/40 p-4">
      <legend className="px-2 text-xs font-semibold uppercase tracking-wide text-muted">
        Primary Rocket League Account
      </legend>

      {isEdit && loading ? (
        <p className="flex items-center gap-2 text-sm text-muted">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading existing account…
        </p>
      ) : isEdit && !existingAccount && !addAccount ? (
        <div className="space-y-3">
          <p className="text-sm text-muted">
            No primary Rocket League account is recorded.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setAddAccount(true)}
            disabled={submitting}
          >
            <Gamepad2 className="h-4 w-4" /> Add Primary Game Account
          </Button>
        </div>
      ) : (
        <>
          <label className="flex w-full items-center gap-2 text-sm text-foreground">
            <Checkbox
              checked={addAccount}
              onCheckedChange={(c) => setAddAccount(c === true)}
              disabled={submitting}
              aria-label="Add primary game account"
            />
            Add Primary Game Account
          </label>

          {addAccount && (
            <div className="space-y-4">
              {isEdit && existingAccount && (
                <p className="text-xs text-muted">
                  Updating existing account (ID:{" "}
                  {existingAccount.platform_user_id}). No duplicate will be
                  created.
                </p>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="acct-platform">Platform</Label>
                  <Select
                    value={account.platform}
                    onValueChange={(v) => setAcct("platform", v as Platform)}
                  >
                    <SelectTrigger id="acct-platform" disabled={submitting}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PLATFORMS.map((p) => (
                        <SelectItem key={p} value={p}>
                          {p}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="acct-username">Current Gamer Tag</Label>
                  <Input
                    id="acct-username"
                    required
                    maxLength={100}
                    value={account.current_username}
                    onChange={(e) =>
                      setAcct("current_username", e.target.value)
                    }
                    placeholder="The 1st PROGRAM"
                    disabled={submitting}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="acct-pid">Platform Account ID</Label>
                  <Input
                    id="acct-pid"
                    required
                    maxLength={200}
                    value={account.platform_user_id}
                    onChange={(e) =>
                      setAcct("platform_user_id", e.target.value)
                    }
                    placeholder="76561198…"
                    disabled={submitting}
                  />
                  <p className="text-[11px] text-muted">
                    Used as the player's stable identity for replay imports.
                    This is not the visible gamer tag.
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="acct-tracker">Tracker URL</Label>
                  <Input
                    id="acct-tracker"
                    type="url"
                    value={account.tracker_url}
                    onChange={(e) => setAcct("tracker_url", e.target.value)}
                    placeholder="https://rocketleague.tracker.network/…"
                    disabled={submitting}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-5 pt-1">
                <label className="flex items-center gap-2 text-sm text-foreground">
                  <Checkbox
                    checked={account.is_public}
                    onCheckedChange={(c) => setAcct("is_public", c === true)}
                    disabled={submitting}
                  />
                  Public Account
                </label>
                <label className="flex items-center gap-2 text-sm text-foreground">
                  <Checkbox
                    checked={account.verified}
                    onCheckedChange={(c) => setAcct("verified", c === true)}
                    disabled={submitting}
                  />
                  Verified Account
                </label>
                <label className="flex items-center gap-2 text-sm text-foreground">
                  <Checkbox
                    checked={account.is_active}
                    onCheckedChange={(c) => setAcct("is_active", c === true)}
                    disabled={submitting}
                  />
                  Active Account
                </label>
              </div>
            </div>
          )}
        </>
      )}
    </fieldset>
  );
}

export { EMPTY_ACCOUNT };
