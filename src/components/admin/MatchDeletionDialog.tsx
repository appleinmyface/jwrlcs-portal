/**
 * MatchDeletionDialog — safe bulk / single match-deletion workflow.
 *
 * Two-phase RPC flow using the authenticated admin Supabase session:
 *   1. preview_match_deletion(payload) — no mutation; returns blockers,
 *      required confirmation string, and a deletion fingerprint.
 *   2. delete_matches_cascade(payload) — one transactional RPC that deletes
 *      matches + all child records. The frontend never deletes child tables
 *      directly and never sends multiple table-delete requests.
 *
 * Requires exact typed confirmation + a 10–500 char reason. Double-submit
 * guarded. On success invalidates every affected React Query key. On failure
 * preserves selection and preview. No service-role key is ever used.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Loader2,
  ShieldAlert,
  AlertTriangle,
  CheckCircle2,
  RotateCcw,
} from "lucide-react";
import {
  previewMatchDeletion,
  deleteMatchesCascade,
  friendlyDeletionError,
  type MatchDeletionPreview,
  type MatchDeletionResult,
} from "@/lib/supabase/matchDeletion";
import { PUBLIC_SNAPSHOT_KEY } from "@/lib/usePublicSnapshot";
import { PLAYOFFS_KEY, GROUP_STANDINGS_KEY } from "@/lib/usePlayoffs";
import { POWER_RANKINGS_KEY } from "@/lib/usePowerRankings";
import {
  getActiveProject,
  PRODUCTION_PROJECT_REF,
} from "@/lib/supabase/config";
import { stagingProjectRef } from "@/lib/qaEnv";
import { cn } from "@/lib/utils";

const MAX_SELECTION = 25;
const REASON_MIN = 10;
const REASON_MAX = 500;
const PREVIEW_TIMEOUT_MS = 15_000;

export interface MatchDeletionTarget {
  id: string;
  match_code: string;
  home_team_name: string | null;
  away_team_name: string | null;
}

export interface MatchDeletionDialogProps {
  open: boolean;
  seasonId: string;
  seasonName: string;
  /** Match IDs + display info to delete. */
  targets: MatchDeletionTarget[];
  onClose: () => void;
  onSuccess: () => void;
}

type Phase =
  "idle" | "previewing" | "previewed" | "preview-error" | "deleting" | "done";

