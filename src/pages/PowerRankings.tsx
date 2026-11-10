/**
 * Power Rankings — live Supabase automated team rankings.
 *
 * Reads published power_ranking_editions + entries. The browser never
 * calculates or writes authoritative Power Scores — it only reads the stored
 * automated snapshot. Changing the edition shows the historical snapshot for
 * that edition, not a recalculation. Rank movement uses ▲/▼/—/NEW with
 * positive/negative/neutral colors plus text (never color alone).
 *
 * Power-ranking query failure is supplemental and never blanks the rest of
 * the portal (handled at the hook level).
 */
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import PageHeader from "@/components/common/PageHeader";
import EmptyState from "@/components/common/EmptyState";
import LoadingSkeleton from "@/components/common/LoadingSkeleton";
import ErrorState from "@/components/common/ErrorState";
import TeamLogo from "@/components/common/TeamLogo";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  ChevronDown,
  TrendingUp,
  TrendingDown,
  Minus,
  Sparkles,
  Trophy,
  Info,
  AlertTriangle,
} from "lucide-react";
import { usePublicSnapshot } from "@/lib/usePublicSnapshot";
import {
  usePowerRankings,
  pickPublicDisplayEdition,
} from "@/lib/usePowerRankings";
import {
  resolveRankingEdition,
  fmtPowerScore,
  fmtPerGame,
  fmtRankPct,
  type ResolvedRankingEntry,
  type RankMovement,
} from "@/lib/league/powerRankingSelectors";
import { rankingTypeOf } from "@/lib/supabase/powerRankings";
import { PRESEASON_METHOD_EXPLANATION } from "@/lib/league/preseasonRanking";
import { cn } from "@/lib/utils";

function MovementBadge({
  movement,
  delta,
}: {
  movement: RankMovement;
  delta: number;
}) {
  if (movement === "up") {
    return (
      <span className="inline-flex items-center gap-0.5 rounded-full border border-success/30 bg-success/15 px-1.5 py-0.5 text-[10px] font-semibold text-success">
        <TrendingUp className="h-3 w-3" aria-hidden="true" /> ▲ {delta}
      </span>
    );
  }
  if (movement === "down") {
    return (
      <span className="inline-flex items-center gap-0.5 rounded-full border border-destructive/30 bg-destructive/10 px-1.5 py-0.5 text-[10px] font-semibold text-destructive">
        <TrendingDown className="h-3 w-3" aria-hidden="true" /> ▼ {delta}
      </span>
    );
  }
  if (movement === "new") {
    return (
      <span className="inline-flex items-center gap-0.5 rounded-full border border-primary/30 bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
        <Sparkles className="h-3 w-3" aria-hidden="true" /> NEW
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-0.5 rounded-full border border-border bg-muted/30 px-1.5 py-0.5 text-[10px] font-semibold text-muted">
      <Minus className="h-3 w-3" aria-hidden="true" /> —
    </span>
  );
}

function rankAccent(rank: number): string {
  if (rank === 1) return "border-gold/40 bg-gold/[0.07]";
  if (rank === 2) return "border-muted/40 bg-muted/10";
  if (rank === 3) return "border-warning/30 bg-warning/10";
  return "border-border bg-card-grad";
}

function formatRankingDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? "—"
    : d.toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
      });
}

