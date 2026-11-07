/**
 * ReplayUploadSection — the file-selection + parse-action area shown before a
 * parser response exists. Keeps selected File objects only in memory (never in
 * localStorage/IndexedDB), hashes them client-side, and reports parse errors.
 */
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Loader2, FileVideo, FileSpreadsheet } from "lucide-react";
import {
  appendFiles,
  countReady,
  type ReplayFileEntry,
} from "@/lib/replay/validation";
import { isReplayParserConfigured } from "@/lib/replay/config";
import { ReplayDropzone } from "./ReplayDropzone";
import { ReplayUploadQueue } from "./ReplayUploadQueue";
import { ReplaySetupNotice } from "./ReplaySetupNotice";

export interface ReplayUploadSectionProps {
  files: ReplayFileEntry[];
  setFiles: React.Dispatch<React.SetStateAction<ReplayFileEntry[]>>;
  onHashResolved: (id: string, hash: string) => void;
  bestOf: number;
  parsing: boolean;
  parseError: string | null;
  canParse: boolean;
  onParse: () => void;
  onOpenCsvModal?: () => void;
}

export function ReplayUploadSection({
  files,
  setFiles,
  onHashResolved,
  bestOf,
  parsing,
  parseError,
  canParse,
  onParse,
  onOpenCsvModal,
}: ReplayUploadSectionProps) {
  const onFiles = (incoming: File[]) =>
    setFiles((prev) => appendFiles(prev, incoming));
  const onRemove = (id: string) =>
    setFiles((prev) => prev.filter((e) => e.id !== id));
  const onClearAll = () => setFiles([]);

  return (
    <>
      {!isReplayParserConfigured && <ReplaySetupNotice />}
      <ReplayDropzone
        onFiles={onFiles}
        disabled={parsing}
        maxCountLabel={`${bestOf} replays`}
      />
      <ReplayUploadQueue
        entries={files}
        onHashResolved={onHashResolved}
        onRemove={onRemove}
        onClearAll={onClearAll}
        disabled={parsing}
      />
      {parseError && (
        <Alert variant="destructive">
          <AlertDescription>{parseError}</AlertDescription>
        </Alert>
      )}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-muted">
          {countReady(files)} of {bestOf} ready
          {isReplayParserConfigured ? "" : " · parser not configured"}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {onOpenCsvModal && (
            <Button
              type="button"
              variant="outline"
              onClick={onOpenCsvModal}
              disabled={parsing}
              className="touch-target"
            >
              <FileSpreadsheet className="h-4 w-4" /> Import Scoreboard CSV
            </Button>
          )}
          <Button
            type="button"
            onClick={onParse}
            disabled={!canParse}
            className="touch-target"
          >
            {parsing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Parsing…
              </>
            ) : (
              <>
                <FileVideo className="h-4 w-4" /> Parse Replays
              </>
            )}
          </Button>
        </div>
      </div>
    </>
  );
}
