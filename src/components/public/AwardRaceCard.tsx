/**
 * AwardRaceCard — one award race card for the Statistics page Awards Race tab.
 *
 * Two presentation modes:
 *  - Featured (Regular Season MVP): a full-width hero with the #1 candidate
 *    shown prominently and #2/#3 in a compact adjacent list.
 *  - Compact (the four other live races): a balanced card with a status badge,
 *    short description, and up to three ranked candidate rows.
 *
 * Each candidate row shows rank, player identity (name + team logo/name), a
 * profile link, the "Race score" (labelled, never probability), one relevant
 * stat, and games/series sampled. An accessible "Scoring & eligibility"
 * disclosure renders weights, denominators, and minimum appearances from the
 * award configuration — no hardcoded second copy of thresholds.
 *
 * "Race developing" / "Eligibility data required" use a compact, intentional
 * empty state; detailed requirements live in the eligibility disclosure.
 *
 * Pure presentation only — all scoring lives in ./awardRace.ts. Uses the
 * esports design system with restrained gold accents on the featured card;
 * no custom color classes.
 */
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, Info, Trophy, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  teamNameForSeasonTeam,
  teamSlugForSeasonTeam,
  teamLogoForSeasonTeam,
} from "@/lib/league/publicStats";
import { playerSlug } from "@/lib/league/matchAndDisplay";
import type { SnapshotIndexes } from "@/lib/supabase/publicSnapshotTypes";
import {
  type AwardRaceResult,
  type ActiveRaceResult,
  type AwardCandidate,
  type PlayerAwardMetrics,
  type AwardMetricKey,
  formatMetricValue,
  formatRaceScore,
  displayMetricsForAward,
  getMetricValue,
} from "@/lib/league/awardRace";
import type { ActiveAwardDef, AwardMetric } from "@/lib/league/awardRaceConfig";
import { scoreLabelForAward } from "@/lib/league/awardRaceLabels";
import { TeamLogoMark } from "@/components/public/TeamLogoMark";

export interface AwardRaceCardProps {
  result: AwardRaceResult;
  metricsByPlayer: Map<string, PlayerAwardMetrics>;
  indexes: SnapshotIndexes;
  /** True for the featured (large) MVP card. */
  featured?: boolean;
}

export function AwardRaceCard({
  result,
  metricsByPlayer,
  indexes,
  featured = false,
}: AwardRaceCardProps) {
  if (result.kind === "informational") {
    return <InformationalCard result={result} />;
  }
  return (
    <ActiveCard
      result={result}
      metricsByPlayer={metricsByPlayer}
      indexes={indexes}
      featured={featured}
    />
  );
}

/* ── active card ── */

function ActiveCard({
  result,
  metricsByPlayer,
  indexes,
  featured,
}: {
  result: ActiveRaceResult;
  metricsByPlayer: Map<string, PlayerAwardMetrics>;
  indexes: SnapshotIndexes;
  featured: boolean;
}) {
  const { award } = result;
  const displayMetrics = useMemo(() => displayMetricsForAward(award), [award]);
  const isActive = result.status === "active";

  return (
    <section
      aria-labelledby={`award-${award.id}-title`}
      className={cn(
        "surface-card flex flex-col overflow-hidden p-4 sm:p-5",
        featured && "gradient-border light-gold p-5 sm:p-6",
      )}
    >
      <header className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="mb-1.5 flex items-center gap-2">
            <span
              className={cn(
                "inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide",
                featured ? "bg-gold/15 text-gold" : "bg-card-2 text-muted",
              )}
              style={
                featured
                  ? ({ color: "hsl(var(--gold))" } as React.CSSProperties)
                  : undefined
              }
            >
              {award.accent}
            </span>
            {featured && (
              <span
                className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide"
                style={{ color: "hsl(var(--gold))" } as React.CSSProperties}
              >
                <Trophy className="h-3 w-3" aria-hidden="true" /> Featured race
              </span>
            )}
          </div>
          <h3
            id={`award-${award.id}-title`}
            className="text-display text-base font-bold leading-tight text-foreground sm:text-lg"
          >
            {award.name}
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            {award.description}
          </p>
        </div>
        <RaceStatusBadge status={result.status} />
      </header>

      {isActive ? (
        featured ? (
          <FeaturedCandidates
            result={result}
            metricsByPlayer={metricsByPlayer}
            indexes={indexes}
            displayMetrics={displayMetrics}
          />
        ) : (
          <CompactCandidates
            result={result}
            metricsByPlayer={metricsByPlayer}
            indexes={indexes}
            displayMetrics={displayMetrics}
          />
        )
      ) : (
        <DevelopingNotice result={result} />
      )}

      <div className="mt-auto pt-3">
        <ScoringExpansion
          award={award}
          raceMetrics={result.raceMetrics}
          includesDemos={result.includesDemos}
        />
      </div>
    </section>
  );
}

