/**
 * ReplayUploadQueue — in-memory list of selected replay files.
 *
 * Shows file name, size, upload status, a short SHA-256 fingerprint, a
 * per-file remove button, and a Clear-all button. Duplicate files (by hash)
 * and invalid files are flagged with warnings. Files are never persisted to
 * localStorage or IndexedDB.
 */
import { useEffect } from "react";
import { Loader2, Trash2, FileWarning, CopyCheck, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatBytes, type ReplayFileEntry } from "@/lib/replay/validation";
import { shortHash, sha256Hex } from "@/lib/replay/hash";

function StatusBadge({ entry }: { entry: ReplayFileEntry }) {
  if (entry.status === "hashing") {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-border bg-muted/30 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-muted">
        <Loader2 className="h-3 w-3 animate-spin" /> Hashing
      </span>
    );
  }
  if (entry.status === "ready") {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-success/30 bg-success/10 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-success">
        <CopyCheck className="h-3 w-3" /> Ready
      </span>
    );
  }
  if (entry.status === "duplicate") {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-warning/30 bg-warning/10 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-warning">
        <CopyCheck className="h-3 w-3" /> Duplicate
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded border border-destructive/30 bg-destructive/10 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-destructive">
      <FileWarning className="h-3 w-3" /> Invalid
    </span>
  );
}

export function ReplayUploadQueue({
  entries,
  onHashResolved,
  onRemove,
  onClearAll,
  disabled = false,
}: {
  entries: ReplayFileEntry[];
  /** Called with (id, hash) once the SHA-256 for an entry resolves. */
  onHashResolved: (id: string, hash: string) => void;
  onRemove: (id: string) => void;
  onClearAll: () => void;
  disabled?: boolean;
}) {
  // Hash any entry that is still "hashing" and has no hash yet. This runs as
  // an effect so hashing stays self-contained and never blocks the picker.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      for (const entry of entries) {
        if (cancelled) return;
        if (entry.status !== "hashing" || entry.hash) continue;
        try {
          const hash = await sha256Hex(entry.file);
          if (!cancelled) onHashResolved(entry.id, hash);
        } catch {
          // Leave as hashing; the caller can surface a generic error.
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [entries, onHashResolved]);

  if (entries.length === 0) {
    return (
      <p className="rounded-md border border-dashed border-border bg-card-2 px-4 py-6 text-center text-xs text-muted">
        No replay files selected yet.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold text-secondary">
          {entries.length} file{entries.length === 1 ? "" : "s"} selected
        </p>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onClearAll}
          disabled={disabled}
          className="touch-target h-9 px-2 text-muted hover:text-foreground"
        >
          <Trash2 className="h-3.5 w-3.5" /> Clear all
        </Button>
      </div>

      <ul className="space-y-2">
        {entries.map((entry) => (
          <li
            key={entry.id}
            className="flex items-center gap-3 rounded-md border border-border bg-card-2 px-3 py-2"
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="truncate text-sm font-medium text-foreground">
                  {entry.name}
                </p>
                <StatusBadge entry={entry} />
              </div>
              <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-muted">
                <span>{formatBytes(entry.size)}</span>
                {entry.hash && (
                  <span className="font-mono">
                    sha256:{shortHash(entry.hash)}
                  </span>
                )}
                {entry.error && (
                  <span className="text-destructive">{entry.error}</span>
                )}
              </p>
            </div>
            <button
              type="button"
              aria-label={`Remove ${entry.name}`}
              title="Remove file"
              onClick={() => onRemove(entry.id)}
              disabled={disabled}
              className="touch-target inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-card-2 text-muted hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
            >
              <X className="h-4 w-4" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
