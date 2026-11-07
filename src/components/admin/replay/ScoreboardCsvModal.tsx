/**
 * ScoreboardCsvModal — administrator modal for uploading and importing postgame
 * scoreboard CSV files into a series.
 *
 * Supports:
 *   - CSV-only series (0 replay files).
 *   - Adding CSV games into an existing mixed replay/manual series.
 *
 * Features:
 *   - Download template CSV.
 *   - Parse UTF-8 CSV with PapaParse.
 *   - Automatic resolution of team and player names against eligible roster members.
 *   - Interactive combobox mapping for unresolved/ambiguous player names using SearchablePlayerSelect.
 *   - Validation checks for line-ups, scores, whole non-negative stats, and timezones.
 *   - Shared played_at timestamp and source reason ("Replay unavailable; entered from postgame scoreboard screenshots.").
 */
import { useMemo, useState } from "react";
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
import {
  FileSpreadsheet,
  Download,
  Upload,
  AlertCircle,
  CheckCircle2,
  Check,
  ChevronRight,
  FileCheck,
} from "lucide-react";
import {
  parseScoreboardCsv,
  mapCsvRowsToManualGames,
  generateCsvTemplate,
  type CsvRow,
} from "@/lib/replay/csvImport";
import type { ManualGameEntry } from "@/lib/replay/mixedSeries";
import type { SeasonTeamOption } from "@/lib/supabase/schedule";
import type { EligiblePlayer } from "@/lib/supabase/statistics";
import {
  SearchablePlayerSelect,
  toEligibleOptions,
} from "@/components/admin/SearchablePlayerSelect";
import { HelpCircle } from "lucide-react";

export interface ScoreboardCsvModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  teamOptions: SeasonTeamOption[];
  eligiblePlayers: EligiblePlayer[];
  onImportGames: (games: Omit<ManualGameEntry, "stableId">[]) => void;
  bestOf?: number;
}

