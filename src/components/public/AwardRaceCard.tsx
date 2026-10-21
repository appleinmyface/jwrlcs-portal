/**
 * AwardRaceCard — one award race card for the Statistics page Awards Race tab.
 *
 * Shows the award name, accent, status, and up to three ranked candidates
 * (active races) OR an informational notice (no fabricated ranking). Each
 * candidate row shows rank, player name, team logo, a profile link, the
 * "Race score", three relevant statistics, games + series sampled, and a
 * short deterministic explanation of their strongest weighted components.
 *
 * An accessible "Scoring & eligibility" expansion explains weights,
 * denominators, and minimum appearances per the deployed contract.
 *
 * Pure presentation only — all scoring lives in ./awardRace.ts. Uses the
 * esports design system with restrained gold accents on featured/champion
 * cards; no custom color classes.
 */
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, Info, Trophy } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  teamNameForSeasonTeam,
  teamSlugForSeasonTeam,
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
import type { ActiveAwardDef } from "@/lib/league/awardRaceConfig";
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

  return (
    <section
      aria-labelledby={`award-${award.id}-title`}
      className={cn(
        "rounded-xl border bg-card-grad card-edge",
        featured ? "border-primary/40 lg:p-6" : "border-border p-4",
      )}
    >
      <header className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="mb-1 flex items-center gap-2">
            <span
              className={cn(
                "inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide",
                featured
                  ? "bg-primary/15 text-primary"
                  : "bg-card-2 text-muted",
              )}
            >
              {award.accent}
            </span>
            {featured && (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-primary">
                <Trophy className="h-3 w-3" aria-hidden="true" /> Featured race
              </span>
            )}
          </div>
          <h3
            id={`award-${award.id}-title`}
            className="text-display font-bold text-foreground"
          >
            {award.name}
          </h3>
          <p className="mt-1 text-xs text-muted">{award.description}</p>
        </div>
        <ScoringExpansion award={award} />
      </header>

      {result.status !== "active" ? (
        <DevelopingNotice result={result} award={award} />
      ) : (
        <>
          <ol className="divide-y divide-border/50">
            {result.candidates.map((c) => (
              <CandidateRow
                key={c.playerId}
                candidate={c}
                metrics={metricsByPlayer.get(c.playerId)}
                indexes={indexes}
                displayMetrics={displayMetrics}
                featured={featured}
              />
            ))}
          </ol>
          {result.tiedAtCutoff > 0 && (
            <p className="mt-2 text-[11px] text-muted">
              {result.tiedAtCutoff} more candidate
              {result.tiedAtCutoff === 1 ? "" : "s"} tied at the cutoff.
            </p>
          )}
          <p className="mt-2 text-[11px] text-muted">
            {result.qualifiedCount} qualified candidate
            {result.qualifiedCount === 1 ? "" : "s"} · race score from{" "}
            {result.populationSize}-player population
          </p>
        </>
      )}
    </section>
  );
}

