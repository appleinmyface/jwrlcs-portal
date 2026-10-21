/**
 * SavedDemoEditor — DEM/TAKEN editing for already-saved games through
 * correct_game_demolitions.
 *
 * Collects related field edits for one game into ONE correction request.
 * Each correction carries expected_value and expected_source from the latest
 * loaded rows (including explicit nulls) so the backend can detect stale
 * values. Supports Set / Clear / Reset. Reset restores verified parser
 * evidence when available; otherwise unknown.
 *
 * On a stale-value error, proposed edits are preserved, current values are
 * reloaded, and renewed review is required before a fresh submission. On an
 * uncertain timeout, the identical request body and request_id are retained
 * and retried. The existing five-stat editing is unaffected; this never
 * directly updates demo columns or their source columns.
 */
import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Loader2 } from "lucide-react";
import { demoSourceLabel } from "@/lib/league/provenanceLabels";
import { DemoOverrideControl } from "@/components/admin/replay/DemoOverrideControl";
import {
  buildDemolitionCorrections,
  emptyPlayerDemoOverrides,
  type PlayerDemoOverrides,
  type DemoSource,
  type DemolitionCorrectionEntry,
} from "@/lib/replay/demoOverrides";
import {
  correctGameDemolitions,
  isStaleError,
} from "@/lib/supabase/demolitionCorrections";
import { freshRequestId } from "@/lib/replay/atomicSave";
import type { PlayerGameStat } from "@/lib/supabase/statistics";

type DemoField = "demolitions_inflicted" | "demolitions_taken";

/**
 * The parser value for a saved-game demo field is unknown here (no replay
 * object is loaded); Reset restores "unknown" unless the stored source is
 * parser_verified, in which case the stored value is treated as the parser
 * value. This keeps Reset semantics honest without fabricating evidence.
 */
function parserValueFor(stat: PlayerGameStat, field: DemoField): number | null {
  if (field === "demolitions_inflicted") {
    return stat.demolitions_inflicted_source === "parser_verified"
      ? (stat.demolitions_inflicted ?? null)
      : null;
  }
  return stat.demolitions_taken_source === "parser_verified"
    ? (stat.demolitions_taken ?? null)
    : null;
}

function storedValueFor(stat: PlayerGameStat, field: DemoField): number | null {
  return field === "demolitions_inflicted"
    ? (stat.demolitions_inflicted ?? null)
    : (stat.demolitions_taken ?? null);
}

function storedSourceFor(
  stat: PlayerGameStat,
  field: DemoField,
): DemoSource | null {
  const raw =
    field === "demolitions_inflicted"
      ? stat.demolitions_inflicted_source
      : stat.demolitions_taken_source;
  return (raw as DemoSource | null | undefined) ?? null;
}

