import { usePageFilters } from "@/hooks/usePageFilters";
import { PublicBackLink } from "@/components/PublicNavigation";
/**
 * MatchDetails — public match details page at /matches/:matchId.
 *
 * Three states:
 *  - Upcoming: team identities, logos, official week, best-of, scheduled
 *    date/time or "Not scheduled", and a full pre-match comparison + estimated
 *    series win chance. Shows "Upcoming" — never a played 0–0 score. No large
 *    empty-state panel. The hero, status, and metadata live in one polished
 *    hero inside MatchComparisonView; win chance sits directly below it.
 *  - In progress / partially published: only the actual available published
 *    scores and games, clearly labelled as partial. Does not infer a match is
 *    live merely because its scheduled time passed.
 *  - Completed: final series score, winner, series summary (recap), and the
 *    per-game scoreboards + player statistics. "Series Stats" comparison is
 *    shown by default; "Season Comparison" is available separately. Completed
 *    matches never present a prediction derived from results that include the
 *    match (no historical snapshot infrastructure exists).
 *
 * Built entirely on the normalized Supabase snapshot + published power-ranking
 * editions. Reuses existing team-stat selectors, match records, logos, and
 * game-stat components. Direct-load (refresh) works. Parser warnings and
 * replay-import metadata are never exposed. Never exposes draft results.
 */
import { useParams, Link } from "react-router-dom";
import { useMemo, useEffect } from "react";
import { usePublicSnapshot } from "@/lib/usePublicSnapshot";
import { usePowerRankings } from "@/lib/usePowerRankings";
import { resolveMatch, teamNameForSeasonTeam } from "@/lib/league/publicStats";
import type { ResolvedMatchGame } from "@/lib/league/publicStats";
import { buildTeamComparison } from "@/lib/league/matchComparison";
import {
  estimateSeriesWinChance,
  buildMatchupNotes,
} from "@/lib/league/matchPredictor";
import { isCompletedMatch } from "@/lib/league/publicStatsHelpers";
import { isUnplayedCoinFlip } from "@/lib/league/matchRulings";
import { MatchHero } from "@/components/public/match/MatchHero";
import { matchWeekNumber } from "@/lib/league/scheduleWeeks";
import { formatMatchDate } from "@/lib/league/scheduleSelectors";
import EmptyState from "@/components/common/EmptyState";
import LoadingSkeleton from "@/components/common/LoadingSkeleton";
import ErrorState from "@/components/common/ErrorState";
import MatchComparisonView from "@/components/public/MatchComparisonView";
import type { MatchHeroMeta } from "@/components/public/MatchComparisonView";
import MatchSeriesRecap from "@/components/public/MatchSeriesRecap";
import {
  SeriesScoreboardTable,
  GameTabContent,
  aggregateSeriesTotals,
} from "@/components/public/MatchDetailsScoreboard";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Swords } from "lucide-react";
import type {
  PublicSnapshot,
  SnapshotIndexes,
  PubMatch,
} from "@/lib/supabase/publicSnapshotTypes";
import type { PowerRankingEditionWithEntries } from "@/lib/supabase/powerRankingTypes";

import type { MatchState } from "@/components/public/match/types";

export default function MatchDetails() {
  const { matchId = "" } = useParams<{ matchId: string }>();
  const { snapshot, indexes, isLoading, isError, error, usingCsv, invalidate } =
    usePublicSnapshot();
  const powerRankings = usePowerRankings(snapshot?.selectedSeasonId ?? null);

  const resolved = useMemo(
    () =>
      snapshot && indexes ? resolveMatch(matchId, snapshot, indexes) : null,
    [snapshot, indexes, matchId],
  );

  useEffect(() => {
    const match = resolved?.match;
    if (match && indexes) {
      const home = teamNameForSeasonTeam(match.home_season_team_id, indexes);
      const away = teamNameForSeasonTeam(match.away_season_team_id, indexes);
      document.title = `${home} vs ${away} — JWRLCS Match`;
    } else {
      document.title = "Match Details — JWRL Championship Series";
    }
  }, [resolved, indexes]);

  if (usingCsv)
    return (
      <div>
        <EmptyState
          title="Match Details"
          message="Live data will appear once the database is connected."
        />
      </div>
    );
  if (isLoading) return <LoadingSkeleton rows={6} />;
  if (isError)
    return (
      <ErrorState
        message={error ?? "Unable to load match data."}
        onRetry={invalidate}
      />
    );
  if (!snapshot || !indexes || !resolved || !resolved.match)
    return (
      <div className="space-y-4">
        <PublicBackLink fallback="/schedule" />
        <EmptyState
          title="This match does not exist or is not published."
          message="The match may have been removed or is not yet public."
        />
      </div>
    );

  return (
    <LoadedMatch
      match={resolved.match}
      games={resolved.games}
      snapshot={snapshot}
      indexes={indexes}
      editions={powerRankings.editions}
    />
  );
}

