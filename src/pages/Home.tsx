import { Link } from "react-router-dom";
import { usePageFilters } from "@/hooks/usePageFilters";
import { usePublicSnapshot } from "@/lib/usePublicSnapshot";
import { useAnnouncements } from "@/lib/useAnnouncements";
import { LEAGUE_CONFIG } from "@/lib/leagueConfig";
import {
  teamNameForSeasonTeam,
  teamAbbrevForSeasonTeam,
  teamLogoForSeasonTeam,
  teamColorForSeasonTeam,
  teamSlugForSeasonTeam,
  isCompletedMatch,
} from "@/lib/league/publicStats";
import { isAwaitingScheduling } from "@/lib/league/scheduleWeeks";
import { selectNextMatch, selectUpcomingMatches } from "@/lib/league/nextMatch";
import { DashboardStatLeaders } from "@/components/public/DashboardStatLeaders";
import { DashboardAnnouncements } from "@/components/public/DashboardAnnouncements";
import { DashboardEvents } from "@/components/public/DashboardEvents";
import { DashboardPowerRankings } from "@/components/public/DashboardPowerRankings";
import { BroadcastMatchCard } from "@/components/public/BroadcastMatchCard";
import { HomePlayoffPicture } from "@/components/public/HomePlayoffPicture";
import { SectionHeader } from "@/components/common/SectionHeader";
import { usePlayoffs } from "@/lib/usePlayoffs";
import { sortedGroup } from "@/lib/league/playoffSelectors";
import TeamLogo from "@/components/common/TeamLogo";
import EmptyState from "@/components/common/EmptyState";
import LoadingSkeleton from "@/components/common/LoadingSkeleton";
import ErrorState from "@/components/common/ErrorState";
import {
  CalendarDays,
  Swords,
  ArrowRightLeft,
  ListOrdered,
} from "lucide-react";
import { useMemo } from "react";
import type { StatDisplayMode } from "@/lib/league/statDisplay";

