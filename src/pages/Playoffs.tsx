/**
 * Playoffs — public double-elimination playoff bracket page at /playoffs.
 *
 * Displays the eight-team double-elimination bracket (Upper Bracket, Lower
 * Bracket, Grand Finals). Before any official playoff matches exist, shows a
 * clearly labeled "Projected Playoff Bracket" built read-only from
 * get_group_standings — only the four Upper Quarterfinals are filled from
 * current seeds; all later nodes remain source placeholders. Once official
 * published playoff matches exist, shows the "Official Playoff Bracket" using
 * public.matches as the authoritative source. A completed Grand Final (or
 * bracket reset) shows a champion panel.
 *
 * Playoff data is supplemental: a failure never blanks the rest of the page.
 */
import { Link } from "react-router-dom";
import { useMemo } from "react";
import { usePublicSnapshot } from "@/lib/usePublicSnapshot";
import { usePlayoffs } from "@/lib/usePlayoffs";
import { resolveBracket } from "@/lib/league/playoffSelectors";
import { PlayoffBracket } from "@/components/public/playoffs/PlayoffBracket";
import PageHeader from "@/components/common/PageHeader";
import EmptyState from "@/components/common/EmptyState";
import LoadingSkeleton from "@/components/common/LoadingSkeleton";
import ErrorState from "@/components/common/ErrorState";
import { Swords, ListOrdered } from "lucide-react";

export default function Playoffs() {
  const { snapshot, indexes, usingCsv } = usePublicSnapshot();
  const seasonId = snapshot?.selectedSeasonId ?? null;
  const { standings, matches, isLoading, isStandingsError, standingsError } =
    usePlayoffs(seasonId);

  const bracket = useMemo(
    () => (standings ? resolveBracket(matches, standings) : null),
    [standings, matches],
  );

  const seasonName = snapshot?.seasons.find((s) => s.id === seasonId)?.name;

  if (usingCsv)
    return (
      <div>
        <PageHeader title="Playoffs" />
        <EmptyState
          title="Playoffs"
          message="Live data will appear once the database is connected."
        />
      </div>
    );
  if (isLoading) return <LoadingSkeleton rows={6} />;
  if (isStandingsError)
    return (
      <ErrorState message={standingsError ?? "Unable to load playoff data."} />
    );
  if (!standings || !indexes || !bracket)
    return <EmptyState title="No playoff data available." />;

  const isOfficial = bracket.isOfficial;

  return (
    <div>
      <PageHeader
        title={`${seasonName ?? "Season"} Playoffs`}
        description="Eight-team double-elimination bracket · Upper Bracket · Lower Bracket · Grand Finals"
        actions={
          <Link
            to="/standings"
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card-2 px-3 py-2 text-sm font-semibold text-foreground transition-colors hover:border-primary/40"
          >
            <ListOrdered className="h-4 w-4" /> Group Standings
          </Link>
        }
      />

      {/* Format explanation */}
      <div className="mb-5 rounded-lg border border-border bg-card-grad card-edge px-4 py-3">
        <ul className="space-y-1 text-xs text-muted">
          <li>• First loss sends a team to the Lower Bracket.</li>
          <li>• Second loss eliminates the team.</li>
          <li>
            • The Lower Bracket champion must defeat the undefeated Upper
            Bracket champion twice.
          </li>
        </ul>
      </div>

      {/* Status banner */}
      <div
        className={
          "mb-5 flex items-center gap-2 rounded-lg border px-4 py-3 " +
          (isOfficial
            ? "border-success/30 bg-success/10 text-success"
            : "border-warning/30 bg-warning/10 text-warning")
        }
      >
        <Swords className="h-4 w-4 shrink-0" aria-hidden="true" />
        <p className="text-sm font-semibold">
          {isOfficial
            ? "Official Playoff Bracket"
            : "Projected Playoff Bracket"}
        </p>
        {!isOfficial && (
          <p className="ml-auto hidden text-xs sm:block">
            Projected from current group standings. Seeds may change until the
            official bracket is generated.
          </p>
        )}
      </div>

      {!isOfficial &&
      standings.group_a.length === 0 &&
      standings.group_b.length === 0 ? (
        <EmptyState
          title="The playoff bracket will be determined after the group stage"
          message="Seeding and matchups will appear here once the regular season concludes and the official bracket is generated."
        />
      ) : (
        <>
          {!isOfficial && (
            <p className="mb-4 text-xs text-muted sm:hidden">
              Projected from current group standings. Seeds may change until the
              official bracket is generated.
            </p>
          )}
          <PlayoffBracket bracket={bracket} indexes={indexes} />
        </>
      )}
    </div>
  );
}
