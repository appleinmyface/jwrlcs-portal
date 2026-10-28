/**
 * StatComparison — grouped stat panels: Attack / Defense & physical activity /
 * Overall production. Two-column grid on desktop (overall production spans full
 * width), stacked on mobile. Left value / centered label / right value; numbers
 * larger than text; subtle row separators; paired bars on a shared scale per
 * statistic (zero-centered for differential). Higher recorded activity is
 * distinguished from better performance; equal values look equal; unknown data
 * is never highlighted.
 */
import { teamAbbrevForSeasonTeam } from "@/lib/league/publicStats";
import type {
  TeamComparisonData,
  TeamComparisonStat,
  StatGroup,
} from "@/lib/league/matchComparison";
import type { SnapshotIndexes } from "@/lib/supabase/publicSnapshotTypes";
import { cn } from "@/lib/utils";
import {
  fmtValue,
  favorableSide,
  barProportion,
  differentialBar,
} from "./shared";

const GROUP_META: Record<StatGroup, { title: string; subtitle: string }> = {
  attack: { title: "Attack", subtitle: "Scoring volume and efficiency" },
  defense: {
    title: "Defense & Physical Activity",
    subtitle: "Conceding and recorded activity",
  },
  overall: {
    title: "Overall Production",
    subtitle: "Differential, score, and power",
  },
};

export function StatComparison({
  comparison,
  indexes,
}: {
  comparison: TeamComparisonData;
  indexes: SnapshotIndexes;
}) {
  const groups: StatGroup[] = ["attack", "defense", "overall"];
  const panels = groups.map((g) => ({
    group: g,
    rows: comparison.rows.filter((r) => r.group === g),
  }));
  const homeAbbrev = teamAbbrevForSeasonTeam(
    comparison.homeSeasonTeamId,
    indexes,
  );
  const awayAbbrev = teamAbbrevForSeasonTeam(
    comparison.awaySeasonTeamId,
    indexes,
  );
  return (
    <section className="space-y-3">
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {panels.slice(0, 2).map((p) => (
          <StatPanel
            key={p.group}
            group={p.group}
            rows={p.rows}
            homeAbbrev={homeAbbrev}
            awayAbbrev={awayAbbrev}
          />
        ))}
      </div>
      <StatPanel
        group="overall"
        rows={panels[2].rows}
        homeAbbrev={homeAbbrev}
        awayAbbrev={awayAbbrev}
        fullWidth
      />
      <p className="text-[11px] text-muted">
        {comparison.scopeLabel}. Counting averages use two decimals; percentages
        one decimal. “—” = unavailable; 0 = known zero. Higher recorded activity
        (saves, demos) is not automatically better play.
      </p>
    </section>
  );
}

function StatPanel({
  group,
  rows,
  homeAbbrev,
  awayAbbrev,
  fullWidth,
}: {
  group: StatGroup;
  rows: TeamComparisonStat[];
  homeAbbrev: string;
  awayAbbrev: string;
  fullWidth?: boolean;
}) {
  const meta = GROUP_META[group];
  return (
    <div
      className={cn(
        "rounded-xl border border-border bg-card-grad card-edge p-4",
        fullWidth && "lg:col-span-2",
      )}
    >
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h3 className="text-card-title text-foreground">{meta.title}</h3>
        <span className="text-[11px] text-muted">{meta.subtitle}</span>
      </div>
      <div className="mb-1 grid grid-cols-[1fr_auto_1fr] gap-2 text-[11px] font-semibold uppercase tracking-wide text-muted">
        <span className="text-left">{homeAbbrev}</span>
        <span className="text-center">Stat</span>
        <span className="text-right">{awayAbbrev}</span>
      </div>
      <div className="divide-y divide-border/40">
        {rows.map((stat) => (
          <StatRow key={stat.key} stat={stat} />
        ))}
      </div>
    </div>
  );
}

function StatRow({ stat }: { stat: TeamComparisonStat }) {
  const fav = favorableSide(stat);
  const bar = barProportion(stat);
  const diff = differentialBar(stat);
  return (
    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 py-2">
      <div
        className={cn(
          "text-right tnum text-base font-semibold sm:text-lg",
          fav === "left"
            ? "text-cyan-bright"
            : stat.higherIsBetter === null
              ? "text-secondary"
              : "text-foreground",
        )}
      >
        {fmtValue(stat, stat.left)}
      </div>
      <div className="w-[120px] text-center sm:w-[160px]">
        <span className="block text-xs font-medium text-foreground">
          {stat.label}
        </span>
        {stat.note && (
          <span className="mt-0.5 block text-[10px] leading-tight text-muted">
            {stat.note}
          </span>
        )}
        {bar && (
          <span className="mt-1.5 flex h-1.5 overflow-hidden rounded-full bg-muted/30">
            <span
              className="bg-primary/70"
              style={{ width: `${bar.left * 100}%` }}
            />
            <span
              className="bg-purple/60"
              style={{ width: `${bar.right * 100}%` }}
            />
          </span>
        )}
        {diff && <DifferentialBar stat={stat} diff={diff} />}
      </div>
      <div
        className={cn(
          "text-left tnum text-base font-semibold sm:text-lg",
          fav === "right"
            ? "text-cyan-bright"
            : stat.higherIsBetter === null
              ? "text-secondary"
              : "text-foreground",
        )}
      >
        {fmtValue(stat, stat.right)}
      </div>
    </div>
  );
}

function DifferentialBar({
  stat,
  diff,
}: {
  stat: TeamComparisonStat;
  diff: { left: number; right: number; center: number };
}) {
  const left = stat.left as number;
  const right = stat.right as number;
  return (
    <span className="mt-1.5 relative block h-1.5 overflow-hidden rounded-full bg-muted/30">
      <span
        aria-hidden="true"
        className="absolute top-0 bottom-0 w-px bg-border-strong"
        style={{ left: `${diff.center * 100}%` }}
      />
      {left < 0 ? (
        <span
          className="absolute top-0 bottom-0 bg-destructive/60"
          style={{
            right: `${(1 - diff.center) * 100}%`,
            width: `${diff.left * 100}%`,
          }}
        />
      ) : (
        <span
          className="absolute top-0 bottom-0 bg-primary/70"
          style={{ left: 0, width: `${diff.left * 100}%` }}
        />
      )}
      {right < 0 ? (
        <span
          className="absolute top-0 bottom-0 bg-destructive/60"
          style={{ left: 0, width: `${diff.right * 100}%` }}
        />
      ) : (
        <span
          className="absolute top-0 bottom-0 bg-purple/60"
          style={{
            left: `${diff.center * 100}%`,
            width: `${diff.right * 100}%`,
          }}
        />
      )}
    </span>
  );
}
