/**
 * StandingsRulesDisclosure — "How standings and tiebreakers work".
 *
 * Documents the ACTIVE ranking criteria currently used by the
 * `get_group_standings` RPC. Head-to-head is NOT currently a criterion;
 * that remains a proposed future change.
 *
 * The disclosure is a collapsible block with keyboard + touch access.
 * It renders outside the Tabs so it is available from both the Standings
 * and Playoff Scenarios tabs.
 */
import { useState } from "react";
import { ChevronDown, Info } from "lucide-react";
import { cn } from "@/lib/utils";

export interface StandingsRulesDisclosureProps {
  className?: string;
}

/** Ordered tiebreaker list (matches the live RPC ranking_order). */
const TIEBREAKERS: Array<{ label: string; note?: string }> = [
  { label: "Higher series win percentage" },
  { label: "More series wins" },
  { label: "Higher game differential" },
  { label: "Higher game win percentage" },
  { label: "Higher goal differential" },
  { label: "More goals scored" },
  {
    label: "Lower assigned group seed",
    note: "Distinct from the team's current standings position.",
  },
  {
    label: "Stable team identifier",
    note: "Final system fallback only when every preceding criterion is still tied.",
  },
];

export default function StandingsRulesDisclosure({
  className,
}: StandingsRulesDisclosureProps) {
  const [open, setOpen] = useState(false);

  return (
    <div className={cn("surface-card px-4 py-3", className)}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="standings-rules-detail"
        className="flex w-full items-center gap-2 text-left"
      >
        <Info className="h-4 w-4 shrink-0 text-secondary" aria-hidden="true" />
        <span className="flex-1 text-sm font-semibold text-foreground">
          How standings and tiebreakers work
        </span>
        <ChevronDown
          className={cn(
            "h-4 w-4 shrink-0 text-muted transition-transform",
            open && "rotate-180",
          )}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          id="standings-rules-detail"
          className="mt-3 space-y-3 text-xs leading-relaxed text-muted"
        >
          {/* Tiebreaker order */}
          <div>
            <p className="mb-1.5 font-semibold text-foreground/90">
              Tiebreaker order
            </p>
            <p className="mb-2">
              Each criterion is considered only when the preceding criteria
              remain tied:
            </p>
            <ol className="ml-4 list-decimal space-y-0.5">
              {TIEBREAKERS.map((t, i) => (
                <li key={i}>
                  <span className="text-foreground/80">{t.label}</span>
                  {t.note && <span className="text-muted"> — {t.note}</span>}
                </li>
              ))}
            </ol>
          </div>

          {/* Statistic definitions */}
          <div>
            <p className="mb-1.5 font-semibold text-foreground/90">
              How the statistics are defined
            </p>
            <ul className="ml-4 list-disc space-y-0.5">
              <li>
                <span className="text-foreground/80">
                  Series win percentage
                </span>{" "}
                — series won divided by series played.
              </li>
              <li>
                <span className="text-foreground/80">Game differential</span> —
                individual games won minus individual games lost.
              </li>
              <li>
                <span className="text-foreground/80">Game win percentage</span>{" "}
                — games won divided by games played.
              </li>
              <li>
                <span className="text-foreground/80">Goal differential</span> —
                goals scored minus goals conceded.
              </li>
            </ul>
          </div>

          {/* Example */}
          <div>
            <p className="mb-1.5 font-semibold text-foreground/90">Example</p>
            <p className="mb-1">Two teams finish with a 2–3 series record:</p>
            <ul className="ml-4 list-disc space-y-0.5">
              <li>Team A: 16–14 games, differential +2.</li>
              <li>Team B: 15–14 games, differential +1.</li>
            </ul>
            <p className="mt-1">
              Team A ranks higher because game differential resolves the tie. A
              4–2 series win contributes one series win and a +2 game
              differential; goal differential comes from the actual goals scored
              across those games.
            </p>
          </div>

          {/* Multi-team ties */}
          <p>
            For multi-team ties the same ordered criteria apply — the current
            system does not use a head-to-head mini-table.{" "}
            <span className="font-medium text-foreground/70">
              Head-to-head results are not currently a ranking criterion.
            </span>
          </p>

          {/* Qualification vs position */}
          <div>
            <p className="mb-1.5 font-semibold text-foreground/90">
              Qualification vs current position
            </p>
            <ul className="ml-4 list-disc space-y-0.5">
              <li>
                The top four teams in each group qualify after the regular
                season.
              </li>
              <li>During the season, current position can change.</li>
              <li>
                <span className="text-foreground/80">Clinched playoffs</span>{" "}
                means qualification is guaranteed.
              </li>
              <li>
                <span className="text-foreground/80">Eliminated</span> means
                qualification is impossible.
              </li>
              <li>Clinching does not necessarily lock the final seed.</li>
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
