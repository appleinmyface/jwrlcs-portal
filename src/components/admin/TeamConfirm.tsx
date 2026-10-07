import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Loader2, Trash2, Power, EyeOff } from "lucide-react";
import type { AdminTeam } from "@/lib/supabase/teams";

export type ConfirmKind = "delete" | "deactivate" | "unpublish";

export interface ConfirmState {
  kind: ConfirmKind;
  team: AdminTeam;
}

export function ConfirmDialog({
  kind,
  team,
  onClose,
  onConfirm,
}: {
  kind: ConfirmKind;
  team: AdminTeam;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const text =
    kind === "delete"
      ? `Delete "${team.name}"? This cannot be undone. If the team is referenced by other records it will be deactivated instead.`
      : kind === "deactivate"
        ? `Deactivate "${team.name}"? It will no longer be publicly visible.`
        : `Unpublish "${team.name}"? It will no longer be publicly visible.`;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md border-border bg-card">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {kind === "delete" ? (
              <Trash2 className="h-5 w-5 text-destructive" />
            ) : kind === "deactivate" ? (
              <Power className="h-5 w-5 text-warning" />
            ) : (
              <EyeOff className="h-5 w-5 text-warning" />
            )}
            Confirm {kind}
          </DialogTitle>
          <DialogDescription>{text}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant={kind === "delete" ? "destructive" : "default"}
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await onConfirm();
              setBusy(false);
              onClose();
            }}
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : kind === "delete" ? (
              "Delete"
            ) : (
              "Confirm"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
