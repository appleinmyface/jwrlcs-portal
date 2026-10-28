/**
 * Shared formatting + disclosure primitives for the match comparison view.
 * Pure helpers; no React state beyond the disclosure toggle.
 */
import type { ReactNode } from "react";
import type { TeamComparisonStat } from "@/lib/league/matchComparison";

export function fmtValue(stat: TeamComparisonStat, v: number | null): string {
  if (v == null || !Number.isFinite(v)) return "—";
  switch (stat.format) {
    case "count2":
      return v.toFixed(2);
    case "pct1":
      return `${v.toFixed(1)}%`;
    case "record":
      return String(Math.round(v));
    case "int":
      return String(Math.round(v));
    case "rank":
      return `#${Math.round(v)}`;
    default:
      return String(v);
  }
}

/** Which side has the favorable value (null when neutral/no direction). */
export function favorableSide(
  stat: TeamComparisonStat,
): "left" | "right" | null {
  if (stat.left == null || stat.right == null) return null;
  if (stat.higherIsBetter === null) return null;
  if (stat.left === stat.right) return null;
  if (stat.higherIsBetter) {
    return stat.left > stat.right ? "left" : "right";
  }
  // Lower is favorable (e.g. goals conceded).
  return stat.left < stat.right ? "left" : "right";
}

/**
 * Paired-bar proportions on a shared scale for one statistic. Returns null when
 * a bar is not meaningful (non-count metrics, unknown data, or the signed
 * differential case which is handled separately). Proportions are
 * within-statistic only — never compared across different statistics.
 */
export function barProportion(stat: TeamComparisonStat): {
  left: number;
  right: number;
} | null {
  if (stat.left == null || stat.right == null) return null;
  if (stat.format !== "count2") return null;
  if (stat.key === "goalDiffPerGame") return null;
  const l = Math.abs(stat.left);
  const r = Math.abs(stat.right);
  const total = l + r;
  if (total <= 0) return { left: 0.5, right: 0.5 };
  return { left: l / total, right: r / total };
}

/** Zero-centered bar geometry for goal differential (signed values). */
export function differentialBar(stat: TeamComparisonStat): {
  left: number;
  right: number;
  center: number;
} | null {
  if (stat.left == null || stat.right == null) return null;
  if (stat.key !== "goalDiffPerGame") return null;
  const maxAbs = Math.max(Math.abs(stat.left), Math.abs(stat.right), 0.01);
  const left = Math.min(Math.abs(stat.left) / maxAbs, 1) * 0.5;
  const right = Math.min(Math.abs(stat.right) / maxAbs, 1) * 0.5;
  return { left, right, center: 0.5 };
}

export function DisclosureToggle({
  open,
  onToggle,
  label,
}: {
  open: boolean;
  onToggle: () => void;
  label: string;
}): ReactNode {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-muted transition-colors hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
    >
      {label}
    </button>
  );
}
