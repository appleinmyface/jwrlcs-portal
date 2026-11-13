/**
 * PlayerProfile — public player profile page at /players/:slug.
 *
 * Structure:
 * 1. Player identity header (Name, Tournament MMR, Team + Logo, Role/Captain, Gamer Tag, Platform, Tracker)
 * 2. Season Performance (Context cards + 3×2 StatModeToggle performance grid defaulting to Per Game)
 * 3. Recent Series (Accordion grouped by match_id, expandable to game log + "View Full Series" link)
 * 4. Team History (Visually secondary timeline with team links)
 *
 * Direct-load / refresh works. Unknown or unpublished slug shows Not Found.
 * platform_user_id and audit data are never exposed.
 */
import { useParams, Link, Navigate } from "react-router-dom";
import { useState, useMemo, useEffect } from "react";
import { usePublicSnapshot } from "@/lib/usePublicSnapshot";
import {
  computePlayerSeasonView,
  computePlayerTeamHistory,
  playerBySlug,
  publicAccountForPlayer,
  teamNameForSeasonTeam,
  teamAbbrevForSeasonTeam,
  teamLogoForSeasonTeam,
  teamColorForSeasonTeam,
  teamSlugForSeasonTeam,
  type PlayerRecentGame,
} from "@/lib/league/publicStats";
import {
  buildPerfCards,
  buildDemoPerfCards,
  fmtMmr,
  fmtDemo,
  type StatDisplayMode,
} from "@/lib/league/statDisplay";
import { useArchetypes } from "@/lib/league/useArchetypes";
import {
  ArchetypeBadge,
  ArchetypePanel,
} from "@/components/public/ArchetypePanel";
import { OverallBadge, OverallPanel } from "@/components/public/OverallBadge";
import { useOverallRatings } from "@/lib/league/useOverallRatings";
import PageHeader from "@/components/common/PageHeader";
import EmptyState from "@/components/common/EmptyState";
import LoadingSkeleton from "@/components/common/LoadingSkeleton";
import ErrorState from "@/components/common/ErrorState";
import TeamLogo from "@/components/common/TeamLogo";
import { Badge } from "@/components/ui/badge";
import { StatModeToggle } from "@/components/public/StatModeToggle";
import { PlayerPerformanceGrid } from "@/components/public/PlayerPerformanceGrid";
import { RecentSeriesList } from "@/components/public/RecentSeriesList";
import { PlayerRatingCards } from "@/components/public/PlayerRatingCards";
import {
  Star,
  Trophy,
  ExternalLink,
  Gamepad2,
  Flag,
  ArrowLeft,
} from "lucide-react";