export default function Home() {
  const { snapshot, indexes, isLoading, isError, error, usingCsv } =
    usePublicSnapshot();
  const { choice, update } = usePageFilters();
  const statMode = choice<StatDisplayMode>("mode", ["perGame", "totals"], "perGame");
  const setStatMode = (value: StatDisplayMode) => update({ mode: value === "perGame" ? null : value });

  const seasonId = snapshot?.selectedSeasonId ?? null;
  const { standings, matches: playoffMatches } = usePlayoffs(seasonId);
  const { data: annData } = useAnnouncements(seasonId);

  const completed = useMemo(
    () => (snapshot ? snapshot.matches.filter(isCompletedMatch) : []),
    [snapshot],
  );
  const upcoming = useMemo(
    () => (snapshot ? selectUpcomingMatches(snapshot.matches, Date.now(), Infinity) : []),
    [snapshot],
  );
  const latest = useMemo(
    () =>
      completed
        .slice()
        .sort((a, b) =>
          (b.completed_at ?? "").localeCompare(a.completed_at ?? ""),
        )[0],
    [completed],
  );
  // Next Match = earliest upcoming scheduled match across all groups,
  // selected by actual timestamp (never array order / TBD fixtures).
  const nextMatch = useMemo(
    () => (snapshot ? selectNextMatch(snapshot.matches) : null),
    [snapshot],
  );

  if (usingCsv) return <CsvHome />;
  if (isLoading) return <LoadingSkeleton rows={8} />;
  if (isError)
    return <ErrorState message={error ?? "Unable to load league data."} />;
  if (!snapshot || !indexes)
    return <EmptyState title="No league data available." />;

  const playerCount = new Set(snapshot.memberships.map(m => m.player_id)).size;
  const teamCount = snapshot.seasonTeams.length;

  const totalGames = snapshot.games.length;
  const awaiting = snapshot.matches.filter(match =>
    match.home_season_team_id && match.away_season_team_id && isAwaitingScheduling(match));
  const pendingLink = awaiting.length === 1 ? "/matches/" + awaiting[0].id : "/schedule";
  const season = snapshot.seasons.find(
    (s) => s.id === snapshot.selectedSeasonId,
  );
  const groupCount = new Set(
    snapshot.seasonTeams.map((st) => st.group_code).filter(Boolean),
  ).size;

  const announcements = annData?.announcements ?? [];
  const events = annData?.events ?? [];

  const phase = season?.status === "active"
    ? (playoffMatches.length ? "Playoffs" : "Regular season")
    : season?.status;
  const spotlight = nextMatch ?? latest;

  return (
    <div className="home-edition">
      <section className="season-spread">
        <div className="season-intro">
          <p className="page-kicker">{LEAGUE_CONFIG.leagueName}</p>
          <h1>{season?.name ?? "Season overview"}</h1>
          <p className="season-facts">
            {phase && <strong>{phase}</strong>}
            <span>{teamCount} teams</span>
            {groupCount > 0 && <span>{groupCount} groups</span>}
            <span>{playerCount} rostered this season</span>
          </p>
          <div className="season-links">
            <Link to="/schedule"><CalendarDays size={17} />Schedule</Link>
            <Link to="/standings"><ListOrdered size={17} />Standings</Link>
            <Link to="/playoffs"><Swords size={17} />Playoffs</Link>
          </div>
        </div>
        {spotlight && <BroadcastMatchCard match={spotlight} indexes={indexes} />}
      </section>

      <dl className="season-record">
        <div><dt>Completed series</dt><dd>{completed.length}</dd></div>
        <div><dt>Scheduled series</dt><dd>{upcoming.length}</dd></div>
        <div>
          <dt>{awaiting.length ? <Link to={pendingLink}>Awaiting scheduling</Link> : "Awaiting scheduling"}</dt>
          <dd>{awaiting.length}</dd>
        </div>
        <div><dt>Games recorded</dt><dd>{totalGames}</dd></div>
      </dl>
      <DashboardAnnouncements announcements={announcements.filter(a => a.pinned)} />

      {standings && standings.source_match_count > 0 && (
        <section>
          <header className="section-heading">
            <h2>Group standings</h2>
            <Link to="/standings">Full standings</Link>
          </header>
          <div className="home-groups">
            {(["A", "B"] as const).map(group => {
              const rows = sortedGroup(standings, group).slice(0, 4);
              if (!rows.length) return null;
              return <div key={group} className="group-scorebook">
                <header><h3>Group {group}</h3><span title="Series wins and losses">W–L</span></header>
                <ol>{rows.map(row => {
                  const id = row.season_team_id;
                  const name = teamNameForSeasonTeam(id, indexes);
                  return <li key={id}>
                    <span className="scorebook-rank">{row.group_rank}</span>
                    <TeamLogo name={name} size="sm" abbreviation={teamAbbrevForSeasonTeam(id, indexes)}
                      logoUrl={teamLogoForSeasonTeam(id, indexes)} color={teamColorForSeasonTeam(id, indexes)} />
                    <Link to={`/teams/${teamSlugForSeasonTeam(id, indexes) ?? id}`}>{name}</Link>
                    <span>{row.series_wins}–{row.series_losses}</span>
                  </li>;
                })}</ol>
              </div>;
            })}
          </div>
        </section>
      )}

      <DashboardStatLeaders
        snapshot={snapshot}
        indexes={indexes}
        mode={statMode}
        onModeChange={setStatMode}
      />

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
        <div className="space-y-8 lg:col-span-2">
          <DashboardPowerRankings />

          {snapshot.transactions.length > 0 && (
            <section className="surface-card">
              <div className="border-b border-border px-4 py-3">
                <SectionHeader
                  eyebrow="League Activity"
                  title="Recent Transactions"
                />
              </div>
              <ul className="divide-y divide-border/50">
                {snapshot.transactions.slice(0, 5).map((t) => (
                  <li
                    key={t.id}
                    className="flex items-center gap-2 px-4 py-2.5"
                  >
                    <ArrowRightLeft
                      className="h-3.5 w-3.5 shrink-0 text-primary"
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 truncate text-sm text-secondary">
                      {t.summary ?? t.transaction_type ?? "Transaction"}
                    </span>
                    {t.effective_at && (
                      <span className="text-xs text-muted">
                        {new Date(t.effective_at).toLocaleDateString()}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <div className="space-y-8">
          <HomePlayoffPicture snapshot={snapshot} indexes={indexes} />

          <DashboardEvents events={events} />

          <DashboardAnnouncements
            announcements={announcements.filter((a) => !a.pinned)}
          />
        </div>
      </div>

    </div>
  );
}

/** CSV fallback home (when Supabase is not configured). */
function CsvHome() {
  return (
    <div className="space-y-6">
      <section className="feature-panel p-6">
        <h1 className="text-display text-2xl font-bold text-foreground">
          {LEAGUE_CONFIG.leagueName}
        </h1>
        <p className="mt-2 text-sm text-secondary">
          {LEAGUE_CONFIG.currentSeason}
        </p>
        <p className="mt-3 text-sm text-muted">
          Live data will appear here once the database is connected.
        </p>
      </section>
    </div>
  );
}
