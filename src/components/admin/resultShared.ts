import type { ResultMatch } from "@/lib/supabase/results";

export const statusClass = (s: string) =>
  s === "completed"
    ? "border-success/30 bg-success/10 text-success"
    : s === "in_progress"
      ? "border-primary/30 bg-primary/10 text-primary"
      : "border-border bg-muted/30 text-muted";

export function teamName(m: ResultMatch, side: "home" | "away"): string {
  const t = side === "home" ? m.home_team : m.away_team;
  return t?.name ?? t?.abbreviation ?? "—";
}
