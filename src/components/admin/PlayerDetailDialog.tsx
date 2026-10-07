import { useCallback, useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Loader2, Plus, Gamepad2, Trash2 } from "lucide-react";
import {
  fetchPlayerDetail,
  type AdminPlayer,
  type PlayerGameAccount,
} from "@/lib/supabase/players";
import { AccountForm, AccountRow } from "@/components/admin/AccountBits";
import { DeletePlayerDialog } from "@/components/admin/DeletePlayerDialog";

export function PlayerDetailDialog({
  player,
  onClose,
  onPlayerChanged,
}: {
  player: AdminPlayer;
  onClose: () => void;
  onPlayerChanged?: () => void;
}) {
  const [accounts, setAccounts] = useState<PlayerGameAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<PlayerGameAccount | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [showDelete, setShowDelete] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    const { accounts, error } = await fetchPlayerDetail(player.id);
    if (error) setError(error);
    setAccounts(accounts);
    setLoading(false);
  }, [player.id]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto border-border bg-card sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Gamepad2 className="h-5 w-5 text-primary" />
            {player.display_name}
          </DialogTitle>
          <DialogDescription>
            Player profile and game accounts. Platform account IDs are the
            stable identity — never merge by gamer tag.
          </DialogDescription>
        </DialogHeader>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <dl className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-card-2 p-4 sm:grid-cols-4">
          <div>
            <dt className="text-xs text-muted">Slug</dt>
            <dd className="truncate text-sm font-semibold text-foreground">
              {player.slug}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Country</dt>
            <dd className="text-sm font-semibold text-foreground">
              {player.country_code ?? "—"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Rating</dt>
            <dd className="text-sm font-semibold text-foreground">
              {player.official_jwrl_rating ?? "—"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Status</dt>
            <dd className="flex items-center gap-1.5 text-sm font-semibold">
              <span
                className={`rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                  player.is_active
                    ? "border-success/30 bg-success/10 text-success"
                    : "border-border bg-muted/30 text-muted"
                }`}
              >
                {player.is_active ? "Active" : "Inactive"}
              </span>
            </dd>
          </div>
        </dl>

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-foreground">Game Accounts</h3>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setEditing(null);
                setShowForm(true);
              }}
            >
              <Plus className="h-4 w-4" /> Add Account
            </Button>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-8 text-muted">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading…
            </div>
          ) : accounts.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border bg-card-2 p-4 text-center text-sm text-muted">
              No game accounts yet. Add one below.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full min-w-[520px] border-collapse text-sm">
                <caption className="sr-only">Game accounts</caption>
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wide text-muted">
                    <th scope="col" className="px-3 py-2 font-semibold">
                      Platform
                    </th>
                    <th scope="col" className="px-3 py-2 font-semibold">
                      Username
                    </th>
                    <th scope="col" className="px-3 py-2 font-semibold">
                      Account ID
                    </th>
                    <th scope="col" className="px-3 py-2 font-semibold">
                      Status
                    </th>
                    <th
                      scope="col"
                      className="px-3 py-2 text-right font-semibold"
                    >
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {accounts.map((a) => (
                    <AccountRow
                      key={a.id}
                      account={a}
                      onEdit={() => {
                        setEditing(a);
                        setShowForm(true);
                      }}
                      onChanged={refresh}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {showForm && (
          <AccountForm
            playerId={player.id}
            editing={editing}
            onClose={() => {
              setShowForm(false);
              setEditing(null);
            }}
            onSaved={() => {
              setShowForm(false);
              setEditing(null);
              refresh();
              onPlayerChanged?.();
            }}
          />
        )}

        <div className="mt-2 rounded-lg border border-destructive/30 bg-destructive/5 p-4">
          <h3 className="text-sm font-bold text-destructive">Danger Zone</h3>
          <p className="mt-1 text-xs text-muted">
            Permanently delete this player profile and its platform accounts.
            Players with roster, statistic, or transaction history cannot be
            deleted.
          </p>
          <Button
            variant="destructive"
            size="sm"
            className="mt-3"
            onClick={() => setShowDelete(true)}
          >
            <Trash2 className="h-4 w-4" /> Delete Player
          </Button>
        </div>

        {showDelete && (
          <DeletePlayerDialog
            player={player}
            onClose={() => setShowDelete(false)}
            onDeleted={() => {
              setShowDelete(false);
              onPlayerChanged?.();
              onClose();
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
