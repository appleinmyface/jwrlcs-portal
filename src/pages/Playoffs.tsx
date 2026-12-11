import { useMemo } from "react";
import { Link } from "react-router-dom";
import { usePublicSnapshot } from "@/lib/usePublicSnapshot";
import { usePlayoffs } from "@/lib/usePlayoffs";
import { resolveBracket } from "@/lib/league/playoffSelectors";
import { seasonReadiness } from "@/lib/league/seasonReadiness";
import { teamNameForSeasonTeam } from "@/lib/league/matchAndDisplay";
import { PlayoffBracket } from "@/components/public/playoffs/PlayoffBracket";
import PageHeader from "@/components/common/PageHeader";
import EmptyState from "@/components/common/EmptyState";
import PageLoader from "@/components/common/PageLoader";
import ErrorState from "@/components/common/ErrorState";

export default function Playoffs() {
  const {
    snapshot,
    indexes,
    usingCsv,
    isLoading: snapshotLoading,
    isError,
    error,
  } = usePublicSnapshot();
  const seasonId = snapshot?.selectedSeasonId ?? null;
  const { standings, matches, isLoading, matchesError, standingsError } =
    usePlayoffs(seasonId, { watchBracket: true });
  const preview = useMemo(
    () =>
      snapshot && indexes && !matches.length && !matchesError
        ? seasonReadiness(snapshot, indexes, standingsError ? null : standings)
        : null,
    [
      snapshot,
      indexes,
      matches.length,
      matchesError,
      standingsError,
      standings,
    ],
  );
  const bracket = useMemo(
    () => resolveBracket(matches, preview?.lockedStandings ?? null),
    [matches, preview],
  );
  if (usingCsv)
    return (
      <EmptyState
        title="Playoffs"
        message="Live playoff data is unavailable."
      />
    );
  if (snapshotLoading || isLoading) return <PageLoader />;
  if (isError || matchesError)
    return (
      <ErrorState
        message={matchesError ?? error ?? "Unable to load the playoff bracket."}
      />
    );
  if (!snapshot || !indexes)
    return <EmptyState title="No playoff data available." />;
  const seasonName = snapshot.seasons.find((s) => s.id === seasonId)?.name;
  return (
    <div>
      <PageHeader
        title={`${seasonName ?? "Season"} Playoffs`}
        description="Eight teams · Double elimination"
        actions={
          <Link className="text-primary underline" to="/standings">
            Group standings
          </Link>
        }
      />
      <section
        aria-label="Bracket status"
        className="mb-4 space-y-2 rounded-lg border border-border bg-card-grad px-4 py-3"
      >
        <h2 className="text-display text-xl font-bold">
          {bracket.isOfficial
            ? "Official Playoff Bracket"
            : "Projected Playoff Bracket"}
        </h2>
        {bracket.isOfficial ? (
          <p>Matchups and results are from the published playoff schedule.</p>
        ) : (
          <>
            <p>
              Quarterfinals show teams whose group seeds are locked. Unsettled
              places stay TBD until results settle them. The official bracket
              has not been published.
            </p>
            {standingsError && (
              <p role="status">
                Group standings unavailable. Projected seeds cannot be verified.
              </p>
            )}
            {preview && (
              <p>
                {preview.completed.length} of {preview.matches.length} published
                group series complete.
              </p>
            )}
            {!!preview?.remaining.length && (
              <details open={preview.remaining.length <= 3}>
                <summary className="cursor-pointer text-primary">
                  Remaining group series ({preview.remaining.length})
                </summary>
                <ul className="space-y-1 pl-4">
                  {preview.remaining.map((m) => (
                    <li key={m.id}>
                      <Link className="underline" to={`/matches/${m.id}`}>
                        {teamNameForSeasonTeam(m.home_season_team_id, indexes)}{" "}
                        vs{" "}
                        {teamNameForSeasonTeam(m.away_season_team_id, indexes)}
                      </Link>{" "}
                      ·{" "}
                      {m.scheduled_at
                        ? new Date(m.scheduled_at).toLocaleString()
                        : "Start time not published"}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </>
        )}
      </section>
      <p className="mb-4 text-sm text-secondary">
        A first loss moves a team to the lower bracket. A second loss eliminates
        it. The lower-bracket finalist must beat the undefeated finalist twice.
      </p>
      <PlayoffBracket bracket={bracket} indexes={indexes} />
    </div>
  );
}
