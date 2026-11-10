/**
 * SubstituteRaceCard — the Best Substitute of the Season award card for the
 * Awards Race tab.
 *
 * Renders up to AWARD_DISPLAY_LIMIT (5) eligible substitutes, each with:
 *  - Rank (shared-rank, 1, 2, 2, 4…).
 *  - Player name + profile link.
 *  - Team name + logo.
 *  - Race score labelled "Race score" out of 100 (never a raw stat label).
 *  - Substitute games played.
 *  - A compact indication of total production and actual per-game performance.
 *  - A "Limited sample" indicator where appropriate (does not block eligibility).
 *
 * Includes a "Scoring & eligibility" expansion explaining the two-game minimum,
 * substitute-only statistics, the 60/30/10 component weights, and the
 * small-sample shrinkage adjustment in plain language.
 *
 * Fewer than five qualifiers are shown honestly with an accurate explanation;
 * eligibility is never lowered to fill the card. The one-per-team rule does
 * NOT apply here — ordinary award races may include multiple players from the
 * same league team.
 *
 * Pure presentation only — all scoring lives in ./substituteRace.ts. Uses the
 * esports design system; no custom color classes.
 */
import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, ShieldCheck, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  teamNameForSeasonTeam,
  teamSlugForSeasonTeam,
  playerSlug,
} from "@/lib/league/publicStats";
import type { SnapshotIndexes } from "@/lib/supabase/publicSnapshotTypes";
import type { ActiveRaceResult } from "@/lib/league/awardRace";
import { formatRaceScore } from "@/lib/league/awardRace";
import {
  SUBSTITUTE_MIN_GAMES,
  SUBSTITUTE_PRIOR_GAMES,
  SUBSTITUTE_SAMPLE_CONFIDENCE_K,
  SUBSTITUTE_WEIGHTS,
} from "@/lib/league/awardRaceConfig";
import type {
  SubstituteScored,
  SubstituteRaceResult,
} from "@/lib/league/substituteRace";
import { TeamLogoMark } from "@/components/public/TeamLogoMark";
import { fmtNum } from "@/lib/league/publicStatsHelpers";

export interface SubstituteRaceCardProps {
  result: ActiveRaceResult;
  indexes: SnapshotIndexes;
}

export function SubstituteRaceCard({
  result,
  indexes,
}: SubstituteRaceCardProps) {
  const { award } = result;
  const isActive = result.status === "active";
  // The substitute race result carries SubstituteScored candidates (with
  // substitute-specific metrics) at runtime; it flows through the shared
  // AwardRaceResult map as ActiveRaceResult, so narrow it once here.
  const subResult = result as SubstituteRaceResult;

  return (
    <section
      aria-labelledby={`award-${award.id}-title`}
      className="surface-card flex flex-col overflow-hidden p-4 sm:p-5"
    >
      <header className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="mb-1.5 flex items-center gap-2">
            <span className="inline-flex items-center rounded bg-card-2 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-muted">
              {award.accent}
            </span>
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-muted">
              <Users className="h-3 w-3" aria-hidden="true" /> Substitute race
            </span>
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
        <SubstituteStatusBadge status={result.status} />
      </header>

      {isActive && result.candidates.length > 0 ? (
        <SubstituteCandidates result={subResult} indexes={indexes} />
      ) : (
        <SubstituteDevelopingNotice result={subResult} />
      )}

      {result.missingData && isActive && result.candidates.length > 0 && (
        <p className="mt-2.5 text-[11px] leading-relaxed text-foreground/80">
          {result.missingData}
        </p>
      )}

      <div className="mt-auto pt-3">
        <SubstituteScoringExpansion />
      </div>
    </section>
  );
}

/* ── candidates ── */

function SubstituteCandidates({
  result,
  indexes,
}: {
  result: SubstituteRaceResult;
  indexes: SnapshotIndexes;
}) {
  return (
    <div className="flex flex-col gap-2">
      <ol className="flex flex-col gap-2">
        {result.candidates.map((c) => (
          <SubstituteRow key={c.playerId} candidate={c} indexes={indexes} />
        ))}
      </ol>
    </div>
  );
}

function SubstituteRow({
  candidate,
  indexes,
}: {
  candidate: SubstituteRaceResult["candidates"][number];
  indexes: SnapshotIndexes;
}) {
  const m = candidate.metrics;
  const slug = playerSlug(candidate.playerId, indexes);
  const teamId = resolveTeamId(candidate.playerId, indexes);
  const teamSlug = teamSlugForSeasonTeam(teamId, indexes) ?? undefined;
  const teamName = teamNameForSeasonTeam(teamId, indexes);
  const name = indexes.playersById.get(candidate.playerId)?.display_name ?? "—";

  return (
    <li className="flex flex-col gap-1.5 rounded-md border border-border/60 bg-card-2/40 p-2.5 transition-colors hover:border-primary/30">
      <div className="flex items-center gap-2.5">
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
          <Link
            to={teamSlug ? `/teams/${teamSlug}` : "#"}
            className="block truncate text-[11px] text-muted hover:text-foreground"
          >
            {teamName}
          </Link>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-display text-sm font-bold tnum text-primary">
            {formatRaceScore(candidate.raceScore)}
            <span className="text-[9px] font-normal text-muted"> /100</span>
          </p>
          <p className="text-[9px] uppercase tracking-wide text-muted">
            Race score
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted">
        <span>
          <span className="font-semibold text-foreground/80">
            {candidate.games}
          </span>{" "}
          sub games
        </span>
        <span>
          <span className="font-semibold text-foreground/80">
            {fmtNum(m.totalProduction, 0)}
          </span>{" "}
          total score
        </span>
        <span>
          <span className="font-semibold text-foreground/80">
            {fmtNum(m.rawScorePerGame, 1)}
          </span>{" "}
          score/game
        </span>
        {m.limitedSample && (
          <span className="inline-flex items-center rounded bg-warning/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-warning">
            Limited sample
          </span>
        )}
      </div>
    </li>
  );
}

