import { useMemo, useRef, useState } from "react";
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
} from "lucide-react";
import Papa from "papaparse";
import {
  importTeams,
  validateTeamImport,
  TEAM_IMPORT_TEMPLATE,
  type AdminTeam,
  type TeamImportRow,
} from "@/lib/supabase/teams";

const SEASON_8_NOTICE =
  "Keep all imported teams as drafts until the complete 12-team Season 8 list has been reviewed. Draft teams are not visible publicly.";

export function TeamImportDialog({
  existingTeams,
  onClose,
  onImported,
}: {
  existingTeams: AdminTeam[];
  onClose: () => void;
  onImported: () => void;
}) {
  const [pasted, setPasted] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [parsedRows, setParsedRows] = useState<TeamImportRow[]>([]);
  const [parseError, setParseError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{
    inserted: number;
    error: string | null;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const preview = useMemo(() => {
    if (parsedRows.length === 0) return null;
    return validateTeamImport(parsedRows, existingTeams);
  }, [parsedRows, existingTeams]);

  const validRows = useMemo(
    () => preview?.rows.filter((r) => r.valid).map((r) => r.raw) ?? [],
    [preview],
  );

  const handleParse = (text: string, source: string) => {
    setParseError(null);
    setResult(null);
    if (!text.trim()) {
      setParsedRows([]);
      return;
    }
    const delimiter = text.includes("\t") ? "\t" : ",";
    const parsed = Papa.parse<Record<string, string>>(text, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (h) => h.trim(),
      delimiter,
    });
    if (parsed.errors.length > 0 && parsed.data.length === 0) {
      setParseError("Could not parse the data. Check the format and headers.");
      setParsedRows([]);
      return;
    }
    const rows: TeamImportRow[] = parsed.data.map((row) => ({
      name: (row.name ?? row.Name ?? "").trim(),
      slug: (row.slug ?? row.Slug ?? "").trim(),
      abbreviation: (
        row.abbreviation ??
        row.Abbreviation ??
        row.abbrev ??
        ""
      ).trim(),
      logo_url: (row.logo_url ?? row.logo ?? "").trim(),
      primary_color: (row.primary_color ?? row.primary ?? "").trim(),
      secondary_color: (row.secondary_color ?? row.secondary ?? "").trim(),
    }));
    if (rows.length === 0) {
      setParseError("No rows found. Ensure the first row is a header.");
      setParsedRows([]);
      return;
    }
    setParsedRows(rows);
    if (source) setFileName(source);
  };

  const handleFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? "");
      handleParse(text, file.name);
    };
    reader.onerror = () => setParseError("Could not read the file.");
    reader.readAsText(file);
  };

  const handlePaste = () => handleParse(pasted, "pasted data");

  const downloadTemplate = () => {
    const csv = Papa.unparse([TEAM_IMPORT_TEMPLATE]);
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "jwrlcs-teams-template.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleConfirm = async () => {
    if (submitting) return;
    setSubmitting(true);
    setResult(null);
    const { error, inserted } = await importTeams(validRows);
    setSubmitting(false);
    setResult({ inserted, error });
    if (!error) {
      setParsedRows([]);
      setPasted("");
      setFileName(null);
      onImported();
    }
  };

  const canConfirm =
    !submitting &&
    preview !== null &&
    preview.valid > 0 &&
    preview.invalid === 0;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto border-border bg-card sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Upload className="h-5 w-5 text-primary" /> Import Teams
          </DialogTitle>
          <DialogDescription>
            Bulk-import teams as drafts from CSV, TSV, or pasted spreadsheet
            data.
          </DialogDescription>
        </DialogHeader>

        <Alert className="border-warning/30 bg-warning/10">
          <AlertTriangle className="h-4 w-4 text-warning" aria-hidden="true" />
          <AlertDescription className="text-secondary">
            {SEASON_8_NOTICE}
          </AlertDescription>
        </Alert>

        <div className="space-y-4">
          {/* File upload */}
          <div className="space-y-2">
            <Label htmlFor="team-import-file">Upload CSV or TSV file</Label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                id="team-import-file"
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
          </div>

          {/* Pasted data */}
          <div className="space-y-2">
            <Label htmlFor="team-import-paste">Or paste spreadsheet data</Label>
            <Textarea
              id="team-import-paste"
              value={pasted}
              onChange={(e) => setPasted(e.target.value)}
              placeholder={
                "name,slug,abbreviation,logo_url,primary_color,secondary_color\n86,86,86,,,"
              }
              rows={5}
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

          {/* Preview */}
          {preview && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Stat label="Total" value={preview.total} />
                <Stat label="Valid" value={preview.valid} tone="success" />
                <Stat
                  label="Invalid"
                  value={preview.invalid}
                  tone="destructive"
                />
                <Stat
                  label="Duplicates"
                  value={preview.duplicates}
                  tone="warning"
                />
              </div>

              <div className="max-h-64 overflow-auto rounded-lg border border-border bg-card-2">
                <table className="w-full min-w-[560px] border-collapse text-xs">
                  <caption className="sr-only">Import preview</caption>
                  <thead>
                    <tr className="border-b border-border bg-muted/40 text-left text-[10px] uppercase tracking-wide text-muted">
                      <th scope="col" className="px-2 py-2">
                        #
                      </th>
                      <th scope="col" className="px-2 py-2">
                        Name
                      </th>
                      <th scope="col" className="px-2 py-2">
                        Slug
                      </th>
                      <th scope="col" className="px-2 py-2">
                        Abbrev
                      </th>
                      <th scope="col" className="px-2 py-2">
                        Status
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.map((r) => (
                      <tr
                        key={r.index}
                        className="border-b border-border/40 align-top"
                      >
                        <td className="px-2 py-2 text-muted">{r.index + 1}</td>
                        <td className="px-2 py-2 text-foreground">
                          {r.raw.name}
                        </td>
                        <td className="px-2 py-2 text-muted">{r.raw.slug}</td>
                        <td className="px-2 py-2 text-muted">
                          {r.raw.abbreviation}
                        </td>
                        <td className="px-2 py-2">
                          {r.valid ? (
                            <span className="text-success">valid</span>
                          ) : (
                            <span className="text-destructive">
                              {r.errors.join(" ")}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {preview.invalid > 0 && (
                <p className="text-xs text-muted">
                  Fix or remove the {preview.invalid} invalid row(s) before
                  importing. No teams will be inserted while errors exist.
                </p>
              )}
            </div>
          )}

          {result?.error && (
            <Alert variant="destructive">
              <AlertDescription>{result.error}</AlertDescription>
            </Alert>
          )}
          {result && !result.error && (
            <Alert className="border-success/30 bg-success/10">
              <CheckCircle2
                className="h-4 w-4 text-success"
                aria-hidden="true"
              />
              <AlertDescription className="text-secondary">
                {result.inserted} team(s) imported as drafts.
              </AlertDescription>
            </Alert>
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
                  <Loader2 className="h-4 w-4 animate-spin" /> Importing…
                </>
              ) : (
                <>Confirm Import ({preview?.valid ?? 0})</>
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Stat({
  label,
  value,
  tone = "default",
}: {
  label: string;
  value: number;
  tone?: "default" | "success" | "destructive" | "warning";
}) {
  const toneClass =
    tone === "success"
      ? "text-success"
      : tone === "destructive"
        ? "text-destructive"
        : tone === "warning"
          ? "text-warning"
          : "text-foreground";
  return (
    <div className="rounded-md border border-border bg-card-2 px-3 py-2 text-center">
      <p className={`text-lg font-bold tnum ${toneClass}`}>{value}</p>
      <p className="text-[10px] uppercase tracking-wide text-muted">{label}</p>
    </div>
  );
}
