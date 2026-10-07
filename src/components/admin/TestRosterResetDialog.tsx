/**
 * TestRosterResetDialog — owner-only multi-team test-roster reset.
 *
 * Two-phase RPC workflow:
 *   1. preview_test_roster_reset — read-only preview
 *   2. execute_test_roster_reset — transactional cascade reset
 *
 * Requires owner acknowledgement, exact server-generated confirmation,
 * nonempty reason, valid fingerprint, all required connected teams selected,
 * and can_execute=true. No service-role key. No direct table deletes. On
 * success invalidates all affected queries.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Loader2,
  ShieldAlert,
  AlertTriangle,
  CheckCircle2,
  RotateCcw,
  Eraser,
} from "lucide-react";
import {
  previewTestRosterReset,
  executeTestRosterReset,
  requiredTeamIdsForReset,
  allRequiredTeamsSelected,
  type TestRosterResetPreview,
  PREVIEW_TIMEOUT_MS,
} from "@/lib/supabase/testRosterReset";
import TestRosterResetPreviewBody from "@/components/admin/TestRosterResetPreviewBody";
import { PUBLIC_SNAPSHOT_KEY } from "@/lib/usePublicSnapshot";
import { PLAYOFFS_KEY, GROUP_STANDINGS_KEY } from "@/lib/usePlayoffs";
import { POWER_RANKINGS_KEY } from "@/lib/usePowerRankings";
import {
  getActiveProject,
  PRODUCTION_PROJECT_REF,
} from "@/lib/supabase/config";
import { stagingProjectRef } from "@/lib/qaEnv";
import { cn } from "@/lib/utils";
import type { SeasonTeam } from "@/lib/supabase/rosters";

const REASON_MIN = 1;
const REASON_MAX = 500;

type Phase = "previewing" | "previewed" | "preview-error" | "deleting" | "done";

export interface TestRosterResetDialogProps {
  seasonId: string;
  seasonName?: string;
  initialTeam: SeasonTeam;
  allSeasonTeams?: SeasonTeam[];
  onClose: () => void;
  onDone: (msg: string) => void;
}

export default function TestRosterResetDialog({
  seasonId,
  seasonName,
  initialTeam,
  allSeasonTeams,
  onClose,
  onDone,
}: TestRosterResetDialogProps) {
  const queryClient = useQueryClient();
  const [phase, setPhase] = useState<Phase>("previewing");
  const [preview, setPreview] = useState<TestRosterResetPreview | null>(null);
  const [result, setResult] = useState<{
    memberships_deleted: number;
    transaction_rows_deleted: number;
    empty_batches_deleted: number;
    teams_reset: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState("");
  const [reason, setReason] = useState("");
  const [ack, setAck] = useState(false);
  const [fingerprint, setFingerprint] = useState("");

  // Selected team ids — starts with the current team, may grow to include
  // connected teams.
  const [selectedIds, setSelectedIds] = useState<string[]>([initialTeam.id]);

  // Guard against duplicate preview requests and stale responses.
  const previewInFlight = useRef(false);
  const previewToken = useRef(0);

  const project = getActiveProject();
  const isProduction = project === "production";

  const projectLabel = isProduction
    ? `Production · ${PRODUCTION_PROJECT_REF}`
    : `QA Staging${stagingProjectRef ? ` · ${stagingProjectRef}` : ""}`;

  const resetLocalState = useCallback(() => {
    previewToken.current += 1;
    previewInFlight.current = false;
    setPhase("previewing");
    setPreview(null);
    setResult(null);
    setError(null);
    setConfirmation("");
    setReason("");
    setAck(false);
    setFingerprint("");
    setSelectedIds([initialTeam.id]);
  }, [initialTeam.id]);

  // (Re)run the preview whenever the selected team set changes, while open.
  const runPreview = useCallback(
    async (ids: string[]) => {
      if (previewInFlight.current) return;
      if (!seasonId || ids.length === 0) {
        setError(
          "The selected team information is incomplete. Close this dialog and select the team again.",
        );
        setPhase("preview-error");
        return;
      }

      previewInFlight.current = true;
      const token = ++previewToken.current;
      setPhase("previewing");
      setError(null);
      setPreview(null);
      // Clear stale confirmation/fingerprint before re-previewing.
      setConfirmation("");
      setFingerprint("");
      setAck(false);

      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        if (previewToken.current !== token) return;
        previewInFlight.current = false;
        setError("The reset preview took too long. No data was deleted.");
        setPhase("preview-error");
      }, PREVIEW_TIMEOUT_MS);

      try {
        const { preview: p, error: e } = await previewTestRosterReset(
          seasonId,
          ids,
        );
        clearTimeout(timer);
        if (previewToken.current !== token) return;

        if (e || !p) {
          previewInFlight.current = false;
          setError(e ?? "Supabase returned an invalid reset preview.");
          setPhase("preview-error");
          return;
        }

        if (!p.preview_fingerprint || !p.required_confirmation) {
          previewInFlight.current = false;
          setError("Supabase returned an invalid reset preview.");
          setPhase("preview-error");
          return;
        }

        previewInFlight.current = false;
        setPreview(p);
        setFingerprint(p.preview_fingerprint);
        setPhase("previewed");
      } catch (err) {
        clearTimeout(timer);
        if (previewToken.current !== token) return;
        previewInFlight.current = false;
        if (timedOut) return;
        const msg =
          err instanceof Error
            ? err.message
            : "The preview could not reach Supabase. Check the connection and retry.";
        setError(msg);
        setPhase("preview-error");
      }
    },
    [seasonId],
  );

  // Initial preview on open.
  useEffect(() => {
    runPreview([initialTeam.id]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const includeRequiredTeams = useCallback(() => {
    const ids = requiredTeamIdsForReset(preview, selectedIds);
    if (ids.length === selectedIds.length) return; // nothing to add
    setSelectedIds(ids);
    runPreview(ids);
  }, [preview, selectedIds, runPreview]);

  const removeOptionalTeam = useCallback(
    (id: string) => {
      const next = selectedIds.filter((sid) => sid !== id);
      if (next.length === 0) return;
      setSelectedIds(next);
      runPreview(next);
    },
    [selectedIds, runPreview],
  );

  const runReset = useCallback(async () => {
    if (phase === "deleting") return; // double-submit guard
    if (!preview || !fingerprint) {
      setError("Generate a preview before resetting.");
      return;
    }
    if (!preview.can_execute) return;
    if (!allRequiredTeamsSelected(preview, selectedIds)) return;
    if (!ack) return;
    if (confirmation !== preview.required_confirmation) return;
    const trimmedReason = reason.trim();
    if (trimmedReason.length < REASON_MIN || trimmedReason.length > REASON_MAX)
      return;

    setPhase("deleting");
    setError(null);
    try {
      const { result: r, error: e } = await executeTestRosterReset(
        seasonId,
        selectedIds,
        fingerprint,
        confirmation,
        trimmedReason,
      );
      if (e || !r) {
        setPhase("previewed");
        setError(e ?? "Reset failed.");
        return;
      }
      setResult(r);
      setPhase("done");
      // Invalidate every affected query across admin + public.
      queryClient.invalidateQueries({ queryKey: [PUBLIC_SNAPSHOT_KEY] });
      queryClient.invalidateQueries({ queryKey: [PLAYOFFS_KEY] });
      queryClient.invalidateQueries({ queryKey: [GROUP_STANDINGS_KEY] });
      queryClient.invalidateQueries({ queryKey: [POWER_RANKINGS_KEY] });
      queryClient.invalidateQueries(); // rosters, teams, players, transactions, profiles, dashboard
      onDone(
        `Reset complete: ${r.memberships_deleted} memberships, ${r.transaction_rows_deleted} transaction rows, ${r.empty_batches_deleted} empty batches, ${r.teams_reset} teams.`,
      );
    } catch (err) {
      setPhase("previewed");
      const msg = err instanceof Error ? err.message : "Reset failed.";
      setError(msg);
    }
  }, [
    phase,
    preview,
    fingerprint,
    ack,
    confirmation,
    reason,
    seasonId,
    selectedIds,
    queryClient,
    onDone,
  ]);

  const allRequiredSelected = allRequiredTeamsSelected(preview, selectedIds);

  const canExecute =
    !!preview?.can_execute &&
    ack &&
    confirmation === (preview?.required_confirmation ?? "") &&
    reason.trim().length >= REASON_MIN &&
    reason.trim().length <= REASON_MAX &&
    phase === "previewed" &&
    allRequiredSelected;

  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o && phase !== "deleting") {
          previewToken.current += 1;
          previewInFlight.current = false;
          onClose();
        }
      }}
    >
      <DialogContent
        className={cn(
          "max-h-[92vh] overflow-y-auto border-destructive/40 sm:max-w-2xl",
          "max-w-[calc(100vw-2rem)]",
        )}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-destructive">
            <Eraser className="h-4 w-4" aria-hidden="true" /> Reset Test Roster
          </DialogTitle>
          <DialogDescription>
            Owner-only permanent reset of test roster memberships and contained
            transaction rows. Player profiles, teams, and season assignments are
            preserved.
          </DialogDescription>
        </DialogHeader>

        {/* Project warning */}
        <div
          className={cn(
            "flex items-center gap-2 rounded-md border px-3 py-2 text-xs",
            isProduction
              ? "border-destructive/40 bg-destructive/10 text-destructive"
              : "border-border bg-card-2 text-muted",
          )}
        >
          {isProduction ? (
            <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          <span>
            <strong>{isProduction ? "PRODUCTION" : "QA STAGING"}</strong> ·{" "}
            {projectLabel}
            {seasonName ? ` · ${seasonName}` : ""}
          </span>
        </div>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {/* Preview loading */}
        {phase === "previewing" && (
          <div className="flex items-center justify-center py-8 text-muted">
            <Loader2 className="mr-2 h-5 w-5 animate-spin" aria-hidden="true" />{" "}
            Generating reset preview…
          </div>
        )}

        {/* Preview error */}
        {phase === "preview-error" && (
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              variant="outline"
              onClick={onClose}
              className="touch-target"
            >
              Cancel
            </Button>
            <Button
              variant="default"
              onClick={() => runPreview(selectedIds)}
              className="touch-target"
            >
              <RotateCcw className="mr-2 h-4 w-4" aria-hidden="true" />
              Retry Preview
            </Button>
          </div>
        )}

        {/* Preview content */}
        {preview && phase !== "done" && (
          <TestRosterResetPreviewBody
            preview={preview}
            initialTeam={initialTeam}
            allSeasonTeams={allSeasonTeams ?? [initialTeam]}
            selectedIds={selectedIds}
            onRerunPreview={runPreview}
            phase={phase}
            confirmation={confirmation}
            onConfirmationChange={setConfirmation}
            reason={reason}
            onReasonChange={setReason}
            ack={ack}
            onAckChange={setAck}
            allRequiredSelected={allRequiredSelected}
            onIncludeRequired={includeRequiredTeams}
            onRemoveOptionalTeam={removeOptionalTeam}
          />
        )}

        {/* Done */}
        {phase === "done" && result && (
          <div className="space-y-3 py-2">
            <div className="flex items-center gap-2 text-success">
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
              <span className="font-semibold">Test roster reset complete</span>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <CountCard
                label="Memberships deleted"
                value={result.memberships_deleted}
              />
              <CountCard
                label="Transaction rows deleted"
                value={result.transaction_rows_deleted}
              />
              <CountCard
                label="Empty batches deleted"
                value={result.empty_batches_deleted}
              />
              <CountCard label="Teams reset" value={result.teams_reset} />
            </div>
            <p className="text-xs text-muted">
              Both Active Roster and Former Members are now empty for the reset
              teams. Player profiles, teams, and season-team assignments were
              preserved.
            </p>
          </div>
        )}

        {/* Footer */}
        {phase !== "done" && (
          <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
            <Button
              variant="outline"
              onClick={onClose}
              disabled={phase === "deleting"}
              className="touch-target"
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={!canExecute}
              onClick={runReset}
              className="touch-target"
            >
              {phase === "deleting" ? (
                <>
                  <Loader2
                    className="mr-2 h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                  Resetting…
                </>
              ) : (
                "Permanently Reset Roster"
              )}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function CountCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded border border-border bg-card-2 px-3 py-2">
      <div className="text-lg font-bold text-foreground">{value}</div>
      <div className="text-xs text-muted">{label}</div>
    </div>
  );
}

export { PREVIEW_TIMEOUT_MS, REASON_MIN, REASON_MAX };