export function SavedDemoEditor({
  gameId,
  stats,
  onCorrected,
}: {
  gameId: string;
  stats: PlayerGameStat[];
  onCorrected: () => void;
}) {
  // Per-player override state keyed by stat id.
  const [overrides, setOverrides] = useState<
    Record<string, PlayerDemoOverrides>
  >({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  // The pending request retained for an uncertain timeout retry: the
  // IDENTICAL request_id and corrections body are reused verbatim so the
  // backend deduplicates. A deliberate edit clears it (a fresh submit builds
  // a new request_id). Retained, never mutated, between retries.
  const pendingRef = useRef<{
    request_id: string;
    corrections: DemolitionCorrectionEntry[];
  } | null>(null);

  const editable = useMemo(
    () =>
      stats.filter(
        (s) =>
          s.demolitions_inflicted !== undefined ||
          s.demolitions_taken !== undefined,
      ),
    [stats],
  );

  if (editable.length === 0) {
    return (
      <p className="text-xs text-muted">
        Demolition editing is unavailable for this game (no demolition columns
        on the stored rows).
      </p>
    );
  }

  const getOverride = (statId: string): PlayerDemoOverrides =>
    overrides[statId] ?? emptyPlayerDemoOverrides();

  const setField = (
    statId: string,
    field: DemoField,
    next: PlayerDemoOverrides,
  ) => {
    // A deliberate edit invalidates any retained pending request — the next
    // submit builds a fresh request_id with the new body.
    pendingRef.current = null;
    setOverrides((prev) => ({ ...prev, [statId]: next }));
  };

  // Build the combined corrections array across all players with active edits.
  const corrections: DemolitionCorrectionEntry[] = useMemo(() => {
    const out: DemolitionCorrectionEntry[] = [];
    for (const s of editable) {
      const ov = getOverride(s.id);
      const parserInf = parserValueFor(s, "demolitions_inflicted");
      const parserTaken = parserValueFor(s, "demolitions_taken");
      const entries = buildDemolitionCorrections(
        s.player_id,
        ov,
        parserInf,
        parserTaken,
        storedValueFor(s, "demolitions_inflicted"),
        storedValueFor(s, "demolitions_taken"),
        storedSourceFor(s, "demolitions_inflicted"),
        storedSourceFor(s, "demolitions_taken"),
      );
      out.push(...entries);
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editable, overrides]);

  const hasEdits = corrections.length > 0;

  const handleSubmit = async () => {
    if (submitting || !hasEdits) return;
    setSubmitting(true);
    setError(null);
    setStale(false);
    // Reuse the retained pending request on an uncertain timeout retry so the
    // identical request_id and body are sent verbatim (the backend
    // deduplicates). A fresh submit (no pending request, or after a deliberate
    // edit) builds a new request_id.
    let request = pendingRef.current;
    if (!request) {
      request = {
        request_id: freshRequestId(),
        corrections,
      };
      pendingRef.current = request;
    }
    const { error: err } = await correctGameDemolitions({
      request_id: request.request_id,
      game_id: gameId,
      corrections: request.corrections,
    });
    setSubmitting(false);
    if (err) {
      setError(err);
      if (isStaleError(err)) {
        setStale(true);
        // Stale stored values: preserve proposed edits, reload current
        // values, and require renewed review before a fresh submission.
        // Clear the pending request so the next submit builds a new id.
        pendingRef.current = null;
        onCorrected();
      }
      // On a non-stale error (including an uncertain timeout surfaced as a
      // generic failure), retain the pending request so the admin can retry
      // the identical body/request_id by pressing Submit again.
      return;
    }
    // Success: clear the pending request and local override state, reload.
    pendingRef.current = null;
    setOverrides({});
    onCorrected();
  };

  return (
    <div className="space-y-3 rounded-lg border border-border bg-card-2 p-3">
      <div>
        <h4 className="text-display text-sm font-bold text-foreground">
          Demolitions (DEM / TAKEN)
        </h4>
        <p className="text-[11px] text-muted">
          Set, Clear (unknown), or Reset (restore verified parser evidence when
          available; otherwise unknown). Related edits submit together in one
          request. A reason is required for each field action.
        </p>
      </div>
      <div className="space-y-3">
        {editable.map((s) => {
          const ov = getOverride(s.id);
          const parserInf = parserValueFor(s, "demolitions_inflicted");
          const parserTaken = parserValueFor(s, "demolitions_taken");
          return (
            <div
              key={s.id}
              className="rounded-md border border-border/60 bg-card p-2"
            >
              <p className="mb-2 text-xs font-semibold text-foreground">
                {s.player?.display_name ?? "—"}
                <span className="ml-2 text-[10px] text-muted">
                  stored DEM {storedValueFor(s, "demolitions_inflicted") ?? "—"}{" "}
                  (
                  {
                    demoSourceLabel(storedSourceFor(s, "demolitions_inflicted"))
                      .label
                  }
                  ) · TAKEN {storedValueFor(s, "demolitions_taken") ?? "—"} (
                  {
                    demoSourceLabel(storedSourceFor(s, "demolitions_taken"))
                      .label
                  }
                  )
                </span>
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <DemoOverrideControl
                  field="demolitions_inflicted"
                  label="DEM"
                  parserValue={parserInf}
                  parserStatus={parserInf === null ? "unavailable" : "verified"}
                  state={ov.demolitions_inflicted}
                  disabled={submitting}
                  onChange={(next) =>
                    setField(s.id, "demolitions_inflicted", {
                      ...ov,
                      demolitions_inflicted: next,
                    })
                  }
                />
                <DemoOverrideControl
                  field="demolitions_taken"
                  label="TAKEN"
                  parserValue={parserTaken}
                  parserStatus={
                    parserTaken === null ? "unavailable" : "verified"
                  }
                  state={ov.demolitions_taken}
                  disabled={submitting}
                  onChange={(next) =>
                    setField(s.id, "demolitions_taken", {
                      ...ov,
                      demolitions_taken: next,
                    })
                  }
                />
              </div>
            </div>
          );
        })}
      </div>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {stale && (
        <p className="text-[11px] text-warning">
          The stored demolition values changed. Current values were reloaded —
          review your edits and submit again.
        </p>
      )}
      <div className="flex justify-end">
        <Button
          type="button"
          size="sm"
          onClick={handleSubmit}
          disabled={submitting || !hasEdits}
          className="touch-target"
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" /> Submitting…
            </>
          ) : (
            `Submit ${corrections.length} correction(s)`
          )}
        </Button>
      </div>
    </div>
  );
}
