/**
 * ReplayReview — the review workspace shown after a valid parser response.
 *
 * Five clear sections with visible step navigation:
 *   1. Series Overview
 *   2. Team Mapping
 *   3. Player Mapping
 *   4. Game Statistics
 *   5. Warnings and Final Review
 *
 * State is preserved when moving between sections (all sections read/write the
 * same gameStates + seriesWarnings lifted in AdminReplayImport). The sticky
 * summary panel (desktop sidebar / mobile collapsible) tracks readiness across
 * all sections. The Import Series button is enabled only when the review is
 * complete; it opens a confirmation dialog, after which AdminReplayImport makes
 * a single atomic Supabase rpc() call. No direct table inserts happen here.
 */
import { useMemo, useState } from "react";
import { RotateCcw, Check, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  type ParseSeriesResponse,
  type SeriesWarningItem,
} from "@/lib/replay/types";
import type { SeasonTeamOption } from "@/lib/supabase/schedule";
import type { AdminPlayer } from "@/lib/supabase/playerShared";
import type { ReplayAccountHint } from "@/lib/supabase/replay";
import type { EligiblePlayer } from "@/lib/supabase/statistics";
import { ReplaySeriesOverview } from "./ReplaySeriesOverview";
import { ReplayTeamMapping } from "./ReplayTeamMapping";
import { ReplayPlayerMappingSection } from "./ReplayPlayerMappingSection";
import { ReplayGameStatistics } from "./ReplayGameStatistics";
import { ReplayWarningsReview } from "./ReplayWarningsReview";
import { ReplayReviewSummary } from "./ReplayReviewSummary";
import {
  computeReadiness,
  type GameReviewState,
  type ReviewSummaryInput,
} from "./reviewHelpers";
import {
  computeMixedSeriesScore,
  type SeriesGame,
} from "@/lib/replay/mixedSeries";
import type { PlayerDemoOverrides } from "@/lib/replay/demoOverrides";

export interface ReplayReviewProps {
  response: ParseSeriesResponse;
  home: SeasonTeamOption | undefined;
  away: SeasonTeamOption | undefined;
  homeName: string;
  awayName: string;
  bestOf: number;
  matchCode: string;
  fileCount: number;
  players: AdminPlayer[];
  accounts: ReplayAccountHint[];
  gameStates: Record<number, GameReviewState>;
  onGameChange: (gameNumber: number, next: GameReviewState) => void;
  seriesWarnings: SeriesWarningItem[];
  onSeriesWarningAck: (index: number, ack: boolean) => void;
  onReset: () => void;
  parsing: boolean;
  onImport: () => void;
  importing: boolean;
  canImport: boolean;
  importError: string | null;
  /** Ordered mixed series (replay + manual games). */
  series?: SeriesGame[];
  onSeriesChange?: (next: SeriesGame[]) => void;
  /** Per-game demo overrides keyed by parser game_number then replay_name. */
  demoOverrides?: Record<number, Record<string, PlayerDemoOverrides>>;
  onDemoOverridesChange?: (
    next: Record<number, Record<string, PlayerDemoOverrides>>,
  ) => void;
  /** Team options + eligible players for manual-game entry. */
  teamOptions?: SeasonTeamOption[];
  eligiblePlayers?: EligiblePlayer[];
  defaultBlueId?: string;
  defaultOrangeId?: string;
  onOpenCsvModal?: () => void;
}

const STEPS = [
  { id: 1, label: "Series Overview" },
  { id: 2, label: "Team Mapping" },
  { id: 3, label: "Player Mapping" },
  { id: 4, label: "Game Statistics" },
  { id: 5, label: "Warnings & Final Review" },
] as const;

