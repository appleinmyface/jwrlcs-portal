/**
 * StandingsQualificationBadge — accessible qualification status chip.
 *
 * Never relies on color alone: each tone has a distinct text label.
 * Tones: qualified (gold), position (cyan), eliminated (red), outside (muted).
 */
import type { QualificationInfo } from "@/lib/league/standingsDisplay";
import { cn } from "@/lib/utils";

export default function StandingsQualificationBadge({
  info,
}: {
  info: QualificationInfo;
}) {
  const cls =
    info.tone === "qualified"
      ? "border-gold/40 bg-gold/15 text-gold"
      : info.tone === "position"
        ? "border-primary/40 bg-primary/15 text-primary"
        : info.tone === "eliminated"
          ? "border-loss/40 bg-loss/15 text-loss"
          : "border-border bg-muted/30 text-muted";
  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide",
        cls,
      )}
    >
      {info.label}
    </span>
  );
}
