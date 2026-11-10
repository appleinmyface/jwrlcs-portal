/**
 * DashboardPowerRankings — compact Home section showing the top three teams
 * from the newest published power-ranking edition.
 *
 * Failure to load power rankings must NOT blank the rest of Home — the section
 * simply hides. The browser never calculates Power Scores; it reads the stored
 * automated snapshot.
 */
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, Trophy } from "lucide-react";
import { usePowerRankings } from "@/lib/usePowerRankings";
import { usePublicSnapshot } from "@/lib/usePublicSnapshot";
import {
  resolveRankingEdition,
  pickLatestEdition,
  fmtPowerScore,
  type RankMovement,
} from "@/lib/league/powerRankingSelectors";
import TeamLogo from "@/components/common/TeamLogo";
import { cn } from "@/lib/utils";

function MovementTag({ movement }: { movement: RankMovement }) {
  if (movement === "up")
    return <span className="text-[10px] font-semibold text-success">▲</span>;
  if (movement === "down")
    return (
      <span className="text-[10px] font-semibold text-destructive">▼</span>
    );
  if (movement === "new")
    return <span className="text-[10px] font-semibold text-primary">NEW</span>;
  return <span className="text-[10px] text-muted">—</span>;
}

export function DashboardPowerRankings() {
  const { snapshot, indexes } = usePublicSnapshot();
  const { editions, isEmpty } = usePowerRankings(
    // Hook requires a season id; pass undefined to load all published editions,
    // then resolve the latest below.
    undefined,
  );

  const topThree = useMemo(() => {
    if (!indexes || isEmpty || editions.length === 0) return null;
    const edition = pickLatestEdition(editions);
    if (!edition) return null;
    const resolved = resolveRankingEdition(
      edition,
      indexes,
      snapshot ?? undefined,
    );
    return resolved.ranked.slice(0, 3);
  }, [editions, isEmpty, indexes, snapshot]);

  if (!topThree || topThree.length === 0) return null;

  return (
    <section className="rounded-lg border border-border bg-card-grad card-edge">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <h2 className="flex items-center gap-2 text-display text-sm font-bold text-foreground">
          <Trophy className="h-4 w-4 text-primary" aria-hidden="true" />
          Power Rankings
        </h2>
        <Link
          to="/power-rankings"
          className="inline-flex items-center gap-1 text-xs font-medium text-muted hover:text-primary"
        >
          Full <ChevronRight className="h-3.5 w-3.5" />
        </Link>
      </div>
      <ol className="divide-y divide-border/50">
        {topThree.map((e) => (
          <li key={e.entry.id} className="flex items-center gap-3 px-4 py-2.5">
            <span
              className={cn(
                "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-xs font-bold tnum",
                e.rank === 1 ? "bg-gold/20 text-gold" : "bg-card-2 text-muted",
              )}
            >
              {e.rank}
            </span>
            <TeamLogo
              name={e.teamName}
              abbreviation={e.abbrev}
              logoUrl={e.logoUrl}
              color={e.color}
              size="sm"
              className="h-6 w-6"
            />
            <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
              {e.teamName}
            </span>
            <MovementTag movement={e.movement} />
            <span className="text-sm font-bold tnum text-primary">
              {fmtPowerScore(e.powerScore)}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
