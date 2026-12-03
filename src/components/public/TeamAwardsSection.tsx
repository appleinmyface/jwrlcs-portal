/**
 * TeamAwardsSection — "Most Offensive Team" + "Most Defensive Team" award races
 * for the Awards page. Two cards side by side on wide screens, stacked on
 * smaller screens.
 *
 * Reuses the shared `computeTeamRatings` production calculation (via
 * `computeTeamAwardRaces`) so a team's award rating is identical to its
 * TeamProfile rating — no second scoring formula. Pure presentation; all
 * scoring lives in ./teamAwardRace.ts and ./teamRating.ts.
 *
 * Each card shows: rank, team logo + name with a working team-profile link, the
 * Offensive/Defensive Rating /100 (one decimal), games + series sampled, and a
 * disclosure with supporting metrics, coverage, and the calculation explanation
 * read from the shared config. Uses semantic design tokens only.
 */
import { useMemo, useState } from "react";
import { useTeamAwardPublications } from "@/lib/useTeamAwardPublications";
import { Link } from "react-router-dom";
import { ChevronDown, Info, Target, Shield } from "lucide-react";
import { cn } from "@/lib/utils";
import { teamSlugForSeasonTeam } from "@/lib/league/publicStats";
import { fmtNum, fmtPct } from "@/lib/league/publicStatsHelpers";
import type { SnapshotIndexes } from "@/lib/supabase/publicSnapshotTypes";
import {
  computeTeamAwardRaces,
  type TeamAwardRaceResult,
  type TeamAwardCandidate,
} from "@/lib/league/teamAwardRace";
import {
  METRIC_LABELS,
  TEAM_AWARD_DISPLAY_LIMIT,
} from "@/lib/league/teamAwardRace";
import { TeamLogoMark } from "@/components/public/TeamLogoMark";
import type { TeamRatingMetric } from "@/lib/league/teamRatingConfig";

export interface TeamAwardsSectionProps {
  final?: boolean;
  admin?: boolean;
  snapshot: import("@/lib/supabase/publicSnapshotTypes").PublicSnapshot;
  indexes: SnapshotIndexes;
}