function TopThreeCard({ e }: { e: ResolvedRankingEntry }) {
  return (
    <div
      className={cn(
        "card-edge flex flex-col items-center gap-3 rounded-lg border p-5 text-center",
        rankAccent(e.rank),
      )}
    >
      <span className="text-display text-3xl font-bold tnum text-foreground">
        {e.rank === 1 && (
          <Trophy className="h-7 w-7 text-gold" aria-label={`Rank ${e.rank}`} />
        )}
        {e.rank !== 1 && e.rank}
      </span>
      <TeamLogo
        name={e.teamName}
        abbreviation={e.abbrev}
        logoUrl={e.logoUrl}
        color={e.color}
        size="lg"
      />
      <div className="min-w-0">
        <p className="truncate text-display text-base font-bold text-foreground">
          {e.teamName}
        </p>
        <p className="text-xs text-muted tnum">
          {e.entry.series_wins ?? 0}–{e.entry.series_losses ?? 0} series ·{" "}
          {e.entry.games_wins ?? 0}–{e.entry.games_losses ?? 0} games
        </p>
      </div>
      <p className="text-display text-xl font-bold tnum text-primary">
        {fmtPowerScore(e.powerScore)}
      </p>
      <MovementBadge movement={e.movement} delta={e.rankDelta} />
    </div>
  );
}

function StatRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between border-b border-border/40 py-1.5 last:border-0">
      <span className="text-xs text-muted">{label}</span>
      <span className="text-xs font-semibold tnum text-foreground">
        {value}
      </span>
    </div>
  );
}

