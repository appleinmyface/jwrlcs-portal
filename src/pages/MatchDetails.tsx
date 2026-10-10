/**
 * MatchDetails — public match details page at /matches/:matchId.
 *
 * Built entirely on the normalized Supabase snapshot. For a completed
 * replay-imported match, shows teams, final series score, winner, completion
 * date, individual game scores, blue/orange mapping per game, overtime
 * indicator, duration, game winner, per-game player statistics, and
 * series-total player statistics. Team game scores are authoritative (from
 * games.blue_score / games.orange_score). Parser warnings and replay-import
 * metadata are never exposed. Direct-load (refresh) works.
 */
import { useParams, Link } from "react-router-dom";
import { useMemo, useEffect } from "react";
import { usePublicSnapshot } from "@/lib/usePublicSnapshot";
import {
  resolveMatch,
  teamNameForSeasonTeam,
  teamAbbrevForSeasonTeam,
  teamLogoForSeasonTeam,
  teamColorForSeasonTeam,
  playerDisplayName,
  playerSlug,
  fmtNum,
  fmtPct,
  shootingPercentage,
  type MatchGameStatRow,
} from "@/lib/league/publicStats";
import type { ResolvedMatchGame } from "@/lib/league/publicStats";
import PageHeader from "@/components/common/PageHeader";
import EmptyState from "@/components/common/EmptyState";
import LoadingSkeleton from "@/components/common/LoadingSkeleton";
import ErrorState from "@/components/common/ErrorState";
import TeamLogo from "@/components/common/TeamLogo";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { ArrowLeft, Clock, Trophy, Swords } from "lucide-react";
import { cn } from "@/lib/utils";

