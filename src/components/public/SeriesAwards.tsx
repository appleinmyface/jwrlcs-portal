/**
 * SeriesAwards — Series MVP / Series SVP award cards for completed series.
 *
 * Derived frontend statistics only (no DB writes, no is_mvp mutation). Two
 * compact cards: Series MVP (winning team), Series SVP (losing team). Each
 * links the player to their profile, shows team + actual series totals, and a
 * "How this is calculated" disclosure with weights, coverage, and any
 * tiebreaker. Stacks on mobile, preserves 16px side gutters, dark navy/cyan.
 */
import { Link } from "react-router-dom";
import { Crown, Medal, Info } from "lucide-react";
import {
  Accordion,
  AccordionItem,
  AccordionTrigger,
  AccordionContent,
} from "@/components/ui/accordion";
import TeamLogo from "@/components/common/TeamLogo";
import {
  teamNameForSeasonTeam,
  teamAbbrevForSeasonTeam,
  teamLogoForSeasonTeam,
  teamColorForSeasonTeam,
  playerDisplayName,
  playerSlug,
} from "@/lib/league/publicStats";
import type { SnapshotIndexes } from "@/lib/supabase/publicSnapshotTypes";
import type { SeriesAward } from "@/lib/league/seriesAwards";
import { cn } from "@/lib/utils";

function pctLabel(w: number): string {
  return `${Math.round(w * 100)}%`;
}

function explanationFor(
  award: SeriesAward,
  indexes: SnapshotIndexes,
): { summary: string; details: string[]; tiebreaker: string | null } {
  const p = award.totals;
  const teamName = teamNameForSeasonTeam(award.teamId, indexes);
  const shotsPct =
    p.shots > 0 ? `${((p.goals / p.shots) * 100).toFixed(1)}%` : "—";
  const summary =
    award.kind === "mvp"
      ? `Top weighted contribution on ${teamName} (series winner): ${p.goals} goals, ${p.assists} assists, ${p.saves} saves, ${p.score} score${p.demolitionsInflicted != null ? `, ${p.demolitionsInflicted} demolitions inflicted` : ""} across ${p.gamesPlayed} game${p.gamesPlayed === 1 ? "" : "s"}.`
      : `Top weighted contribution on ${teamName} (series loser): ${p.goals} goals, ${p.assists} assists, ${p.saves} saves, ${p.score} score${p.demolitionsInflicted != null ? `, ${p.demolitionsInflicted} demolitions inflicted` : ""} across ${p.gamesPlayed} game${p.gamesPlayed === 1 ? "" : "s"}.`;
  const details = [
    `Contribution = Σ(weight × player series total / team series total).`,
    `Weights — Goals: ${pctLabel(award.weights.goals)}, Assists: ${pctLabel(award.weights.assists)}, Saves: ${pctLabel(award.weights.saves)}, Score: ${pctLabel(award.weights.score)}, Demolitions inflicted: ${pctLabel(award.weights.demolitionsInflicted)}.`,
    `A metric is removed (and remaining weights normalized) when its team total is zero.`,
    award.demoComponentUsed
      ? `Demolition component included: inflicted coverage complete for the team's appearances.`
      : `Demolition component excluded: inflicted coverage incomplete for the team.`,
    `Shooting % (${shotsPct}) is informational only; not a weighted bonus.`,
    `Series result determines winner/loser; total goals do not decide the series.`,
  ];
  return { summary, details, tiebreaker: award.tiebreaker };
}

function AwardCard({
  award,
  indexes,
}: {
  award: SeriesAward;
  indexes: SnapshotIndexes;
}) {
  const slug = playerSlug(award.playerId, indexes);
  const name = playerDisplayName(award.playerId, indexes);
  const teamName = teamNameForSeasonTeam(award.teamId, indexes);
  const teamAbbrev = teamAbbrevForSeasonTeam(award.teamId, indexes);
  const logoUrl = teamLogoForSeasonTeam(award.teamId, indexes);
  const color = teamColorForSeasonTeam(award.teamId, indexes);
  const isMvp = award.kind === "mvp";
  const { summary, details, tiebreaker } = explanationFor(award, indexes);
  return (
    <div
      className={cn(
        "rounded-lg border bg-card-grad card-edge p-4",
        isMvp ? "border-gold/40" : "border-primary/30",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span
            className={cn(
              "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border",
              isMvp
                ? "border-gold/40 bg-gold/15 text-gold"
                : "border-primary/40 bg-primary/15 text-primary",
            )}
          >
            {isMvp ? (
              <Crown className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Medal className="h-5 w-5" aria-hidden="true" />
            )}
          </span>
          <div className="min-w-0">
            <p className="text-display text-base font-bold text-foreground">
              {award.label}
            </p>
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
              {isMvp ? "Series winner" : "Series loser"}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <TeamLogo
            name={teamName}
            abbreviation={teamAbbrev}
            logoUrl={logoUrl}
            color={color}
            size="sm"
          />
          <span className="text-sm font-semibold text-foreground">
            {teamAbbrev}
          </span>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        {slug ? (
          <Link
            to={`/players/${slug}`}
            className="text-lg font-bold text-primary hover:underline"
          >
            {name}
          </Link>
        ) : (
          <span className="text-lg font-bold text-foreground">{name}</span>
        )}
        <span className="text-xs text-muted">
          contribution {award.contribution.toFixed(3)}
        </span>
      </div>

      <p className="mt-2 text-sm text-secondary">{summary}</p>

      <Accordion type="single" collapsible className="mt-2">
        <AccordionItem value="how" className="border-b-0">
          <AccordionTrigger className="py-2 text-xs font-semibold text-muted hover:no-underline">
            <span className="inline-flex items-center gap-1.5">
              <Info className="h-3.5 w-3.5" aria-hidden="true" /> How this is
              calculated
            </span>
          </AccordionTrigger>
          <AccordionContent className="text-xs text-muted">
            <ul className="space-y-1">
              {details.map((d) => (
                <li key={d} className="leading-relaxed">
                  {d}
                </li>
              ))}
            </ul>
            {tiebreaker && (
              <p className="mt-2 text-warning">
                Tiebreaker: {tiebreaker}. Scores were tied at the top.
              </p>
            )}
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </div>
  );
}

export function SeriesAwardsSection({
  awards,
  indexes,
}: {
  awards: {
    mvp: SeriesAward | null;
    svp: SeriesAward | null;
    reason: string | null;
  };
  indexes: SnapshotIndexes;
}) {
  if (!awards.mvp && !awards.svp) {
    return (
      <div className="rounded-lg border border-border bg-card-2/40 p-4 text-center">
        <p className="text-sm font-medium text-foreground">
          Series awards unavailable
        </p>
        {awards.reason && (
          <p className="mt-1 text-xs text-muted">{awards.reason}</p>
        )}
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <h3 className="text-display text-sm font-bold text-foreground">
        Series Awards
      </h3>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {awards.mvp && <AwardCard award={awards.mvp} indexes={indexes} />}
        {awards.svp && <AwardCard award={awards.svp} indexes={indexes} />}
      </div>
      <p className="text-[10px] text-muted">
        Series MVP/SVP are derived statistics, not an official database award.
        They use cumulative series totals and the official series result.
      </p>
    </div>
  );
}

export default SeriesAwardsSection;
