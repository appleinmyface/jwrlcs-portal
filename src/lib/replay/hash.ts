/**
 * Client-side SHA-256 hashing for selected replay files.
 *
 * Uses the browser Web Crypto API (crypto.subtle) so no Node-only code runs in
 * the browser. Hashes are used only to detect duplicate files within the
 * current selection and to display a short fingerprint — they do NOT replace the
 * authoritative backend duplicate check, which the parser performs later.
 */

/**
 * Compute the SHA-256 hash of a File as a lowercase hex string.
 * Reads the whole file into memory via ArrayBuffer (replays are small).
 */
export async function sha256Hex(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  const bytes = new Uint8Array(digest);
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

/** First 12 characters of a hex hash — a readable fingerprint for display. */
export function shortHash(hex: string): string {
  return hex.slice(0, 12);
}