export default function MatchDetails() {
  const { matchId = "" } = useParams<{ matchId: string }>();
  const { snapshot, indexes, isLoading, isError, error, usingCsv, invalidate } =
    usePublicSnapshot();

  const resolved = useMemo(
    () =>
      snapshot && indexes ? resolveMatch(matchId, snapshot, indexes) : null,
    [snapshot, indexes, matchId],
  );

  useEffect(() => {
    const match = resolved?.match;
    if (match) {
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
        <PageHeader title="Match Details" />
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
      <div>
        <PageHeader title="Match Details" />
        <EmptyState
          title="This match does not exist or is not published."
          message="The match may have been removed or is not yet public."
        />
        <div className="mt-4">
          <Link
            to="/schedule"
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card-2 px-3 py-2 text-sm text-secondary hover:bg-muted/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ArrowLeft className="h-4 w-4" /> Back to Schedule
          </Link>
        </div>
      </div>
    );

  const { match, games } = resolved;
  const homeId = match.home_season_team_id;
  const awayId = match.away_season_team_id;
  const homeName = teamNameForSeasonTeam(homeId, indexes);
  const awayName = teamNameForSeasonTeam(awayId, indexes);
  const homeWins = match.home_series_wins ?? 0;
  const awayWins = match.away_series_wins ?? 0;
  const winnerId = match.winner_season_team_id;
  const completedDate = match.completed_at
    ? new Date(match.completed_at).toLocaleDateString()
    : match.scheduled_at
      ? new Date(match.scheduled_at).toLocaleDateString()
      : "—";

  // Series-total player statistics (aggregate across all games).
  const seriesTotals = useMemo(() => {
    const byPlayerTeam = new Map<
      string,
      { row: MatchGameStatRow; teamId: string | null }
    >();
    for (const g of games) {
      for (const s of [...g.blueStats, ...g.orangeStats]) {
        const key = `${s.playerId}:${s.seasonTeamId ?? ""}`;
        const existing = byPlayerTeam.get(key);
        if (existing) {
          existing.row.score += s.score;
          existing.row.goals += s.goals;
          existing.row.assists += s.assists;
          existing.row.saves += s.saves;
          existing.row.shots += s.shots;
          existing.row.isMvp = existing.row.isMvp || s.isMvp;
        } else {
          byPlayerTeam.set(key, {
            row: { ...s },
            teamId: s.seasonTeamId,
          });
        }
      }
    }
    const home: MatchGameStatRow[] = [];
    const away: MatchGameStatRow[] = [];
    for (const { row, teamId } of byPlayerTeam.values()) {
      if (teamId === homeId) home.push(row);
      else if (teamId === awayId) away.push(row);
    }
    home.sort((a, b) => b.score - a.score);
    away.sort((a, b) => b.score - a.score);
    return { home, away };
  }, [games, homeId, awayId]);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Link
          to="/schedule"
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card-2 px-3 py-2 text-sm text-secondary hover:bg-muted/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Schedule
        </Link>
        {(match.phase ?? "").toLowerCase() === "playoff" && (
          <Link
            to="/playoffs"
            className="inline-flex items-center gap-1.5 rounded-md border border-primary/30 bg-primary/15 px-3 py-2 text-sm font-semibold text-primary hover:bg-primary/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Swords className="h-4 w-4" /> View Full Bracket
          </Link>
        )}
      </div>

      <PageHeader
        title={`${homeName} vs ${awayName}`}
        description={`${match.phase}${match.round_name ? ` · ${match.round_name}` : ""}${match.group_code ? ` · Group ${match.group_code}` : ""} · Best-of-${match.best_of} · ${completedDate}`}
      />

      {/* Series score banner */}
      <div className="mb-6 rounded-lg border border-border bg-card-grad card-edge p-5">
        <div className="flex flex-col items-center gap-4 sm:flex-row sm:justify-center sm:gap-8">
          <div className="flex items-center gap-3">
            <TeamLogo
              name={homeName}
              abbreviation={teamAbbrevForSeasonTeam(homeId, indexes)}
              logoUrl={teamLogoForSeasonTeam(homeId, indexes)}
              color={teamColorForSeasonTeam(homeId, indexes)}
              size="lg"
            />
            <div className="text-left">
              <p className="text-display text-base font-bold text-foreground">
                {homeName}
              </p>
              <p className="text-xs text-muted">
                {teamAbbrevForSeasonTeam(homeId, indexes)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-display text-4xl font-bold tnum text-foreground">
              {homeWins}
            </span>
            <span className="text-display text-2xl font-bold text-muted">
              –
            </span>
            <span className="text-display text-4xl font-bold tnum text-foreground">
              {awayWins}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-right">
              <p className="text-display text-base font-bold text-foreground">
                {awayName}
              </p>
              <p className="text-xs text-muted">
                {teamAbbrevForSeasonTeam(awayId, indexes)}
              </p>
            </div>
            <TeamLogo
              name={awayName}
              abbreviation={teamAbbrevForSeasonTeam(awayId, indexes)}
              logoUrl={teamLogoForSeasonTeam(awayId, indexes)}
              color={teamColorForSeasonTeam(awayId, indexes)}
              size="lg"
            />
          </div>
        </div>
        {winnerId && (
          <p className="mt-3 text-center text-sm font-medium text-success">
            <Trophy className="mr-1.5 inline h-4 w-4" />
            Winner: {winnerId === homeId ? homeName : awayName}
          </p>
        )}
        <p className="mt-2 text-center text-xs text-muted">
          {games.length} {games.length === 1 ? "game" : "games"} played
        </p>
      </div>

      {games.length === 0 ? (
        <EmptyState
          title="This match has no published game data yet."
          message="Detailed statistics will appear here once game results are uploaded for this match."
        />
      ) : (
        <Tabs defaultValue="summary">
          <div className="scroll-x mb-4">
            <TabsList className="inline-flex w-max">
              <TabsTrigger value="summary" className="text-base md:text-sm">
                Series Summary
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

          {/* Series summary */}
          <TabsContent value="summary" className="space-y-4">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <ScoreboardTable
                title={homeName}
                rows={seriesTotals.home}
                indexes={indexes}
                isWinner={winnerId === homeId}
              />
              <ScoreboardTable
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

          {/* Individual games */}
          {games.map((g) => (
            <TabsContent key={g.gameNumber} value={`game-${g.gameNumber}`}>
              <GameTabContent game={g} indexes={indexes} />
            </TabsContent>
          ))}
        </Tabs>
      )}
    </div>
  );
}

/* ── ScoreboardTable ── */

function ScoreboardTable({
  title,
  rows,
  indexes,
  isWinner,
}: {
  title: string;
  rows: MatchGameStatRow[];
  indexes: import("@/lib/supabase/publicSnapshotTypes").SnapshotIndexes;
  isWinner: boolean;
}) {
  const totals: MatchGameStatRow = {
    playerId: "",
    seasonTeamId: null,
    score: rows.reduce((s, r) => s + r.score, 0),
    goals: rows.reduce((s, r) => s + r.goals, 0),
    assists: rows.reduce((s, r) => s + r.assists, 0),
    saves: rows.reduce((s, r) => s + r.saves, 0),
    shots: rows.reduce((s, r) => s + r.shots, 0),
    isMvp: false,
    demolitionsInflicted: null,
    demolitionsTaken: null,
  };

  return (
    <div
      className={cn(
        "rounded-lg border bg-card-grad card-edge",
        isWinner ? "border-success/30" : "border-border",
      )}
    >
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-2.5">
        <h4 className="text-display text-sm font-bold text-foreground">
          {title}
        </h4>
        {isWinner && (
          <span className="inline-flex items-center gap-1 rounded-full border border-success/30 bg-success/15 px-2 py-0.5 text-[10px] font-bold uppercase text-success">
            <Trophy className="h-3 w-3" /> Win
          </span>
        )}
      </div>
      {rows.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-muted">
          No statistics recorded.
        </p>
      ) : (
        <div className="scroll-x">
          <table className="w-full min-w-[520px] text-sm">
            <thead className="bg-card-2 text-left text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="px-3 py-2 font-semibold">Player</th>
                <th className="px-3 py-2 text-right font-semibold">Score</th>
                <th className="px-3 py-2 text-right font-semibold">G</th>
                <th className="px-3 py-2 text-right font-semibold">A</th>
                <th className="px-3 py-2 text-right font-semibold">Sv</th>
                <th className="px-3 py-2 text-right font-semibold">Sh</th>
                <th
                  className="px-3 py-2 text-right font-semibold"
                  title="Demolitions inflicted"
                >
                  DEM
                </th>
                <th
                  className="px-3 py-2 text-right font-semibold"
                  title="Demolitions taken"
                >
                  TAKEN
                </th>
                <th className="px-3 py-2 text-right font-semibold">Shot %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {rows.map((r) => {
                const pslug = playerSlug(r.playerId, indexes);
                return (
                  <tr key={r.playerId} className="hover:bg-muted/20">
                    <td className="whitespace-nowrap px-3 py-2 font-medium text-foreground">
                      {pslug ? (
                        <Link
                          to={`/players/${pslug}`}
                          className="hover:text-primary"
                        >
                          {playerDisplayName(r.playerId, indexes)}
                        </Link>
                      ) : (
                        playerDisplayName(r.playerId, indexes)
                      )}
                      {r.isMvp && (
                        <span className="ml-1.5 text-[10px] font-bold text-gold">
                          MVP
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right tnum text-secondary">
                      {fmtNum(r.score)}
                    </td>
                    <td className="px-3 py-2 text-right tnum text-secondary">
                      {r.goals}
                    </td>
                    <td className="px-3 py-2 text-right tnum text-secondary">
                      {r.assists}
                    </td>
                    <td className="px-3 py-2 text-right tnum text-secondary">
                      {r.saves}
                    </td>
                    <td className="px-3 py-2 text-right tnum text-secondary">
                      {r.shots}
                    </td>
                    <td className="px-3 py-2 text-right tnum text-secondary">
                      {fmtDemo(r.demolitionsInflicted)}
                    </td>
                    <td className="px-3 py-2 text-right tnum text-secondary">
                      {fmtDemo(r.demolitionsTaken)}
                    </td>
                    <td className="px-3 py-2 text-right tnum text-secondary">
                      {fmtPct(shootingPercentage(r.goals, r.shots))}
                    </td>
                  </tr>
                );
              })}
              <tr className="border-t-2 border-border bg-card-2/50 font-semibold">
                <td className="whitespace-nowrap px-3 py-2.5 text-foreground">
                  Team Total
                </td>
                <td className="px-3 py-2.5 text-right tnum text-foreground">
                  {fmtNum(totals.score)}
                </td>
                <td className="px-3 py-2.5 text-right tnum text-foreground">
                  {totals.goals}
                </td>
                <td className="px-3 py-2.5 text-right tnum text-foreground">
                  {totals.assists}
                </td>
                <td className="px-3 py-2.5 text-right tnum text-foreground">
                  {totals.saves}
                </td>
                <td className="px-3 py-2.5 text-right tnum text-foreground">
                  {totals.shots}
                </td>
                <td className="px-3 py-2.5 text-right tnum text-foreground">
                  {fmtDemo(totals.demolitionsInflicted)}
                </td>
                <td className="px-3 py-2.5 text-right tnum text-foreground">
                  {fmtDemo(totals.demolitionsTaken)}
                </td>
                <td className="px-3 py-2.5 text-right tnum text-foreground">
                  {fmtPct(shootingPercentage(totals.goals, totals.shots))}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** Format a nullable demolition count: null → "—"; 0 → "0"; n → string. */
function fmtDemo(v: number | null): string {
  if (v == null) return "—";
  return String(v);
}

/* ── GameTabContent ── */

function GameTabContent({
  game,
  indexes,
}: {
  game: ResolvedMatchGame;
  indexes: import("@/lib/supabase/publicSnapshotTypes").SnapshotIndexes;
}) {
  const blueName = teamNameForSeasonTeam(game.blueSeasonTeamId, indexes);
  const orangeName = teamNameForSeasonTeam(game.orangeSeasonTeamId, indexes);
  const blueWon = game.winnerSeasonTeamId === game.blueSeasonTeamId;
  const orangeWon = game.winnerSeasonTeamId === game.orangeSeasonTeamId;

  return (
    <div className="space-y-4">
      {/* Game score header */}
      <div className="flex items-center justify-center gap-4 rounded-lg border border-border bg-card-2 px-4 py-3">
        <div className="flex items-center gap-2">
          <TeamLogo
            name={blueName}
            abbreviation={teamAbbrevForSeasonTeam(
              game.blueSeasonTeamId,
              indexes,
            )}
            logoUrl={teamLogoForSeasonTeam(game.blueSeasonTeamId, indexes)}
            color={teamColorForSeasonTeam(game.blueSeasonTeamId, indexes)}
            size="sm"
          />
          <span className="text-sm font-semibold text-cyan-bright">
            {teamAbbrevForSeasonTeam(game.blueSeasonTeamId, indexes)}
          </span>
        </div>
        <span className="text-display text-2xl font-bold tnum text-foreground">
          {game.blueScore ?? 0} <span className="text-muted">–</span>{" "}
          {game.orangeScore ?? 0}
        </span>
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-warning">
            {teamAbbrevForSeasonTeam(game.orangeSeasonTeamId, indexes)}
          </span>
          <TeamLogo
            name={orangeName}
            abbreviation={teamAbbrevForSeasonTeam(
              game.orangeSeasonTeamId,
              indexes,
            )}
            logoUrl={teamLogoForSeasonTeam(game.orangeSeasonTeamId, indexes)}
            color={teamColorForSeasonTeam(game.orangeSeasonTeamId, indexes)}
            size="sm"
          />
        </div>
      </div>

      {/* Overtime / duration indicators */}
      <div className="flex flex-wrap justify-center gap-2">
        {game.overtime && (
          <span className="inline-flex items-center gap-1 rounded-full border border-warning/30 bg-warning/10 px-2.5 py-0.5 text-[11px] font-bold uppercase text-warning">
            <Clock className="h-3 w-3" /> Overtime
          </span>
        )}
        {game.durationSeconds != null && (
          <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/30 px-2.5 py-0.5 text-[11px] font-medium text-muted">
            <Clock className="h-3 w-3" /> {formatDuration(game.durationSeconds)}
          </span>
        )}
        {game.playedAt && (
          <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/30 px-2.5 py-0.5 text-[11px] font-medium text-muted">
            {new Date(game.playedAt).toLocaleDateString()}
          </span>
        )}
      </div>

      {/* Scoreboards */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ScoreboardTable
          title={`${blueName} (Blue)`}
          rows={game.blueStats}
          indexes={indexes}
          isWinner={blueWon}
        />
        <ScoreboardTable
          title={`${orangeName} (Orange)`}
          rows={game.orangeStats}
          indexes={indexes}
          isWinner={orangeWon}
        />
      </div>
    </div>
  );
}

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}