export function TeamAwardsSection({
  snapshot,
  indexes,
  final = false,
  admin = false,
}: TeamAwardsSectionProps) {
  const races = useMemo(
    () => computeTeamAwardRaces(snapshot, indexes),
    [snapshot, indexes],
  );
  const revised =
    (snapshot.seasons.find((s) => s.id === snapshot.selectedSeasonId)
      ?.season_number ?? 8) >= 8;
  const published = useTeamAwardPublications(
    snapshot.selectedSeasonId,
    revised,
  );
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const ordered = [...races.values()];

  return (
    <section aria-labelledby="team-awards-title" className="space-y-4">
      <div className="flex items-center gap-2">
        <h2
          id="team-awards-title"
          className="text-display text-lg font-bold text-foreground sm:text-xl"
        >
          {final ? "Team Awards" : "Team Award Races"}
        </h2>
      </div>
      <p className="text-sm leading-relaxed text-muted">
        Ratings compare qualified teams across the regular season. Teams with
        equal ratings share a rank.
      </p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {ordered.map((live) => {
          const archived = published.rows.find(
            (r) => r.award.id === live.award.id,
          );
          const race = archived ?? live;
          return (
            <div key={race.award.id}>
              <TeamAwardRaceCard
                key={race.award.id}
                final={final}
                archived={!!archived}
                revised={revised}
                race={race}
                indexes={indexes}
              />
              {admin && revised && !archived && (
                <details className="surface-card mt-2 p-3">
                  <summary>Review publication</summary>
                  <p className="mt-2">
                    Check the team coverage and scoring breakdowns. Approval
                    publishes the leaders and permanently records these
                    standings.
                  </p>
                  <button
                    className="mt-2 rounded bg-primary px-3 py-2 text-primary-foreground"
                    disabled={
                      !final ||
                      !race.ranking.length ||
                      busy ||
                      !!published.error ||
                      published.loading
                    }
                    onClick={async () => {
                      setBusy(true);
                      setMessage("");
                      try {
                        await published.publish(race);
                        setMessage("Winner published.");
                      } catch (e) {
                        setMessage(
                          e instanceof Error ? e.message : "Publication failed",
                        );
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    Approve and publish {race.award.name}
                  </button>
                </details>
              )}
            </div>
          );
        })}
      </div>
      {published.error && (
        <p role="status">
          {admin
            ? published.error
            : "Official publication status unavailable. Live ratings are shown."}
        </p>
      )}
      {message && <p role="status">{message}</p>}
    </section>
  );
}

/* ── single race card ── */

function TeamAwardRaceCard({
  final,
  archived,
  revised,
  race,
  indexes,
}: {
  final: boolean;
  archived: boolean;
  revised: boolean;
  race: TeamAwardRaceResult;
  indexes: SnapshotIndexes;
}) {
  const isOffense = race.award.kind === "offensive";
  const Icon = isOffense ? Target : Shield;
  const ratingLabel = isOffense ? "Offensive Rating" : "Defensive Rating";

  return (
    <section
      aria-labelledby={`team-award-${race.award.id}-title`}
      className="surface-card flex flex-col p-4 sm:p-5"
    >
      <header className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="mb-1.5 flex items-center gap-2">
            <span className="inline-flex items-center rounded bg-card-2 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-muted">
              {race.award.accent}
            </span>
            <span className="award-label">
              {archived
                ? "Finalized Winner"
                : race.status === "developing"
                  ? "Insufficient Data"
                  : final
                    ? "Final Standings · Pending Statistical Review"
                    : "Active Race"}
            </span>
          </div>
          <h3
            id={`team-award-${race.award.id}-title`}
            className="text-display text-base font-bold leading-tight text-foreground sm:text-lg"
          >
            {race.award.name}
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            {race.award.description}
          </p>
        </div>
        <Icon
          className="mt-0.5 h-5 w-5 shrink-0 text-primary"
          aria-hidden="true"
        />
      </header>

      {race.candidates.length > 0 && (
        <p className="mb-2 text-xs font-semibold">
          {archived ? "Finalized Winner" : "Projected Leader"} ·{" "}
          {race.ranking
            .filter((t) => t.rank === 1)
            .map((t) => t.name)
            .join(" / ")}
        </p>
      )}
      {race.status === "active" && race.candidates.length > 0 ? (
        <ActiveTeamRace
          race={race}
          indexes={indexes}
          ratingLabel={ratingLabel}
        />
      ) : (
        <DevelopingTeamRace race={race} />
      )}

      <div className="mt-auto pt-3">
        <TeamScoringExpansion race={race} revised={revised} />
      </div>
    </section>
  );
}

/* ── active ranked list ── */

function ActiveTeamRace({
  race,
  indexes,
  ratingLabel,
}: {
  race: TeamAwardRaceResult;
  indexes: SnapshotIndexes;
  ratingLabel: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <ol className="flex flex-col gap-2">
        {race.candidates.map((c) => (
          <TeamCandidateRow
            key={c.seasonTeamId}
            candidate={c}
            indexes={indexes}
            ratingLabel={ratingLabel}
          />
        ))}
      </ol>
      <TeamCutoffNote race={race} />
    </div>
  );
}

function TeamCandidateRow({
  candidate,
  indexes,
  ratingLabel,
}: {
  candidate: TeamAwardCandidate;
  indexes: SnapshotIndexes;
  ratingLabel: string;
}) {
  const teamSlug =
    teamSlugForSeasonTeam(candidate.seasonTeamId, indexes) ?? undefined;
  const teamName = candidate.name;
  const href = teamSlug ? `/teams/${teamSlug}` : "#";

  return (
    <li className="flex items-center gap-2.5 rounded-md border border-border/60 bg-card-2/40 p-2.5 transition-colors hover:border-primary/30">
      <span
        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded bg-card-2 text-xs font-bold tnum text-foreground"
        aria-label={`Rank ${candidate.rank}`}
      >
        {candidate.rank}
      </span>
      <Link to={href} aria-hidden="true" className="shrink-0">
        <TeamLogoMark
          seasonTeamId={candidate.seasonTeamId}
          indexes={indexes}
          className="h-5 w-5"
        />
      </Link>
      <div className="min-w-0 flex-1">
        <Link
          to={href}
          className="block truncate text-sm font-semibold text-foreground hover:text-primary"
        >
          {teamName}
        </Link>
        <p className="truncate text-[11px] text-muted">
          {candidate.gamesPlayed} games · {candidate.seriesPlayed} series
          sampled
        </p>
      </div>
      <div className="shrink-0 text-right">
        <p className="text-display text-sm font-bold tnum text-primary">
          {fmtNum(candidate.rating, 1)}
          <span className="text-[9px] font-normal text-muted"> /100</span>
        </p>
        <p className="text-[9px] uppercase tracking-wide text-muted">
          {ratingLabel}
        </p>
      </div>
    </li>
  );
}

function TeamCutoffNote({ race }: { race: TeamAwardRaceResult }) {
  const fewerThanFive =
    race.status === "active" &&
    race.candidates.length < TEAM_AWARD_DISPLAY_LIMIT &&
    race.candidates.length > 0;
  return (
    <div className="flex flex-col gap-1">
      {fewerThanFive && (
        <p className="text-[11px] text-muted">
          {race.candidates.length} qualified team
          {race.candidates.length === 1 ? "" : "s"} — fewer than{" "}
          {TEAM_AWARD_DISPLAY_LIMIT} currently qualify.
        </p>
      )}
      {race.tiedAtCutoff > 0 && (
        <p className="text-[11px] text-muted">
          {race.tiedAtCutoff} more team
          {race.tiedAtCutoff === 1 ? "" : "s"} tied at the cutoff ·{" "}
          {race.qualifiedPopulation} qualified
        </p>
      )}
    </div>
  );
}

/* ── developing state ── */

function DevelopingTeamRace({ race }: { race: TeamAwardRaceResult }) {
  return (
    <div className="flex flex-col gap-1.5 rounded-md border border-dashed border-border bg-card-2/30 px-3 py-3 text-center">
      <p className="text-sm font-semibold text-foreground">Race developing</p>
      <p className="text-xs text-muted">
        {race.reason ?? "Insufficient data for a comparative rating."}
      </p>
      <p className="text-[11px] text-muted">
        Full requirements are listed in the scoring disclosure below.
      </p>
    </div>
  );
}

/* ── scoring & eligibility disclosure (read from shared config) ── */

function fmtMetricValue(metric: TeamRatingMetric, v: number | null): string {
  if (v == null || !Number.isFinite(v)) return "—";
  if (metric === "shootingPct" || metric === "opponentShootingPct") {
    return fmtPct(v);
  }
  return fmtNum(v, 2);
}

function TeamScoringExpansion({
  race,
  revised,
}: {
  race: TeamAwardRaceResult;
  revised: boolean;
}) {
  const [open, setOpen] = useState(false);
  const isOffense = race.award.kind === "offensive";
  const weights = race.weights;
  const totalWeight = weights.reduce((s, w) => s + w.weight, 0);
  const first = race.candidates[0];

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={`team-award-${race.award.id}-scoring`}
        className="touch-target inline-flex w-full items-center justify-between gap-1 rounded border border-border bg-card-2 px-2.5 py-1.5 text-[11px] font-medium text-muted hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="inline-flex items-center gap-1">
          <Info className="h-3 w-3" aria-hidden="true" /> Scoring &amp;
          eligibility
        </span>
        <ChevronDown
          className={cn("h-3 w-3 transition-transform", open && "rotate-180")}
          aria-hidden="true"
        />
      </button>
      {open && (
        <div
          id={`team-award-${race.award.id}-scoring`}
          className="mt-2 rounded-lg border border-border bg-card-2/60 p-3 text-[11px] leading-relaxed text-muted"
        >
          <p className="mb-2 font-semibold text-foreground/90">
            {revised
              ? "Hybrid rating · 25% tie-aware percentile and 75% statistical magnitude"
              : "Historical percentile rating"}
          </p>
          <p className="mb-2">
            Teams from both groups share one comparison population, including
            teams eliminated from playoffs. Identical values score 50. The
            weighted contributions add up to the rating.
          </p>
          <table className="mb-2 w-full border-collapse text-left">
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
                <tr key={w.metric} className="border-t border-border/50">
                  <td className="py-1 pr-2">{METRIC_LABELS[w.metric]}</td>
                  <td className="py-1 pr-2 tnum">{w.weight}%</td>
                  <td className="py-1">
                    {w.direction === "low"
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
          {revised && (
            <>
              <p>
                At least 12 matched games, four series, 80% coverage of official
                games and three qualified teams are required. Offense and
                defense qualify independently. Each metric uses the same games
                as the other core metrics in that award.
              </p>
              <p>
                Adjusted shooting uses a 20-shot league prior. Saves per 100
                opponent shots measure saves relative to defensive workload.
                Adjusted demos use a six-game league prior; all three players
                need verified values. With zero verified team games the league
                baseline supplies the estimate. Without a verified league
                baseline the rating is unavailable.
              </p>
              <p>
                Magnitude compares the team value with the population mean. For
                higher-is-better metrics it is 100 × value / (value + mean). For
                lower-is-better metrics it is 100 × mean / (value + mean), with
                percentile direction reversed.
              </p>
            </>
          )}
          {race.ranking.map((t) => (
            <details key={t.seasonTeamId} className="mt-2">
              <summary>
                {t.name} · {t.rating.toFixed(2)} / 100
              </summary>
              <p>
                {t.gamesPlayed} of {t.expectedGames ?? t.gamesPlayed} games ·{" "}
                {t.seriesPlayed} series ·{" "}
                {fmtNum(t.coveragePct[weights[0].metric], 1)}% core coverage
              </p>
              {t.demolition && (
                <p>
                  Verified demos {t.demolition.total ?? "unknown"} ·{" "}
                  {t.demolition.games} games (
                  {fmtNum(t.coveragePct.adjustedDemos, 1)}%) · raw{" "}
                  {fmtMetricValue("adjustedDemos", t.demolition.raw)} · adjusted{" "}
                  {fmtMetricValue("adjustedDemos", t.values.adjustedDemos)} ·
                  league{" "}
                  {fmtMetricValue("adjustedDemos", t.demolition.baseline)}
                  {!t.demolition.games && " · league estimate only"}
                </p>
              )}
              <div className="overflow-x-auto">
                <table>
                  <thead>
                    <tr>
                      {[
                        "Metric",
                        "Raw",
                        "Mean",
                        "Percentile",
                        "Magnitude",
                        "Normalized",
                        "Weight",
                        "Points",
                      ].map((x) => (
                        <th className="p-1" key={x}>
                          {x}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {t.lines?.map((x) => (
                      <tr key={x.metric}>
                        <td>{METRIC_LABELS[x.metric]}</td>
                        {[
                          x.value,
                          x.populationMean,
                          x.percentile,
                          x.magnitude,
                          x.hybridScore,
                          x.weight,
                          x.points,
                        ].map((v, i) => (
                          <td className="p-1" key={i}>
                            {fmtNum(v, 2)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {t.issues?.map((x) => (
                <p key={x}>{x}</p>
              ))}
            </details>
          ))}
          {race.excluded.length > 0 && (
            <details>
              <summary>Teams awaiting qualification</summary>
              {race.excluded.map((t) => (
                <p key={t.name}>
                  {t.name} · {t.reason}
                </p>
              ))}
            </details>
          )}
          {first && (
            <div className="mt-3 border-t border-border/50 pt-2">
              <p className="mb-1 font-semibold text-foreground/90">
                Current leader — supporting statistics
              </p>
              <dl className="grid grid-cols-2 gap-2 lg:grid-cols-3">
                {weights.map((w) => {
                  const v = first.values[w.metric];
                  const cov = first.coveragePct[w.metric];
                  return (
                    <div
                      key={w.metric}
                      className="rounded-md border border-border/60 bg-card-2 px-2 py-1.5 text-center"
                    >
                      <p className="text-display text-sm font-bold tnum text-foreground">
                        {fmtMetricValue(w.metric, v)}
                      </p>
                      <p className="text-[9px] uppercase tracking-wide text-muted">
                        {METRIC_LABELS[w.metric]}
                      </p>
                      <p className="mt-0.5 text-[9px] text-muted">
                        {fmtNum(cov, 0)}% coverage
                      </p>
                    </div>
                  );
                })}
              </dl>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
