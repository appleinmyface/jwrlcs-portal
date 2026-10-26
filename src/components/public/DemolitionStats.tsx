/**
 * DemolitionStats — public demolition statistics display.
 *
 * Pure presentational component consuming the demolition aggregate selectors
 * from @/lib/league/demolitionStats. Shows per-player / per-team demolitions
 * inflicted, taken, per-game averages, differential, and coverage ("Demo data:
 * N of M games"). No network — callers pass computed aggregates + indexes.
 *
 * Null/zero/coverage semantics (required by the integration spec):
 *   - A verified value is shown as a number; `0` is a real zero (shown as 0).
 *   - `null` (no verified samples) is shown as "—" (Unavailable), never 0.
 *   - Averages divide by games with a verified sample for THAT metric.
 *   - Differential uses games where BOTH metrics are available.
 *   - Coverage shows "games with verified data" vs "total eligible games".
 *
 * The table scrolls horizontally inside its container on narrow viewports;
 * the page retains ≥12px side gutters via the parent layout. No raw parser
 * JSON, account IDs, or exclusion audit details are shown — only the public
 * normalized aggregates.
 */
import { useMemo } from "react";
import type { SnapshotIndexes } from "@/lib/supabase/publicSnapshotTypes";
import {
  computeAllPlayerDemolitionAggregates,
  computeAllTeamDemolitionAggregates,
  type PlayerDemolitionAggregates,
  type TeamDemolitionAggregates,
} from "@/lib/league/demolitionStats";
import {
  teamNameForSeasonTeam,
  playerDisplayName,
} from "@/lib/league/publicStats";

/** Format a nullable count: null → "—"; 0 → "0"; n → string. */
function fmtCount(v: number | null): string {
  if (v == null) return "—";
  return v.toLocaleString();
}

/** Format a nullable average to two decimals; null → "—". */
function fmtAvg(v: number | null): string {
  if (v == null) return "—";
  return v.toFixed(2);
}

/** Coverage label: "N of M games" — N is verified-sample count, M is eligible. */
function fmtCoverage(verified: number, eligible: number): string {
  if (eligible === 0) return "—";
  return `${verified} of ${eligible} game${eligible === 1 ? "" : "s"}`;
}