/* ── featured MVP layout: #1 hero + #2/#3 compact list ── */

function FeaturedCandidates({
  result,
  metricsByPlayer,
  indexes,
  displayMetrics,
}: {
  result: ActiveRaceResult;
  metricsByPlayer: Map<string, PlayerAwardMetrics>;
  indexes: SnapshotIndexes;
  displayMetrics: { key: AwardMetricKey; label: string; weight: number }[];
}) {
  const [first, ...rest] = result.candidates;
  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-stretch">
      {first && (
        <FeaturedHero
          candidate={first}
          metrics={metricsByPlayer.get(first.playerId)}
          indexes={indexes}
          displayMetrics={displayMetrics}
          scoreLabel={scoreLabelForAward(result.award.id)}
        />
      )}
      {rest.length > 0 && (
        <ol className="flex flex-col gap-2 lg:flex-1 lg:justify-center">
          {rest.map((c) => (
            <CompactRow
              key={c.playerId}
              candidate={c}
              metrics={metricsByPlayer.get(c.playerId)}
              indexes={indexes}
              displayMetrics={displayMetrics}
              scoreLabel={scoreLabelForAward(result.award.id)}
            />
          ))}
        </ol>
      )}
      <CutoffNote result={result} />
    </div>
  );
}

function FeaturedHero({
  candidate,
  metrics,
  indexes,
  displayMetrics,
  scoreLabel,
}: {
  candidate: AwardCandidate;
  metrics: PlayerAwardMetrics | undefined;
  indexes: SnapshotIndexes;
  displayMetrics: { key: AwardMetricKey; label: string; weight: number }[];
  scoreLabel: string;
}) {
  if (!metrics) return null;
  const slug = playerSlug(candidate.playerId, indexes);
  const teamId = resolveTeamId(candidate.playerId, indexes);
  const teamSlug = teamSlugForSeasonTeam(teamId, indexes) ?? undefined;
  const teamName = teamNameForSeasonTeam(teamId, indexes);
  const teamLogo = teamLogoForSeasonTeam(teamId, indexes);
  const name = resolveDisplayName(candidate.playerId, indexes);
  const topStat = displayMetrics[0];

  return (
    <div
      className="relative flex flex-1 flex-col gap-3 rounded-lg border border-gold/30 bg-card-2/50 p-4"
      style={{ borderColor: "hsl(var(--gold) / 0.3)" } as React.CSSProperties}
    >
      <div className="flex items-center gap-3">
        <span
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-base font-bold tnum"
          style={
            {
              backgroundColor: "hsl(var(--gold) / 0.18)",
              color: "hsl(var(--gold))",
            } as React.CSSProperties
          }
          aria-label={`Rank ${candidate.rank}`}
        >
          {candidate.rank}
        </span>
        <div className="min-w-0 flex-1">
          <Link
            to={`/players/${slug ?? candidate.playerId}`}
            className="block truncate text-display text-lg font-bold text-foreground hover:text-primary"
          >
            {name}
          </Link>
          <div className="flex items-center gap-1.5">
            {teamId && (
              <Link
                to={teamSlug ? `/teams/${teamSlug}` : "#"}
                aria-hidden="true"
                className="shrink-0"
              >
                <TeamLogoMark
                  seasonTeamId={teamId}
                  indexes={indexes}
                  className="h-4 w-4"
                />
              </Link>
            )}
            <Link
              to={teamSlug ? `/teams/${teamSlug}` : "#"}
              className="truncate text-xs text-muted hover:text-foreground"
            >
              {teamName}
            </Link>
          </div>
        </div>
        <div className="text-right">
          <p
            className="text-display text-2xl font-bold leading-none tnum"
            style={{ color: "hsl(var(--gold))" } as React.CSSProperties}
          >
            {formatRaceScore(candidate.raceScore)}
            <span className="text-xs font-normal text-muted"> /100</span>
          </p>
          <p className="mt-1 text-[10px] uppercase tracking-wide text-muted">
            {scoreLabel}
          </p>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {displayMetrics.slice(0, 3).map((d) => (
          <StatCell
            key={d.key}
            label={d.label}
            value={formatMetricValue(d.key, getMetricValue(metrics, d.key))}
            highlight={d.key === topStat?.key}
          />
        ))}
      </div>
      <p className="text-[11px] text-muted">
        {candidate.games} games · {candidate.series} series sampled
      </p>
    </div>
  );
}

