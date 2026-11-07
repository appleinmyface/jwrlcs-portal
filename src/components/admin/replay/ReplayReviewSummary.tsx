/**
 * ReplayReviewSummary — sticky desktop summary / collapsible mobile summary.
 *
 * Shows selected match, parsed games, current mapped series score, team
 * mappings completed, player identities mapped, warnings acknowledged, and
 * overall readiness. On desktop it is a sticky sidebar; on mobile it is a
 * collapsible panel above the steps.
 *
 * The Import Series button is enabled only when the review is complete
 * (canImport). It opens the confirmation dialog via onImport — the same handler
 * used by the main final-review button. The atomic Supabase import is performed
 * by a single rpc() call after confirmation; no direct table inserts happen
 * here.
 */
import { useState } from "react";
import {
  CheckCircle2,
  AlertTriangle,
  ChevronDown,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import type { ParseSeriesResponse, ReplayGame } from "@/lib/replay/types";
import type { SeasonTeamOption } from "@/lib/supabase/schedule";
import { isWholeNonnegative, type SeriesGame } from "@/lib/replay/mixedSeries";
import {
  computeReadiness,
  computeSeriesScore,
  countOverrides,
  countReviewCategories,
  countWarningGroups,
  type GameReviewState,
  type ReviewSummaryInput,
} from "./reviewHelpers";

export interface ReplayReviewSummaryProps {
  input: ReviewSummaryInput;
  homeName: string;
  awayName: string;
  homeSeasonTeamId: string | null;
  awaySeasonTeamId: string | null;
  matchCode: string;
  bestOf: number;
  response: ParseSeriesResponse;
  games: ReplayGame[];
  gameStates: Record<number, GameReviewState>;
  home: SeasonTeamOption | undefined;
  away: SeasonTeamOption | undefined;
  onImport: () => void;
  importing: boolean;
  canImport: boolean;
  importError: string | null;
  /** Ordered mixed series (replay + manual). Single source of truth. */
  series?: SeriesGame[];
  /**
   * Series score over the authoritative mixed series. When provided it
   * overrides the parser-response score (a CSV-only series has zero replay
   * games, so the parser score is always 0–0). Falls back to the parser
   * score when null (replay-only series).
   */
  seriesScore?: { home: number; away: number } | null;
}

export function ReplayReviewSummary({
  input,
  homeName,
  awayName,
  homeSeasonTeamId,
  awaySeasonTeamId,
  matchCode,
  bestOf,
  games,
  gameStates,
  onImport,
  importing,
  canImport,
  importError,
  series,
  seriesScore,
}: ReplayReviewSummaryProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { ready, blockers } = computeReadiness(input);

  // Series-aware counts from the AUTHORITATIVE mixed series when present. A
  // CSV-only series has zero replay games, so the parser-response counts are
  // empty; the mixed series carries the real manual-game counts instead.
  const replayCount =
    series?.filter((s) => s.kind === "replay").length ?? games.length;
  const manualCount = series?.filter((s) => s.kind === "manual").length ?? 0;
  const totalCount = series?.length ?? games.length;
  const playerStatRows = series
    ? series.reduce(
        (n, sg) =>
          sg.kind === "manual" ? n + sg.manual.players.length : n + 6,
        0,
      )
    : games.length * 6;

  // Score: the mixed-series score overrides the parser score when provided so
  // a CSV-only series shows its real mapped score (e.g. NBD Esports 2–4
  // Eternity) instead of 0–0.
  const score =
    seriesScore ??
    computeSeriesScore(games, gameStates, homeSeasonTeamId, awaySeasonTeamId);

  // Replay-only progress: hidden when no replay games exist (CSV-only series)
  // so the summary shows actionable manual-game status instead of empty
  // replay-only counters.
  const hasReplayGames = replayCount > 0;

  const teamMapped = games.filter((g) => {
    const st = gameStates[g.game_number];
    return (
      st &&
      st.blueSeasonTeamId &&
      st.orangeSeasonTeamId &&
      st.blueSeasonTeamId !== st.orangeSeasonTeamId
    );
  }).length;
  const overrides = countOverrides(games, gameStates);
  const warningGroups = countWarningGroups(
    input.response,
    gameStates,
    input.seriesWarnings,
  );
  const seriesAcked = warningGroups.acknowledged;
  const totalWarnings = warningGroups.total;
  const unackedWarnings = warningGroups.unacknowledged;

  // Separate participants, spectators, other-excluded, and unassigned entries
  // so the summary distinguishes them. "Participants mapped" counts only real
  // participants (observed blue/orange car, not excluded/spectator) mapped to a
  // stable JWRLCS player UUID; the denominator is six per game, not the raw
  // entry count. Spectators and other excluded entries never count toward the
  // mapped-total denominator. An unreviewed unassigned entry remains a visible
  // blocker even when its account is mapped.
  const reviewCategories = countReviewCategories(games, gameStates);
  const expectedParticipants = games.length * 6;
  const spectators = reviewCategories.spectators;
  const otherExcluded = reviewCategories.otherExcluded;
  const unassigned = reviewCategories.unassigned;

  const content = (
    <div className="space-y-3">
      <div className="rounded-md border border-border bg-card-2 p-3">
        <p className="text-[10px] uppercase tracking-wide text-muted">
          Selected match
        </p>
        <p className="truncate text-sm font-semibold text-foreground">
          {homeName} vs {awayName}
        </p>
        <p className="text-[11px] text-muted">
          {matchCode} · Best-of-{bestOf}
        </p>
      </div>

      <dl className="grid grid-cols-2 gap-2 text-xs">
        <SummaryStat label="Total games" value={totalCount} />
        <SummaryStat label="Manual games" value={manualCount} />
        <SummaryStat label="Replay games" value={replayCount} />
        <SummaryStat
          label="Player stat rows"
          value={playerStatRows}
          tone="gold"
        />
        {hasReplayGames ? (
          <>
            <SummaryStat
              label="Team mappings"
              value={teamMapped}
              total={games.length}
              tone={teamMapped >= games.length ? "success" : "warning"}
            />
            <SummaryStat
              label="Participants mapped"
              value={reviewCategories.participantsMapped}
              total={expectedParticipants}
              tone={
                reviewCategories.participantsMapped >= expectedParticipants
                  ? "success"
                  : "warning"
              }
            />
            <SummaryStat
              label="Spectators"
              value={spectators}
              tone={spectators > 0 ? "purple" : "muted"}
            />
            <SummaryStat
              label="Other excluded"
              value={otherExcluded}
              tone={otherExcluded > 0 ? "warning" : "muted"}
            />
          </>
        ) : (
          <SummaryStat label="Replay-only mapping" value={0} notApplicable />
        )}
        <SummaryStat
          label="Warnings acked"
          value={seriesAcked}
          total={totalWarnings}
          tone={seriesAcked >= totalWarnings ? "success" : "warning"}
        />
        <SummaryStat
          label="Unacked warnings"
          value={unackedWarnings}
          tone={unackedWarnings > 0 ? "warning" : "success"}
        />
      </dl>

      {unassigned > 0 && (
        <div className="rounded-md border border-warning/30 bg-warning/10 p-3">
          <p className="text-xs font-semibold text-warning">
            Unassigned entries: {unassigned} — review required.
          </p>
          <p className="mt-0.5 text-[11px] text-secondary">
            Mark each unassigned entry as a spectator or map it to a player
            before importing. Acknowledging warnings alone does not resolve it.
          </p>
        </div>
      )}

      <div className="rounded-md border border-border bg-card-2 p-3">
        <p className="text-[10px] uppercase tracking-wide text-muted">
          Mapped series score
        </p>
        <div className="mt-1 flex items-center justify-between">
          <span className="truncate text-xs text-secondary">{homeName}</span>
          <span className="text-display text-lg font-bold text-foreground">
            {score.home} – {score.away}
          </span>
          <span className="truncate text-xs text-secondary">{awayName}</span>
        </div>
      </div>

      {importError && (
        <Alert variant="destructive">
          <AlertDescription className="text-xs">{importError}</AlertDescription>
        </Alert>
      )}

      {blockers.length > 0 ? (
        <div className="space-y-1 rounded-md border border-warning/30 bg-warning/10 p-3">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-warning">
            <AlertTriangle className="h-3.5 w-3.5" /> Not ready to import
          </p>
          <ul className="list-disc space-y-0.5 pl-5 text-[11px] text-secondary">
            {blockers.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="flex items-center gap-1.5 rounded-md border border-success/30 bg-success/10 p-3 text-xs font-semibold text-success">
          <CheckCircle2 className="h-3.5 w-3.5" /> Review complete
        </div>
      )}

      <p className="text-[11px] text-muted">
        Creates the reviewed games and statistics and finalizes this match.
      </p>

      <Button
        type="button"
        onClick={onImport}
        disabled={!canImport || importing}
        className="touch-target w-full"
      >
        {importing ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" /> Importing Series…
          </>
        ) : (
          "Import Series"
        )}
      </Button>
    </div>
  );

  return (
    <>
      {/* Desktop sticky sidebar */}
      <aside className="hidden lg:block">
        <div className="space-y-3 rounded-lg border border-border bg-card-grad card-edge p-4 lg:sticky lg:top-20">
          <h3 className="text-display text-sm font-bold text-foreground">
            Review Summary
          </h3>
          {content}
        </div>
      </aside>

      {/* Mobile collapsible */}
      <div className="lg:hidden">
        <button
          type="button"
          onClick={() => setMobileOpen((o) => !o)}
          className="flex w-full items-center justify-between rounded-lg border border-border bg-card-grad card-edge px-4 py-3 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-expanded={mobileOpen}
        >
          <span className="text-display text-sm font-bold text-foreground">
            Review Summary
          </span>
          <span className="flex items-center gap-2 text-xs">
            {ready ? (
              <span className="text-success">Ready</span>
            ) : (
              <span className="text-warning">{blockers.length} blocker(s)</span>
            )}
            <ChevronDown
              className={`h-4 w-4 transition-transform ${
                mobileOpen ? "rotate-180" : ""
              }`}
            />
          </span>
        </button>
        {mobileOpen && (
          <div className="mt-2 rounded-lg border border-border bg-card-grad card-edge p-4">
            {content}
          </div>
        )}
      </div>
    </>
  );
}

function SummaryStat({
  label,
  value,
  total,
  tone,
  notApplicable,
}: {
  label: string;
  value: number;
  total?: number;
  tone?: "success" | "warning" | "gold" | "purple" | "muted";
  notApplicable?: boolean;
}) {
  const color =
    tone === "success"
      ? "text-success"
      : tone === "warning"
        ? "text-warning"
        : tone === "gold"
          ? "text-gold"
          : tone === "purple"
            ? "text-purple"
            : tone === "muted"
              ? "text-muted"
              : "text-foreground";
  if (notApplicable) {
    return (
      <div className="rounded-md border border-dashed border-border bg-card-2/60 px-2 py-1.5 opacity-70">
        <dt className="text-[10px] uppercase tracking-wide text-muted">
          {label}
        </dt>
        <dd className="text-display text-sm font-bold text-muted">N/A</dd>
        <p className="text-[9px] text-muted">No replay games.</p>
      </div>
    );
  }
  return (
    <div className="rounded-md border border-border bg-card-2 px-2 py-1.5">
      <dt className="text-[10px] uppercase tracking-wide text-muted">
        {label}
      </dt>
      <dd className={`text-display text-lg font-bold ${color}`}>
        {value}
        {total !== undefined ? `/${total}` : ""}
      </dd>
    </div>
  );
}
