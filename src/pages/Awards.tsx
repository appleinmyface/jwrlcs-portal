import { readPublishedHonors } from "@/lib/league/publishedHonors";
import { PublishedHonors } from "@/components/public/PublishedHonors";
import { SeasonAwardBoard } from "@/components/public/SeasonAwardBoard";
import { seasonAwardView } from "@/lib/league/seasonAwards";
import { usePublicSnapshot } from "@/lib/usePublicSnapshot";
import { AwardRaceSection } from "@/components/public/AwardRaceSection";
import { TeamAwardsSection } from "@/components/public/TeamAwardsSection";
import "./awards.css";
import { regularAwardsFinal, manualHonors } from "@/lib/league/seasonHonors";
import { teamNameForSeasonTeam } from "@/lib/league/matchAndDisplay";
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

  const final = regularAwardsFinal(snapshot);
  const winners = snapshot.seasons.find((s) => s.id === snapshot.selectedSeasonId)?.award_winners;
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
      <section aria-labelledby="additional-awards-title" className="rounded-xl border border-border p-5">
        <h2 id="additional-awards-title" className="text-display font-bold">Additional Season Awards</h2>
        <dl className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {manualHonors.map(({id, name}) => {
            const winner = winners?.[id];
            const recipient = winner && (id === "underdogTeam" ? teamNameForSeasonTeam(winner, indexes) : indexes.playersById.get(winner)?.display_name);
            return <div key={id} className="award-manual"><dt>{name}</dt><dd>{recipient ? <>{!final && id !== "finalsMvp" && "Provisional · "}{recipient}</> : id === "finalsMvp" ? "Pending finals selection" : "Awaiting selection"}</dd></div>;
          })}
        </dl>
      </section>
      <TeamAwardsSection final={final} snapshot={snapshot} indexes={indexes} />
    </div>
  );
}