export function ScoreboardCsvModal({
  open,
  onOpenChange,
  teamOptions,
  eligiblePlayers,
  onImportGames,
  bestOf,
}: ScoreboardCsvModalProps) {
  const [csvText, setCsvText] = useState<string>("");
  const [fileName, setFileName] = useState<string>("");
  // Fatal file-reading errors (unparseable / missing required header). When
  // non-empty, no rows are loaded and the upload cannot reach review.
  const [fatalErrors, setFatalErrors] = useState<string[]>([]);
  // Per-row field problems (blank required stats, fractional/negative numbers,
  // blank final scores, missing player/team). Shown beside the affected
  // upload, but they do NOT block sending the readable rows into review — the
  // review form's own validation enforces completion before final import.
  const [fieldErrors, setFieldErrors] = useState<string[]>([]);
  const [parsedRows, setParsedRows] = useState<CsvRow[]>([]);

  // Shared played_at — starts blank (never auto-fills upload time as the actual
  // match time). When the CSV has no played_at for a game, this shared value is
  // applied only if the admin entered one here; otherwise the game card shows a
  // blank, editable played_at that must be confirmed before submission. The
  // shared reason is prefilled with the standard postgame-scoreboard reason.
  const [playedAt, setPlayedAt] = useState<string>("");
  const [reason, setReason] = useState<string>(
    "Replay unavailable; entered from postgame scoreboard screenshots.",
  );

  // Manual player mappings for unresolved names: rawPlayerName -> player_id
  const [manualPlayerMappings, setManualPlayerMappings] = useState<
    Record<string, string>
  >({});

  const homeTeamName = teamOptions[0]?.team.name ?? "Home Team";
  const awayTeamName = teamOptions[1]?.team.name ?? "Away Team";

  const eligibleOptions = useMemo(
    () => toEligibleOptions(eligiblePlayers),
    [eligiblePlayers],
  );

  // Run mapping whenever rows, eligiblePlayers, teamOptions, or manualPlayerMappings change
  const mappingResult = useMemo(() => {
    if (parsedRows.length === 0) return null;
    return mapCsvRowsToManualGames({
      rows: parsedRows,
      teamOptions,
      eligiblePlayers,
      defaultPlayedAt: playedAt,
      defaultReason: reason,
      manualPlayerMappings,
    });
  }, [
    parsedRows,
    teamOptions,
    eligiblePlayers,
    playedAt,
    reason,
    manualPlayerMappings,
  ]);

  const handleFileUpload = (file: File) => {
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = (e.target?.result as string) ?? "";
      setCsvText(text);
      const res = parseScoreboardCsv(text);
      setParsedRows(res.rows);
      setFatalErrors(res.fatalErrors);
      setFieldErrors(res.errors);
      setManualPlayerMappings({});
    };
    reader.readAsText(file, "UTF-8");
  };

  const handleDownloadTemplate = () => {
    const content = generateCsvTemplate(homeTeamName, awayTeamName);
    const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `scoreboard_template_${homeTeamName.replace(/\s+/g, "_")}_vs_${awayTeamName.replace(/\s+/g, "_")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Send-to-review is blocked only by fatal file-reading errors or
  // unresolved mappings — never by missing/invalid field values that the
  // review form can correct. Validation errors from the mapping (lineup
  // shape, conflicting scores) are correctable in review too, so they do
  // not block sending the readable games either; the review form's
  // validateManualGame enforces completion before final import.
  const hasFatalLoadError = fatalErrors.length > 0;
  const hasUnresolvedMapping =
    !!mappingResult &&
    (mappingResult.unresolvedPlayers.length > 0 ||
      mappingResult.unresolvedTeams.length > 0);

  const isSubmitDisabled =
    hasFatalLoadError ||
    parsedRows.length === 0 ||
    !mappingResult ||
    hasUnresolvedMapping;

  const handleSubmit = () => {
    if (isSubmitDisabled || !mappingResult) return;
    onImportGames(mappingResult.manualGames);
    onOpenChange(false);
    resetModal();
  };

  const resetModal = () => {
    setCsvText("");
    setFileName("");
    setFatalErrors([]);
    setFieldErrors([]);
    setParsedRows([]);
    setManualPlayerMappings({});
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) resetModal();
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto border-border bg-card sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg font-bold text-foreground">
            <FileSpreadsheet className="h-5 w-5 text-primary-2" />
            Import Scoreboard CSV
          </DialogTitle>
          <DialogDescription className="text-xs text-muted">
            Upload postgame scoreboard data transcribed into CSV format. Games
            and player statistics will be mapped to eligible roster members.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 text-xs">
          {/* Action bar: download template & file upload drop area */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-card-2 p-3">
            <div>
              <p className="font-semibold text-foreground">CSV Template</p>
              <p className="text-[11px] text-muted">
                Download a pre-formatted template matching {homeTeamName} vs{" "}
                {awayTeamName}.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleDownloadTemplate}
              className="touch-target"
            >
              <Download className="h-3.5 w-3.5" /> Download Template CSV
            </Button>
          </div>

          {/* File Picker / Dropzone */}
          <div className="space-y-2">
            <Label htmlFor="csv-file-input">Select CSV File</Label>
            <div className="relative flex flex-col items-center justify-center rounded-lg border-2 border-dashed border-border bg-card-2 p-6 text-center transition-colors hover:border-primary">
              <Upload className="mb-2 h-8 w-8 text-muted" />
              <p className="text-sm font-semibold text-foreground">
                {fileName ? fileName : "Click or drag CSV file here"}
              </p>
              <p className="mt-1 text-[11px] text-muted">
                Accepts UTF-8 .csv files with standard header
              </p>
              <input
                id="csv-file-input"
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFileUpload(file);
                }}
                className="absolute inset-0 cursor-pointer opacity-0"
              />
            </div>
          </div>

          {/* Settings: Played-at & Source Reason */}
          {parsedRows.length > 0 && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 rounded-md border border-border bg-card-2 p-3">
              <div className="space-y-1">
                <Label htmlFor="csv-played-at" className="text-[11px]">
                  Played-at (ISO timestamp with timezone)
                </Label>
                <Input
                  id="csv-played-at"
                  type="text"
                  value={playedAt}
                  onChange={(e) => setPlayedAt(e.target.value)}
                  placeholder="2026-11-06T19:00:00-05:00"
                  className="h-8 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="csv-reason" className="text-[11px]">
                  Source / Reason (required)
                </Label>
                <Input
                  id="csv-reason"
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Replay unavailable; entered from postgame scoreboard."
                  className="h-8 text-xs"
                />
              </div>
            </div>
          )}

          {/* Fatal file-reading errors — the upload cannot reach review. */}
          {fatalErrors.length > 0 && (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription className="text-xs space-y-1">
                <p className="font-semibold">CSV could not be read:</p>
                <ul className="list-disc pl-4 space-y-0.5">
                  {fatalErrors.slice(0, 8).map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              </AlertDescription>
            </Alert>
          )}

          {/* Correctable field problems — rows still reach review. */}
          {fieldErrors.length > 0 && !hasFatalLoadError && (
            <Alert>
              <AlertCircle className="h-4 w-4" />
              <AlertDescription className="text-xs space-y-1">
                <p className="font-semibold">
                  {fieldErrors.length} field issue
                  {fieldErrors.length === 1 ? "" : "s"} — correctable in review:
                </p>
                <ul className="list-disc pl-4 space-y-0.5">
                  {fieldErrors.slice(0, 8).map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
                <p className="pt-1 text-[11px] text-muted">
                  Loaded rows go to editable game cards. Final submission stays
                  blocked until every required field is valid.
                </p>
              </AlertDescription>
            </Alert>
          )}

          {/* Mapping & Validation Errors */}
          {mappingResult && mappingResult.validationErrors.length > 0 && (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription className="text-xs space-y-1">
                <p className="font-semibold">Game Validation Errors:</p>
                <ul className="list-disc pl-4 space-y-0.5">
                  {mappingResult.validationErrors.map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              </AlertDescription>
            </Alert>
          )}

          {/* Unresolved Teams Warning */}
          {mappingResult && mappingResult.unresolvedTeams.length > 0 && (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription className="text-xs">
                Unrecognized team name(s):{" "}
                <strong>{mappingResult.unresolvedTeams.join(", ")}</strong>.
                Must match {homeTeamName} or {awayTeamName}.
              </AlertDescription>
            </Alert>
          )}

          {/* Unresolved Players Resolution */}
          {mappingResult && mappingResult.unresolvedPlayers.length > 0 && (
            <div className="space-y-3 rounded-md border border-warning/40 bg-warning/5 p-3">
              <p className="font-semibold text-warning flex items-center gap-1.5">
                <AlertCircle className="h-4 w-4" />
                Unresolved Player Mappings (
                {mappingResult.unresolvedPlayers.length})
              </p>
              <p className="text-[11px] text-muted">
                Assign each player name from the CSV to an eligible roster
                member:
              </p>
              <div className="space-y-3">
                {mappingResult.unresolvedPlayers.map((item) => (
                  <div
                    key={`${item.gameNumber}:${item.rawPlayerName}`}
                    className="space-y-1 rounded border border-border bg-card-2 p-2"
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-mono text-muted">
                        Game {item.gameNumber} · Team: {item.teamName}
                      </span>
                      <span className="font-semibold text-foreground">
                        CSV Name: "{item.rawPlayerName}"
                      </span>
                    </div>
                    <SearchablePlayerSelect
                      labelId={`csv-map-${item.rawPlayerName}`}
                      label="Select Roster Player"
                      options={eligibleOptions}
                      value={manualPlayerMappings[item.rawPlayerName] || ""}
                      onChange={(pid) =>
                        setManualPlayerMappings((prev) => ({
                          ...prev,
                          [item.rawPlayerName]: pid,
                        }))
                      }
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Successful Parse & Mapping Preview */}
          {mappingResult &&
            mappingResult.manualGames.length > 0 &&
            mappingResult.validationErrors.length === 0 &&
            mappingResult.unresolvedPlayers.length === 0 &&
            mappingResult.unresolvedTeams.length === 0 && (
              <div className="space-y-2 rounded-md border border-success/30 bg-success/10 p-3 text-success">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <p className="font-semibold text-xs">
                    Successfully Parsed {mappingResult.manualGames.length}{" "}
                    Game(s)
                  </p>
                </div>
                <div className="space-y-1 pl-6 text-[11px] text-foreground">
                  {mappingResult.manualGames.map((g, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <ChevronRight className="h-3 w-3 text-muted" />
                      <span>
                        Game {idx + 1}: Score {g.blue_score}–{g.orange_score} (
                        {g.players.length} players mapped)
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
        </div>

        <DialogFooter className="mt-4 flex items-center justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={handleSubmit}
            disabled={isSubmitDisabled}
            className="touch-target"
          >
            <FileCheck className="h-4 w-4" /> Add Games to Series
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
