import { usePageFilters } from "@/hooks/usePageFilters";
/**
 * Standings — public standings page split into Group A and Group B.
 *
 * Never displays one combined regular-season table. Loads group standings
 * from the live `get_group_standings` RPC (anonymous client + RLS). Empty
 * groups are valid; a query failure surfaces a Retry error and never blanks
 * the rest of the portal. Top-four positions are labeled "Current Playoff
 * Position" before an official bracket exists, "Qualified" after. Every team
 * name and logo links to the existing team profile.
 *
 * Two tabs share the same selected season and calculated outlook results:
 *  - "Standings" (default): the existing group tables + mobile cards.
 *  - "Playoff Scenarios": one card per team with the engine's outlook,
 *    remaining opponents/formats, and explanation.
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
import PlayoffScenariosTab from "@/components/public/PlayoffScenariosTab";
import StandingsRulesDisclosure from "@/components/public/StandingsRulesDisclosure";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import PageHeader from "@/components/common/PageHeader";
import EmptyState from "@/components/common/EmptyState";
import LoadingSkeleton from "@/components/common/LoadingSkeleton";
import ErrorState from "@/components/common/ErrorState";
import { Swords } from "lucide-react";
import { useMemo } from "react";

export default function Standings() {
  const { snapshot, indexes, usingCsv, isLoading: snapshotLoading, isError, error, invalidate } = usePublicSnapshot();
  const { choice, update } = usePageFilters();
  const currentTab = choice("tab", ["standings", "scenarios"], "standings");
  const compact = choice("columns", ["summary", "full"], "summary") === "summary";
  const seasonId = snapshot?.selectedSeasonId ?? null;
  const { standings, isLoading, isStandingsError, standingsError, matches, invalidate: retryStandings } =
    usePlayoffs(seasonId);

  const groupA = useMemo(() => standings ? sortedGroup(standings, "A") : [], [standings]);
  const groupB = useMemo(() => standings ? sortedGroup(standings, "B") : [], [standings]);
  const hasOfficialBracket = matches.length > 0;
  const noMatches = standings ? standings.source_match_count === 0 : true;
  // Snapshot matches (regular-season + playoff) feed recent-form, group
  // completion, and the outlook engine; the playoff-only `matches` above is
  // used only to detect an official bracket.
  const seasonMatches = snapshot?.matches;

  // Compute playoff outlook once per data change, shared across desktop/mobile.
  const outlookA = useMemo(
    () =>
      standings && indexes && seasonMatches
        ? computeGroupOutlook("A", groupA, seasonMatches, indexes)
        : null,
    [standings, indexes, groupA, seasonMatches],
  );
  const outlookB = useMemo(
    () =>
      standings && indexes && seasonMatches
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
  if (snapshotLoading || isLoading) return <LoadingSkeleton rows={8} />;
  if (isError) return <ErrorState message={error ?? "Unable to load the season."} onRetry={invalidate} />;
  if (isStandingsError)
    return (
      <ErrorState message={standingsError ?? "Unable to load standings."} onRetry={retryStandings} />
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

      <StandingsRulesDisclosure className="mb-4" />

      {noMatches && groupA.length === 0 && groupB.length === 0 ? (
        <EmptyState
          title="No group matches played yet"
          message="Group standings will populate once completed group-stage results are recorded."
        />
      ) : (
        <Tabs value={currentTab} onValueChange={tab => update({ tab })}>
          <div className="flex flex-wrap items-center justify-between gap-2">
          <TabsList aria-label="Standings views">
            <TabsTrigger value="standings">Standings</TabsTrigger>
            <TabsTrigger value="scenarios">Playoff Scenarios</TabsTrigger>
          </TabsList>
          {currentTab === "standings" && (
            <button
              type="button"
              aria-pressed={!compact}
              className="hidden rounded-md border border-border px-3 py-2 text-sm font-medium text-secondary hover:text-foreground md:inline-flex"
              onClick={() => update({ columns: compact ? "full" : null })}
            >
              {compact ? "Show all columns" : "Show summary"}
            </button>
          )}
          </div>

          {/* Standings tab — existing tables + mobile cards. */}
          <TabsContent value="standings">
            <div className="space-y-6">
              {/* Group A — full width, stacked above Group B. */}
              <GroupStandingsTable
                groupCode="A"
                compact={compact}
                standings={groupA}
                indexes={indexes}
                hasOfficialBracket={hasOfficialBracket}
                matches={seasonMatches}
                outlook={outlookA}
              />
              {/* Group B — full width, stacked below Group A. */}
              <GroupStandingsTable
                groupCode="B"
                compact={compact}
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
          </TabsContent>

          {/* Playoff Scenarios tab — one card per team, reusing the same
              calculated outlook results (no separate calculation). */}
          <TabsContent value="scenarios">
            <p className="mb-3 text-xs text-muted">
              Clinching playoffs guarantees qualification; the final seed may
              still change until the group stage is complete.
            </p>
            <div className="space-y-6">
              <section aria-labelledby="scenarios-group-a">
                <h3
                  id="scenarios-group-a"
                  className="text-display mb-2 text-base font-bold text-foreground"
                >
                  Group A
                </h3>
                <PlayoffScenariosTab
                  groupCode="A"
                  standings={groupA}
                  indexes={indexes}
                  outlook={outlookA}
                  matches={seasonMatches}
                />
              </section>
              <section aria-labelledby="scenarios-group-b">
                <h3
                  id="scenarios-group-b"
                  className="text-display mb-2 text-base font-bold text-foreground"
                >
                  Group B
                </h3>
                <PlayoffScenariosTab
                  groupCode="B"
                  standings={groupB}
                  indexes={indexes}
                  outlook={outlookB}
                  matches={seasonMatches}
                />
              </section>
            </div>
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
