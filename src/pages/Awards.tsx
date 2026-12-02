import { readPublishedHonors } from "@/lib/league/publishedHonors";
import { PublishedHonors } from "@/components/public/PublishedHonors";
import { SeasonAwardBoard } from "@/components/public/SeasonAwardBoard";
import { seasonAwardView } from "@/lib/league/seasonAwards";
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

  const archive = readPublishedHonors(snapshot.selectedSeasonId);
  const view = seasonAwardView(
    snapshot.seasons.find((s) => s.id === snapshot.selectedSeasonId),
  );
  return (
    <div className="space-y-8">
      <PageHeader
        title={`${seasonName} Awards`}
        description="Track the current season's award races. Statistical candidates are computed from published, completed regular-season games; final winners are selected by league administrators."
      />
      {archive ? (
        <PublishedHonors honors={archive} />
      ) : view === "projections" ? (
        <SeasonAwardBoard
          key={snapshot.selectedSeasonId}
          snapshot={snapshot}
          indexes={indexes}
        />
      ) : view === "closed" ? (
        <EmptyState
          title="Award projections closed"
          message="No finalized individual award record is available here for this season."
        />
      ) : (
        <AwardRaceSection snapshot={snapshot} indexes={indexes} />
      )}
      <TeamAwardsSection snapshot={snapshot} indexes={indexes} />
    </div>
  );
}
