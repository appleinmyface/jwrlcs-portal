/**
 * Home — public season hub derived entirely from the normalized Supabase snapshot.
 *
 * Content order:
 * 1. Season hero + next milestone
 * 2. Pinned announcement
 * 3. Next match / latest result (broadcast card)
 * 4. Season status strip
 * 5. Group standings preview
 * 6. Per-game stat leaders
 * 7. Power rankings preview
 * 8. Playoff picture
 * 9. Upcoming events
 * 10. Recent transactions
 * 11. Additional announcements
 *
 * Empty sections hide cleanly. Supplemental-query failures never blank Home.
 */
import { Link } from "react-router-dom";
import { usePublicSnapshot } from "@/lib/usePublicSnapshot";
import { useAnnouncements } from "@/lib/useAnnouncements";
import { LEAGUE_CONFIG } from "@/lib/leagueConfig";
import {
  computeStandings,
  computePlayerLeaderboard,
  teamNameForSeasonTeam,
  teamAbbrevForSeasonTeam,
  teamLogoForSeasonTeam,
  teamColorForSeasonTeam,
  teamSlugForSeasonTeam,
  isCompletedMatch,
} from "@/lib/league/publicStats";
import {
  selectNextMatch,
  selectUpcomingMatches,
} from "@/lib/league/nextMatch";
import { DashboardStatLeaders } from "@/components/public/DashboardStatLeaders";
import { DashboardAnnouncements } from "@/components/public/DashboardAnnouncements";
import { DashboardEvents } from "@/components/public/DashboardEvents";
import { DashboardPowerRankings } from "@/components/public/DashboardPowerRankings";
import { BroadcastMatchCard } from "@/components/public/BroadcastMatchCard";
import { HomePlayoffPicture } from "@/components/public/HomePlayoffPicture";
import { SectionHeader } from "@/components/common/SectionHeader";
import { MetricCard } from "@/components/common/MetricCard";
import { Reveal } from "@/components/common/Reveal";
import { cn } from "@/lib/utils";
import TeamLogo from "@/components/common/TeamLogo";
import EmptyState from "@/components/common/EmptyState";
import LoadingSkeleton from "@/components/common/LoadingSkeleton";
import ErrorState from "@/components/common/ErrorState";
import {
  CalendarDays,
  ChevronRight,
  Swords,
  Trophy,
  BarChart3,
  ArrowRightLeft,
  Radio,
  ListOrdered,
} from "lucide-react";
import { useMemo, useState } from "react";
import type { StatDisplayMode } from "@/lib/league/statDisplay";

