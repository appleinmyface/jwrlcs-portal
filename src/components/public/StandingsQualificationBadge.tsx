/**
 * StandingsQualificationBadge — accessible qualification / playoff-outlook chip.
 *
 * Supports two modes:
 *  1. Calculated outlook (preferred): pass `outlook` from the playoff-outlook
 *     engine. Renders the engine's classification with text + color.
 *  2. Legacy fallback: pass `info` (QualificationInfo). Existing callers that
 *     have not yet been wired to the engine continue to compile and render
 *     their previous behavior.
 *
 * Never relies on color alone: every tone has a distinct text label.
 */
import type { QualificationInfo } from "@/lib/league/standingsDisplay";
import type { PlayoffOutlook } from "@/lib/league/playoffOutlook";
import { cn } from "@/lib/utils";

export interface StandingsQualificationBadgeProps {
  /** Legacy qualification info (used when `outlook` is not supplied). */
  info?: QualificationInfo;
  /** Calculated playoff outlook from the engine. Takes precedence over `info`. */
  outlook?: PlayoffOutlook;
  /** Optional explanation for the unavailable state (from the engine). */
  outlookReason?: string;
}

interface ResolvedBadge {
  label: string;
  tone: "qualified" | "position" | "eliminated" | "neutral";
  /** Accessible description / supporting text. */
  description?: string;
}

function resolveOutlook(
  outlook: PlayoffOutlook,
  reason?: string,
): ResolvedBadge {
  switch (outlook) {
    case "clinched":
      return {
        label: "100% · Clinched playoffs",
        tone: "qualified",
      };
    case "eliminated":
      return {
        label: "0% · Eliminated",
        tone: "eliminated",
      };
    case "contention":
      return {
        label: "In contention",
        tone: "position",
      };
    case "unavailable":
      return {
        label: "Outlook unavailable",
        tone: "neutral",
        description:
          reason && reason.trim().length > 0
            ? reason
            : "Playoff outlook unavailable — insufficient data to determine qualification.",
      };
  }
}

function resolveLegacy(info: QualificationInfo): ResolvedBadge {
  const tone: ResolvedBadge["tone"] =
    info.tone === "outside" ? "neutral" : info.tone;
  return { label: info.label, tone };
}

export default function StandingsQualificationBadge({
  info,
  outlook,
  outlookReason,
}: StandingsQualificationBadgeProps) {
  const badge: ResolvedBadge | null = outlook
    ? resolveOutlook(outlook, outlookReason)
    : info
      ? resolveLegacy(info)
      : null;

  if (!badge) return null;

  const cls =
    badge.tone === "qualified"
      ? "border-gold/40 bg-gold/15 text-gold"
      : badge.tone === "position"
        ? "border-primary/40 bg-primary/15 text-primary"
        : badge.tone === "eliminated"
          ? "border-loss/40 bg-loss/15 text-loss"
          : "border-border bg-muted/30 text-muted";

  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide",
        cls,
      )}
      {...(badge.description
        ? { title: badge.description, "aria-label": badge.description }
        : {})}
    >
      {badge.label}
    </span>
  );
}
