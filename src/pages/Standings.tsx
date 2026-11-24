/**
 * Standings — public standings page split into Group A and Group B.
 *
 * Never displays one combined regular-season table. Loads group standings
 * from the live `get_group_standings` RPC (anonymous client + RLS). Empty
 * groups are valid; a query failure surfaces a Retry error and never blanks
 * the rest of the portal. Top-four positions are labeled "Current Playoff
 * Position" before an official bracket exists, "Qualified" after. Every team
 * name and logo links to the existing team profile.
 */
import { Link } from "react-router-dom";
import { usePublicSnapshot } from "@/lib/usePublicSnapshot";
import { usePlayoffs } from "@/lib/usePlayoffs";
import { sortedGroup } from "@/lib/league/playoffSelectors";
import { computeGroupOutlook } from "@/lib/league/playoffOutlook";
import type {
  GroupOutlookResult,
  TeamOutlook,
} from "@/lib/league/playoffOutlook";
import { GroupStandingsTable } from "@/components/public/GroupStandingsTable";
import PageHeader from "@/components/common/PageHeader";
import EmptyState from "@/components/common/EmptyState";
import LoadingSkeleton from "@/components/common/LoadingSkeleton";
import ErrorState from "@/components/common/ErrorState";
import { Swords } from "lucide-react";
import { useMemo } from "react";

export default function Standings() {
  const { snapshot, indexes, usingCsv } = usePublicSnapshot();
  const seasonId = snapshot?.selectedSeasonId ?? null;
  const { standings, isLoading, isStandingsError, standingsError, matches } =
    usePlayoffs(seasonId);

  const groupA = standings ? sortedGroup(standings, "A") : [];
  const groupB = standings ? sortedGroup(standings, "B") : [];
  const hasOfficialBracket = matches.length > 0;
  const noMatches = standings ? standings.source_match_count === 0 : true;
  // Snapshot matches (regular-season + playoff) feed recent-form, group
  // completion, and the outlook engine; the playoff-only `matches` above is
  // used only to detect an official bracket.
  const seasonMatches = snapshot?.matches ?? [];

  // Compute playoff outlook once per data change, shared across desktop/mobile.
  const outlookA = useMemo(
    () =>
      standings && indexes
        ? computeGroupOutlook("A", groupA, seasonMatches, indexes)
        : null,
    [standings, indexes, groupA, seasonMatches],
  );
  const outlookB = useMemo(
    () =>
      standings && indexes
        ? computeGroupOutlook("B", groupB, seasonMatches, indexes)
        : null,
    [standings, indexes, groupB, seasonMatches],
  );

  if (usingCsv)
    return (
      <EmptyState
        title="Standings"
        message="Live data will appear once the database is connected."
      />
    );
  if (isLoading) return <LoadingSkeleton rows={8} />;
  if (isStandingsError)
    return (
      <ErrorState message={standingsError ?? "Unable to load standings."} />
    );
  if (!standings || !indexes)
    return <EmptyState title="No standings available." />;

  return (
    <div>
      <PageHeader
        title="Standings"
        description="Group-stage standings · Top four per group reach the playoffs"
        actions={
          <Link
            to="/playoffs"
            className="inline-flex items-center gap-1.5 rounded-md border border-primary/30 bg-primary/15 px-3 py-2 text-sm font-semibold text-primary transition-colors hover:bg-primary/20"
          >
            <Swords className="h-4 w-4" /> View Playoffs
          </Link>
        }
      />

      {noMatches && groupA.length === 0 && groupB.length === 0 ? (
        <EmptyState
          title="No group matches played yet"
          message="Group standings will populate once completed group-stage results are recorded."
        />
      ) : (
        <div className="space-y-6">
          {/* Group A — full width, stacked above Group B. */}
          <GroupStandingsTable
            groupCode="A"
            standings={groupA}
            indexes={indexes}
            hasOfficialBracket={hasOfficialBracket}
            matches={seasonMatches}
            outlook={outlookA}
          />
          {/* Group B — full width, stacked below Group A. */}
          <GroupStandingsTable
            groupCode="B"
            standings={groupB}
            indexes={indexes}
            hasOfficialBracket={hasOfficialBracket}
            matches={seasonMatches}
            outlook={outlookB}
          />
          <p className="text-center text-xs text-muted">
            {hasOfficialBracket
              ? "Top four teams per group have qualified for the playoffs."
              : "Projected from current group standings. Seeds may change until the official playoff bracket is generated."}
          </p>
        </div>
      )}
    </div>
  );
}
