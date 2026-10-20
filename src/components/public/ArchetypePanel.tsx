/**
 * ArchetypePanel + ArchetypeBadge — presentational components for the Player
 * Archetype and Team Play Style system.
 *
 * Badge: compact label with a restrained accent icon. On listings it's the
 * primary badge only; description is accessible by title (hover/focus).
 * Panel: full explanation — name, description, defining stats with
 * league-relative comparisons, "Why this fits", games sampled + coverage.
 *
 * Uses semantic design tokens only. No demographic data. 12–16px gutters.
 */
import {
  Sparkles,
  TrendingUp,
  TrendingDown,
  Hammer,
  Shield,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { ArchetypeAssignment, Metric } from "@/lib/league/archetypes";
import { fmtNum, fmtPct } from "@/lib/league/publicStats";
import {
  PLAYER_FALLBACK,
  PLAYER_FALLBACK_DESC,
  TEAM_FALLBACK,
  TEAM_FALLBACK_DESC,
  developingNote,
} from "@/lib/league/archetypeEngine";

const METRIC_LABELS: Record<string, { label: string; per: boolean }> = {
  G: { label: "Goals/Game", per: true },
  A: { label: "Assists/Game", per: true },
  S: { label: "Saves/Game", per: true },
  H: { label: "Shots/Game", per: true },
  E: { label: "Shooting %", per: false },
  D: { label: "Demos/Game", per: true },
  T: { label: "Demos Taken/Game", per: true },
  C: { label: "Goals Conceded/Game", per: true },
};

/* ── Badge ────────────────────────────────────────────────────────────── */

export interface ArchetypeBadgeProps {
  assignment: ArchetypeAssignment;
  kind: "player" | "team";
  className?: string;
  /** Show the description in a tooltip title (for listing cards). */
  compact?: boolean;
}

export function ArchetypeBadge({
  assignment,
  kind,
  className,
  compact,
}: ArchetypeBadgeProps) {
  if (assignment.status === "developing") {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1 rounded-md border border-border bg-muted/20 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted",
          className,
        )}
        title="Style developing — more match data needed"
      >
        <Sparkles className="h-3 w-3" /> Developing
      </span>
    );
  }

  const name =
    assignment.archetype?.name ??
    (kind === "player" ? PLAYER_FALLBACK : TEAM_FALLBACK);
  const desc =
    assignment.archetype?.description ??
    (kind === "player" ? PLAYER_FALLBACK_DESC : TEAM_FALLBACK_DESC);

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md border border-primary/30 bg-primary/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-primary",
        assignment.status === "provisional" &&
          "border-warning/30 bg-warning/10 text-warning",
        className,
      )}
      title={compact ? `${name}: ${desc}` : undefined}
      tabIndex={0}
    >
      {assignment.archetype ? (
        <Sparkles className="h-3 w-3" />
      ) : (
        <TrendingUp className="h-3 w-3" />
      )}
      {name}
      {assignment.status === "provisional" && (
        <span className="text-[8px] font-medium opacity-70">prov.</span>
      )}
    </span>
  );
}

/* ── Panel ────────────────────────────────────────────────────────────── */

export interface ArchetypePanelProps {
  assignment: ArchetypeAssignment;
  kind: "player" | "team";
  /** Games played by the subject (for the sample note). */
  gamesPlayed: number;
  /** Per-metric actual values for the "defining statistics" display. */
  values: Record<string, number>;
  minGames?: number;
}

export function ArchetypePanel({
  assignment,
  kind,
  gamesPlayed,
  values,
  minGames = 5,
}: ArchetypePanelProps) {
  const fallback = kind === "player" ? PLAYER_FALLBACK : TEAM_FALLBACK;
  const fallbackDesc =
    kind === "player" ? PLAYER_FALLBACK_DESC : TEAM_FALLBACK_DESC;
  const name = assignment.archetype?.name ?? fallback;
  const desc = assignment.archetype?.description ?? fallbackDesc;

  // Three defining stats = the three highest-weight components.
  const comps = [...assignment.components]
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 3);

  return (
    <section className="rounded-lg border border-border bg-card-grad card-edge p-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
          <h3 className="text-display text-sm font-bold text-foreground">
            {kind === "player" ? "Player Archetype" : "Team Play Style"}
          </h3>
        </div>
        <ArchetypeBadge assignment={assignment} kind={kind} />
      </div>

      {assignment.status === "developing" ? (
        <p className="text-xs text-muted">
          {developingNote(gamesPlayed, minGames)}
        </p>
      ) : (
        <>
          <p className="text-sm font-bold text-foreground">{name}</p>
          <p className="mt-1 text-xs text-secondary">{desc}</p>

          {comps.length > 0 && (
            <div className="mt-3 grid grid-cols-3 gap-2">
              {comps.map((c) => {
                const info = METRIC_LABELS[c.metric];
                const raw = values[c.metric];
                const v =
                  raw != null
                    ? info && !info.per
                      ? fmtPct(raw)
                      : fmtNum(raw, 1)
                    : "—";
                return (
                  <div
                    key={c.metric}
                    className="rounded-md border border-border/60 bg-card-2 px-2 py-1.5 text-center"
                  >
                    <p className="text-display text-sm font-bold tnum text-foreground">
                      {v}
                    </p>
                    <p className="text-[9px] uppercase tracking-wide text-muted">
                      {info?.label ?? c.metric}
                    </p>
                    <p className="mt-0.5 inline-flex items-center gap-0.5 text-[9px] text-secondary">
                      {c.direction === "low" ? (
                        <TrendingDown className="h-2.5 w-2.5" />
                      ) : (
                        <TrendingUp className="h-2.5 w-2.5" />
                      )}
                      {Math.round(c.percentile)}pct · w{c.weight}
                    </p>
                  </div>
                );
              })}
            </div>
          )}

          {/* Why this fits — generated from the actual weighted metrics. */}
          {assignment.archetype && (
            <p className="mt-3 border-t border-border/50 pt-2 text-[11px] text-muted">
              <span className="font-semibold text-secondary">
                Why this fits:{" "}
              </span>
              {whyThisFits(assignment, values)}
            </p>
          )}

          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-muted">
            <span>Games sampled: {gamesPlayed}</span>
            {assignment.match > 0 && (
              <span className="text-secondary">
                Profile match: {assignment.match}
              </span>
            )}
            {assignment.secondary && (
              <span className="text-secondary">
                Secondary: {assignment.secondary.name}
                {assignment.secondaryMatch != null
                  ? ` (${assignment.secondaryMatch})`
                  : ""}
              </span>
            )}
          </div>
        </>
      )}
    </section>
  );
}

function whyThisFits(
  assignment: ArchetypeAssignment,
  values: Record<string, number>,
): string {
  if (!assignment.archetype) return "";
  const parts = assignment.components
    .sort((a, b) => b.weight - a.weight)
    .map((c) => {
      const label = METRIC_LABELS[c.metric]?.label ?? c.metric;
      const dir = c.direction === "low" ? "low" : "high";
      return `${dir} ${label} (${Math.round(c.percentile)}th pct, weight ${c.weight})`;
    });
  return `Weighted across ${parts.length} tendencies: ${parts.join("; ")}.`;
}
