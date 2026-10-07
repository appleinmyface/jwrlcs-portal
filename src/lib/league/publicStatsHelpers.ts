/**
 * Pure helpers shared across the public statistic selectors.
 *
 * No network requests. All relationships use stable UUIDs.
 */
import type { PubGame, PubMatch } from "@/lib/supabase/publicSnapshotTypes";

export function safeDiv(n: number, d: number): number {
  return d > 0 ? n / d : 0;
}

export function shootingPercentage(goals: number, shots: number): number {
  return shots > 0 ? (goals / shots) * 100 : 0;
}

export function fmtPct(v: number): string {
  if (!Number.isFinite(v)) return "0%";
  return `${v.toFixed(1)}%`;
}

export function fmtNum(n: number, decimals = 0): string {
  if (!Number.isFinite(n)) return "—";
  return n.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

/** A completed game is one whose status is "completed". */
export function isCompletedGame(g: PubGame): boolean {
  return (g.status ?? "").toLowerCase() === "completed";
}

/** A completed match is one whose status is "completed". */
export function isCompletedMatch(m: PubMatch): boolean {
  return (m.status ?? "").toLowerCase() === "completed";
}