function EntryBreakdown({ e }: { e: ResolvedRankingEntry }) {
  return (
    <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2">
      <div>
        <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-muted">
          Per-Game Metrics
        </p>
        <StatRow
          label="Goals For / Game"
          value={fmtPerGame(e.entry.goals_per_game)}
        />
        <StatRow
          label="Goals Against / Game"
          value={fmtPerGame(e.entry.goals_against_per_game)}
        />
        <StatRow
          label="Goal Diff / Game"
          value={fmtPerGame(e.entry.goal_differential_per_game)}
        />
        <StatRow
          label="Team Score / Game"
          value={fmtPerGame(e.entry.team_score_per_game)}
        />
        <StatRow
          label="Assists / Game"
          value={fmtPerGame(e.entry.assists_per_game)}
        />
        <StatRow
          label="Saves / Game"
          value={fmtPerGame(e.entry.saves_per_game)}
        />
        <StatRow
          label="Shots / Game"
          value={fmtPerGame(e.entry.shots_per_game)}
        />
        <StatRow
          label="Shooting %"
          value={fmtRankPct(e.entry.shooting_percentage)}
        />
        <StatRow
          label="Strength of Schedule"
          value={fmtPerGame(e.entry.strength_of_schedule)}
        />
      </div>
      <div>
        <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-muted">
          Series & Games
        </p>
        <StatRow
          label="Series Played"
          value={String(e.entry.series_played ?? 0)}
        />
        <StatRow
          label="Series W–L"
          value={`${e.entry.series_wins ?? 0}–${e.entry.series_losses ?? 0}`}
        />
        <StatRow
          label="Series Win %"
          value={fmtRankPct(e.entry.series_win_pct)}
        />
        <StatRow
          label="Games Played"
          value={String(e.entry.games_played ?? 0)}
        />
        <StatRow
          label="Games W–L"
          value={`${e.entry.games_wins ?? 0}–${e.entry.games_losses ?? 0}`}
        />
        <StatRow label="Game Win %" value={fmtRankPct(e.entry.game_win_pct)} />
        <StatRow label="Goals For" value={String(e.entry.goals_for ?? 0)} />
        <StatRow
          label="Goals Against"
          value={String(e.entry.goals_against ?? 0)}
        />
        <StatRow
          label="Goal Differential"
          value={String(e.entry.goal_differential ?? 0)}
        />
        <StatRow
          label="Stat Coverage"
          value={
            e.entry.stat_coverage != null
              ? `${Math.round(e.entry.stat_coverage * 100)}%`
              : "—"
          }
        />
      </div>
      {e.rationale && (
        <div className="sm:col-span-2">
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted">
            Automated Rationale
          </p>
          <p className="text-xs text-secondary">{e.rationale}</p>
        </div>
      )}
      {Object.keys(e.componentScores).length > 0 && (
        <div className="sm:col-span-2">
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted">
            Component Scores
          </p>
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(e.componentScores).map(([k, v]) => (
              <span
                key={k}
                className="rounded border border-border bg-card-2 px-1.5 py-0.5 text-[10px] tnum text-muted"
              >
                {k}: {v.toFixed(2)}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function PowerRankings() {
  const {
    snapshot,
    indexes,
    isLoading: snapLoading,
    isError: snapError,
  } = usePublicSnapshot();
  const { editions, isLoading, isError, error, isEmpty } = usePowerRankings(
    snapshot?.selectedSeasonId ?? undefined,
  );
  const [selectedEditionId, setSelectedEditionId] = useState<string>("");

  const resolved = useMemo(() => {
    if (!indexes || editions.length === 0) return null;
    const edition =
      (selectedEditionId
        ? editions.find((e) => e.id === selectedEditionId)
        : null) ?? pickPublicDisplayEdition(editions);
    if (!edition) return null;
    return resolveRankingEdition(edition, indexes, snapshot ?? undefined);
  }, [editions, selectedEditionId, indexes, snapshot]);

  if (snapLoading || isLoading) return <LoadingSkeleton rows={6} />;
  if (snapError) return <ErrorState message="Unable to load league data." />;
  if (isError)
    return <ErrorState message={error ?? "Unable to load power rankings."} />;
  if (isEmpty || !resolved)
    return (
      <div>
        <PageHeader
          title="Power Rankings"
          description="Weekly team rankings, calculated automatically from published match and game statistics."
        />
        <EmptyState
          title="No rankings published yet"
          message="Published power rankings will appear here once they are generated and published by the league."
        />
      </div>
    );

  const {
    ranked,
    notRanked,
    methodology,
    calculationVersion,
    edition,
    rankingType,
  } = resolved;
  const seasonName =
    snapshot?.seasons.find((s) => s.id === snapshot.selectedSeasonId)?.name ??
    "Season 8";
  const isPreseason = rankingType === "preseason";
  const typeLabel = isPreseason ? "Preseason" : "Regular Season";
  const description = isPreseason
    ? "Preseason team rankings based on the combined official MMR of active starters. This is a forecast — not a match-performance ranking."
    : "Statistics-only weekly team rankings, calculated automatically from published match and game statistics. No human voting or manual team ordering is used.";

  return (
    <div>
      <PageHeader
        title={`${seasonName} Power Rankings`}
        description={description}
        actions={
          editions.length > 1 ? (
            <Select value={edition.id} onValueChange={setSelectedEditionId}>
              <SelectTrigger
                className="h-9 w-full sm:w-56"
                aria-label="Select power ranking edition"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {editions.map((e) => {
                  const isPre = rankingTypeOf(e) === "preseason";
                  return (
                    <SelectItem key={e.id} value={e.id}>
                      {isPre
                        ? "Preseason"
                        : e.edition_number
                          ? `Week ${e.edition_number}`
                          : "Edition"}{" "}
                      — {formatRankingDate(e.ranking_date)}
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          ) : undefined
        }
      />

      <div className="mb-5 flex flex-wrap items-center gap-2">
        <span
          className={cn(
            "rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide",
            isPreseason
              ? "border-purple/30 bg-purple/10 text-purple"
              : "border-primary/30 bg-primary/10 text-primary",
          )}
        >
          {typeLabel}
        </span>
        <p className="text-xs text-muted">
          Published{" "}
          {formatRankingDate(edition.published_at ?? edition.ranking_date)}
          {!isPreseason && ` · Calculation version ${calculationVersion}`}
          {!isPreseason &&
            (edition.period_end ?? edition.ranking_date) &&
            ` · Statistics through ${formatRankingDate(
              edition.period_end ?? edition.ranking_date,
            )}`}
        </p>
      </div>

      {/* Methodology panel */}
      <Accordion type="single" collapsible className="mb-6">
        <AccordionItem
          value="methodology"
          className="rounded-lg border border-border bg-card-grad px-4"
        >
          <AccordionTrigger className="text-sm font-semibold text-foreground hover:no-underline">
            <span className="flex items-center gap-2">
              <Info className="h-4 w-4 text-primary" aria-hidden="true" />
              {isPreseason
                ? "How Preseason Rankings Work"
                : "How Power Rankings Work"}
            </span>
          </AccordionTrigger>
          <AccordionContent className="text-sm text-secondary">
            {isPreseason ? (
              <p className="mb-3">{PRESEASON_METHOD_EXPLANATION}</p>
            ) : (
              <>
                <p className="mb-3">
                  These rankings are calculated automatically from published
                  match and game statistics. No human voting or manual team
                  ordering is used.
                </p>
                <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-muted">
                  Formula weights
                </p>
                <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                  {methodology.map((m) => (
                    <li
                      key={m.key}
                      className="flex items-center justify-between border-b border-border/40 py-1 text-xs"
                    >
                      <span className="text-secondary">{m.label}</span>
                      <span className="font-semibold tnum text-foreground">
                        {m.weight}%
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </AccordionContent>
        </AccordionItem>
      </Accordion>

      {ranked.length === 0 ? (
        <EmptyState
          title="No eligible teams yet"
          message="Teams will be ranked once they have completed eligible matches."
        />
      ) : (
        <>
          {/* Top three */}
          <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
            {ranked.slice(0, 3).map((e) => (
              <TopThreeCard key={e.entry.id} e={e} />
            ))}
          </div>

          {/* Full ranking table (desktop) */}
          <div className="hidden overflow-x-auto rounded-lg border border-border bg-card-grad lg:block">
            <table className="w-full min-w-[960px] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-[10px] uppercase tracking-wide text-muted">
                  <th className="px-3 py-2.5">Rank</th>
                  <th className="px-3 py-2.5">Team</th>
                  <th className="px-3 py-2.5 text-right">Power Score</th>
                  <th className="px-3 py-2.5 text-center">Change</th>
                  <th className="px-3 py-2.5 text-center">Series</th>
                  <th className="px-3 py-2.5 text-center">Games</th>
                  <th className="px-3 py-2.5 text-right">Series Win %</th>
                  <th className="px-3 py-2.5 text-right">Game Win %</th>
                  <th className="px-3 py-2.5 text-right">Goal Diff/Game</th>
                  <th className="px-3 py-2.5 text-right">Score/Game</th>
                  <th className="px-3 py-2.5 text-right">SoS</th>
                </tr>
              </thead>
              <tbody>
                {ranked.map((e) => (
                  <tr
                    key={e.entry.id}
                    className="border-b border-border/40 last:border-0 hover:bg-muted/20"
                  >
                    <td className="px-3 py-2.5 font-bold tnum text-foreground">
                      {e.rank}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <TeamLogo
                          name={e.teamName}
                          abbreviation={e.abbrev}
                          logoUrl={e.logoUrl}
                          color={e.color}
                          size="sm"
                          className="h-6 w-6"
                        />
                        {e.teamSlug ? (
                          <Link
                            to={`/teams/${e.teamSlug}`}
                            className="font-medium text-foreground hover:text-primary"
                          >
                            {e.teamName}
                          </Link>
                        ) : (
                          <span className="font-medium text-foreground">
                            {e.teamName}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-bold tnum text-primary">
                      {fmtPowerScore(e.powerScore)}
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      <MovementBadge
                        movement={e.movement}
                        delta={e.rankDelta}
                      />
                    </td>
                    <td className="px-3 py-2.5 text-center tnum text-secondary">
                      {e.entry.series_wins ?? 0}–{e.entry.series_losses ?? 0}
                    </td>
                    <td className="px-3 py-2.5 text-center tnum text-secondary">
                      {e.entry.games_wins ?? 0}–{e.entry.games_losses ?? 0}
                    </td>
                    <td className="px-3 py-2.5 text-right tnum text-secondary">
                      {fmtRankPct(e.entry.series_win_pct)}
                    </td>
                    <td className="px-3 py-2.5 text-right tnum text-secondary">
                      {fmtRankPct(e.entry.game_win_pct)}
                    </td>
                    <td className="px-3 py-2.5 text-right tnum text-secondary">
                      {fmtPerGame(e.entry.goal_differential_per_game)}
                    </td>
                    <td className="px-3 py-2.5 text-right tnum text-secondary">
                      {fmtPerGame(e.entry.team_score_per_game)}
                    </td>
                    <td className="px-3 py-2.5 text-right tnum text-secondary">
                      {fmtPerGame(e.entry.strength_of_schedule)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="space-y-2 lg:hidden">
            {ranked.map((e) => (
              <div
                key={e.entry.id}
                className={cn(
                  "card-edge rounded-lg border p-3",
                  rankAccent(e.rank),
                )}
              >
                <div className="flex items-center gap-3">
                  <span className="text-display text-xl font-bold tnum text-foreground">
                    {e.rank}
                  </span>
                  <TeamLogo
                    name={e.teamName}
                    abbreviation={e.abbrev}
                    logoUrl={e.logoUrl}
                    color={e.color}
                    size="sm"
                    className="h-8 w-8"
                  />
                  <div className="min-w-0 flex-1">
                    {e.teamSlug ? (
                      <Link
                        to={`/teams/${e.teamSlug}`}
                        className="truncate text-sm font-semibold text-foreground hover:text-primary"
                      >
                        {e.teamName}
                      </Link>
                    ) : (
                      <p className="truncate text-sm font-semibold text-foreground">
                        {e.teamName}
                      </p>
                    )}
                    <p className="text-xs tnum text-muted">
                      {e.entry.series_wins ?? 0}–{e.entry.series_losses ?? 0}{" "}
                      series · {e.entry.games_wins ?? 0}–
                      {e.entry.games_losses ?? 0} games
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-display text-base font-bold tnum text-primary">
                      {fmtPowerScore(e.powerScore)}
                    </p>
                    <MovementBadge movement={e.movement} delta={e.rankDelta} />
                  </div>
                </div>
                <Accordion type="single" collapsible className="mt-2">
                  <AccordionItem value={`m-${e.entry.id}`} className="border-0">
                    <AccordionTrigger className="py-2 text-xs font-medium text-muted hover:no-underline">
                      Full breakdown
                    </AccordionTrigger>
                    <AccordionContent>
                      <EntryBreakdown e={e} />
                    </AccordionContent>
                  </AccordionItem>
                </Accordion>
              </div>
            ))}
          </div>

          {/* Desktop expandable breakdown */}
          <Accordion type="single" collapsible className="mt-4 hidden lg:block">
            {ranked.map((e) => (
              <AccordionItem
                key={`d-${e.entry.id}`}
                value={`d-${e.entry.id}`}
                className="rounded-lg border border-border bg-card-grad px-4"
              >
                <AccordionTrigger className="text-sm font-semibold text-foreground hover:no-underline">
                  <span className="flex items-center gap-2">
                    <ChevronDown className="h-4 w-4 text-muted" />
                    {e.teamName} breakdown
                  </span>
                </AccordionTrigger>
                <AccordionContent>
                  <EntryBreakdown e={e} />
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </>
      )}

      {/* Not yet ranked */}
      {notRanked.length > 0 && (
        <div className="mt-6">
          <h3 className="mb-3 text-display text-sm font-bold text-foreground">
            Not Yet Ranked
          </h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {notRanked.map((e) => (
              <div
                key={e.entry.id}
                className="flex items-center gap-2 rounded-md border border-border bg-card-2 px-3 py-2"
              >
                <AlertTriangle
                  className="h-4 w-4 shrink-0 text-warning"
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1 truncate text-sm text-secondary">
                  {e.teamName}
                </span>
                <span className="text-[10px] text-muted">
                  No eligible games
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
