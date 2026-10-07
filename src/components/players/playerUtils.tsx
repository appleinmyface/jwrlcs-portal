import { Star } from "lucide-react";
import type { PlayerWithCaptain } from "@/lib/types";

/* ── shared helpers ── */

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export const DAY_PATTERNS: Record<string, RegExp> = {
  Monday: /\bmon(day)?\b/i,
  Tuesday: /\btue(s|sday)?\b/i,
  Wednesday: /\bwed(nesday)?\b/i,
  Thursday: /\bthu(r|rsday)?\b/i,
  Friday: /\bfri(day)?\b/i,
  Saturday: /\bsat(urday)?\b/i,
  Sunday: /\bsun(day)?\b/i,
};

export const DAY_OPTIONS = Object.keys(DAY_PATTERNS);

export function matchesDay(availability: string, day: string): boolean {
  const re = DAY_PATTERNS[day];
  return re ? re.test(availability) : false;
}

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

/* ── captain badge ── */

export function CaptainBadge({ teamName }: { teamName?: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-gold/30 bg-gold/10 px-1.5 py-0.5 text-[10px] font-semibold text-gold">
      <Star className="h-2.5 w-2.5" aria-hidden="true" />
      Captain{teamName ? ` · ${teamName}` : ""}
    </span>
  );
}

/* re-export for convenience */
export type { PlayerWithCaptain };
