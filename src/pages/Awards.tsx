/**
 * Awards — dedicated public page for the current season's award races.
 *
 * This is the new home for the awards experience that previously lived as a
 * tab on the Stats page. It mounts the REAL `AwardRaceSection` (which runs
 * the real `computePlayerAwardMetrics` + `computeAwardRaces` selectors) so
 * every scoring, eligibility, and selection behavior is identical to the
 * prior Stats-tab experience — only the destination changes.
 *
 * Layout hierarchy (per the migration spec):
 *  1. Page title naming the selected season ("Season 8 Awards") + a short
 *     explanation that these are current-season award races.
 *  2. Featured Regular Season MVP section (full-width).
 *  3. Existing All-Star selections (two group panels).
 *  4. Other individual award races in a consistent grid.
 *  5. Existing team award races (informational here; no fabricated rankings).
 *
 * The page uses the shared public content container, sidebar offset, and
 * gutters via the global Layout shell. Content is centered within the
 * available page area and uses the available width (one column on narrow
 * screens, balanced grid on larger screens). All scoring/eligibility
 * explanations remain available through expandable disclosures inside
 * `AwardRaceSection` so they do not overwhelm the main page.
 *
 * Season context: the page reads the globally selected season via
 * `usePublicSnapshot`, exactly like Stats — changing the season selector
 * updates the awards through the existing season context. Direct loading,
 * refreshing, and browser back/forward navigation work because this is a
 * real route.
 *
 * Pure presentation migration — no scoring, eligibility, or selection logic
 * is duplicated or changed here. The Stats 10-game featured-leaderboard
 * requirement and the substitute award's separate two-game minimum are
 * preserved (they live in the selectors, untouched).
 */
import { usePublicSnapshot } from "@/lib/usePublicSnapshot";
import { AwardRaceSection } from "@/components/public/AwardRaceSection";
import { TeamAwardsSection } from "@/components/public/TeamAwardsSection";
import PageHeader from "@/components/common/PageHeader";
import EmptyState from "@/components/common/EmptyState";
import LoadingSkeleton from "@/components/common/LoadingSkeleton";
import ErrorState from "@/components/common/ErrorState";
import { LEAGUE_CONFIG } from "@/lib/leagueConfig";

export default function Awards() {
  const { snapshot, indexes, isLoading, isError, error, usingCsv, invalidate } =
    usePublicSnapshot();

  // The selected season name, falling back to the configured current season.
  const seasonName =
    snapshot?.seasons.find((s) => s.id === snapshot.selectedSeasonId)?.name ??
    LEAGUE_CONFIG.currentSeason;

  if (usingCsv)
    return (
      <div>
        <PageHeader
          title={`${seasonName} Awards`}
          description="Current season award races for the most valuable, offensive, defensive, and substitute contributors."
        />
        <EmptyState
          title="Awards"
          message="Live award races will appear once the database is connected."
        />
      </div>
    );
  if (isLoading) return <LoadingSkeleton rows={8} />;
  if (isError)
    return (
      <ErrorState
        message={error ?? "Unable to load award races."}
        onRetry={invalidate}
      />
    );
  if (!snapshot || !indexes)
    return <EmptyState title="No award races available." />;

  return (
    <div className="space-y-8">
      <PageHeader
        title={`${seasonName} Awards`}
        description="Track the current season's award races. Statistical candidates are computed from published, completed regular-season games; final winners are selected by league administrators."
      />
      <AwardRaceSection snapshot={snapshot} indexes={indexes} />
      <TeamAwardsSection snapshot={snapshot} indexes={indexes} />
    </div>
  );
}
