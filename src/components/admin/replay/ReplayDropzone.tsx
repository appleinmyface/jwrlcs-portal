/**
 * ReplayDropzone — accessible drag-and-drop + browse-file area for .replay
 * files.
 *
 * Drag-and-drop is supported but never required: a keyboard-accessible
 * "Browse Files" button opens the native file picker. Selection is
 * `accept=".replay" multiple`. Selected File objects are kept only in memory
 * and passed up via onFiles; nothing is stored in localStorage or IndexedDB.
 */
import { useCallback, useId, useRef, useState } from "react";
import { UploadCloud, FolderOpen } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ReplayDropzone({
  onFiles,
  disabled = false,
  maxCountLabel,
}: {
  onFiles: (files: File[]) => void;
  disabled?: boolean;
  maxCountLabel?: string;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const inputId = useId();

  const openPicker = useCallback(() => {
    inputRef.current?.click();
  }, []);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = e.target.files;
    if (!list || list.length === 0) return;
    onFiles(Array.from(list));
    // Reset so selecting the same file again still fires change.
    e.target.value = "";
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (disabled) return;
    const dropped = Array.from(e.dataTransfer.files ?? []);
    if (dropped.length > 0) onFiles(dropped);
  };

  return (
    <div className="space-y-3">
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled}
        aria-label="Drop replay files here, or activate to browse"
        onClick={disabled ? undefined : openPicker}
        onKeyDown={(e) => {
          if (disabled) return;
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            openPicker();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
        className={`flex flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed px-6 py-10 text-center transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring ${
          disabled
            ? "cursor-not-allowed border-border text-muted"
            : dragOver
              ? "cursor-pointer border-primary bg-primary/10 text-primary"
              : "cursor-pointer border-border hover:border-primary/50 hover:bg-primary/5 text-secondary"
        }`}
      >
        <UploadCloud className="h-10 w-10 text-primary" aria-hidden="true" />
        <div>
          <p className="text-sm font-semibold text-foreground">
            Drag and drop .replay files here
          </p>
          <p className="text-xs text-muted">
            or browse for files
            {maxCountLabel ? ` · up to ${maxCountLabel}` : ""}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={(e) => {
            e.stopPropagation();
            openPicker();
          }}
          disabled={disabled}
          className="touch-target"
        >
          <FolderOpen className="h-4 w-4" /> Browse Files
        </Button>
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept=".replay"
          multiple
          onChange={handleInputChange}
          className="sr-only"
          aria-hidden="true"
          tabIndex={-1}
        />
      </div>
    </div>
  );
}
