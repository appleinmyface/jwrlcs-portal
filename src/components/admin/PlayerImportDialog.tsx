/**
 * PlayerImportDialog — bulk-import players as drafts and perform safe,
 * preview-first updates on confirmed duplicates.
 *
 * Reuses the shared CSV parser in ./csvImport and the modular import data layer
 * in ./playerImport. No service-role key, secret, or Edge Function is used.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import Papa from "papaparse";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Loader2,
  Upload,
  FileDown,
  ClipboardPaste,
  CheckCircle2,
  AlertTriangle,
  Download,
} from "lucide-react";
import {
  parseSheet,
  buildTemplateCsv,
  downloadTextFile,
  readFileText,
  MAX_IMPORT_FILE_BYTES,
  MAX_IMPORT_ROWS,
} from "@/lib/supabase/csvImport";
import {
  PLAYER_IMPORT_TEMPLATE,
  validatePlayerImport,
  importPlayers,
  fetchImportContext,
  type PlayerImportRow,
  type PlayerImportPreview,
  type PlayerImportResult,
  type RowAction,
  type ImportContext,
} from "@/lib/supabase/playerImport";
import { PlayerImportPreviewSection } from "@/components/admin/PlayerImportRows";
import {
  FIELD_HELP,
  rowFromRecord,
} from "@/components/admin/playerImportFields";

export function PlayerImportDialog({
  onClose,
  onImported,
}: {
  onClose: () => void;
  onImported: (count: number) => void;
}) {
  const [pasted, setPasted] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [rows, setRows] = useState<PlayerImportRow[]>([]);
  const [parseError, setParseError] = useState<string | null>(null);
  const [contextError, setContextError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [ackConfirm, setAckConfirm] = useState(false);
  const [result, setResult] = useState<PlayerImportResult | null>(null);

  // Per-row overrides (action, matchConfirmed, selected field changes).
  const [overrides, setOverrides] = useState<
    Map<
      number,
      {
        action?: RowAction;
        matchConfirmed?: boolean;
        selectedFields?: Map<string, boolean>;
      }
    >
  >(new Map());

  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragRef = useRef<HTMLDivElement>(null);
  const [dragOver, setDragOver] = useState(false);

  const [ctx, setCtx] = useState<ImportContext | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      const res = await fetchImportContext();
      if (!active) return;
      if (res.error) setContextError(res.error);
      setCtx(res);
    })();
    return () => {
      active = false;
    };
  }, []);

  // Compute base preview from rows + context, then apply overrides.
  const basePreview: PlayerImportPreview | null = useMemo(() => {
    if (rows.length === 0 || !ctx) return null;
    return validatePlayerImport(rows, ctx.players, ctx.accounts);
  }, [rows, ctx]);

  const preview: PlayerImportPreview | null = useMemo(() => {
    if (!basePreview) return null;

    const updatedRows = basePreview.rows.map((r, i) => {
      const ov = overrides.get(i);
      if (!ov) return r;

      const action = ov.action ?? r.action;
      const matchConfirmed = ov.matchConfirmed ?? r.matchConfirmed;

      const changes = r.changes.map((c) => {
        if (!ov.selectedFields || !ov.selectedFields.has(c.field)) return c;
        return { ...c, selected: ov.selectedFields.get(c.field)! };
      });

      return {
        ...r,
        action,
        matchConfirmed,
        changes,
      };
    });

    const toCreate = updatedRows.filter(
      (r) => r.valid && r.classification === "new" && r.action === "create",
    ).length;
    const toUpdate = updatedRows.filter(
      (r) =>
        r.valid &&
        r.classification === "confirmed" &&
        r.action === "update" &&
        r.changes.some((c) => c.willChange && c.selected),
    ).length;
    const unchanged = updatedRows.filter(
      (r) =>
        r.valid &&
        r.classification === "confirmed" &&
        r.action === "update" &&
        !r.changes.some((c) => c.willChange && c.selected),
    ).length;
    const toSkip =
      updatedRows.filter((r) => r.valid && r.action === "skip").length +
      unchanged;
    const unresolved = updatedRows.filter(
      (r) =>
        r.valid &&
        (r.classification === "conflict" ||
          r.classification === "in-file-duplicate" ||
          (r.classification === "possible" && !r.matchConfirmed)),
    ).length;

    return {
      ...basePreview,
      rows: updatedRows,
      toCreate,
      toUpdate,
      toSkip,
      unchanged,
      unresolved,
      readyToImport: toCreate + toUpdate,
    };
  }, [basePreview, overrides]);

  const canConfirm =
    !submitting &&
    preview !== null &&
    preview.invalid === 0 &&
    preview.unresolved === 0 &&
    preview.readyToImport > 0 &&
    ackConfirm;

  const applyParsed = (text: string, source: string | null) => {
    setParseError(null);
    setResult(null);
    setOverrides(new Map());
    const parsed = parseSheet(text);
    if (parsed.error) {
      setParseError(parsed.error);
      setRows([]);
      return;
    }
    const mapped = parsed.rows.map(rowFromRecord);
    if (mapped.length > MAX_IMPORT_ROWS) {
      setParseError(
        `A maximum of ${MAX_IMPORT_ROWS} player rows may be imported at once.`,
      );
      setRows(mapped.slice(0, MAX_IMPORT_ROWS));
    } else {
      setRows(mapped);
    }
    if (source) setFileName(source);
  };

  const handleFile = async (file: File) => {
    if (file.size > MAX_IMPORT_FILE_BYTES) {
      setParseError(`File is too large. Maximum size is 2 MB.`);
      return;
    }
    try {
      const text = await readFileText(file);
      applyParsed(text, file.name);
    } catch (e) {
      setParseError(
        e instanceof Error ? e.message : "Could not read the file.",
      );
    }
  };

  const handlePaste = () => applyParsed(pasted, "pasted data");

  const downloadTemplate = () => {
    downloadTextFile(
      buildTemplateCsv(PLAYER_IMPORT_TEMPLATE),
      "jwrlcs-players-template.csv",
    );
  };

  const updateRow = (
    index: number,
    patch: Partial<PlayerImportRow> & {
      action?: RowAction;
      matchConfirmed?: boolean;
      changeSelection?: { field: string; selected: boolean }[];
    },
  ) => {
    // 1. Raw field edits update `rows`
    const { action, matchConfirmed, changeSelection, ...rawPatch } = patch;
    if (Object.keys(rawPatch).length > 0) {
      setRows((prev) =>
        prev.map((r, i) => (i === index ? { ...r, ...rawPatch } : r)),
      );
    }

    // 2. Action / match / selection overrides update `overrides`
    setOverrides((prev) => {
      const next = new Map(prev);
      const current = next.get(index) ?? {};
      const selectedFields = current.selectedFields ?? new Map();
      if (changeSelection) {
        for (const cs of changeSelection) {
          selectedFields.set(cs.field, cs.selected);
        }
      }
      next.set(index, {
        action: action ?? current.action,
        matchConfirmed: matchConfirmed ?? current.matchConfirmed,
        selectedFields,
      });
      return next;
    });
  };

  const handleBulkAction = (
    kind: "update_confirmed" | "skip_duplicates" | "create_new" | "reset",
  ) => {
    if (!basePreview) return;
    if (kind === "reset") {
      setOverrides(new Map());
      return;
    }

    setOverrides((prev) => {
      const next = new Map(prev);
      basePreview.rows.forEach((r, i) => {
        const cur = next.get(i) ?? {};
        if (kind === "update_confirmed" && r.classification === "confirmed") {
          next.set(i, { ...cur, action: "update" });
        } else if (
          kind === "skip_duplicates" &&
          (r.classification === "confirmed" || r.classification === "possible")
        ) {
          next.set(i, { ...cur, action: "skip" });
        } else if (kind === "create_new" && r.classification === "new") {
          next.set(i, { ...cur, action: "create" });
        }
      });
      return next;
    });
  };

  const handleConfirm = async () => {
    if (submitting || !preview) return;
    setSubmitting(true);
    setResult(null);
    const res = await importPlayers(preview.rows);
    setSubmitting(false);
    setResult(res);
    if (!res.error && res.failed === 0) {
      setRows([]);
      setPasted("");
      setFileName(null);
      setOverrides(new Map());
      setAckConfirm(false);
      onImported(res.created + res.updated);
    }
  };

  const downloadReport = () => {
    if (!result || result.rowResults.length === 0) return;
    const headers = [
      "Row",
      "Player Name",
      "Resolved UUID",
      "Action",
      "Outcome",
      "Changed Fields",
      "Error",
    ];
    const data = result.rowResults.map((r) => ({
      Row: r.rowNumber,
      "Player Name": r.display_name,
      "Resolved UUID": r.playerId ?? "",
      Action: r.action,
      Outcome: r.outcome,
      "Changed Fields": r.changedFields.join("; "),
      Error: r.error ?? "",
    }));
    const csv = Papa.unparse({ fields: headers, data });
    downloadTextFile(csv, `jwrlcs-import-report-${Date.now()}.csv`);
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !submitting && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto border-border bg-card sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Upload className="h-5 w-5 text-primary" /> Import & Update Players
          </DialogTitle>
          <DialogDescription>
            Bulk-import new players or safely update existing player profiles
            and primary game accounts from spreadsheet data.
          </DialogDescription>
        </DialogHeader>

        <Alert className="border-warning/30 bg-warning/10">
          <AlertTriangle className="h-4 w-4 text-warning" aria-hidden="true" />
          <AlertDescription className="text-secondary">
            New players are created as drafts. Updates modify only approved
            changed fields while preserving existing player UUIDs, roster
            history, statistics, and transactions.
          </AlertDescription>
        </Alert>

        {contextError && (
          <Alert variant="destructive">
            <AlertDescription>
              Could not load existing records for duplicate matching:{" "}
              {contextError}
            </AlertDescription>
          </Alert>
        )}

        <div className="space-y-4">
          <details className="rounded-md border border-border bg-card-2 p-3 text-xs">
            <summary className="cursor-pointer font-semibold text-secondary">
              Column reference
            </summary>
            <ul className="mt-2 space-y-1">
              {FIELD_HELP.map((f) => (
                <li key={f.field} className="flex flex-wrap gap-2">
                  <code className="text-primary">{f.field}</code>
                  <span
                    className={f.required ? "text-destructive" : "text-muted"}
                  >
                    {f.required ? "required" : "optional"}
                  </span>
                  <span className="text-muted">{f.note}</span>
                </li>
              ))}
            </ul>
          </details>

          <div className="space-y-2">
            <Label htmlFor="player-import-file">Upload CSV or TSV file</Label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                id="player-import-file"
                type="file"
                accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFile(f);
                }}
                className="sr-only"
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => fileInputRef.current?.click()}
                disabled={submitting}
              >
                <Upload className="h-4 w-4" /> Choose file
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={downloadTemplate}
                disabled={submitting}
              >
                <FileDown className="h-4 w-4" /> Download template
              </Button>
              {fileName && (
                <span className="text-xs text-muted">{fileName}</span>
              )}
            </div>
            <div
              ref={dragRef}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                const f = e.dataTransfer.files?.[0];
                if (f) handleFile(f);
              }}
              className={`rounded-md border border-dashed px-4 py-6 text-center text-xs text-muted transition-colors ${
                dragOver
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border"
              }`}
            >
              Drag and drop a CSV or TSV file here
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="player-import-paste">
              Or paste spreadsheet data
            </Label>
            <Textarea
              id="player-import-paste"
              value={pasted}
              onChange={(e) => setPasted(e.target.value)}
              placeholder={
                "display_name,slug,discord_username,official_jwrl_rating,country_code,platform,platform_user_id,current_username,tracker_url\nThe 1st PROGRAM,the-1st-program,program,1925,US,epic,Program,The 1st PROGRAM,https://rocketleague.tracker.network/..."
              }
              rows={4}
              disabled={submitting}
              className="font-mono text-xs"
            />
            <Button
              type="button"
              variant="outline"
              onClick={handlePaste}
              disabled={submitting || !pasted.trim()}
            >
              <ClipboardPaste className="h-4 w-4" /> Parse pasted data
            </Button>
          </div>

          {parseError && (
            <Alert variant="destructive">
              <AlertDescription>{parseError}</AlertDescription>
            </Alert>
          )}

          {preview && (
            <PlayerImportPreviewSection
              preview={preview}
              submitting={submitting}
              updateRow={updateRow}
              onBulkAction={handleBulkAction}
            />
          )}

          {/* Execution Result Summary */}
          {result && (
            <div className="space-y-3 rounded-lg border border-border bg-card-2 p-3 text-xs">
              <div className="flex items-center justify-between">
                <p className="font-bold text-foreground">
                  Import Execution Summary
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={downloadReport}
                >
                  <Download className="h-3 w-3" /> Download Result Report
                </Button>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                <div className="rounded border border-border p-2 text-center">
                  <p className="text-lg font-bold text-primary">
                    {result.created}
                  </p>
                  <p className="text-[10px] uppercase text-muted">Created</p>
                </div>
                <div className="rounded border border-border p-2 text-center">
                  <p className="text-lg font-bold text-success">
                    {result.updated}
                  </p>
                  <p className="text-[10px] uppercase text-muted">Updated</p>
                </div>
                <div className="rounded border border-border p-2 text-center">
                  <p className="text-lg font-bold text-muted">
                    {result.skipped}
                  </p>
                  <p className="text-[10px] uppercase text-muted">Skipped</p>
                </div>
                <div className="rounded border border-border p-2 text-center">
                  <p className="text-lg font-bold text-muted">
                    {result.unchanged}
                  </p>
                  <p className="text-[10px] uppercase text-muted">Unchanged</p>
                </div>
                <div className="rounded border border-border p-2 text-center">
                  <p className="text-lg font-bold text-destructive">
                    {result.failed}
                  </p>
                  <p className="text-[10px] uppercase text-muted">Failed</p>
                </div>
              </div>

              {result.error && (
                <Alert variant="destructive">
                  <AlertDescription>{result.error}</AlertDescription>
                </Alert>
              )}
            </div>
          )}

          {preview && preview.readyToImport > 0 && preview.unresolved === 0 && (
            <label className="flex items-start gap-2 text-xs text-secondary">
              <input
                type="checkbox"
                checked={ackConfirm}
                onChange={(e) => setAckConfirm(e.target.checked)}
                disabled={submitting}
                className="mt-0.5 h-4 w-4 rounded border-input"
              />
              <span>
                Confirm execution: {preview.toCreate} new player(s) will be
                created as drafts and {preview.toUpdate} existing player(s) will
                be updated.
              </span>
            </label>
          )}

          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={submitting}
            >
              Close
            </Button>
            <Button
              type="button"
              onClick={handleConfirm}
              disabled={!canConfirm}
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Executing…
                </>
              ) : (
                <>Confirm Execution ({preview?.readyToImport ?? 0})</>
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