/* ── compact candidate rows (used by the 4 other live races + MVP #2/#3) ── */

function CompactCandidates({
  result,
  metricsByPlayer,
  indexes,
  displayMetrics,
}: {
  result: ActiveRaceResult;
  metricsByPlayer: Map<string, PlayerAwardMetrics>;
  indexes: SnapshotIndexes;
  displayMetrics: { key: AwardMetricKey; label: string; weight: number }[];
}) {
  return (
    <div className="flex flex-col gap-2">
      <ol className="flex flex-col gap-2">
        {result.candidates.map((c) => (
          <CompactRow
            key={c.playerId}
            candidate={c}
            metrics={metricsByPlayer.get(c.playerId)}
            indexes={indexes}
            displayMetrics={displayMetrics}
            scoreLabel={scoreLabelForAward(result.award.id)}
          />
        ))}
      </ol>
      <CutoffNote result={result} />
    </div>
  );
}

function CompactRow({
  candidate,
  metrics,
  indexes,
  displayMetrics: _displayMetrics,
  scoreLabel,
}: {
  candidate: AwardCandidate;
  metrics: PlayerAwardMetrics | undefined;
  indexes: SnapshotIndexes;
  displayMetrics: { key: AwardMetricKey; label: string; weight: number }[];
  scoreLabel: string;
}) {
  if (!metrics) return null;
  const slug = playerSlug(candidate.playerId, indexes);
  const teamId = resolveTeamId(candidate.playerId, indexes);
  const teamSlug = teamSlugForSeasonTeam(teamId, indexes) ?? undefined;
  const teamName = teamNameForSeasonTeam(teamId, indexes);
  const name = resolveDisplayName(candidate.playerId, indexes);

  return (
    <li className="flex items-center gap-2.5 rounded-md border border-border/60 bg-card-2/40 p-2.5 transition-colors hover:border-primary/30">
      <span
        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded bg-card-2 text-xs font-bold tnum text-foreground"
        aria-label={`Rank ${candidate.rank}`}
      >
        {candidate.rank}
      </span>
      {teamId && (
        <Link
          to={teamSlug ? `/teams/${teamSlug}` : "#"}
          aria-hidden="true"
          className="shrink-0"
        >
          <TeamLogoMark
            seasonTeamId={teamId}
            indexes={indexes}
            className="h-5 w-5"
          />
        </Link>
      )}
      <div className="min-w-0 flex-1">
        <Link
          to={`/players/${slug ?? candidate.playerId}`}
          className="block truncate text-sm font-semibold text-foreground hover:text-primary"
        >
          {name}
        </Link>
        <p className="truncate text-[11px] text-muted">{teamName}</p>
      </div>
      <div className="shrink-0 text-right">
        <p className="text-display text-sm font-bold tnum text-primary">
          {formatRaceScore(candidate.raceScore)}
          <span className="text-[9px] font-normal text-muted"> /100</span>
        </p>
        <p className="text-[9px] uppercase tracking-wide text-muted">
          {scoreLabel}
        </p>
      </div>
    </li>
  );
}

function StatCell({
  label,
  value,
  highlight,
}: {
  label: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded border px-2 py-1.5 text-center",
        highlight ? "border-gold/30 bg-gold/10" : "border-border bg-card-2/60",
      )}
      style={
        highlight
          ? ({ borderColor: "hsl(var(--gold) / 0.3)" } as React.CSSProperties)
          : undefined
      }
    >
      <p className="truncate text-[9px] uppercase tracking-wide text-muted">
        {label}
      </p>
      <p className="text-sm font-semibold tnum text-foreground">{value}</p>
    </div>
  );
}

