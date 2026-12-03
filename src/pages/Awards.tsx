import { readPublishedHonors } from "@/lib/league/publishedHonors";
import { PublishedHonors } from "@/components/public/PublishedHonors";
import { SeasonAwardBoard } from "@/components/public/SeasonAwardBoard";
import { seasonAwardView } from "@/lib/league/seasonAwards";
import { usePublicSnapshot } from "@/lib/usePublicSnapshot";
import { AwardRaceSection } from "@/components/public/AwardRaceSection";
import { TeamAwardsSection } from "@/components/public/TeamAwardsSection";
import "./awards.css";
import { regularAwardsFinal } from "@/lib/league/seasonHonors";
import { AdditionalAwardBoard } from "@/components/public/AdditionalAwardBoard";
import PageHeader from "@/components/common/PageHeader";
import EmptyState from "@/components/common/EmptyState";
import PageLoader from "@/components/common/PageLoader";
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
  if (isLoading) return <PageLoader />;
  if (isError)
    return (
      <ErrorState
        message={error ?? "Unable to load award races."}
        onRetry={invalidate}
      />
    );
  if (!snapshot || !indexes)
    return <EmptyState title="No award races available." />;

  const final = regularAwardsFinal(snapshot);
  const archive = readPublishedHonors(snapshot.selectedSeasonId);
  const view = seasonAwardView(
    snapshot.seasons.find((s) => s.id === snapshot.selectedSeasonId),
  );
  return (
    <div className="awards-page space-y-8">
      <PageHeader
        title={`${seasonName} Awards`}
        className="awards-masthead"
        description="Player honors, All-Star selections, and team races from the regular season."
      />
      {archive ? (
        <PublishedHonors honors={archive} />
      ) : (view === "projections" || (view === "closed" && final)) ? (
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
      <AdditionalAwardBoard key={snapshot.selectedSeasonId} snapshot={snapshot} indexes={indexes} />
      <TeamAwardsSection final={final} snapshot={snapshot} indexes={indexes} />
    </div>
  );
}