function LoadedMatch({
  match,
  games,
  snapshot,
  indexes,
  editions,
}: {
  match: PubMatch;
  games: ResolvedMatchGame[];
  snapshot: PublicSnapshot;
  indexes: SnapshotIndexes;
  editions: PowerRankingEditionWithEntries[];
}) {
  const homeId = match.home_season_team_id ?? "";
  const awayId = match.away_season_team_id ?? "";
  const homeName = teamNameForSeasonTeam(homeId, indexes);
  const awayName = teamNameForSeasonTeam(awayId, indexes);

  const homeGamesWon = games.filter((g) => g.winnerSeasonTeamId === homeId).length;
  const awayGamesWon = games.filter((g) => g.winnerSeasonTeamId === awayId).length;
  const completed = isCompletedMatch(match);
  const homeWins = completed
    ? match.home_series_wins ?? homeGamesWon
    : Math.max(match.home_series_wins ?? 0, homeGamesWon);
  const awayWins = completed
    ? match.away_series_wins ?? awayGamesWon
    : Math.max(match.away_series_wins ?? 0, awayGamesWon);
  const hasSeriesScore = homeWins + awayWins > 0;
  const status = match.status?.toLowerCase();
  let matchState: MatchState = "upcoming";
  if (completed) matchState = "completed";
  else if (status === "cancelled" || status === "canceled") matchState = "cancelled";
  else if (status === "postponed") matchState = "postponed";
  else if (status === "in_progress" || status === "live" || games.length > 0 || hasSeriesScore)
    matchState = "in_progress";

  const comparison = useMemo(() => {
    if (matchState === "completed") return null;
    return buildTeamComparison(match, snapshot, indexes, editions);
  }, [matchState, match, snapshot, indexes, editions]);

  const winChance = useMemo(() => {
    if (matchState !== "upcoming") return null;
    return estimateSeriesWinChance(match, snapshot, indexes, editions);
  }, [matchState, match, snapshot, indexes, editions]);

  const matchupNotes = useMemo(
    () => (comparison ? buildMatchupNotes(comparison) : []),
    [comparison],
  );

  const winnerId = match.winner_season_team_id;
  const weekLabel =
    matchWeekNumber(match) != null ? `Week ${matchWeekNumber(match)}` : null;
  const phaseLabel =
    (match.phase ?? "").toLowerCase() === "playoff"
      ? "Playoffs"
      : "Regular Season";
  const groupLabel = match.group_code ? ` · Group ${match.group_code}` : "";
  const roundLabel = match.round_name ? ` · ${match.round_name}` : "";
  const metaLine = `${phaseLabel}${groupLabel}${weekLabel ? ` · ${weekLabel}` : ""}${roundLabel} · Best of ${match.best_of}`;

  const heroMeta = buildHeroMeta({
    match,
    matchState,
    homeName,
    awayName,
    homeWins,
    awayWins,
    winnerId,
    homeId,
    awayId,
    metaLine,
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <PublicBackLink fallback="/schedule" />
        {(match.phase ?? "").toLowerCase() === "playoff" && (
          <Link
            to="/playoffs"
            className="inline-flex items-center gap-1.5 rounded-md border border-primary/30 bg-primary/15 px-3 py-2 text-sm font-semibold text-primary hover:bg-primary/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Swords className="h-4 w-4" /> View Full Bracket
          </Link>
        )}
      </div>

      {matchState === "completed" ? (
        <CompletedMatchContent
          games={games}
          homeId={homeId}
          awayId={awayId}
          homeName={homeName}
          awayName={awayName}
          homeWins={homeWins}
          awayWins={awayWins}
          winnerId={winnerId}
          indexes={indexes}
          snapshot={snapshot}
          match={match}
          editions={editions}
          heroMeta={heroMeta}
        />
      ) : (
        <div className="space-y-4">
          {comparison && (
            <MatchComparisonView
              comparison={comparison}
              winChance={winChance}
              matchupNotes={matchupNotes}
              indexes={indexes}
              matchState={matchState}
              showWinChance={matchState === "upcoming"}
              heroMeta={heroMeta}
            />
          )}
          {games.length > 0 && <ExistingGameStats games={games} indexes={indexes} />}
        </div>
      )}
    </div>
  );
}

/* ── helpers ───────────────────────────────────────────────────────────── */



function buildHeroMeta(args: {
  match: PubMatch;
  matchState: MatchState;
  homeName: string;
  awayName: string;
  homeWins: number;
  awayWins: number;
  winnerId: string | null;
  homeId: string;
  awayId: string;
  metaLine: string;
}): MatchHeroMeta {
  const {
    match,
    matchState,
    homeName,
    awayName,
    homeWins,
    awayWins,
    winnerId,
    homeId,
    awayId,
    metaLine,
  } = args;

  let statusLine: string;
  let centerLabel: string;
  let centerIsScore: boolean;
  let winnerName: string | null = null;

  if (matchState === "completed") {
    const dateStr = match.completed_at
      ? formatMatchDate(match.completed_at)
      : match.scheduled_at
        ? formatMatchDate(match.scheduled_at)
        : null;
    statusLine = `Completed${dateStr ? ` · ${dateStr}` : ""}`;
    centerIsScore = homeWins + awayWins > 0;
    centerLabel = centerIsScore ? `${homeWins}–${awayWins}` : "—";
    winnerName =
      winnerId === homeId ? homeName : winnerId === awayId ? awayName : null;
  } else if (matchState !== "upcoming") {
    const label = { in_progress: "In progress", postponed: "Postponed", cancelled: "Cancelled" }[matchState];
    centerIsScore = homeWins + awayWins > 0;
    statusLine = centerIsScore ? `${label} · Partial results published` : label;
    centerLabel = centerIsScore ? `${homeWins}–${awayWins}` : "VS";
  } else {
    const scheduled = match.scheduled_at
      ? formatMatchDate(match.scheduled_at)
      : "Not scheduled";
    statusLine = `Upcoming · ${scheduled}`;
    centerLabel = "VS";
    centerIsScore = false;
  }

  return { metaLine, statusLine, centerLabel, centerIsScore, winnerName };
}

function ExistingGameStats({
  games,
  indexes,
}: {
  games: ResolvedMatchGame[];
  indexes: SnapshotIndexes;
}) {
  const { choice, update } = usePageFilters();
  const options = games.map(g => "game-" + g.gameNumber);
  return (
    <Tabs value={choice("tab", options, options[0])} onValueChange={tab => update({ tab })}>
      <div className="scroll-x mb-4">
        <TabsList className="inline-flex w-max">
          {games.map((g) => (
            <TabsTrigger
              key={g.gameNumber}
              value={`game-${g.gameNumber}`}
              className="text-base md:text-sm"
            >
              Game {g.gameNumber}
            </TabsTrigger>
          ))}
        </TabsList>
      </div>
      {games.map((g) => (
        <TabsContent key={g.gameNumber} value={`game-${g.gameNumber}`}>
          <GameTabContent game={g} indexes={indexes} />
        </TabsContent>
      ))}
    </Tabs>
  );
}

/* ── completed match content ──────────────────────────────────────────── */

function CompletedMatchContent({
  games,
  homeId,
  awayId,
  homeName,
  awayName,
  homeWins,
  awayWins,
  winnerId,
  indexes,
  snapshot,
  match,
  editions,
  heroMeta,
}: {
  games: ResolvedMatchGame[];
  homeId: string;
  awayId: string;
  homeName: string;
  awayName: string;
  homeWins: number;
  awayWins: number;
  winnerId: string | null;
  indexes: SnapshotIndexes;
  snapshot: PublicSnapshot;
  match: PubMatch;
  editions: PowerRankingEditionWithEntries[];
  heroMeta: MatchHeroMeta;
}) {
  const { choice, update } = usePageFilters();
  const tabOptions = ["recap", "season", ...games.map(game => "game-" + game.gameNumber)];
  const recap = (
    <MatchSeriesRecap
      games={games}
      match={match}
      homeSeasonTeamId={homeId}
      awaySeasonTeamId={awayId}
      homeSeriesWins={homeWins}
      awaySeriesWins={awayWins}
      winnerSeasonTeamId={winnerId}
      indexes={indexes}
    />
  );

  const seriesTotals = useMemo(
    () => aggregateSeriesTotals(games, homeId, awayId),
    [games, homeId, awayId],
  );

  // Season comparison is a season-wide baseline (not a pre-match prediction),
  // so it is explicitly labelled "Season Comparison" and never claims to be
  // historical odds. Built from the full snapshot's team season totals.
  const seasonComparison = useMemo(
    () => buildTeamComparison(match, snapshot, indexes, editions),
    [match, snapshot, indexes, editions],
  );

  const coinFlip = isUnplayedCoinFlip(match, indexes);
  if (coinFlip || games.length === 0) {
    return (
      <section className="space-y-3">
        <MatchHero
          comparison={seasonComparison}
          indexes={indexes}
          meta={heroMeta}
        />
        <p className="rounded-lg border border-border bg-card p-4 text-sm">
          {coinFlip
            ? "This series was decided by coin flip. The official result counts in the standings. No games were played."
            : "Game-by-game results and player statistics have not been published for this series."}
        </p>
      </section>
    );
  }

  return (
    <Tabs value={choice("tab", tabOptions, "recap")} onValueChange={tab => update({ tab })}>
      <div className="scroll-x mb-4">
        <TabsList className="inline-flex w-max">
          <TabsTrigger value="recap" className="text-base md:text-sm">
            Series Stats
          </TabsTrigger>
          <TabsTrigger value="season" className="text-base md:text-sm">
            Season Comparison
          </TabsTrigger>
          {games.map((g) => (
            <TabsTrigger
              key={g.gameNumber}
              value={`game-${g.gameNumber}`}
              className="text-base md:text-sm"
            >
              Game {g.gameNumber}
            </TabsTrigger>
          ))}
        </TabsList>
      </div>

      <TabsContent value="recap" className="space-y-4">
        <MatchComparisonView
          comparison={seasonComparison}
          winChance={null}
          matchupNotes={buildMatchupNotes(seasonComparison)}
          indexes={indexes}
          matchState="completed"
          showWinChance={false}
          heroMeta={heroMeta}
        />
        {recap}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <SeriesScoreboardTable
            title={homeName}
            rows={seriesTotals.home}
            indexes={indexes}
            isWinner={winnerId === homeId}
          />
          <SeriesScoreboardTable
            title={awayName}
            rows={seriesTotals.away}
            indexes={indexes}
            isWinner={winnerId === awayId}
          />
        </div>
        <p className="text-center text-xs text-muted">
          Series totals aggregate all individual games in this match.
        </p>
      </TabsContent>

      <TabsContent value="season">
        <MatchComparisonView
          comparison={seasonComparison}
          winChance={null}
          matchupNotes={buildMatchupNotes(seasonComparison)}
          indexes={indexes}
          matchState="completed"
          showWinChance={false}
          heroMeta={heroMeta}
        />
      </TabsContent>

      {games.map((g) => (
        <TabsContent key={g.gameNumber} value={`game-${g.gameNumber}`}>
          <GameTabContent game={g} indexes={indexes} />
        </TabsContent>
      ))}
    </Tabs>
  );
}
