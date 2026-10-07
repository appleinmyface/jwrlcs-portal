import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2, UserCog, X, Gamepad2 } from "lucide-react";
import {
  createPlayerWithAccount,
  updatePlayerWithAccount,
  fetchPrimaryAccount,
  validatePlayerForm,
  validateGameAccountForm,
  slugify,
  PLATFORMS,
  type AdminPlayer,
  type PlayerFormValues,
  type GameAccountFormValues,
  type Platform,
  type PublicationState,
} from "@/lib/supabase/players";

const EMPTY_FORM: PlayerFormValues = {
  display_name: "",
  slug: "",
  discord_username: "",
  official_jwrl_rating: null,
  country_code: "",
  is_active: true,
  publication_state: "draft",
};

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

export function PlayerFormDialog({
  player,
  onClose,
  onSaved,
}: {
  player: AdminPlayer | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [values, setValues] = useState<PlayerFormValues>(() =>
    player
      ? {
          display_name: player.display_name,
          slug: player.slug,
          discord_username: player.discord_username ?? "",
          official_jwrl_rating: player.official_jwrl_rating,
          country_code: player.country_code ?? "",
          is_active: player.is_active,
          publication_state: player.publication_state,
        }
      : EMPTY_FORM,
  );
  const [addAccount, setAddAccount] = useState<boolean>(!player);
  const [account, setAccount] = useState<GameAccountFormValues>(EMPTY_ACCOUNT);
  const [existingAccountId, setExistingAccountId] = useState<string | null>(
    null,
  );
  const [hasExistingAccount, setHasExistingAccount] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // When editing, load the active primary account (if any) to pre-populate.
  useEffect(() => {
    let cancelled = false;
    if (player) {
      fetchPrimaryAccount(player.id).then((acct) => {
        if (cancelled) return;
        if (acct) {
          setExistingAccountId(acct.id);
          setHasExistingAccount(true);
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
          setAddAccount(true);
        } else {
          setExistingAccountId(null);
          setHasExistingAccount(false);
          setAccount(EMPTY_ACCOUNT);
          setAddAccount(false);
        }
      });
    } else {
      setExistingAccountId(null);
      setHasExistingAccount(false);
      setAccount(EMPTY_ACCOUNT);
      setAddAccount(true);
    }
    return () => {
      cancelled = true;
    };
  }, [player]);

  const set = <K extends keyof PlayerFormValues>(
    k: K,
    v: PlayerFormValues[K],
  ) => setValues((p) => ({ ...p, [k]: v }));

  const setAcct = <K extends keyof GameAccountFormValues>(
    k: K,
    v: GameAccountFormValues[K],
  ) => setAccount((p) => ({ ...p, [k]: v }));

  const handleNameBlur = () => {
    if (!player && !values.slug) set("slug", slugify(values.display_name));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);

    const v: PlayerFormValues = {
      ...values,
      slug: values.slug || slugify(values.display_name),
      discord_username: values.discord_username.trim(),
      country_code: values.country_code.toUpperCase(),
    };
    const vErr = validatePlayerForm(v);
    if (vErr) {
      setError(vErr);
      return;
    }

    let acct: GameAccountFormValues | null = null;
    if (addAccount) {
      const aErr = validateGameAccountForm(account);
      if (aErr) {
        setError(aErr);
        return;
      }
      acct = {
        ...account,
        platform_user_id: account.platform_user_id.trim(),
        current_username: account.current_username.trim(),
        tracker_url: account.tracker_url.trim(),
      };
    }

    setSubmitting(true);
    try {
      const res = player
        ? await updatePlayerWithAccount(player.id, v, acct)
        : await createPlayerWithAccount(v, acct);
      if (res.error) {
        setError(res.error);
        return;
      }
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "An error occurred.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto border-border bg-card sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UserCog className="h-5 w-5 text-primary" />
            {player ? "Edit Player" : "Create Player"}
          </DialogTitle>
          <DialogDescription>
            {player
              ? `Updating "${player.display_name}".`
              : "Add a new player profile and primary Rocket League account."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-6" noValidate>
          {/* ── Section 1: Player Profile ── */}
          <fieldset
            className="space-y-4 rounded-lg border border-border bg-card-2 p-4"
            disabled={submitting}
          >
            <legend className="flex items-center gap-2 px-2 text-sm font-semibold text-foreground">
              <UserCog className="h-4 w-4 text-primary" />
              Player Profile
            </legend>

            <div className="space-y-2">
              <Label htmlFor="player-name">
                Display Name <span className="text-destructive">*</span>
              </Label>
              <Input
                id="player-name"
                required
                maxLength={100}
                value={values.display_name}
                onChange={(e) => set("display_name", e.target.value)}
                onBlur={handleNameBlur}
                placeholder="The 1st PROGRAM"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="player-slug">
                  Slug <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="player-slug"
                  required
                  value={values.slug}
                  onChange={(e) => set("slug", slugify(e.target.value))}
                  placeholder="the-1st-program"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="player-discord">Discord</Label>
                <Input
                  id="player-discord"
                  maxLength={100}
                  value={values.discord_username}
                  onChange={(e) => set("discord_username", e.target.value)}
                  placeholder="username"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="player-country">Country Code</Label>
                <Input
                  id="player-country"
                  maxLength={2}
                  value={values.country_code}
                  onChange={(e) =>
                    set("country_code", e.target.value.toUpperCase())
                  }
                  placeholder="US"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="player-rating">Official JWRL Rating</Label>
                <Input
                  id="player-rating"
                  type="number"
                  min={0}
                  value={values.official_jwrl_rating ?? ""}
                  onChange={(e) =>
                    set(
                      "official_jwrl_rating",
                      e.target.value === "" ? null : Number(e.target.value),
                    )
                  }
                  placeholder="Optional"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="player-pub">Publication State</Label>
                <Select
                  value={values.publication_state}
                  onValueChange={(val) =>
                    set("publication_state", val as PublicationState)
                  }
                >
                  <SelectTrigger id="player-pub">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="draft">Draft</SelectItem>
                    <SelectItem value="published">Published</SelectItem>
                    <SelectItem value="unpublished">Unpublished</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="player-active">Active Status</Label>
                <Select
                  value={values.is_active ? "true" : "false"}
                  onValueChange={(val) => set("is_active", val === "true")}
                >
                  <SelectTrigger id="player-active">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="true">Active</SelectItem>
                    <SelectItem value="false">Inactive</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </fieldset>

          {/* ── Section 2: Primary Rocket League Account ── */}
          <fieldset
            className="space-y-4 rounded-lg border border-border bg-card-2 p-4"
            disabled={submitting}
          >
            <legend className="flex items-center gap-2 px-2 text-sm font-semibold text-foreground">
              <Gamepad2 className="h-4 w-4 text-primary" />
              Primary Rocket League Account
            </legend>

            {player && !hasExistingAccount && (
              <p className="rounded-md border border-gold/30 bg-gold/10 px-3 py-2 text-xs text-gold">
                No primary Rocket League account is recorded.
              </p>
            )}

            <div className="flex items-center gap-2">
              <Checkbox
                id="add-account"
                checked={addAccount}
                onCheckedChange={(v) => setAddAccount(v === true)}
              />
              <Label htmlFor="add-account" className="cursor-pointer">
                {player && hasExistingAccount
                  ? "Edit primary game account"
                  : "Add primary game account"}
              </Label>
            </div>

            {addAccount && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="acct-platform">
                      Platform <span className="text-destructive">*</span>
                    </Label>
                    <Select
                      value={account.platform}
                      onValueChange={(v) => setAcct("platform", v as Platform)}
                    >
                      <SelectTrigger id="acct-platform">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {PLATFORMS.map((p) => (
                          <SelectItem key={p} value={p}>
                            {p.charAt(0).toUpperCase() + p.slice(1)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="acct-username">
                      Current Gamer Tag{" "}
                      <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="acct-username"
                      required
                      maxLength={100}
                      value={account.current_username}
                      onChange={(e) =>
                        setAcct("current_username", e.target.value)
                      }
                      placeholder="The 1st PROGRAM"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="acct-id">
                      Platform Account ID{" "}
                      <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="acct-id"
                      required
                      maxLength={200}
                      value={account.platform_user_id}
                      onChange={(e) =>
                        setAcct("platform_user_id", e.target.value)
                      }
                      placeholder="76561198…"
                    />
                    <p className="text-[11px] leading-snug text-muted">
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
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4">
                  <label className="flex items-center gap-2 text-sm text-foreground">
                    <Checkbox
                      checked={account.is_public}
                      onCheckedChange={(v) => setAcct("is_public", v === true)}
                    />
                    Public Account
                  </label>
                  <label className="flex items-center gap-2 text-sm text-foreground">
                    <Checkbox
                      checked={account.verified}
                      onCheckedChange={(v) => setAcct("verified", v === true)}
                    />
                    Verified Account
                  </label>
                  <label className="flex items-center gap-2 text-sm text-foreground">
                    <Checkbox
                      checked={account.is_active}
                      onCheckedChange={(v) => setAcct("is_active", v === true)}
                    />
                    Active Account
                  </label>
                </div>
              </div>
            )}
          </fieldset>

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
                <>{player ? "Save changes" : "Create player"}</>
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
