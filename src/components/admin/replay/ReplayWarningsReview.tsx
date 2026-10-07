/**
 * ReplayWarningsReview — Section 5: deduplicated warnings + final review.
 *
 * Identical warnings across the series are grouped by (code, replay player
 * name, message) and shown once with affected game numbers, instead of
 * repeated for every game. One acknowledgment covers the whole group.
 *
 * Categories: Identity, Statistics, Replay, Blocking validation errors.
 * Blocking errors are visually distinct and prevent completion. The
 * one-goal/zero-shots record displays as a warning and remains valid.
 *
 * The Import Series button is enabled only when the review is complete. It
 * opens the confirmation dialog via onImport — the same handler used by the
 * sticky-summary button. The atomic Supabase import is a single rpc() call
 * performed after confirmation; no direct table inserts happen here.
 */
import { useMemo } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import type { ParseSeriesResponse } from "@/lib/replay/types";
import {
  gameRangeLabel,
  groupWarningChecked,
  groupWarnings,
  type GameReviewState,
  type GroupedWarning,
  type WarningCategory,
} from "./reviewHelpers";

export interface ReplayWarningsReviewProps {
  response: ParseSeriesResponse;
  gameStates: Record<number, GameReviewState>;
  seriesWarnings: { acknowledged: boolean }[];
  onGameChange: (gameNumber: number, next: GameReviewState) => void;
  onSeriesWarningAck: (index: number, ack: boolean) => void;
  ready: boolean;
  blockers: string[];
  parsing: boolean;
  onImport: () => void;
  importing: boolean;
  canImport: boolean;
  importError: string | null;
}

const CATEGORY_LABELS: Record<WarningCategory, string> = {
  blocking: "Blocking Validation Errors",
  identity: "Identity Warnings",
  statistics: "Statistics Warnings",
  replay: "Replay Warnings",
};

export function ReplayWarningsReview({
  response,
  gameStates,
  seriesWarnings,
  onGameChange,
  onSeriesWarningAck,
  ready,
  blockers,
  parsing,
  onImport,
  importing,
  canImport,
  importError,
}: ReplayWarningsReviewProps) {
  const grouped = useMemo(() => groupWarnings(response), [response]);

  const toggleGroup = (gw: GroupedWarning, ack: boolean) => {
    // Acknowledge (or un-acknowledge) every underlying target in the group.
    for (const t of gw.gameTargets) {
      const st = gameStates[t.gameNumber] ?? {
        blueSeasonTeamId: "",
        orangeSeasonTeamId: "",
        players: {},
        warningsAcknowledged: {},
      };
      onGameChange(t.gameNumber, {
        ...st,
        warningsAcknowledged: { ...st.warningsAcknowledged, [t.key]: ack },
      });
    }
    for (const i of gw.seriesIndices) {
      onSeriesWarningAck(i, ack);
    }
  };

  const categories = (["blocking", "identity", "statistics", "replay"] as const)
    .map((c) => ({
      category: c,
      items: grouped.filter((g) => g.category === c),
    }))
    .filter((c) => c.items.length > 0);

  return (
    <div className="space-y-4">
      <h3 className="text-display text-sm font-bold text-foreground">
        Warnings and Final Review
      </h3>

      {categories.length === 0 && (
        <div className="flex items-center gap-1.5 rounded-md border border-success/30 bg-success/10 p-3 text-xs font-semibold text-success">
          <CheckCircle2 className="h-3.5 w-3.5" /> No warnings were reported.
        </div>
      )}

      {categories.map(({ category, items }) => (
        <div
          key={category}
          className={`rounded-lg border p-4 ${
            category === "blocking"
              ? "border-destructive/40 bg-destructive/5"
              : "border-border bg-card-grad card-edge"
          }`}
        >
          <p
            className={`flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide ${
              category === "blocking" ? "text-destructive" : "text-secondary"
            }`}
          >
            {category === "blocking" ? (
              <ShieldAlert className="h-4 w-4" />
            ) : (
              <AlertTriangle className="h-4 w-4" />
            )}
            {CATEGORY_LABELS[category]}
          </p>
          <ul className="mt-3 space-y-2">
            {items.map((gw) => {
              const checked = groupWarningChecked(
                gw,
                gameStates,
                seriesWarnings,
              );
              return (
                <li
                  key={gw.groupKey}
                  className="flex items-start gap-2 rounded-md border border-border/60 bg-card-2 px-3 py-2"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => toggleGroup(gw, e.target.checked)}
                    disabled={parsing}
                    className="mt-0.5 h-4 w-4 rounded border-input"
                    aria-label={`Acknowledge: ${gw.message}`}
                  />
                  <div className="flex-1">
                    <p className="text-xs text-secondary">{gw.message}</p>
                    {gw.replayPlayerName && (
                      <p className="mt-0.5 text-[11px] text-muted">
                        Player: {gw.replayPlayerName}
                      </p>
                    )}
                    <p className="mt-0.5 text-[11px] text-muted">
                      Affected games:{" "}
                      {gw.affectedGames.length > 0
                        ? gameRangeLabel(gw.affectedGames)
                        : "Series-wide"}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ))}

      {/* Final review */}
      <div className="rounded-lg border border-border bg-card-2 p-4">
        <p className="text-xs font-semibold text-secondary">
          Final Review Readiness
        </p>
        {ready ? (
          <div className="mt-2 flex items-center gap-1.5 rounded-md border border-success/30 bg-success/10 p-3 text-xs font-semibold text-success">
            <CheckCircle2 className="h-3.5 w-3.5" /> Review complete — all
            mappings resolved and warnings acknowledged.
          </div>
        ) : (
          <ul className="mt-2 list-disc space-y-0.5 pl-5 text-[11px] text-secondary">
            {blockers.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
        )}
      </div>

      {importError && (
        <Alert variant="destructive">
          <AlertDescription className="text-xs">{importError}</AlertDescription>
        </Alert>
      )}

      <p className="text-[11px] text-muted">
        Creates the reviewed games and statistics and finalizes this match.
      </p>

      <div className="flex justify-end">
        <Button
          type="button"
          onClick={onImport}
          disabled={!canImport || importing}
          className="touch-target"
        >
          {importing ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" /> Importing Series…
            </>
          ) : (
            "Import Series"
          )}
        </Button>
      </div>
    </div>
  );
}