function CutoffNote({ result }: { result: ActiveRaceResult }) {
  if (result.tiedAtCutoff <= 0) return null;
  return (
    <p className="text-[11px] text-muted">
      {result.tiedAtCutoff} more candidate
      {result.tiedAtCutoff === 1 ? "" : "s"} tied at the cutoff ·{" "}
      {result.qualifiedCount} qualified
    </p>
  );
}

/* ── status badge ── */

function RaceStatusBadge({ status }: { status: ActiveRaceResult["status"] }) {
  if (status === "active") {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">
        <span
          className="h-1.5 w-1.5 rounded-full bg-primary"
          aria-hidden="true"
        />
        Live
      </span>
    );
  }
  if (status === "eligibility-required") {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-warning/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-warning">
        <Info className="h-3 w-3" aria-hidden="true" />
        Eligibility data required
      </span>
    );
  }
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-card-2 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted">
      <span className="h-1.5 w-1.5 rounded-full bg-muted" aria-hidden="true" />
      Race developing
    </span>
  );
}

/* ── developing / eligibility notices (compact, intentional) ── */

function DevelopingNotice({ result }: { result: ActiveRaceResult }) {
  const count = result.qualifiedCount;
  const isEligibility = result.status === "eligibility-required";
  return (
    <div className="flex flex-col gap-1.5 rounded-md border border-dashed border-border bg-card-2/30 px-3 py-3 text-center">
      <p className="text-sm font-semibold text-foreground">
        {isEligibility ? "Eligibility data required" : "Race developing"}
      </p>
      <p className="text-xs text-muted">
        {isEligibility
          ? "A genuine season roster / MMR snapshot is required to rank this award."
          : `${count} qualified candidate${count === 1 ? "" : "s"} so far — at least 3 needed for a competitive ranking.`}
      </p>
      {result.missingData && (
        <p className="text-[11px] text-foreground/80">{result.missingData}</p>
      )}
      <p className="text-[11px] text-muted">
        Full requirements are listed in the eligibility disclosure below.
      </p>
    </div>
  );
}

/* ── informational card (used by the "Additional Season Awards" accordion) ── */

function InformationalCard({
  result,
}: {
  result: Extract<AwardRaceResult, { kind: "informational" }>;
}) {
  const { award } = result;
  return (
    <section
      aria-labelledby={`award-${award.id}-title`}
      className="rounded-xl border border-border bg-card-2/40 p-4"
    >
      <div className="mb-2 flex items-center gap-2">
        <span className="inline-flex items-center rounded bg-card-2 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-muted">
          {award.accent}
        </span>
        <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-muted">
          <Info className="h-3 w-3" aria-hidden="true" /> Informational
        </span>
      </div>
      <h3
        id={`award-${award.id}-title`}
        className="text-display text-sm font-bold text-foreground"
      >
        {award.name}
      </h3>
      <p className="mt-2 text-xs text-muted">{award.reason}</p>
      {award.guard && (
        <p className="mt-2 text-[11px] text-foreground/70">{award.guard}</p>
      )}
      <p className="mt-3 text-[11px] text-muted">
        No automated ranking is presented for this award in this release.
      </p>
    </section>
  );
}

/* ── scoring & eligibility expansion (rendered from config) ── */

