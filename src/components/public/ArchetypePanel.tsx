/**
 * ArchetypePanel + ArchetypeBadge — presentational components for the Player
 * Archetype and Team Play Style system.
 *
 * Badge: compact label with a restrained accent icon. On listings it's the
 * primary badge only; description is accessible by title (hover/focus).
 * Panel: full explanation — name, description, defining stats with
 * league-relative comparisons, "Why this fits", games sampled + coverage.
 *
 * One Man Army renders the qualifying starter's name + profile link and the
 * actual contribution shares (goals-plus-assists share, score share, lead
 * margin), games & series sampled. Three-Headed Attack renders the
 * distribution across the participating starters. Both describe statistical
 * concentration/distribution — never that teammates are incapable.
 *
 * Uses semantic design tokens only. No demographic data. 12–16px gutters.
 */
import { Link } from "react-router-dom";
import {
  Sparkles,
  TrendingUp,
  TrendingDown,
  Hammer,
  Shield,
  Crown,
  Users,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type {
  ArchetypeAssignment,
  ContributionTrait,
  Metric,
  OneManArmyContext,
  ThreeHeadedAttackContext,
} from "@/lib/league/archetypes";
import { fmtNum, fmtPct } from "@/lib/league/publicStats";
import {
  PLAYER_FALLBACK,
  PLAYER_FALLBACK_DESC,
  TEAM_FALLBACK,
  TEAM_FALLBACK_DESC,
  developingNote,
} from "@/lib/league/archetypeEngine";
import type { SnapshotIndexes } from "@/lib/supabase/publicSnapshotTypes";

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

/* ── Contribution trait badge ──────────────────────────────────────────── */

/**
 * A separate, clearly labeled badge for the contribution trait (One Man Army
 * / Three-Headed Attack). Distinct from the primary playing-style badge and
 * from Offensive/Defensive Ratings. Rendered only when a trait qualifies.
 */
export function ContributionTraitBadge({
  trait,
  className,
  compact,
}: {
  trait: ContributionTrait;
  className?: string;
  /** Show the description in a tooltip title (for listing cards). */
  compact?: boolean;
}) {
  const name = trait.trait.name;
  const desc = trait.trait.description;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md border border-purple/30 bg-purple/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-purple",
        className,
      )}
      title={compact ? `${name}: ${desc}` : undefined}
      tabIndex={0}
    >
      <Users className="h-3 w-3" aria-hidden="true" />
      {name}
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
  /** Snapshot indexes — required to render the One Man Army player link. */
  indexes?: SnapshotIndexes;
}

export function ArchetypePanel({
  assignment,
  kind,
  gamesPlayed,
  values,
  minGames = 5,
  indexes,
}: ArchetypePanelProps) {
  const fallback = kind === "player" ? PLAYER_FALLBACK : TEAM_FALLBACK;
  const fallbackDesc =
    kind === "player" ? PLAYER_FALLBACK_DESC : TEAM_FALLBACK_DESC;
  const name = assignment.archetype?.name ?? fallback;
  const desc = assignment.archetype?.description ?? fallbackDesc;
  const trait = assignment.contributionTrait;

  // Three defining stats = the three highest-weight components of the primary
  // playing style. Contribution traits (One Man Army / Three-Headed Attack) are
  // rendered separately below — they never replace the primary-style tiles.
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

          {/* Defining metric tiles for the primary playing style. */}
          {comps.length > 0 ? (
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
          ) : null}

          {/* Why this fits — generated from the actual weighted metrics of the
              primary playing style. */}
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
                Archetype fit: {assignment.match}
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

          {/* Contribution trait — an independent classification of production
              distribution (One Man Army / Three-Headed Attack). Rendered
              separately from the primary playing style. */}
          {trait ? (
            <div className="mt-3 border-t border-border/50 pt-3">
              <div className="mb-1.5 flex items-center gap-2">
                <ContributionTraitBadge trait={trait} />
                <span className="text-[10px] text-muted">
                  Contribution trait
                </span>
              </div>
              <p className="text-xs text-secondary">
                {trait.trait.description}
              </p>
              {trait.oneManArmy ? (
                <OneManArmyBlock ctx={trait.oneManArmy} indexes={indexes} />
              ) : null}
              {trait.threeHeadedAttack ? (
                <ThreeHeadedAttackBlock ctx={trait.threeHeadedAttack} />
              ) : null}
            </div>
          ) : null}

          {/* Lineup-context disclosure when concentration data was unavailable. */}
          {!trait &&
            assignment.fallbackReason?.includes("Lineup-concentration") && (
              <p className="mt-1 text-[10px] text-muted">
                Lineup-concentration traits (One Man Army, Three-Headed Attack)
                are unavailable without per-game lineup context.
              </p>
            )}
        </>
      )}
    </section>
  );
}