export default function Home() {
  const { snapshot, indexes, isLoading, isError, error, usingCsv } =
    usePublicSnapshot();
  const [statMode, setStatMode] = useState<StatDisplayMode>("perGame");

  const seasonId = snapshot?.selectedSeasonId ?? null;
  const { data: annData } = useAnnouncements(seasonId);

  const completed = useMemo(
    () => (snapshot ? snapshot.matches.filter(isCompletedMatch) : []),
    [snapshot],
  );
  const upcoming = useMemo(
    () => (snapshot ? selectUpcomingMatches(snapshot.matches) : []),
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

  const standings = useMemo(
    () => (snapshot && indexes ? computeStandings(snapshot, indexes) : []),
    [snapshot, indexes],
  );
  const leaders = useMemo(
    () =>
      snapshot && indexes ? computePlayerLeaderboard(snapshot, indexes) : [],
    [snapshot, indexes],
  );

  if (usingCsv) return <CsvHome />;
  if (isLoading) return <LoadingSkeleton rows={8} />;
  if (isError)
    return <ErrorState message={error ?? "Unable to load league data."} />;
  if (!snapshot || !indexes)
    return <EmptyState title="No league data available." />;

  const playerCount = snapshot.players.length;
  const teamCount = snapshot.seasonTeams.length;
  const topStandings = standings.slice(0, 5);
  const totalGoals = snapshot.stats.reduce((a, s) => a + s.goals, 0);
  const totalGames = snapshot.games.length;
  const season = snapshot.seasons.find(
    (s) => s.id === snapshot.selectedSeasonId,
  );
  const groupCount = new Set(
    snapshot.seasonTeams.map((st) => st.group_code).filter(Boolean),
  ).size;

  const announcements = annData?.announcements ?? [];
  const events = annData?.events ?? [];

  return (
    <div className="space-y-8 sm:space-y-10">
      {/* 1. SEASON HERO — layered esports hero with breathing artwork */}
      <section className="feature-panel bg-hero-glow relative overflow-hidden">
        <div
          className="bg-grid absolute inset-0 opacity-20"
          aria-hidden="true"
        />
        {/* Light sweep across the hero */}
        <div
          className="pointer-events-none absolute inset-0 overflow-hidden"
          aria-hidden="true"
        >
          <div className="animate-light-sweep absolute -inset-y-4 left-0 w-1/3 bg-gradient-to-r from-transparent via-primary/10 to-transparent" />
        </div>
        <div className="relative flex flex-col gap-6 p-5 sm:p-7 lg:flex-row lg:items-center lg:justify-between lg:p-9">
          <div className="order-2 min-w-0 lg:order-1 lg:max-w-xl">
            <p className="section-label mb-2 text-white">
              JWRL Championship Series
            </p>
            <h1 className="text-display text-3xl font-bold leading-tight text-white sm:text-4xl">
              {season?.name ?? LEAGUE_CONFIG.currentSeason}
            </h1>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="badge border-primary/30 bg-primary/10 text-primary">
                {season?.status ?? "Registration"}
              </span>
              <span className="badge border-border bg-card-2 text-secondary">
                {teamCount} {teamCount === 1 ? "team" : "teams"}
              </span>
              {groupCount > 0 && (
                <span className="badge border-border bg-card-2 text-secondary">
                  {groupCount} {groupCount === 1 ? "group" : "groups"}
                </span>
              )}
              <span className="badge border-purple/30 bg-purple/15 text-purple">
                {playerCount} {playerCount === 1 ? "player" : "players"}
              </span>
            </div>
            <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <Link
                to="/schedule"
                className="group inline-flex items-center justify-center gap-2 rounded-md bg-gradient-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-glow transition-transform hover:scale-[1.02] focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <CalendarDays className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                View Schedule
              </Link>
              <Link
                to="/standings"
                className="inline-flex items-center justify-center gap-2 rounded-md border border-border bg-card-2 px-4 py-2.5 text-sm font-semibold text-foreground transition-colors hover:border-primary/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ListOrdered className="h-4 w-4" /> View Standings
              </Link>
              <Link
                to="/playoffs"
                className="inline-flex items-center justify-center gap-2 rounded-md border border-gold/30 bg-gold/10 px-4 py-2.5 text-sm font-semibold text-gold transition-colors hover:border-gold/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Swords className="h-4 w-4" /> Playoffs
              </Link>
            </div>
          </div>
          {/* Artwork with breathing glow + rotating ring */}
          <div className="relative order-1 flex shrink-0 items-center justify-center self-center lg:order-2">
            <div
              className="animate-breathe absolute h-48 w-48 rounded-full bg-gradient-to-br from-primary/20 via-purple/15 to-transparent blur-2xl"
              aria-hidden="true"
            />
            <div
              className="animate-spin-slow absolute h-40 w-40 rounded-full border border-primary/20"
              style={{
                maskImage:
                  "conic-gradient(from 0deg, transparent, hsl(182 83% 52%), transparent 60%)",
                WebkitMaskImage:
                  "conic-gradient(from 0deg, transparent, hsl(182 83% 52%), transparent 60%)",
              }}
              aria-hidden="true"
            />
            <img
              src={LEAGUE_CONFIG.logoPath}
              alt={`${LEAGUE_CONFIG.leagueName} logo`}
              className="relative h-32 w-32 object-contain drop-shadow-[0_0_24px_rgba(32,228,234,0.35)] sm:h-40 sm:w-40 lg:h-44 lg:w-44"
            />
          </div>
        </div>
      </section>

      {/* 2. PINNED ANNOUNCEMENT */}
      <DashboardAnnouncements
        announcements={announcements.filter((a) => a.pinned)}
      />

      {/* 3. NEXT MATCH / LATEST RESULT */}
      <section>
        <SectionHeader
          eyebrow="Match Center"
          title={
            latest ? "Latest Result" : nextMatch ? "Next Match" : "Match Center"
          }
          actions={
            <Link
              to="/schedule"
              className="inline-flex items-center gap-1 text-xs font-medium text-muted hover:text-primary"
            >
              All matches <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          }
        />
        {latest ? (
          <BroadcastMatchCard match={latest} indexes={indexes} />
        ) : nextMatch ? (
          <BroadcastMatchCard match={nextMatch} indexes={indexes} />
        ) : (
          <EmptyState
            title="No upcoming matches scheduled"
            message="Check the full schedule for upcoming and TBD fixtures."
            icon={CalendarDays}
            accent="primary"
            link={{ label: "View Schedule", to: "/schedule" }}
          />
        )}
      </section>

      {/* 4. SEASON STATUS STRIP — distinct accent colors */}
      <Reveal
        stagger
        className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4"
      >
        <MetricCard
          icon={Swords}
          label="Current Phase"
          value={season?.status ?? "—"}
          accent="primary"
        />
        <MetricCard
          icon={CalendarDays}
          label="Completed Series"
          value={String(completed.length)}
          accent="success"
        />
        <MetricCard
          icon={Radio}
          label="Upcoming Series"
          value={String(upcoming.length)}
          accent="electric-blue"
        />
        <MetricCard
          icon={BarChart3}
          label="Games Played"
          value={String(totalGames)}
          accent="purple"
        />
      </Reveal>

      {/* 5. GROUP STANDINGS PREVIEW */}
      {topStandings.length > 0 && (
        <Reveal className="surface-card">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <SectionHeader eyebrow="Standings" title="Group Leaders" />
            <Link
              to="/standings"
              className="inline-flex items-center gap-1 text-xs font-medium text-muted transition-colors hover:text-primary"
            >
              All <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <ol className="divide-y divide-border/50">
            {topStandings.map((s, i) => {
              const name = teamNameForSeasonTeam(s.seasonTeamId, indexes);
              return (
                <li
                  key={s.seasonTeamId}
                  className="group flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-muted/20"
                >
                  <span
                    className={cn(
                      "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-xs font-bold tnum",
                      i === 0
                        ? "bg-gold/15 text-gold"
                        : i < 4
                          ? "bg-primary/10 text-primary"
                          : "bg-card-2 text-muted",
                    )}
                  >
                    {i + 1}
                  </span>
                  <TeamLogo
                    name={name}
                    abbreviation={teamAbbrevForSeasonTeam(
                      s.seasonTeamId,
                      indexes,
                    )}
                    logoUrl={teamLogoForSeasonTeam(s.seasonTeamId, indexes)}
                    color={teamColorForSeasonTeam(s.seasonTeamId, indexes)}
                    size="sm"
                    className="h-7 w-7"
                  />
                  <Link
                    to={`/teams/${teamSlugForSeasonTeam(s.seasonTeamId, indexes) ?? s.seasonTeamId}`}
                    className="min-w-0 flex-1 truncate text-sm font-medium text-foreground hover:text-primary"
                  >
                    {name}
                  </Link>
                  <span className="text-xs tnum text-secondary">
                    {s.seriesWins}-{s.seriesLosses}
                  </span>
                  <span className="text-[10px] tnum text-muted">
                    {s.gameDifferential > 0 ? "+" : ""}
                    {s.gameDifferential}
                  </span>
                </li>
              );
            })}
          </ol>
        </Reveal>
      )}

      {/* 6. PER-GAME STAT LEADERS */}
      <DashboardStatLeaders
        leaders={leaders}
        indexes={indexes}
        mode={statMode}
        onModeChange={setStatMode}
        minGames={1}
      />

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
        <div className="space-y-8 lg:col-span-2">
          {/* 7. POWER RANKINGS PREVIEW */}
          <DashboardPowerRankings />

          {/* 10. RECENT TRANSACTIONS */}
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

        {/* SIDEBAR */}
        <div className="space-y-8">
          {/* 8. PLAYOFF PICTURE */}
          <HomePlayoffPicture snapshot={snapshot} indexes={indexes} />

          {/* 9. UPCOMING EVENTS */}
          <DashboardEvents events={events} />

          {/* 11. ADDITIONAL ANNOUNCEMENTS */}
          <DashboardAnnouncements
            announcements={announcements.filter((a) => !a.pinned)}
          />
        </div>
      </div>

      <div className="text-center">
        <Link
          to="/stats"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
        >
          View Full Statistics <ChevronRight className="h-4 w-4" />
        </Link>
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
