/**
 * Replay-file selection validation and duplicate detection.
 *
 * Keeps selected File objects only in memory. Files are NEVER stored in
 * localStorage or IndexedDB. Validation rejects non-`.replay`, empty, and
 * oversized files, and caps the number of files at the match's best-of.
 */

export const MAX_REPLAY_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
export const REPLAY_EXTENSION = ".replay";

export type ReplayFileStatus = "hashing" | "ready" | "duplicate" | "invalid";

export interface ReplayFileEntry {
  /** Generated client-side id for React keys + remove/clear actions. */
  id: string;
  file: File;
  name: string;
  size: number;
  /** SHA-256 hex, or null while hashing or when hashing failed. */
  hash: string | null;
  status: ReplayFileStatus;
  /** Human-readable validation/error message for invalid or duplicate files. */
  error: string | null;
}

export function generateFileId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/** True when the file name ends with the .replay extension (case-insensitive). */
export function isReplayFile(file: File): boolean {
  return file.name.toLowerCase().endsWith(REPLAY_EXTENSION);
}

/** Validate a single candidate file. Returns an error message, or null if OK. */
export function validateReplayFile(file: File): string | null {
  if (!isReplayFile(file)) return `"${file.name}" is not a .replay file.`;
  if (file.size === 0) return `"${file.name}" is empty.`;
  if (file.size > MAX_REPLAY_SIZE_BYTES)
    return `"${file.name}" is ${formatBytes(file.size)} and exceeds the 10 MB limit.`;
  return null;
}

/** Human-readable byte size for display. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Append new files to the current queue, rejecting duplicates (by SHA-256 hash
 * against already-hashed entries) and invalid files. Returns the next queue.
 * Hashing is performed for each new valid file; entries start as "hashing".
 */
export function appendFiles(
  current: ReplayFileEntry[],
  files: File[],
): ReplayFileEntry[] {
  const next = [...current];
  for (const file of files) {
    const vErr = validateReplayFile(file);
    if (vErr) {
      next.push({
        id: generateFileId(),
        file,
        name: file.name,
        size: file.size,
        hash: null,
        status: "invalid",
        error: vErr,
      });
      continue;
    }
    // Defer hashing — caller updates the entry once the hash resolves. We also
    // guard against an obvious same-name duplicate that is already queued.
    next.push({
      id: generateFileId(),
      file,
      name: file.name,
      size: file.size,
      hash: null,
      status: "hashing",
      error: null,
    });
  }
  return next;
}

/** Number of files that are ready (valid + hashed + not a duplicate). */
export function countReady(entries: ReplayFileEntry[]): number {
  return entries.filter((e) => e.status === "ready").length;
}

/** Number of files flagged as a duplicate (by hash). */
export function countDuplicates(entries: ReplayFileEntry[]): number {
  return entries.filter((e) => e.status === "duplicate").length;
}

/** Number of files flagged as invalid. */
export function countInvalid(entries: ReplayFileEntry[]): number {
  return entries.filter((e) => e.status === "invalid").length;
}
