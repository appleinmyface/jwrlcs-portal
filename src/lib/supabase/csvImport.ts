/**
 * Shared CSV/TSV import utilities for admin bulk imports.
 *
 * Uses PapaParse for robust parsing of quoted values, commas inside quoted
 * fields, escaped quotes, tabs, CRLF line endings, blank lines, and UTF-8 BOM.
 * Extracted here (a leaf module with no Supabase dependency) so both the team
 * and player importers share one parser without creating circular imports.
 */
import Papa from "papaparse";

export interface ParsedSheet {
  /** Header keys, trimmed. */
  headers: string[];
  /** Rows keyed by header name (raw string values). */
  rows: Record<string, string>[];
  /** Fatal parse error, if any. */
  error: string | null;
}

/** Strip a leading UTF-8 BOM if present. */
function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/**
 * Parse pasted or file text as a spreadsheet. Auto-detects tab vs comma
 * delimiter. Returns header-keyed rows. Quoted fields, embedded commas/quotes,
 * tabs, CRLF, blank lines, and BOM are all handled by PapaParse.
 */
export function parseSheet(text: string): ParsedSheet {
  const clean = stripBom(text);
  if (!clean.trim()) {
    return { headers: [], rows: [], error: null };
  }
  const delimiter = clean.includes("\t") ? "\t" : ",";
  const parsed = Papa.parse<Record<string, string>>(clean, {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.trim(),
    delimiter,
  });

  if (parsed.errors.length > 0 && parsed.data.length === 0) {
    return {
      headers: [],
      rows: [],
      error: "Could not parse the data. Check the format and headers.",
    };
  }

  const headers = (parsed.meta.fields ?? []).map((f) => f.trim());
  const rows = (parsed.data ?? []).filter(
    (r) =>
      r && Object.values(r).some((v) => (v ?? "").toString().trim() !== ""),
  );

  if (rows.length === 0) {
    return {
      headers,
      rows: [],
      error: "No rows found. Ensure the first row is a header.",
    };
  }

  return { headers, rows, error: null };
}

/** Build a downloadable CSV string from a header array (template). */
export function buildTemplateCsv(headers: string[]): string {
  return Papa.unparse([headers]);
}

/** Trigger a browser download of a text blob. */
export function downloadTextFile(
  content: string,
  filename: string,
  mime = "text/csv",
): void {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** Read a File as UTF-8 text via FileReader. */
export function readFileText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Could not read the file."));
    reader.readAsText(file);
  });
}

export const MAX_IMPORT_FILE_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_IMPORT_ROWS = 500;