function ScoringExpansion({
  award,
  raceMetrics,
  includesDemos,
}: {
  award: ActiveAwardDef;
  raceMetrics: AwardMetric[];
  includesDemos: boolean;
}) {
  const [open, setOpen] = useState(false);
  // Render the weights actually used to score this race. For awards with an
  // optional demolition component (Best Playmaker, Defensive Player), the
  // engine returns either the demolition-inclusive `fullMetrics` or the
  // shared no-demolition `metrics` fallback; the disclosure must match the
  // calculation. Other awards have no `fullMetrics`, so `raceMetrics` equals
  // `award.metrics` and `includesDemos` is false.
  const effectiveMetrics = raceMetrics ?? award.metrics;
  const weights = effectiveMetrics.map((m) => ({
    label: m.label,
    weight: m.weight,
    direction: m.direction,
    min: m.minSamples,
  }));
  const totalWeight = weights.reduce((s, w) => s + w.weight, 0);
  const hasShootingMin = award.metrics.some((m) => m.minSamples);
  const hasOptionalDemos = award.fullMetrics != null;

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={`award-${award.id}-scoring`}
        className="touch-target inline-flex w-full items-center justify-between gap-1 rounded border border-border bg-card-2 px-2.5 py-1.5 text-[11px] font-medium text-muted hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="inline-flex items-center gap-1">
          <ShieldCheck className="h-3 w-3" aria-hidden="true" /> Scoring &amp;
          eligibility
        </span>
        <ChevronDown
          className={cn("h-3 w-3 transition-transform", open && "rotate-180")}
          aria-hidden="true"
        />
      </button>
      {open && (
        <div
          id={`award-${award.id}-scoring`}
          className="mt-2 rounded-lg border border-border bg-card-2/60 p-3 text-[11px] leading-relaxed text-muted"
        >
          <p className="mb-2 font-semibold text-foreground/90">
            Race score = Σ(percentile × weight / 100)
          </p>
          <p className="mb-2">
            Each metric is a tie-aware percentile within this award&rsquo;s
            qualified season population: for N &gt; 1, percentile = 100 × (count
            strictly below + (count equal − 1) / 2) / (N − 1). An
            identical-value population is neutral at 50. Lower-is-better metrics
            use 100 − percentile.
          </p>
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="text-foreground/80">
                <th scope="col" className="py-1 pr-2 font-semibold">
                  Metric
                </th>
                <th scope="col" className="py-1 pr-2 font-semibold">
                  Weight
                </th>
                <th scope="col" className="py-1 font-semibold">
                  Direction
                </th>
              </tr>
            </thead>
            <tbody>
              {weights.map((w) => (
                <tr key={w.label} className="border-t border-border/50">
                  <td className="py-1 pr-2">{w.label}</td>
                  <td className="py-1 pr-2 tnum">{w.weight}%</td>
                  <td className="py-1">
                    {w.direction === "lower"
                      ? "Lower is better"
                      : "Higher is better"}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-border">
                <td className="py-1 font-semibold">Total</td>
                <td className="py-1 tnum font-semibold">{totalWeight}%</td>
                <td />
              </tr>
            </tfoot>
          </table>
          <p className="mt-3">
            Eligibility: ≥{award.minGames} games across ≥{award.minSeries}{" "}
            distinct series, with complete inputs for every weighted metric.
            Missing data is never replaced with zero and weights are never
            redistributed.
            {hasShootingMin
              ? " Shooting-% awards require ≥20 recorded shots; zero shots means unavailable."
              : ""}{" "}
            At least 3 qualified candidates are required for a competitive
            ranking; ties share rank and additional ties at the cutoff are
            disclosed.
          </p>
          <p className="mt-2">
            Team-share metrics require a complete official team stat row set for
            the appearance (3 participant rows); a zero denominator means
            unavailable.
          </p>
          {hasOptionalDemos && (
            <p className="mt-2">
              {includesDemos
                ? "Demolitions are included as a small supporting indicator: every qualified candidate has verified demolition data covering ≥80% of their appearances."
                : "Demolitions are omitted from this race because not every qualified candidate has sufficient verified demolition coverage (≥80% of appearances). All candidates are scored on the same shared weights; missing demolition data never excludes an otherwise qualified candidate."}
            </p>
          )}
          {award.restriction && (
            <p className="mt-2 font-semibold text-foreground/80">
              {award.restriction.label}:{" "}
              <span className="font-normal text-muted">
                {award.restriction.detail}
              </span>
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/* ── identity helpers (local to keep the card self-contained) ── */

function resolveDisplayName(
  playerId: string,
  indexes: SnapshotIndexes,
): string {
  return indexes.playersById.get(playerId)?.display_name ?? "—";
}

function resolveTeamId(
  playerId: string,
  indexes: SnapshotIndexes,
): string | null {
  const mems = indexes.membershipsByPlayerId.get(playerId) ?? [];
  const active = mems
    .filter((m) => (m.membership_status ?? "").toLowerCase() === "active")
    .filter((m) => m.ended_at === null)
    .sort((a, b) => (b.joined_at ?? "").localeCompare(a.joined_at ?? ""));
  return active[0]?.season_team_id ?? null;
}
