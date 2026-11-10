/**
 * TeamProfile — public team profile page at /teams/:slug.
 *
 * Hero, roster (grouped Captain/Starters/Substitutes/Coaches), per-game
 * performance (default Per Game / Totals toggle), player leaders, recent
 * series, and upcoming matches. Direct-load works. A globally published team
 * without a selected-season assignment shows the global profile with a "Not
 * participating in this season" state. Every rostered player links to
 * /players/:slug. Goals for/against use authoritative game scores.
 */
import { useParams, Link, Navigate } from "react-router-dom";
import { useMemo, useEffect, useState } from "react";
import { usePublicSnapshot } from "@/lib/usePublicSnapshot";
import {
  computeTeamSeasonStats,
  computeTeamPerformance,
  computeTeamLeaders,
  teamBySlug,
  seasonTeamIdForTeam,
  teamNameForSeasonTeam,
  teamAbbrevForSeasonTeam,
  teamLogoForSeasonTeam,
  teamColorForSeasonTeam,
  teamSlugForSeasonTeam,
  playerDisplayName,
  playerSlug,
  isCompletedMatch,
  fmtPct,
  fmtNum,
  fmtMmr,
} from "@/lib/league/publicStats";
import {
  buildTeamPerfCards,
  buildTeamDemoPerfCards,
  shootingPctCard,
  buildLeaderPerfCards,
  fmtDemo,
  type StatDisplayMode,
} from "@/lib/league/statDisplay";
import PageHeader from "@/components/common/PageHeader";
import EmptyState from "@/components/common/EmptyState";
import LoadingSkeleton from "@/components/common/LoadingSkeleton";
import ErrorState from "@/components/common/ErrorState";
import TeamLogo from "@/components/common/TeamLogo";
import { Badge } from "@/components/ui/badge";
import {
  Star,
  Trophy,
  Goal,
  Shield,
  Target,
  BarChart3,
  Hammer,
  ChevronRight,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  groupRoster,
  SummaryItem,
  fmtSigned,
} from "@/components/team/teamProfileBits";
import {
  TeamLeaderRow,
  TeamDemoCards,
  TeamDemoLeaderRow,
} from "@/components/team/teamPerformanceBits";
import { StatModeToggle } from "@/components/public/StatModeToggle";
import { TeamPerformanceGrid } from "@/components/public/TeamPerformanceGrid";
import { PlayerCardStatGrid } from "@/components/public/PlayerCardStatGrid";
import { StarPlayerCard } from "@/components/public/StarPlayerCard";
import { selectStarPlayer } from "@/lib/league/starPlayer";
import { useArchetypes } from "@/lib/league/useArchetypes";
import {
  ArchetypeBadge,
  ArchetypePanel,
} from "@/components/public/ArchetypePanel";