/* ── status badge ── */

function SubstituteStatusBadge({
  status,
}: {
  status: SubstituteRaceResult["status"];
}) {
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
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-card-2 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted">
      <span className="h-1.5 w-1.5 rounded-full bg-muted" aria-hidden="true" />
      Race developing
    </span>
  );
}

/* ── developing notice ── */

function SubstituteDevelopingNotice({
  result,
}: {
  result: SubstituteRaceResult;
}) {
  return (
    <div className="flex flex-col gap-1.5 rounded-md border border-dashed border-border bg-card-2/30 px-3 py-3 text-center">
      <p className="text-sm font-semibold text-foreground">Race developing</p>
      <p className="text-xs text-muted">
        {result.qualifiedCount} eligible substitute
        {result.qualifiedCount === 1 ? "" : "s"} so far — two substitute games
        qualify a candidate.
      </p>
      {result.missingData && (
        <p className="text-[11px] text-foreground/80">{result.missingData}</p>
      )}
    </div>
  );
}

/* ── scoring & eligibility expansion ── */

function SubstituteScoringExpansion() {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="award-bestSubstitute-scoring"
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
          id="award-bestSubstitute-scoring"
          className="mt-2 rounded-lg border border-border bg-card-2/60 p-3 text-[11px] leading-relaxed text-muted"
        >
          <p className="mb-2 font-semibold text-foreground/90">
            Eligibility — two substitute games
          </p>
          <p className="mb-2">
            A substitute qualifies after {SUBSTITUTE_MIN_GAMES} completed,
            eligible regular-season games in which they actually participated as
            a substitute — including two games within the same series. Distinct
            game IDs are counted; duplicate stat rows never inflate appearances.
            Substitute status is the player&rsquo;s administrator-confirmed
            current roster role; it is never inferred from low games played, low
            MMR, or a guessed historical role. A player&rsquo;s games as a
            starter do not count toward this award.
          </p>
          <p className="mb-2 font-semibold text-foreground/90">
            Substitute-only statistics
          </p>
          <p className="mb-2">
            Totals and per-game values are aggregated from exactly the same
            eligible substitute appearances. Shooting % is computed from total
            goals and shots, not averaged percentages. Demolition statistics
            (inflicted / taken) are displayed with their coverage but are
            excluded from the core score; missing demolition data never
            disqualifies an eligible substitute and never changes a
            candidate&rsquo;s weights. Genuine zero is kept separate from
            unknown.
          </p>
          <p className="mb-2 font-semibold text-foreground/90">
            Composite score (weights sum to 100)
          </p>
          <ul className="mb-2 ml-4 list-disc space-y-0.5">
            <li>
              {SUBSTITUTE_WEIGHTS.perGameImpact}% sample-adjusted per-game
              individual impact.
            </li>
            <li>
              {SUBSTITUTE_WEIGHTS.totalProduction}% total individual production
              across eligible substitute appearances.
            </li>
            <li>
              {SUBSTITUTE_WEIGHTS.sampleConfidence}% sample confidence with
              diminishing returns.
            </li>
          </ul>
          <p className="mb-2 font-semibold text-foreground/90">
            Small-sample adjustment
          </p>
          <p className="mb-2">
            Per-game rates are shrunk toward the selected season&rsquo;s league
            average using a {SUBSTITUTE_PRIOR_GAMES}-game prior: adjusted_rate =
            (observed_total + {SUBSTITUTE_PRIOR_GAMES} × league_average) /
            (observed_games + {SUBSTITUTE_PRIOR_GAMES}). League averages come
            from valid totals and exposure counts, not an average of player
            averages. Sample confidence = 100 × games / (games +{" "}
            {SUBSTITUTE_SAMPLE_CONFIDENCE_K}); two games establishes
            eligibility, not the same confidence as ten games.
          </p>
          <p>
            Scores are computed against the full eligible substitute population
            before the display limit is applied, so the number shown never
            changes anyone&rsquo;s score. Team wins, standings, captain status,
            and MMR are not used. The one-per-team rule does not apply here —
            multiple players from the same league team may appear.
          </p>
        </div>
      )}
    </div>
  );
}

/* ── identity helper (local, mirrors AwardRaceCard) ── */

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