export default function PlayerProfile() {
  const { slug = "" } = useParams<{ slug: string }>();
  const { snapshot, indexes, isLoading, isError, error, usingCsv } =
    usePublicSnapshot();

  const [mode, setMode] = useState<StatDisplayMode>("perGame");
  const [logoFailed, setLogoFailed] = useState(false);

  // Reset the logo-failure flag whenever the player changes. Kept above the
  // early returns so the Rules of Hooks are not violated.
  useEffect(() => {
    setLogoFailed(false);
  }, [slug]);

  useEffect(() => {
    const player = snapshot && indexes ? playerBySlug(slug, snapshot) : null;
    document.title = player
      ? `${player.display_name} — JWRLCS Player Profile`
      : "Player Profile — JWRL Championship Series";
  }, [snapshot, indexes, slug]);

  // Hooks must run on every render, before any early return, so the Rules of
  // Hooks are not violated. Both useArchetypes and useOverallRatings return
  // safe empty APIs when snapshot/indexes are null.
  const { getPlayerArchetype } = useArchetypes(snapshot, indexes);
  const { getOverall } = useOverallRatings(snapshot, indexes);

  if (usingCsv) return <Navigate to="/players" replace />;
  if (isLoading) return <LoadingSkeleton rows={8} />;
  if (isError)
    return <ErrorState message={error ?? "Unable to load player data."} />;
  if (!snapshot || !indexes) return <EmptyState title="Player not found" />;

  const player = playerBySlug(slug, snapshot);
  if (!player) {
    return (
      <div>
        <PageHeader title="Player Not Found" />
        <EmptyState
          title="This player does not exist or is not published."
          message="The player may have been removed or is not yet public."
        />
        <div className="mt-4">
          <Link
            to="/players"
            className="text-sm font-medium text-primary hover:underline"
          >
            ← Back to all players
          </Link>
        </div>
      </div>
    );
  }

  const view = computePlayerSeasonView(player.id, snapshot, indexes);
  const account = publicAccountForPlayer(player.id, snapshot);
  const history = computePlayerTeamHistory(player.id, snapshot, indexes);
  const teamId = view.currentSeasonTeamId;
  const teamName = teamNameForSeasonTeam(teamId, indexes);
  const teamLogoUrl = teamLogoForSeasonTeam(teamId, indexes);
  const hasTeam = !!teamId && teamName !== "TBD";

  // Player Archetype — season-wide classification (computed once per snapshot).
  const archetype = getPlayerArchetype(player.id);
  // JWRL Overall — season-wide performance rating (separate from archetype).
  const overall = getOverall(player.id);
  // Per-game metric values for the "defining statistics" display.
  const archetypeValues: Record<string, number> = {
    G: view.avgGoals,
    A: view.avgAssists,
    S: view.avgSaves,
    H: view.avgShots,
    E: view.shootingPercentage,
    D: view.avgDemosInflicted ?? 0,
    T: view.avgDemosTaken ?? 0,
  };

  const perfCards = buildPerfCards(view, mode);
  const demoPerfCards = buildDemoPerfCards(view, mode);
  const showTeamLogo = Boolean(teamLogoUrl) && !logoFailed;

  // Group recent games by matchId for expanded accordion rows
  const gamesByMatch = useMemo(() => {
    const map = new Map<string, PlayerRecentGame[]>();
    for (const g of view.recentGames) {
      const list = map.get(g.matchId) ?? [];
      list.push(g);
      map.set(g.matchId, list);
    }
    return map;
  }, [view.recentGames]);

  return (
    <div className="space-y-6">
      <div>
        <Link
          to="/players"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
        >
          <ArrowLeft className="h-4 w-4" /> All players
        </Link>
      </div>

      {/* 1. PLAYER IDENTITY HERO */}
      <section className="relative overflow-hidden rounded-xl border border-border bg-card-grad card-edge p-5 sm:p-6">
        {hasTeam && (
          <span
            className="absolute left-0 top-0 h-full w-1.5"
            style={{ backgroundColor: teamColorForSeasonTeam(teamId, indexes) }}
            aria-hidden="true"
          />
        )}
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            {showTeamLogo ? (
              <img
                key={teamLogoUrl ?? undefined}
                src={teamLogoUrl}
                alt={teamName}
                onError={() => setLogoFailed(true)}
                className="h-20 w-20 shrink-0 rounded-full border border-border bg-muted/20 object-contain p-1.5"
              />
            ) : (
              <div
                className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full border border-border bg-muted/20 text-display text-2xl font-bold uppercase text-foreground"
                aria-hidden="true"
              >
                {player.display_name.slice(0, 2)}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-display text-2xl font-bold text-foreground sm:text-3xl">
                  {player.display_name}
                </h1>
                {view.isCaptain && (
                  <Badge className="border-gold/40 bg-gold/15 text-gold">
                    <Star className="mr-1 h-3 w-3" /> Captain
                  </Badge>
                )}
                <ArchetypeBadge assignment={archetype} kind="player" />
                {account?.verified_at && (
                  <Badge
                    variant="outline"
                    className="border-success/40 text-success"
                  >
                    Verified
                  </Badge>
                )}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-secondary">
                {hasTeam ? (
                  <Link
                    to={`/teams/${teamSlugForSeasonTeam(teamId, indexes) ?? ""}`}
                    className="inline-flex items-center gap-1.5 font-semibold hover:text-foreground"
                  >
                    <TeamLogo
                      name={teamName}
                      abbreviation={teamAbbrevForSeasonTeam(teamId, indexes)}
                      logoUrl={teamLogoForSeasonTeam(teamId, indexes)}
                      color={teamColorForSeasonTeam(teamId, indexes)}
                      size="sm"
                      className="h-5 w-5"
                    />
                    {teamName}
                  </Link>
                ) : (
                  <span className="text-muted">Free Agent</span>
                )}
                {view.role && (
                  <span className="capitalize text-muted">{view.role}</span>
                )}
                {player.country_code && (
                  <span className="inline-flex items-center gap-1 text-muted">
                    <Flag className="h-3.5 w-3.5" /> {player.country_code}
                  </span>
                )}
              </div>
              {account && (
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
                  {account.current_username && (
                    <span className="inline-flex items-center gap-1">
                      <Gamepad2 className="h-3.5 w-3.5" />{" "}
                      {account.current_username}
                    </span>
                  )}
                  {account.platform && (
                    <span className="rounded border border-border bg-muted/20 px-1.5 py-0.5 uppercase">
                      {account.platform}
                    </span>
                  )}
                  {account.tracker_url && (
                    <a
                      href={account.tracker_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-primary hover:underline"
                    >
                      Tracker <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Rating panels: JWRL Overall + JWRLCS MMR, distinctly labeled.
              Wraps on mobile without crowding the player name. */}
          <div className="flex flex-wrap items-stretch justify-center gap-2 sm:justify-end">
            <div className="rounded-lg border border-primary/30 bg-primary/10 px-4 py-3 text-center">
              <p className="text-[10px] uppercase tracking-wide text-primary">
                JWRL Overall
              </p>
              <div className="mt-0.5 flex items-center justify-center gap-1.5">
                {overall && overall.status !== "unrated" ? (
                  <>
                    <span className="text-display text-2xl font-bold tnum text-cyan-bright sm:text-3xl">
                      {overall.overall}
                    </span>
                    <span className="text-[10px] font-medium uppercase tracking-wide text-muted">
                      OVR
                    </span>
                  </>
                ) : (
                  <span className="text-display text-base font-bold text-muted">
                    Unrated
                  </span>
                )}
              </div>
              {overall && overall.status === "provisional" && (
                <span className="mt-0.5 block text-[10px] font-medium uppercase tracking-wide text-warning">
                  Provisional
                </span>
              )}
              {overall && overall.status === "unrated" && (
                <span className="mt-0.5 block text-[10px] text-muted">
                  4 games required
                </span>
              )}
            </div>
            <div className="rounded-lg border border-primary/30 bg-primary/10 px-4 py-3 text-center sm:text-right">
              <p className="text-[10px] uppercase tracking-wide text-primary">
                JWRLCS MMR
              </p>
              <p className="text-display text-2xl font-bold tnum text-cyan-bright sm:text-3xl">
                {fmtMmr(player.official_jwrl_rating)}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* JWRL Overall breakdown — compact, visually separate from the
          archetype panel. Archetype describes style; Overall is the
          statistical rating. Shows provisional/unrated states. */}
      {overall && overall.status !== "unrated" ? (
        <OverallPanel rating={overall} />
      ) : (
        <section className="rounded-lg border border-border bg-card-grad card-edge px-4 py-3">
          <div className="flex items-center gap-2">
            <h3 className="text-display text-sm font-bold text-foreground">
              JWRL Overall
            </h3>
            <OverallBadge rating={overall} size="md" />
          </div>
          <p className="mt-1 text-xs text-muted">
            {overall ? overall.eligibilityNote : "Unrated — 4 games required."}
          </p>
        </section>
      )}

      {/* PLAYER ARCHETYPE — full panel with description, defining stats,
          "Why this fits", games sampled + coverage. Season-wide classification. */}
      <ArchetypePanel
        assignment={archetype}
        kind="player"
        gamesPlayed={view.gamesPlayed}
        values={archetypeValues}
      />

      {/* PLAYER RATINGS — Offensive / Defensive / Playmaker (/100). Full-width
          three-card section near the season summary. Reuses the shared award
          scoring (league-wide eligible population); separate from the
          team-relative Star Player score. Switching seasons updates all three
          cards via the snapshot dependency. */}
      <section aria-labelledby="player-ratings-title" className="space-y-3">
        <div>
          <h2
            id="player-ratings-title"
            className="text-display text-lg font-bold text-foreground"
          >
            Season Ratings
          </h2>
          <p className="text-xs text-muted">
            Offensive, defensive, and playmaker ratings (/100) relative to the
            league's qualified players for the selected season. Ongoing
            regular-season statistical ratings — not official award winners.
          </p>
        </div>
        <PlayerRatingCards
          playerId={player.id}
          snapshot={snapshot}
          indexes={indexes}
        />
      </section>

      {/* 2. SEASON PERFORMANCE */}
      <section className="space-y-4 rounded-xl border border-border bg-card-grad card-edge p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-display text-lg font-bold text-foreground">
              Season Performance
            </h2>
            <p className="text-xs text-muted">
              Overall player metrics for the selected published season.
            </p>
          </div>
          <StatModeToggle value={mode} onChange={setMode} />
        </div>

        {/* Season context values */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          <ContextCard label="Games Played" value={String(view.gamesPlayed)} />
          <ContextCard
            label="Series Played"
            value={String(view.seriesPlayed)}
          />
          <ContextCard
            label="Series W–L"
            value={`${view.seriesWins}–${view.seriesLosses}`}
          />
          <ContextCard
            label="Game W–L"
            value={`${view.gameWins}–${view.gameLosses}`}
          />
          <ContextCard
            label="MVPs"
            value={String(view.mvps)}
            icon={Trophy}
            iconClass="text-gold"
          />
        </div>

        {/* 3×2 Performance cards */}
        {view.gamesPlayed === 0 ? (
          <p className="py-4 text-center text-sm text-muted">
            No games played this season.
          </p>
        ) : (
          <PlayerPerformanceGrid cards={perfCards} />
        )}

        {/* Verified demolition metrics (parser 0.3.0) — null → "—", 0 → "0". */}
        <PlayerPerformanceGrid cards={demoPerfCards} />
      </section>

      {/* 3. RECENT SERIES */}
      <section className="rounded-xl border border-border bg-card-grad card-edge">
        <div className="border-b border-border px-5 py-4">
          <h2 className="text-display text-base font-bold text-foreground">
            Recent Series
          </h2>
          <p className="text-xs text-muted">
            Series performance grouped by match. Expand a row to view individual
            games.
          </p>
        </div>
        <RecentSeriesList
          series={view.recentSeries}
          gamesByMatch={gamesByMatch}
          indexes={indexes}
          mode={mode}
          initialLimit={5}
        />
      </section>

      {/* 4. TEAM HISTORY */}
      <section className="rounded-xl border border-border bg-card-grad card-edge">
        <div className="border-b border-border px-5 py-4">
          <h2 className="text-display text-base font-bold text-foreground">
            Team History
          </h2>
          <p className="text-xs text-muted">
            Published roster memberships and team assignments over time.
          </p>
        </div>
        {history.length === 0 ? (
          <p className="px-5 py-6 text-center text-sm text-muted">
            No team history recorded.
          </p>
        ) : (
          <ul className="divide-y divide-border/50">
            {history.map((h, i) => {
              const tName = teamNameForSeasonTeam(h.seasonTeamId, indexes);
              const tSlug = teamSlugForSeasonTeam(h.seasonTeamId, indexes);
              return (
                <li
                  key={i}
                  className="flex items-center justify-between gap-3 px-5 py-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <TeamLogo
                      name={tName}
                      abbreviation={teamAbbrevForSeasonTeam(
                        h.seasonTeamId,
                        indexes,
                      )}
                      logoUrl={teamLogoForSeasonTeam(h.seasonTeamId, indexes)}
                      color={teamColorForSeasonTeam(h.seasonTeamId, indexes)}
                      size="sm"
                    />
                    <div className="min-w-0">
                      {tSlug ? (
                        <Link
                          to={`/teams/${tSlug}`}
                          className="truncate text-sm font-semibold text-foreground hover:text-primary"
                        >
                          {tName}
                        </Link>
                      ) : (
                        <p className="truncate text-sm font-semibold text-foreground">
                          {tName}
                        </p>
                      )}
                      <p className="text-xs text-muted">
                        {h.role ? (
                          <span className="capitalize">{h.role}</span>
                        ) : null}
                        {h.isCaptain && " · Captain"}
                        {h.transactionType ? ` · ${h.transactionType}` : ""}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded px-2 py-0.5 text-xs font-medium ${
                      h.isActive
                        ? "bg-success/15 text-success"
                        : "bg-muted/20 text-muted"
                    }`}
                  >
                    {h.isActive ? "Active" : h.endedAt ? "Ended" : "Former"}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function ContextCard({
  label,
  value,
  icon: Icon,
  iconClass,
}: {
  label: string;
  value: string;
  icon?: React.ElementType;
  iconClass?: string;
}) {
  return (
    <div className="rounded-md border border-border/60 bg-card-2 px-3 py-2">
      <dt className="flex items-center gap-1 text-[10px] uppercase tracking-wide text-muted">
        {Icon && <Icon className={`h-3 w-3 ${iconClass ?? ""}`} />} {label}
      </dt>
      <dd className="text-display text-base font-bold tnum text-foreground">
        {value}
      </dd>
    </div>
  );
}