export default function TeamProfile() {
  const { slug = "" } = useParams<{ slug: string }>();
  const { snapshot, indexes, isLoading, isError, error, usingCsv } =
    usePublicSnapshot();
  const [mode, setMode] = useState<StatDisplayMode>("perGame");

  useEffect(() => {
    const team = snapshot ? teamBySlug(slug, snapshot) : null;
    document.title = team
      ? `${team.name} — JWRLCS Team Profile`
      : "Team Profile — JWRL Championship Series";
  }, [snapshot, slug]);

  const team = snapshot ? teamBySlug(slug, snapshot) : null;

  const seasonTeamId = useMemo(
    () => (team && snapshot ? seasonTeamIdForTeam(team.id, snapshot) : null),
    [team, snapshot],
  );

  const stats = useMemo(
    () =>
      team && snapshot && indexes && seasonTeamId
        ? computeTeamSeasonStats(seasonTeamId, snapshot, indexes)
        : null,
    [team, snapshot, indexes, seasonTeamId],
  );

  const perf = useMemo(
    () =>
      team && snapshot && indexes && seasonTeamId
        ? computeTeamPerformance(seasonTeamId, snapshot, indexes)
        : null,
    [team, snapshot, indexes, seasonTeamId],
  );

  const leaders = useMemo(
    () =>
      team && snapshot && indexes && seasonTeamId
        ? computeTeamLeaders(seasonTeamId, snapshot, indexes)
        : [],
    [team, snapshot, indexes, seasonTeamId],
  );

  // Star Player — one player selected by individual impact for this team and
  // season (regular-season appearances for this team only). Independent of
  // search, team filters, and the statistics week filter.
  const starPlayer = useMemo(
    () =>
      team && snapshot && indexes && seasonTeamId
        ? selectStarPlayer(seasonTeamId, snapshot, indexes)
        : null,
    [team, snapshot, indexes, seasonTeamId],
  );

  // Team Play Style — season-wide classification (computed once per snapshot).
  const { getTeamPlayStyle } = useArchetypes(snapshot, indexes);
  const playStyle =
    seasonTeamId != null ? getTeamPlayStyle(seasonTeamId) : null;
  // Per-game team metric values for the "defining rates" display.
  const playStyleValues: Record<string, number> = useMemo(() => {
    if (!stats || !perf) return {};
    const gp = stats.gamesPlayed || 1;
    return {
      G: stats.goalsFor / gp,
      C: perf.goalsAgainst / gp,
      A: perf.assists / gp,
      S: perf.saves / gp,
      H: perf.shots / gp,
      E: perf.shootingPercentage,
      D: perf.avgDemosInflicted ?? 0,
      T: perf.avgDemosTaken ?? 0,
    };
  }, [stats, perf]);

  const roster = useMemo(() => {
    if (!indexes || !seasonTeamId) return [];
    const mems = indexes.membershipsBySeasonTeamId.get(seasonTeamId) ?? [];
    return mems.filter(
      (m) =>
        (m.membership_status ?? "").toLowerCase() === "active" &&
        m.ended_at === null,
    );
  }, [indexes, seasonTeamId]);

  const recentMatches = useMemo(() => {
    if (!snapshot || !indexes || !seasonTeamId) return [];
    return (indexes.matchesBySeasonTeamId.get(seasonTeamId) ?? [])
      .filter(isCompletedMatch)
      .sort((a, b) =>
        (b.completed_at ?? "").localeCompare(a.completed_at ?? ""),
      )
      .slice(0, 5);
  }, [snapshot, indexes, seasonTeamId]);

  const upcomingMatches = useMemo(() => {
    if (!snapshot || !indexes || !seasonTeamId) return [];
    return (indexes.matchesBySeasonTeamId.get(seasonTeamId) ?? [])
      .filter((m) => !isCompletedMatch(m))
      .filter((m) => (m.status ?? "").toLowerCase() !== "cancelled")
      .sort((a, b) =>
        (a.scheduled_at ?? "").localeCompare(b.scheduled_at ?? ""),
      )
      .slice(0, 3);
  }, [snapshot, indexes, seasonTeamId]);

  if (usingCsv) return <Navigate to="/teams" replace />;
  if (isLoading) return <LoadingSkeleton rows={8} />;
  if (isError)
    return <ErrorState message={error ?? "Unable to load team data."} />;
  if (!snapshot || !indexes) return <EmptyState title="Team not found" />;

  if (!team) {
    return (
      <div>
        <PageHeader title="Team Not Found" />
        <EmptyState
          title="This team does not exist or is not published."
          message="The team may have been removed or is not yet public."
        />
        <div className="mt-4">
          <Link
            to="/teams"
            className="text-sm font-medium text-primary hover:underline"
          >
            ← Back to all teams
          </Link>
        </div>
      </div>
    );
  }

  const captainName = stats?.captainPlayerId
    ? playerDisplayName(stats.captainPlayerId, indexes)
    : null;
  const hasSeason = !!seasonTeamId && !!stats;
  const grouped = groupRoster(roster);

  const perfCards = perf ? buildTeamPerfCards(perf, mode) : [];
  const teamShotPct = perf
    ? shootingPctCard(perf.playerGoals, perf.shots)
    : shootingPctCard(0, 0);

  // Top leader per category for the leaders section (per-game aware)
  const topLeader = (pick: (l: (typeof leaders)[number]) => number) =>
    [...leaders]
      .filter((l) => l.gamesPlayed > 0)
      .sort((a, b) => pick(b) - pick(a))[0];

  return (
    <div className="space-y-6">
      <div>
        <Link
          to="/teams"
          className="text-sm font-medium text-primary hover:underline"
        >
          ← All teams
        </Link>
      </div>

      {/* HERO */}
      <section className="relative overflow-hidden rounded-xl border border-border bg-card-grad card-edge p-5 sm:p-6">
        <span
          className="absolute left-0 top-0 h-full w-1.5"
          style={{ backgroundColor: team.primary_color ?? "#365B9C" }}
          aria-hidden="true"
        />
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          <TeamLogo
            name={team.name}
            abbreviation={team.abbreviation}
            logoUrl={team.logo_url ?? undefined}
            color={team.primary_color ?? "#365B9C"}
            size="lg"
          />
          <div className="min-w-0 flex-1">
            <h1 className="text-display text-2xl font-bold text-foreground sm:text-3xl">
              {team.name}
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-secondary">
              <span className="text-muted">{team.abbreviation}</span>
              {hasSeason && stats?.groupCode && (
                <Badge variant="outline">Group {stats.groupCode}</Badge>
              )}
              {hasSeason && playStyle && (
                <ArchetypeBadge assignment={playStyle} kind="team" />
              )}
              {captainName && (
                <span className="inline-flex items-center gap-1">
                  <Star className="h-3.5 w-3.5 text-gold" /> {captainName}
                </span>
              )}
            </div>
            {!hasSeason ? (
              <p className="mt-2 text-sm text-muted">
                Not participating in this season.
              </p>
            ) : (
              <p className="mt-2 text-sm text-secondary">
                Series {stats!.seriesWins}-{stats!.seriesLosses} · Games{" "}
                {stats!.gameWins}-{stats!.gameLosses}
              </p>
            )}
          </div>
        </div>
      </section>

      {!hasSeason ? (
        <EmptyState
          title="No season assignment published"
          message="This team is not part of the current published season."
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            {/* TEAM CONTEXT */}
            <section className="rounded-lg border border-border bg-card-grad card-edge p-4">
              <h2 className="mb-3 text-display text-sm font-bold text-foreground">
                Team Context
              </h2>
              <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                <SummaryItem
                  label="Series W-L"
                  value={`${stats!.seriesWins}-${stats!.seriesLosses}`}
                />
                <SummaryItem
                  label="Series %"
                  value={fmtPct(stats!.seriesWinPct)}
                />
                <SummaryItem
                  label="Games W-L"
                  value={`${stats!.gameWins}-${stats!.gameLosses}`}
                />
                <SummaryItem
                  label="Game Diff"
                  value={fmtSigned(stats!.gameDifferential)}
                />
                <SummaryItem
                  label="Goal Diff"
                  value={fmtSigned(stats!.goalDifferential)}
                />
                <SummaryItem
                  label="Streak"
                  value={stats!.currentStreak || "—"}
                />
                <SummaryItem label="Roster" value={String(stats!.rosterSize)} />
                <SummaryItem label="Group" value={stats!.groupCode ?? "—"} />
              </dl>
              {stats!.lastFive.length > 0 && (
                <div className="mt-3 flex items-center gap-1">
                  <span className="text-[10px] uppercase tracking-wide text-muted">
                    Form
                  </span>
                  {stats!.lastFive.map((r, i) => (
                    <span
                      key={i}
                      className={cn(
                        "inline-flex h-5 w-5 items-center justify-center rounded text-[10px] font-bold",
                        r === "W"
                          ? "bg-success/20 text-success"
                          : "bg-destructive/20 text-destructive",
                      )}
                    >
                      {r}
                    </span>
                  ))}
                </div>
              )}
            </section>

            {/* TEAM PERFORMANCE */}
            <section className="rounded-lg border border-border bg-card-grad card-edge p-4">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-display text-sm font-bold text-foreground">
                  Team Performance
                </h2>
                <StatModeToggle value={mode} onChange={setMode} />
              </div>
              {perf && perf.gamesPlayed === 0 ? (
                <p className="py-4 text-center text-sm text-muted">
                  No games played this season.
                </p>
              ) : (
                <>
                  <TeamPerformanceGrid
                    cards={perfCards}
                    shootingPct={teamShotPct}
                  />
                  {/* Demolition metrics — null → "—", 0 → "0"; rates use
                      complete-coverage TEAM GAMES (not player appearances). */}
                  <TeamDemoCards perf={perf} mode={mode} />
                </>
              )}
            </section>

            {/* ROSTER */}
            <section className="rounded-lg border border-border bg-card-grad card-edge">
              <div className="border-b border-border px-4 py-3">
                <h2 className="text-display text-sm font-bold text-foreground">
                  Roster
                </h2>
              </div>
              <div className="divide-y divide-border/50">
                {(["captain", "starter", "substitute", "coach"] as const).map(
                  (role) => {
                    const list = grouped[role];
                    if (list.length === 0) return null;
                    return (
                      <div key={role} className="px-4 py-3">
                        <p className="mb-2 text-[10px] uppercase tracking-wide text-muted">
                          {role === "captain" ? "Captain" : `${role}s`}
                        </p>
                        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {list.map((m) => {
                            const pslug = playerSlug(m.player_id, indexes);
                            const player = indexes.playersById.get(m.player_id);
                            const mmr = player?.official_jwrl_rating ?? null;
                            return (
                              <li key={m.id}>
                                <Link
                                  to={`/players/${pslug ?? m.player_id}`}
                                  className="flex items-center gap-2 rounded-md border border-border/60 bg-card-2 px-3 py-2 text-sm hover:border-primary/40"
                                >
                                  {m.is_captain && (
                                    <Star className="h-3.5 w-3.5 text-gold" />
                                  )}
                                  <span className="font-medium text-foreground">
                                    {playerDisplayName(m.player_id, indexes)}
                                  </span>
                                  {mmr != null && (
                                    <span className="ml-auto text-xs tnum text-primary">
                                      {fmtMmr(mmr)}
                                    </span>
                                  )}
                                </Link>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    );
                  },
                )}
                {roster.length === 0 && (
                  <p className="px-4 py-6 text-center text-sm text-muted">
                    Roster not announced.
                  </p>
                )}
              </div>
            </section>

            {/* RECENT SERIES */}
            <section className="rounded-lg border border-border bg-card-grad card-edge">
              <div className="border-b border-border px-4 py-3">
                <h2 className="text-display text-sm font-bold text-foreground">
                  Recent Series
                </h2>
              </div>
              {recentMatches.length === 0 ? (
                <p className="px-4 py-6 text-center text-sm text-muted">
                  No completed matches.
                </p>
              ) : (
                <ul className="divide-y divide-border/50">
                  {recentMatches.map((m) => {
                    const isHome = m.home_season_team_id === seasonTeamId;
                    const oppId = isHome
                      ? m.away_season_team_id
                      : m.home_season_team_id;
                    const oppName = teamNameForSeasonTeam(oppId, indexes);
                    const won = m.winner_season_team_id === seasonTeamId;
                    const teamWins = isHome
                      ? (m.home_series_wins ?? 0)
                      : (m.away_series_wins ?? 0);
                    const oppWins = isHome
                      ? (m.away_series_wins ?? 0)
                      : (m.home_series_wins ?? 0);
                    return (
                      <li key={m.id} className="px-4 py-2.5">
                        <Link
                          to={`/matches/${m.id}`}
                          className="flex items-center justify-between gap-3 hover:text-primary"
                        >
                          <span className="flex items-center gap-2">
                            <TeamLogo
                              name={oppName}
                              abbreviation={teamAbbrevForSeasonTeam(
                                oppId,
                                indexes,
                              )}
                              logoUrl={teamLogoForSeasonTeam(oppId, indexes)}
                              color={teamColorForSeasonTeam(oppId, indexes)}
                              size="sm"
                              className="h-5 w-5"
                            />
                            <span className="truncate text-sm font-medium text-foreground">
                              {isHome ? "vs" : "@"} {oppName}
                            </span>
                          </span>
                          <span className="flex items-center gap-2">
                            <span className="text-sm tnum text-secondary">
                              {teamWins}–{oppWins}
                            </span>
                            <span
                              className={cn(
                                "rounded px-1.5 py-0.5 text-[10px] font-bold",
                                won
                                  ? "bg-success/20 text-success"
                                  : "bg-destructive/20 text-destructive",
                              )}
                            >
                              {won ? "W" : "L"}
                            </span>
                            <ChevronRight className="h-3.5 w-3.5 text-muted" />
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>

          {/* SIDEBAR */}
          <div className="space-y-6">
            {/* STAR PLAYER — one player selected by individual impact for this
                team and season. Regular-season appearances for this team only. */}
            {starPlayer && (
              <StarPlayerCard
                result={starPlayer}
                seasonTeamId={seasonTeamId!}
                indexes={indexes}
              />
            )}

            {/* TEAM PLAY STYLE — full panel with description, defining rates,
                and scouting explanation. Goals scored & conceded shown where
                relevant. Season-wide classification. */}
            {playStyle && stats && (
              <ArchetypePanel
                assignment={playStyle}
                kind="team"
                gamesPlayed={stats.gamesPlayed}
                values={playStyleValues}
                indexes={indexes}
              />
            )}

            {/* PLAYER LEADERS */}
            <section className="rounded-lg border border-border bg-card-grad card-edge p-4">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-display text-sm font-bold text-foreground">
                  Team Leaders
                </h2>
                <StatModeToggle value={mode} onChange={setMode} />
              </div>
              {leaders.length === 0 ? (
                <p className="text-sm text-muted">No statistics yet.</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  <TeamLeaderRow
                    label="Score"
                    icon={BarChart3}
                    leaders={leaders}
                    mode={mode}
                    indexes={indexes}
                    nameFor={(l) => playerDisplayName(l.playerId, indexes)}
                    pick={(l) =>
                      mode === "perGame"
                        ? fmtNum(
                            l.gamesPlayed > 0 ? l.score / l.gamesPlayed : 0,
                            2,
                          )
                        : fmtNum(l.score)
                    }
                  />
                  <TeamLeaderRow
                    label="Goals"
                    icon={Goal}
                    leaders={leaders}
                    mode={mode}
                    indexes={indexes}
                    nameFor={(l) => playerDisplayName(l.playerId, indexes)}
                    pick={(l) =>
                      mode === "perGame"
                        ? fmtNum(
                            l.gamesPlayed > 0 ? l.goals / l.gamesPlayed : 0,
                            2,
                          )
                        : fmtNum(l.goals)
                    }
                  />
                  <TeamLeaderRow
                    label="Assists"
                    icon={BarChart3}
                    leaders={leaders}
                    mode={mode}
                    indexes={indexes}
                    nameFor={(l) => playerDisplayName(l.playerId, indexes)}
                    pick={(l) =>
                      mode === "perGame"
                        ? fmtNum(
                            l.gamesPlayed > 0 ? l.assists / l.gamesPlayed : 0,
                            2,
                          )
                        : fmtNum(l.assists)
                    }
                  />
                  <TeamLeaderRow
                    label="Saves"
                    icon={Shield}
                    leaders={leaders}
                    mode={mode}
                    indexes={indexes}
                    nameFor={(l) => playerDisplayName(l.playerId, indexes)}
                    pick={(l) =>
                      mode === "perGame"
                        ? fmtNum(
                            l.gamesPlayed > 0 ? l.saves / l.gamesPlayed : 0,
                            2,
                          )
                        : fmtNum(l.saves)
                    }
                  />
                  <TeamLeaderRow
                    label="Shots"
                    icon={Target}
                    leaders={leaders}
                    mode={mode}
                    indexes={indexes}
                    nameFor={(l) => playerDisplayName(l.playerId, indexes)}
                    pick={(l) =>
                      mode === "perGame"
                        ? fmtNum(
                            l.gamesPlayed > 0 ? l.shots / l.gamesPlayed : 0,
                            2,
                          )
                        : fmtNum(l.shots)
                    }
                  />
                  <TeamLeaderRow
                    label="Shot %"
                    icon={Target}
                    leaders={leaders}
                    mode={mode}
                    indexes={indexes}
                    nameFor={(l) => playerDisplayName(l.playerId, indexes)}
                    pick={(l) => fmtPct(l.shootingPercentage)}
                  />
                  <TeamLeaderRow
                    label="MVPs"
                    icon={Trophy}
                    leaders={leaders}
                    mode="totals"
                    indexes={indexes}
                    nameFor={(l) => playerDisplayName(l.playerId, indexes)}
                    pick={(l) => String(l.mvps)}
                  />
                  {/* Demolition leader — same scope + toggle as the other
                      leaders. Eligible only on verified-sample games; the
                      leading player is identified by name. Null (no verified
                      sample) shows "—" rather than 0. */}
                  <TeamDemoLeaderRow
                    leaders={leaders}
                    mode={mode}
                    indexes={indexes}
                  />
                </ul>
              )}
            </section>

            {/* UPCOMING */}
            {upcomingMatches.length > 0 && (
              <section className="rounded-lg border border-border bg-card-grad card-edge p-4">
                <h2 className="mb-3 text-display text-sm font-bold text-foreground">
                  Upcoming
                </h2>
                <ul className="space-y-2 text-sm">
                  {upcomingMatches.map((m) => {
                    const isHome = m.home_season_team_id === seasonTeamId;
                    const oppId = isHome
                      ? m.away_season_team_id
                      : m.home_season_team_id;
                    const oppName = teamNameForSeasonTeam(oppId, indexes);
                    return (
                      <li
                        key={m.id}
                        className="rounded-md border border-border/60 bg-card-2 px-3 py-2"
                      >
                        <Link
                          to={`/matches/${m.id}`}
                          className="block hover:text-primary"
                        >
                          <p className="font-medium text-foreground">
                            {isHome ? "vs" : "@"} {oppName}
                          </p>
                          <p className="text-xs text-muted">
                            BO{m.best_of} ·{" "}
                            {m.scheduled_at
                              ? new Date(m.scheduled_at).toLocaleDateString()
                              : "TBD"}
                          </p>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