/* ── One Man Army block ────────────────────────────────────────────────── */

function OneManArmyBlock({
  ctx,
  indexes,
}: {
  ctx: OneManArmyContext;
  indexes?: SnapshotIndexes;
}) {
  const playerHref =
    indexes && ctx.playerSlug
      ? `/players/${ctx.playerSlug}`
      : indexes
        ? `/players/${ctx.playerId}`
        : null;
  return (
    <div className="mt-3 rounded-md border border-primary/20 bg-primary/5 p-3">
      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-primary">
        <Crown className="h-3.5 w-3.5" aria-hidden="true" />
        Concentrated production
      </div>
      <p className="mt-1 text-xs text-secondary">
        {playerHref ? (
          <Link
            to={playerHref}
            className="font-semibold text-foreground underline-offset-2 hover:underline"
          >
            {ctx.playerName}
          </Link>
        ) : (
          <span className="font-semibold text-foreground">
            {ctx.playerName}
          </span>
        )}{" "}
        accounts for{" "}
        <span className="font-semibold text-foreground">
          {fmtPct(ctx.goalAssistShare * 100)}
        </span>{" "}
        of team goals and assists and{" "}
        <span className="font-semibold text-foreground">
          {fmtPct(ctx.scoreShare * 100)}
        </span>{" "}
        of team scoreboard points.
      </p>
      <div className="mt-2 grid grid-cols-3 gap-2 text-center">
        <ShareTile
          label="G+A share"
          value={fmtPct(ctx.goalAssistShare * 100)}
        />
        <ShareTile label="Score share" value={fmtPct(ctx.scoreShare * 100)} />
        <ShareTile
          label="Lead margin"
          value={`${fmtNum(ctx.leadMargin * 100, 0)}pct`}
        />
      </div>
      <p className="mt-2 text-[10px] text-muted">
        Sampled across {ctx.gamesPlayed} games in {ctx.seriesCount} series.
        {ctx.nextPlayerName &&
          ctx.nextGoalAssistShare != null &&
          ` Next contributor: ${ctx.nextPlayerName} (${fmtPct(
            ctx.nextGoalAssistShare * 100,
          )} of goals and assists).`}
        {
          " Describes statistical concentration of production — not that teammates are incapable or that the team cannot win without this player."
        }
      </p>
    </div>
  );
}

/* ── Three-Headed Attack block ─────────────────────────────────────────── */

function ThreeHeadedAttackBlock({ ctx }: { ctx: ThreeHeadedAttackContext }) {
  return (
    <div className="mt-3 rounded-md border border-primary/20 bg-primary/5 p-3">
      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-primary">
        <Shield className="h-3.5 w-3.5" aria-hidden="true" />
        Distributed production
      </div>
      <p className="mt-1 text-xs text-secondary">
        Goals and assists are spread across {ctx.starterCount} participating
        starters. The top contributor accounts for{" "}
        <span className="font-semibold text-foreground">
          {fmtPct(ctx.topShare * 100)}
        </span>{" "}
        of team goals and assists.
      </p>
      <div className="mt-2 space-y-1">
        {ctx.starterShares.map((s, i) => (
          <div
            key={s.playerId}
            className="flex items-center justify-between text-[11px]"
          >
            <span className="truncate text-secondary">
              {i + 1}. {s.playerName}
            </span>
            <span className="tnum font-semibold text-foreground">
              {fmtPct(s.share * 100)}
            </span>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[10px] text-muted">
        Sampled across {ctx.gamesPlayed} games. Describes statistical
        distribution of production — not intentional tactics.
      </p>
    </div>
  );
}

function ShareTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded border border-border/60 bg-card-2 px-1.5 py-1">
      <p className="text-display text-xs font-bold tnum text-foreground">
        {value}
      </p>
      <p className="text-[9px] uppercase tracking-wide text-muted">{label}</p>
    </div>
  );
}

function whyThisFits(
  assignment: ArchetypeAssignment,
  _values: Record<string, number>,
): string {
  if (!assignment.archetype) return "";
  // The primary playing style's explanation is derived from its metric
  // components only. The contribution trait (One Man Army / Three-Headed
  // Attack) renders its own dedicated block separately, below.
  const parts = assignment.components
    .sort((a, b) => b.weight - a.weight)
    .map((c) => {
      const label = METRIC_LABELS[c.metric]?.label ?? c.metric;
      const dir = c.direction === "low" ? "low" : "high";
      return `${dir} ${label} (${Math.round(c.percentile)}th pct, weight ${c.weight})`;
    });
  if (parts.length === 0) return assignment.archetype.description;
  return `Weighted across ${parts.length} tendencies: ${parts.join("; ")}.`;
}