export function ReplayReview({
  response,
  home,
  away,
  homeName,
  awayName,
  bestOf,
  matchCode,
  fileCount,
  players,
  accounts,
  gameStates,
  onGameChange,
  seriesWarnings,
  onSeriesWarningAck,
  onReset,
  parsing,
  onImport,
  importing,
  canImport,
  importError,
  series,
  onSeriesChange,
  demoOverrides,
  onDemoOverridesChange,
  teamOptions,
  eligiblePlayers,
  defaultBlueId,
  defaultOrangeId,
  onOpenCsvModal,
}: ReplayReviewProps) {
  const [step, setStep] = useState(1);

  const summaryInput: ReviewSummaryInput = useMemo(
    () => ({
      files: [],
      response,
      games: response.games,
      gameStates,
      seriesWarnings,
      bestOf,
      backendReady: true,
      series: series ?? undefined,
    }),
    [response, gameStates, seriesWarnings, bestOf, series],
  );

  const { ready, blockers } = useMemo(
    () => computeReadiness(summaryInput),
    [summaryInput],
  );

  const homeId = home?.id ?? null;
  const awayId = away?.id ?? null;

  const goNext = () => setStep((s) => Math.min(s + 1, STEPS.length));
  const goPrev = () => setStep((s) => Math.max(s - 1, 1));

  // Series-aware counts: the ordered mixed series is authoritative. A CSV-only
  // series has zero replay games; a replay series may have added manual games.
  const replayCount =
    series?.filter((s) => s.kind === "replay").length ?? response.games.length;
  const manualCount = series?.filter((s) => s.kind === "manual").length ?? 0;
  const totalCount = series?.length ?? response.games.length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-display text-xl font-bold text-foreground">
            Review Series
          </h2>
          <p className="text-xs text-muted">
            {homeName} vs {awayName} · Best-of-{bestOf} · {totalCount} game
            {totalCount === 1 ? "" : "s"}: {manualCount} manual
            {manualCount === 1 ? "" : ""}, {replayCount} replay
            {replayCount === 1 ? "" : "s"}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onReset}
          disabled={parsing || importing}
          className="touch-target"
        >
          <RotateCcw className="h-4 w-4" /> Start over
        </Button>
      </div>

      {/* Step navigation */}
      <nav aria-label="Review sections" className="overflow-x-auto">
        <ol className="flex min-w-max gap-1 rounded-lg border border-border bg-card-2 p-1">
          {STEPS.map((s) => {
            const active = step === s.id;
            return (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => setStep(s.id)}
                  className={`flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    active
                      ? "bg-primary text-primary-foreground"
                      : "text-secondary hover:text-foreground"
                  }`}
                  aria-current={active ? "step" : undefined}
                >
                  <span
                    className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] ${
                      active
                        ? "bg-primary-foreground/20 text-primary-foreground"
                        : "bg-muted/40 text-muted"
                    }`}
                  >
                    {s.id}
                  </span>
                  <span className="whitespace-nowrap">{s.label}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-4">
          {step === 1 && (
            <ReplaySeriesOverview
              response={response}
              games={response.games}
              gameStates={gameStates}
              bestOf={bestOf}
              fileCount={fileCount}
              home={home}
              away={away}
              homeName={homeName}
              awayName={awayName}
              matchCode={matchCode}
              seriesWarnings={seriesWarnings}
              series={series}
            />
          )}

          {step === 2 && (
            <ReplayTeamMapping
              games={response.games}
              gameStates={gameStates}
              home={home}
              away={away}
              onChange={onGameChange}
              disabled={parsing || importing}
            />
          )}

          {step === 3 && (
            <ReplayPlayerMappingSection
              response={response}
              games={response.games}
              gameStates={gameStates}
              players={players}
              accounts={accounts}
              onGameChange={onGameChange}
              disabled={parsing || importing}
            />
          )}

          {step === 4 && (
            <ReplayGameStatistics
              games={response.games}
              gameStates={gameStates}
              contractVersion={response.contract_version}
              onGameChange={onGameChange}
              disabled={parsing || importing}
              series={series}
              onSeriesChange={onSeriesChange}
              demoOverrides={demoOverrides}
              onDemoOverridesChange={onDemoOverridesChange}
              teamOptions={teamOptions}
              eligiblePlayers={eligiblePlayers}
              defaultBlueId={defaultBlueId}
              defaultOrangeId={defaultOrangeId}
              bestOf={bestOf}
              onOpenCsvModal={onOpenCsvModal}
            />
          )}

          {step === 5 && (
            <ReplayWarningsReview
              response={response}
              gameStates={gameStates}
              seriesWarnings={seriesWarnings}
              onGameChange={onGameChange}
              onSeriesWarningAck={onSeriesWarningAck}
              ready={ready}
              blockers={blockers}
              parsing={parsing}
              onImport={onImport}
              importing={importing}
              canImport={canImport}
              importError={importError}
            />
          )}

          {/* Step navigation controls */}
          <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={goPrev}
              disabled={step === 1 || parsing || importing}
              className="touch-target"
            >
              <ChevronLeft className="h-4 w-4" /> Previous
            </Button>
            <span className="text-[11px] text-muted">
              Step {step} of {STEPS.length}
            </span>
            {step < STEPS.length ? (
              <Button
                type="button"
                size="sm"
                onClick={goNext}
                disabled={parsing || importing}
                className="touch-target"
              >
                Next <ChevronRight className="h-4 w-4" />
              </Button>
            ) : (
              <span className="flex items-center gap-1 text-xs text-muted">
                <Check className="h-3.5 w-3.5" /> Final step
              </span>
            )}
          </div>
        </div>

        <ReplayReviewSummary
          input={summaryInput}
          homeName={homeName}
          awayName={awayName}
          homeSeasonTeamId={homeId}
          awaySeasonTeamId={awayId}
          matchCode={matchCode}
          bestOf={bestOf}
          response={response}
          games={response.games}
          gameStates={gameStates}
          home={home}
          away={away}
          onImport={onImport}
          importing={importing}
          canImport={canImport}
          importError={importError}
          series={series}
          seriesScore={
            series && series.length > 0
              ? computeMixedSeriesScore(series, gameStates, homeId, awayId)
              : null
          }
        />
      </div>
    </div>
  );
}
