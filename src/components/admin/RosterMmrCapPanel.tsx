import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import {
  calculateStarterMmr,
  capStatus,
  formatMmr,
  type CapBreakdown,
} from "@/lib/league/mmrCap";
import type { RosterMembership, SeasonTeam } from "@/lib/supabase/rosters";

const toneClasses: Record<string, string> = {
  neutral: "border-border text-muted",
  safe: "border-success/40 text-success",
  warning: "border-warning/40 text-warning",
  danger: "border-destructive/50 text-destructive",
};

export function RosterMmrCapPanel({
  seasonTeam,
  memberships,
  cap,
  maxStarters,
}: {
  seasonTeam: SeasonTeam;
  memberships: RosterMembership[];
  cap: number | null;
  maxStarters: number;
}) {
  const breakdown: CapBreakdown = calculateStarterMmr(
    memberships,
    seasonTeam.id,
    cap,
    maxStarters,
  );
  const status = capStatus(breakdown);

  return (
    <Card
      className={cn("border bg-card-grad card-edge", toneClasses[status.tone])}
    >
      <CardContent className="space-y-2 p-3">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold uppercase tracking-wide text-muted">
            Starter MMR Cap
          </h4>
          <span
            className={cn(
              "rounded border px-2 py-0.5 text-[10px] font-bold uppercase",
              toneClasses[status.tone],
            )}
          >
            {status.label}
          </span>
        </div>

        {status.status === "no-cap" ? (
          <p className="text-sm text-muted">
            No cap configured for this season.
          </p>
        ) : status.status === "incomplete" ? (
          <p className="text-sm text-muted">
            {breakdown.missingMmrCount} starter
            {breakdown.missingMmrCount === 1 ? "" : "s"} missing MMR data.
          </p>
        ) : (
          <>
            <div className="flex items-baseline justify-between">
              <span className="text-sm text-muted">Starter MMR</span>
              <span className="text-sm font-semibold text-foreground">
                {formatMmr(breakdown.starterTotal)} / {formatMmr(breakdown.cap)}
              </span>
            </div>
            <div className="flex items-baseline justify-between">
              <span className="text-sm text-muted">Remaining</span>
              <span className="text-sm font-semibold text-foreground">
                {formatMmr(breakdown.remaining)}
              </span>
            </div>
            <div className="flex items-baseline justify-between">
              <span className="text-sm text-muted">Starters</span>
              <span className="text-sm font-semibold text-foreground">
                {breakdown.starterCount} / {breakdown.maxStarters}
              </span>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
