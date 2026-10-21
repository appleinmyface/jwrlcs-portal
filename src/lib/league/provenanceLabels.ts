/**
 * Public provenance labels for demolition values and game result sources.
 *
 * Maps the stored `demolitions_inflicted_source` / `demolitions_taken_source`
 * and `games.result_source` columns (migration
 * 20261021173607_mixed_series_and_demolition_corrections) to small,
 * public-facing source labels. Administrator identities, reasons, raw parser
 * data, and private audit records are never exposed — only the coarse source
 * category.
 *
 * Zero is known; null is unknown. These helpers only choose a label; the
 * numeric value is rendered by the caller.
 */

export type DemoSourceLabel =
  | "replay_verified"
  | "admin_entered"
  | "admin_corrected"
  | "unavailable"
  | "recorded";

/** Short human label for a demolition provenance value. */
export function demoSourceLabel(source: string | null | undefined): {
  label: string;
  kind: DemoSourceLabel;
} {
  if (source === "parser_verified")
    return { label: "Replay verified", kind: "replay_verified" };
  if (source === "manual")
    return { label: "Admin entered", kind: "admin_entered" };
  if (source === "admin_corrected")
    return { label: "Admin corrected", kind: "admin_corrected" };
  if (source === "unknown")
    return { label: "Unavailable", kind: "unavailable" };
  // null/undefined/anything else: pre-migration or legacy — source unspecified.
  return { label: "Recorded", kind: "recorded" };
}

export type ResultSourceLabel =
  "replay_verified" | "admin_entered" | "admin_corrected" | "recorded";

/** Short human label for a game's result_source. */
export function resultSourceLabel(source: string | null | undefined): {
  label: string;
  kind: ResultSourceLabel;
} {
  if (source === "replay")
    return { label: "Replay verified", kind: "replay_verified" };
  if (source === "manual")
    return { label: "Admin entered", kind: "admin_entered" };
  if (source === "corrected")
    return { label: "Admin corrected", kind: "admin_corrected" };
  // "import" (legacy import) and absent (pre-migration) → legacy unspecified.
  return { label: "Recorded", kind: "recorded" };
}