export default function MatchDeletionDialog({
  open,
  seasonId,
  seasonName,
  targets,
  onClose,
  onSuccess,
}: MatchDeletionDialogProps) {
  const queryClient = useQueryClient();
  const [phase, setPhase] = useState<Phase>("idle");
  const [preview, setPreview] = useState<MatchDeletionPreview | null>(null);
  const [result, setResult] = useState<MatchDeletionResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState("");
  const [reason, setReason] = useState("");
  const [fingerprint, setFingerprint] = useState("");

  // Guard against duplicate preview requests and stale responses.
  const previewInFlight = useRef(false);
  const previewToken = useRef(0);

  const project = getActiveProject();
  const isProduction = project === "production";

  const matchIds = useMemo(() => targets.map((t) => t.id), [targets]);

  // Reset all destructive state whenever the dialog opens, the season changes,
  // or the target set changes (stale fingerprint protection).
  useEffect(() => {
    if (open) {
      previewToken.current += 1; // invalidate any in-flight preview
      previewInFlight.current = false;
      setPhase("idle");
      setPreview(null);
      setResult(null);
      setError(null);
      setConfirmation("");
      setReason("");
      setFingerprint("");
    }
  }, [open, seasonId, matchIds]);

  const runPreview = useCallback(async () => {
    if (previewInFlight.current) return; // double-submit guard
    if (!seasonId || matchIds.length === 0) {
      setError(
        "The selected match information is incomplete. Close this dialog and select the match again.",
      );
      setPhase("preview-error");
      return;
    }

    previewInFlight.current = true;
    const token = ++previewToken.current;
    setPhase("previewing");
    setError(null);
    setPreview(null);

    // 15-second frontend timeout. We do NOT abort the underlying Supabase
    // request (the client does not expose AbortController here); we simply
    // stop waiting and surface a timeout error. No data is deleted.
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      if (previewToken.current !== token) return; // stale
      previewInFlight.current = false;
      setError("The deletion preview took too long. No data was deleted.");
      setPhase("preview-error");
    }, PREVIEW_TIMEOUT_MS);

    try {
      const { preview: p, error: e } = await previewMatchDeletion(
        seasonId,
        matchIds,
      );
      clearTimeout(timer);
      if (previewToken.current !== token) return; // stale — dialog closed/changed

      if (e || !p) {
        previewInFlight.current = false;
        setError(
          e ??
            "Supabase returned an invalid deletion preview. No data was deleted.",
        );
        setPhase("preview-error");
        return;
      }

      // Validate required response fields before transitioning to confirmation.
      if (!p.deletion_fingerprint || !p.required_confirmation) {
        previewInFlight.current = false;
        setError(
          "Supabase returned an invalid deletion preview. No data was deleted.",
        );
        setPhase("preview-error");
        return;
      }

      previewInFlight.current = false;
      setPreview(p);
      setFingerprint(p.deletion_fingerprint);
      setPhase("previewed");
    } catch (err) {
      clearTimeout(timer);
      if (previewToken.current !== token) return; // stale
      previewInFlight.current = false;
      if (timedOut) return; // timeout already handled
      const msg =
        err instanceof Error
          ? err.message
          : "The preview could not reach Supabase. Check the connection and retry.";
      setError(friendlyDeletionError(msg));
      setPhase("preview-error");
    }
  }, [seasonId, matchIds]);

  const runDelete = useCallback(async () => {
    if (phase === "deleting") return; // double-submit guard
    if (!preview || !fingerprint) {
      setError("Generate a preview before deleting.");
      return;
    }
    if (preview.has_blockers) return;
    if (confirmation !== preview.required_confirmation) return;
    const trimmedReason = reason.trim();
    if (trimmedReason.length < REASON_MIN || trimmedReason.length > REASON_MAX)
      return;

    setPhase("deleting");
    setError(null);
    try {
      const { result: r, error: e } = await deleteMatchesCascade(
        seasonId,
        matchIds,
        fingerprint,
        confirmation,
        trimmedReason,
      );
      if (e || !r) {
        // Preserve selection + preview on failure.
        setPhase("previewed");
        setError(e ?? "Deletion failed.");
        return;
      }
      setResult(r);
      setPhase("done");
      // Invalidate every affected query across admin + public.
      queryClient.invalidateQueries({ queryKey: [PUBLIC_SNAPSHOT_KEY] });
      queryClient.invalidateQueries({ queryKey: [PLAYOFFS_KEY] });
      queryClient.invalidateQueries({ queryKey: [GROUP_STANDINGS_KEY] });
      queryClient.invalidateQueries({ queryKey: [POWER_RANKINGS_KEY] });
      queryClient.invalidateQueries(); // schedule, stats, match details, dashboard, profiles, replay imports, QA diagnostics
    } catch (err) {
      setPhase("previewed");
      const msg = err instanceof Error ? err.message : "Deletion failed.";
      setError(friendlyDeletionError(msg));
    }
  }, [
    phase,
    preview,
    fingerprint,
    confirmation,
    reason,
    seasonId,
    matchIds,
    queryClient,
  ]);

  // Auto-run preview once when the dialog opens with a valid target set.
  useEffect(() => {
    if (open && phase === "idle" && matchIds.length > 0 && seasonId) {
      runPreview();
    }
  }, [open, phase, matchIds.length, seasonId, runPreview]);

  const canDelete =
    phase === "previewed" &&
    !!preview &&
    !preview.has_blockers &&
    confirmation === preview.required_confirmation &&
    reason.trim().length >= REASON_MIN &&
    reason.trim().length <= REASON_MAX &&
    !!fingerprint;

  const reasonLen = reason.trim().length;
  const reasonInvalid =
    reasonLen > 0 && (reasonLen < REASON_MIN || reasonLen > REASON_MAX);

  const projectLabel = isProduction
    ? `Production · ${PRODUCTION_PROJECT_REF}`
    : `QA Staging${stagingProjectRef ? ` · ${stagingProjectRef}` : ""}`;

  const showSpinner = phase === "idle" || phase === "previewing";

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        // Escape / overlay click closes only before deletion begins.
        if (!o && phase !== "deleting") {
          previewToken.current += 1; // cancel any in-flight preview
          previewInFlight.current = false;
          onClose();
        }
      }}
    >
      <DialogContent
        className="max-h-[90vh] max-w-2xl overflow-y-auto"
        onEscapeKeyDown={(e) => {
          if (phase === "deleting") e.preventDefault();
        }}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-destructive">
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
            Permanently Delete Matches
          </DialogTitle>
          <DialogDescription>
            Safe cascade deletion via the <code>delete_matches_cascade</code>{" "}
            RPC. Season: {seasonName}.{" "}
            <span className="font-semibold text-foreground">
              {projectLabel}
            </span>
          </DialogDescription>
        </DialogHeader>

        {isProduction && phase !== "done" && (
          <Alert
            variant="destructive"
            className="border-destructive/40 bg-destructive/10"
          >
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            <AlertDescription>
              <span className="font-bold uppercase tracking-wide">
                Production
              </span>{" "}
              — You are deleting matches from the live production database.
              Selected match codes:{" "}
              <span className="font-mono">
                {targets.map((t) => t.match_code).join(", ")}
              </span>
            </AlertDescription>
          </Alert>
        )}

        {!isProduction && phase !== "done" && (
          <Alert className="border-warning/30 bg-warning/10 text-warning">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            <AlertDescription>
              <span className="font-bold uppercase tracking-wide">
                QA Staging
              </span>{" "}
              — Deleting matches from the QA staging database.
            </AlertDescription>
          </Alert>
        )}

        {error && (
          <Alert variant="destructive" role="alert">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {/* Target summary */}
        <div className="rounded-lg border border-border bg-card-2 p-3">
          <p className="text-sm font-semibold text-foreground">
            {targets.length} match{targets.length === 1 ? "" : "es"} selected
            {targets.length > MAX_SELECTION ? ` (max ${MAX_SELECTION})` : ""}
          </p>
          <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-xs text-muted">
            {targets.map((t) => (
              <li key={t.id} className="flex items-center gap-2">
                <span className="font-mono text-foreground">
                  {t.match_code}
                </span>
                <span className="truncate">
                  {t.home_team_name ?? "—"} vs {t.away_team_name ?? "—"}
                </span>
              </li>
            ))}
          </ul>
        </div>

        {/* Preview loading */}
        {showSpinner && (
          <div className="flex items-center justify-center py-8 text-muted">
            <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Generating
            deletion preview…
          </div>
        )}

        {/* Preview error — Retry + Cancel, never auto-retries */}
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
              onClick={() => runPreview()}
              className="touch-target"
            >
              <RotateCcw className="mr-2 h-4 w-4" aria-hidden="true" />
              Retry Preview
            </Button>
          </div>
        )}

        {/* Preview content */}
        {preview && phase !== "done" && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <DepStat label="Matches" value={preview.match_count} />
              <DepStat label="Games" value={preview.games_to_delete} />
              <DepStat
                label="Player Stats"
                value={preview.player_statistics_to_delete}
              />
              <DepStat
                label="Replay Imports"
                value={preview.replay_imports_to_delete}
              />
              <DepStat
                label="Replay Hashes"
                value={preview.replay_hashes_to_delete}
              />
              <DepStat
                label="Playoff Deps"
                value={preview.playoff_dependencies}
              />
            </div>

            {preview.dependencies.length > 0 && (
              <div className="rounded-lg border border-border bg-card-2 p-3">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
                  All dependencies to delete
                </p>
                <ul className="space-y-1 text-xs">
                  {preview.dependencies.map((d) => (
                    <li key={d.label} className="flex justify-between">
                      <span className="text-muted">{d.label}</span>
                      <span className="tnum font-semibold text-foreground">
                        {d.count}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {preview.preserved_records.length > 0 && (
              <div className="rounded-lg border border-success/30 bg-success/10 p-3">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-success">
                  Preserved records
                </p>
                <ul className="space-y-1 text-xs">
                  {preview.preserved_records.map((p) => (
                    <li key={p.label} className="flex justify-between">
                      <span className="text-muted">{p.label}</span>
                      <span className="tnum font-semibold text-foreground">
                        {p.count}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {preview.has_blockers && (
              <Alert variant="destructive" role="alert">
                <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                <AlertDescription>
                  <p className="font-bold">Deletion blocked</p>
                  <ul className="mt-1 list-inside list-disc space-y-1">
                    {preview.blockers.map((b) => (
                      <li key={b.code}>{b.message}</li>
                    ))}
                  </ul>
                  <p className="mt-2 text-xs">
                    Blockers cannot be bypassed from the frontend.
                  </p>
                </AlertDescription>
              </Alert>
            )}

            {preview.warnings.length > 0 && (
              <Alert className="border-warning/30 bg-warning/10 text-warning">
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                <AlertDescription>
                  <p className="font-bold">Warnings</p>
                  <ul className="mt-1 list-inside list-disc space-y-1">
                    {preview.warnings.map((w) => (
                      <li key={w.code}>{w.message}</li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            )}

            {preview.power_ranking_impact && (
              <Alert className="border-primary/30 bg-primary/10 text-primary">
                <AlertDescription>
                  Power Rankings will be impacted and must be recalculated after
                  deletion.
                </AlertDescription>
              </Alert>
            )}

            {/* Typed confirmation */}
            {!preview.has_blockers && (
              <div className="space-y-3">
                <div>
                  <label
                    htmlFor="del-confirm"
                    className="block text-xs font-semibold uppercase tracking-wide text-muted"
                  >
                    Type exactly to confirm
                  </label>
                  <p className="my-1 rounded-md border border-border bg-card-2 px-3 py-2 font-mono text-sm font-bold text-foreground">
                    {preview.required_confirmation}
                  </p>
                  <Input
                    id="del-confirm"
                    value={confirmation}
                    onChange={(e) => setConfirmation(e.target.value)}
                    autoComplete="off"
                    spellCheck={false}
                    className="font-mono"
                    aria-describedby="del-confirm-help"
                    disabled={phase === "deleting"}
                  />
                  <p id="del-confirm-help" className="mt-1 text-xs text-muted">
                    Exact case-sensitive match required.
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="del-reason"
                    className="block text-xs font-semibold uppercase tracking-wide text-muted"
                  >
                    Deletion reason ({REASON_MIN}–{REASON_MAX} characters)
                  </label>
                  <Textarea
                    id="del-reason"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    rows={3}
                    maxLength={REASON_MAX}
                    placeholder="Explain why these matches are being deleted…"
                    aria-invalid={reasonInvalid}
                    aria-describedby="del-reason-help"
                    disabled={phase === "deleting"}
                  />
                  <p
                    id="del-reason-help"
                    className={cn(
                      "mt-1 text-xs",
                      reasonInvalid ? "text-destructive" : "text-muted",
                    )}
                  >
                    {reasonLen} / {REASON_MAX} characters
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Success */}
        {phase === "done" && result && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-success">
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
              <p className="font-bold">Matches deleted successfully</p>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <DepStat label="Matches" value={result.matches_deleted} />
              <DepStat label="Games" value={result.games_deleted} />
              <DepStat
                label="Player Stats"
                value={result.player_statistics_deleted}
              />
              <DepStat
                label="Replay Imports"
                value={result.replay_imports_deleted}
              />
              <DepStat
                label="Replay Hashes"
                value={result.replay_hashes_deleted}
              />
              <DepStat
                label="Other Deps"
                value={result.other_dependencies_deleted}
              />
            </div>
            {result.audit_record_reference && (
              <p className="text-xs text-muted">
                Audit reference:{" "}
                <span className="font-mono text-foreground">
                  {result.audit_record_reference}
                </span>
              </p>
            )}
            {result.power_rankings_recalculation_required && (
              <Alert className="border-warning/30 bg-warning/10 text-warning">
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                <AlertDescription>
                  Power Rankings must be recalculated. Visit Admin Power
                  Rankings and run “Recalculate Current Edition”.
                </AlertDescription>
              </Alert>
            )}
          </div>
        )}

        <DialogFooter className="gap-2">
          {phase === "done" ? (
            <Button onClick={onSuccess}>Back to Matches</Button>
          ) : (
            <>
              <Button
                variant="outline"
                onClick={onClose}
                disabled={phase === "deleting"}
              >
                Cancel
              </Button>
              {preview && !preview.has_blockers && phase !== "deleting" && (
                <Button
                  variant="destructive"
                  disabled={!canDelete}
                  onClick={runDelete}
                  className="touch-target"
                >
                  Permanently Delete Matches
                </Button>
              )}
              {phase === "deleting" && (
                <Button variant="destructive" disabled className="touch-target">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Deleting Matches…
                </Button>
              )}
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DepStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-md border border-border bg-card-2 px-3 py-2">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">
        {label}
      </p>
      <p className="tnum text-lg font-bold text-foreground">{value}</p>
    </div>
  );
}

export { MAX_SELECTION, REASON_MIN, REASON_MAX, PREVIEW_TIMEOUT_MS };