export function DemolitionPlayerTable({
  aggregates,
  indexes,
}: {
  aggregates: PlayerDemolitionAggregates[];
  indexes: SnapshotIndexes;
}) {
  const rows = useMemo(
    () =>
      aggregates
        .filter((a) => a.gamesWithVerifiedData > 0)
        .sort(
          (a, b) =>
            (b.demolitionsInflicted ?? -1) - (a.demolitionsInflicted ?? -1) ||
            (b.demolitionsTaken ?? -1) - (a.demolitionsTaken ?? -1),
        ),
    [aggregates],
  );

  if (rows.length === 0) {
    return (
      <p className="px-3 py-4 text-sm text-muted">
        No verified demolition data available this season.
      </p>
    );
  }

  return (
    <div className="scroll-x overflow-x-auto rounded-lg border border-border bg-card-grad">
      <table className="w-full min-w-[680px] text-sm">
        <thead className="bg-card-2 text-left text-xs uppercase tracking-wide text-muted">
          <tr>
            <th scope="col" className="px-3 py-2.5 font-semibold">
              Player
            </th>
            <th scope="col" className="px-3 py-2.5 text-right font-semibold">
              Demos Inflicted
            </th>
            <th scope="col" className="px-3 py-2.5 text-right font-semibold">
              Demos Taken
            </th>
            <th scope="col" className="px-3 py-2.5 text-right font-semibold">
              Inflicted/Game
            </th>
            <th scope="col" className="px-3 py-2.5 text-right font-semibold">
              Taken/Game
            </th>
            <th scope="col" className="px-3 py-2.5 text-right font-semibold">
              Diff
            </th>
            <th scope="col" className="px-3 py-2.5 text-center font-semibold">
              Coverage
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/50">
          {rows.map((a) => {
            const name = playerDisplayName(a.playerId, indexes);
            return (
              <tr key={a.playerId} className="hover:bg-muted/20">
                <td className="px-3 py-2 font-medium text-foreground">
                  {name}
                </td>
                <td className="px-3 py-2 text-right tnum text-foreground">
                  {fmtCount(a.demolitionsInflicted)}
                </td>
                <td className="px-3 py-2 text-right tnum text-secondary">
                  {fmtCount(a.demolitionsTaken)}
                </td>
                <td className="px-3 py-2 text-right tnum text-secondary">
                  {fmtAvg(a.avgInflicted)}
                </td>
                <td className="px-3 py-2 text-right tnum text-secondary">
                  {fmtAvg(a.avgTaken)}
                </td>
                <td className="px-3 py-2 text-right tnum text-secondary">
                  {fmtCount(a.demolitionDifferential)}
                </td>
                <td className="px-3 py-2 text-center text-xs text-muted">
                  {fmtCoverage(a.gamesWithVerifiedData, a.totalEligibleGames)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function DemolitionTeamTable({
  aggregates,
  indexes,
}: {
  aggregates: TeamDemolitionAggregates[];
  indexes: SnapshotIndexes;
}) {
  const rows = useMemo(
    () =>
      aggregates
        .filter((a) => a.gamesWithVerifiedData > 0)
        .sort(
          (a, b) =>
            (b.demolitionsInflicted ?? -1) - (a.demolitionsInflicted ?? -1) ||
            (b.demolitionsTaken ?? -1) - (a.demolitionsTaken ?? -1),
        ),
    [aggregates],
  );

  if (rows.length === 0) {
    return (
      <p className="px-3 py-4 text-sm text-muted">
        No verified demolition data available this season.
      </p>
    );
  }

  return (
    <div className="scroll-x overflow-x-auto rounded-lg border border-border bg-card-grad">
      <table className="w-full min-w-[680px] text-sm">
        <thead className="bg-card-2 text-left text-xs uppercase tracking-wide text-muted">
          <tr>
            <th scope="col" className="px-3 py-2.5 font-semibold">
              Team
            </th>
            <th scope="col" className="px-3 py-2.5 text-right font-semibold">
              Demos Inflicted
            </th>
            <th scope="col" className="px-3 py-2.5 text-right font-semibold">
              Demos Taken
            </th>
            <th scope="col" className="px-3 py-2.5 text-right font-semibold">
              Inflicted/Game
            </th>
            <th scope="col" className="px-3 py-2.5 text-right font-semibold">
              Taken/Game
            </th>
            <th scope="col" className="px-3 py-2.5 text-right font-semibold">
              Diff
            </th>
            <th scope="col" className="px-3 py-2.5 text-center font-semibold">
              Coverage
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/50">
          {rows.map((a) => {
            const name = teamNameForSeasonTeam(a.seasonTeamId, indexes);
            return (
              <tr key={a.seasonTeamId} className="hover:bg-muted/20">
                <td className="px-3 py-2 font-medium text-foreground">
                  {name}
                </td>
                <td className="px-3 py-2 text-right tnum text-foreground">
                  {fmtCount(a.demolitionsInflicted)}
                </td>
                <td className="px-3 py-2 text-right tnum text-secondary">
                  {fmtCount(a.demolitionsTaken)}
                </td>
                <td className="px-3 py-2 text-right tnum text-secondary">
                  {fmtAvg(a.avgInflicted)}
                </td>
                <td className="px-3 py-2 text-right tnum text-secondary">
                  {fmtAvg(a.avgTaken)}
                </td>
                <td className="px-3 py-2 text-right tnum text-secondary">
                  {fmtCount(a.demolitionDifferential)}
                </td>
                <td className="px-3 py-2 text-center text-xs text-muted">
                  {fmtCoverage(a.gamesWithVerifiedData, a.totalEligibleGames)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Section wrapper rendering both player and team demolition tables from the
 * public snapshot. Only players/teams with verified samples are shown; the
 * rest are omitted (never zero-filled). Returns null when there is no verified
 * demolition data at all.
 */
export function DemolitionStatsSection({
  snapshot,
  indexes,
}: {
  snapshot: import("@/lib/supabase/publicSnapshotTypes").PublicSnapshot;
  indexes: SnapshotIndexes;
}) {
  const playerAggs = useMemo(
    () => computeAllPlayerDemolitionAggregates(snapshot, indexes),
    [snapshot, indexes],
  );
  const teamAggs = useMemo(
    () => computeAllTeamDemolitionAggregates(snapshot, indexes),
    [snapshot, indexes],
  );

  const hasPlayerData = playerAggs.some((a) => a.gamesWithVerifiedData > 0);
  const hasTeamData = teamAggs.some((a) => a.gamesWithVerifiedData > 0);
  if (!hasPlayerData && !hasTeamData) return null;

  return (
    <section className="space-y-6">
      <div>
        <h2 className="text-display text-lg font-bold text-foreground">
          Demolitions — Players
        </h2>
        <p className="mt-0.5 text-xs text-muted">
          Verified demolition counts from parser 0.3.0. Averages use games with
          a verified sample for each metric; differential uses games where both
          are available. Coverage shows verified vs eligible games.
        </p>
      </div>
      <DemolitionPlayerTable aggregates={playerAggs} indexes={indexes} />
      {hasTeamData && (
        <>
          <div>
            <h2 className="text-display text-lg font-bold text-foreground">
              Demolitions — Teams
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              Team totals require complete participant coverage for the metric
              in each game; partial games are skipped for that metric (never
              shown as a complete total).
            </p>
          </div>
          <DemolitionTeamTable aggregates={teamAggs} indexes={indexes} />
        </>
      )}
    </section>
  );
}