function CandidateRow({
  candidate,
  metrics,
  indexes,
  displayMetrics,
  featured,
}: {
  candidate: AwardCandidate;
  metrics: PlayerAwardMetrics | undefined;
  indexes: SnapshotIndexes;
  displayMetrics: { key: AwardMetricKey; label: string; weight: number }[];
  featured: boolean;
}) {
  if (!metrics) return null;
  const slug = playerSlug(candidate.playerId, indexes);
  const teamId = resolveTeamId(candidate.playerId, indexes);
  const teamSlug = teamSlugForSeasonTeam(teamId, indexes) ?? undefined;
  const teamName = teamNameForSeasonTeam(teamId, indexes);

  const stats = displayMetrics.map((d) => ({
    label: d.label,
    value: formatMetricValue(d.key, getMetricValue(metrics, d.key)),
  }));

  return (
    <li
      className={cn(
        "flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between",
        featured ? "sm:py-4" : "sm:py-3",
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <span
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded bg-card-2 text-sm font-bold tnum text-foreground"
          aria-label={`Rank ${candidate.rank}`}
        >
          {candidate.rank}
        </span>
        {teamId && (
          <Link to={teamSlug ? `/teams/${teamSlug}` : "#"} aria-hidden="true">
            <TeamLogoMark
              seasonTeamId={teamId}
              indexes={indexes}
              className="h-6 w-6"
            />
          </Link>
        )}
        <div className="min-w-0">
          <Link
            to={`/players/${slug ?? candidate.playerId}`}
            className="block truncate text-sm font-semibold text-foreground hover:text-primary"
          >
            {resolveDisplayName(candidate.playerId, indexes)}
          </Link>
          <p className="truncate text-xs text-muted">{teamName}</p>
        </div>
      </div>

      <div className="flex flex-col gap-1 sm:items-end">
        <span className="text-display text-base font-bold tnum text-primary">
          {formatRaceScore(candidate.raceScore)}
        </span>
        <span className="text-[10px] uppercase tracking-wide text-muted">
          Race score
        </span>
      </div>

      <div
        className={cn(
          "grid w-full grid-cols-3 gap-2 sm:w-auto sm:flex-1 sm:max-w-xs",
          featured ? "sm:grid-cols-3" : "sm:grid-cols-3",
        )}
      >
        {stats.map((s) => (
          <div
            key={s.label}
            className="rounded border border-border bg-card-2/60 px-2 py-1.5 text-center"
          >
            <p className="text-[10px] uppercase tracking-wide text-muted">
              {s.label}
            </p>
            <p className="text-sm font-semibold tnum text-foreground">
              {s.value}
            </p>
          </div>
        ))}
      </div>

      <div className="w-full text-[11px] text-muted sm:max-w-xs">
        <p>
          Games {candidate.games} · Series {candidate.series}
        </p>
        <Explanation candidate={candidate} />
      </div>
    </li>
  );
}

/** Deterministic explanation from a candidate's strongest components. */
function Explanation({ candidate }: { candidate: AwardCandidate }) {
  if (candidate.topContributors.length === 0) return null;
  const [a, b] = candidate.topContributors;
  if (!a) return null;
  if (b) {
    return (
      <p>
        Strongest: {a.label} ({a.weight}%) and {b.label} ({b.weight}%).
      </p>
    );
  }
  return (
    <p>
      Strongest: {a.label} ({a.weight}%).
    </p>
  );
}

/* ── developing / eligibility notices ── */

function DevelopingNotice({
  result,
  award,
}: {
  result: ActiveRaceResult;
  award: ActiveAwardDef;
}) {
  return (
    <div className="rounded-lg border border-border bg-card-2/60 px-3 py-4 text-center">
      <p className="text-sm font-semibold text-foreground">Race developing</p>
      <p className="mt-1 text-xs text-muted">
        Requires at least {award.minGames} games across {award.minSeries}{" "}
        distinct series
        {award.metrics.some((m) => m.minSamples)
          ? " and ≥20 recorded shots for shooting-% awards"
          : ""}
        , with at least 3 qualified candidates.
      </p>
      <p className="mt-2 text-[11px] text-muted">
        {result.qualifiedCount} qualified candidate
        {result.qualifiedCount === 1 ? "" : "s"} so far.
      </p>
      {result.missingData && (
        <p className="mt-2 text-[11px] text-foreground/80">
          {result.missingData}
        </p>
      )}
    </div>
  );
}

/* ── informational card ── */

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

/* ── scoring & eligibility expansion ── */

function ScoringExpansion({ award }: { award: ActiveAwardDef }) {
  const [open, setOpen] = useState(false);
  const weights = award.metrics.map((m) => ({
    label: m.label,
    weight: m.weight,
    direction: m.direction,
    min: m.minSamples,
  }));
  const totalWeight = weights.reduce((s, w) => s + w.weight, 0);

  return (
    <div className="shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={`award-${award.id}-scoring`}
        className="touch-target inline-flex items-center gap-1 rounded border border-border bg-card-2 px-2 py-1 text-[11px] font-medium text-muted hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Info className="h-3 w-3" aria-hidden="true" /> Scoring &amp;
        eligibility
        <ChevronDown
          className={cn("h-3 w-3 transition-transform", open && "rotate-180")}
          aria-hidden="true"
        />
      </button>
      {open && (
        <div
          id={`award-${award.id}-scoring`}
          className="mt-3 rounded-lg border border-border bg-card-2/60 p-3 text-[11px] text-muted"
        >
          <p className="mb-2 font-semibold text-foreground/90">
            Race score = Σ(percentile × weight / 100)
          </p>
          <p className="mb-2">
            Each metric is converted to a tie-aware percentile within this
            award&rsquo;s qualified season population: for N &gt; 1, percentile
            = 100 × (count strictly below + (count equal − 1) / 2) / (N − 1). An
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
            redistributed. Shooting-% awards require ≥20 recorded shots; zero
            shots means unavailable. At least 3 qualified candidates are
            required for a competitive ranking.
          </p>
          <p className="mt-2">
            Team-share metrics require a complete official team stat row set for
            the appearance (3 participant rows); a zero denominator means
            unavailable. Up to three candidates are shown; ties share rank and
            additional ties at the cutoff are disclosed.
          </p>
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
