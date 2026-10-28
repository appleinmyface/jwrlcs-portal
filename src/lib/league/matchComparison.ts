/**
 * Team comparison selectors for the match-detail page (pure, no network).
 *
 * Reuses the existing team-stat selectors (computeTeamSeasonStats,
 * computeTeamPerformance) and published power-ranking editions. Team per-game
 * counting statistics are computed as sum of the team's player statistics /
 * distinct eligible team games (never divided by player appearances). Goals
 * for/against/differential come from authoritative final game scores. Shooting
 * % = total team goals / total team shots (never an average of player
 * percentages). Demolition averages use independently complete team samples
 * per metric; missing demos are never zero. Historical season_team_id
 * attribution is preserved.
 *
 * This module never mutates stored data, power rankings, player Overall,
 * awards, archetypes, parser behavior, or league results.
 */
import type {
  PublicSnapshot,
  SnapshotIndexes,
  PubMatch,
} from "@/lib/supabase/publicSnapshotTypes";
import {
  safeDiv,
  shootingPercentage,
  isCompletedGame,
  isCompletedMatch,
} from "./publicStatsHelpers";
import {
  computeTeamSeasonStats,
  computeTeamPerformance,
} from "./teamStats";
import type {
  PowerRankingEditionWithEntries,
  PowerRankingEntryRaw,
} from "@/lib/supabase/powerRankingTypes";
import { rankingTypeOf } from "@/lib/supabase/powerRankings";

export interface TeamComparisonStat {
  key: string;
  label: string;
  left: number | null;
  right: number | null;
  format: "count2" | "pct1" | "record" | "int" | "rank";
  higherIsBetter: boolean | null;
  note?: string;
}

export interface FormEntry {
  matchId: string;
  result: "W" | "L";
  opponentSeasonTeamId: string | null;
  scoreLabel: string;
  completedAt: string | null;
}

export interface TeamComparisonData {
  rows: TeamComparisonStat[];
  homeSeasonTeamId: string;
  awaySeasonTeamId: string;
  homeGames: number;
  awayGames: number;
  homeSeries: number;
  awaySeries: number;
  scopeLabel: string;
  homeForm: FormEntry[];
  awayForm: FormEntry[];
  homePowerRank: number | null;
  awayPowerRank: number | null;
  homePowerScore: number | null;
  awayPowerScore: number | null;
  powerRankingEditionLabel: string | null;
  powerRankingIsPreseason: boolean;
}

function coveredGameCount(seasonTeamId: string, indexes: SnapshotIndexes): number {
  const teamStats = indexes.statisticsBySeasonTeamId.get(seasonTeamId) ?? [];
  const gameById = indexes.gamesById;
  const ids = new Set<string>();
  for (const s of teamStats) {
    const g = gameById.get(s.game_id);
    if (g && isCompletedGame(g)) ids.add(s.game_id);
  }
  return ids.size;
}

function demoCoverageNote(
  hInf: number,
  hElig: number,
  aInf: number,
  aElig: number,
): string | undefined {
  const homePartial = hElig > 0 && hInf < hElig;
  const awayPartial = aElig > 0 && aInf < aElig;
  if (homePartial || awayPartial) {
    return `coverage: H ${hInf}/${hElig} · A ${aInf}/${aElig}`;
  }
  return undefined;
}

function teamRecentForm(
  seasonTeamId: string,
  indexes: SnapshotIndexes,
  excludeMatchId?: string,
): FormEntry[] {
  return (indexes.matchesBySeasonTeamId.get(seasonTeamId) ?? [])
    .filter(isCompletedMatch)
    .filter((m) => m.id !== excludeMatchId)
    .sort((a, b) => (b.completed_at ?? "").localeCompare(a.completed_at ?? ""))
    .slice(0, 5)
    .map((m) => {
      const isHome = m.home_season_team_id === seasonTeamId;
      const teamWins = isHome
        ? (m.home_series_wins ?? 0)
        : (m.away_series_wins ?? 0);
      const oppWins = isHome
        ? (m.away_series_wins ?? 0)
        : (m.home_series_wins ?? 0);
      const oppId = isHome
        ? m.away_season_team_id
        : m.home_season_team_id;
      const won = m.winner_season_team_id === seasonTeamId;
      return {
        matchId: m.id,
        result: won ? ("W" as const) : ("L" as const),
        opponentSeasonTeamId: oppId,
        scoreLabel: `${teamWins}-${oppWins}`,
        completedAt: m.completed_at,
      };
    });
}

interface PowerRankLookup {
  entry: PowerRankingEntryRaw | null;
  rank: number | null;
  powerScore: number | null;
  editionLabel: string | null;
  isPreseason: boolean;
}

function buildPowerRankLookup(
  seasonTeamId: string,
  editions: PowerRankingEditionWithEntries[],
): PowerRankLookup {
  const regular = editions.filter(
    (e) => rankingTypeOf(e) === "regular_season",
  );
  const pool = regular.length > 0 ? regular : editions;
  if (pool.length === 0) {
    return {
      entry: null,
      rank: null,
      powerScore: null,
      editionLabel: null,
      isPreseason: false,
    };
  }
  const edition = [...pool].sort((a, b) => {
    const rd = (b.ranking_date ?? "").localeCompare(a.ranking_date ?? "");
    if (rd !== 0) return rd;
    return (b.edition_number ?? 0) - (a.edition_number ?? 0);
  })[0];
  const entry =
    edition.entries.find((e) => e.season_team_id === seasonTeamId) ?? null;
  const label =
    edition.title ??
    (edition.ranking_date
      ? new Date(edition.ranking_date).toLocaleDateString()
      : null);
  return {
    entry,
    rank: entry?.rank ?? null,
    powerScore: entry?.power_score ?? null,
    editionLabel: label,
    isPreseason: rankingTypeOf(edition) === "preseason",
  };
}

/**
 * Build the full team comparison for a match. Uses the selected match's season
 * and regular-season scope. For playoff matches the baseline is still the
 * regular-season stats (labelled), because no separate playoff-stat population
 * exists in the snapshot.
 */
export function buildTeamComparison(
  match: PubMatch,
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
  editions: PowerRankingEditionWithEntries[],
): TeamComparisonData {
  const homeId = match.home_season_team_id ?? "";
  const awayId = match.away_season_team_id ?? "";

  const homeSeason = computeTeamSeasonStats(homeId, snap, indexes);
  const awaySeason = computeTeamSeasonStats(awayId, snap, indexes);
  const homePerf = computeTeamPerformance(homeId, snap, indexes);
  const awayPerf = computeTeamPerformance(awayId, snap, indexes);

  const homePr = buildPowerRankLookup(homeId, editions);
  const awayPr = buildPowerRankLookup(awayId, editions);

  const isPlayoff = (match.phase ?? "").toLowerCase() === "playoff";
  const scopeLabel = isPlayoff
    ? "Regular Season baseline (playoff match)"
    : "Regular Season · All Weeks";

  const hg = homeSeason.gamesPlayed;
  const ag = awaySeason.gamesPlayed;
  const homeCovered = coveredGameCount(homeId, indexes);
  const awayCovered = coveredGameCount(awayId, indexes);

  const rows: TeamComparisonStat[] = [
    {
      key: "seriesRecord",
      label: "Series Record",
      left: homeSeason.seriesPlayed,
      right: awaySeason.seriesPlayed,
      format: "record",
      higherIsBetter: null,
      note: `${homeSeason.seriesWins}-${homeSeason.seriesLosses} · ${homeSeason.seriesWinPct.toFixed(1)}%`,
    },
    {
      key: "seriesWinPct",
      label: "Series Win %",
      left: homeSeason.seriesWinPct,
      right: awaySeason.seriesWinPct,
      format: "pct1",
      higherIsBetter: true,
    },
    {
      key: "gameRecord",
      label: "Game Record",
      left: homeSeason.gamesPlayed,
      right: awaySeason.gamesPlayed,
      format: "record",
      higherIsBetter: null,
      note: `${homeSeason.gameWins}-${homeSeason.gameLosses} · ${safeDiv(homeSeason.gameWins, homeSeason.gamesPlayed) * 100}%`,
    },
    {
      key: "gameWinPct",
      label: "Game Win %",
      left: safeDiv(homeSeason.gameWins, homeSeason.gamesPlayed) * 100,
      right: safeDiv(awaySeason.gameWins, awaySeason.gamesPlayed) * 100,
      format: "pct1",
      higherIsBetter: true,
    },
    {
      key: "goalsPerGame",
      label: "Goals / Game",
      left: hg > 0 ? safeDiv(homePerf.goalsFor, hg) : null,
      right: ag > 0 ? safeDiv(awayPerf.goalsFor, ag) : null,
      format: "count2",
      higherIsBetter: true,
      note: "authoritative game scores",
    },
    {
      key: "goalsAgainstPerGame",
      label: "Goals Conceded / Game",
      left: hg > 0 ? safeDiv(homePerf.goalsAgainst, hg) : null,
      right: ag > 0 ? safeDiv(awayPerf.goalsAgainst, ag) : null,
      format: "count2",
      higherIsBetter: false,
      note: "lower is favorable",
    },
    {
      key: "goalDiffPerGame",
      label: "Goal Differential / Game",
      left:
        hg > 0 ? safeDiv(homePerf.goalsFor - homePerf.goalsAgainst, hg) : null,
      right:
        ag > 0 ? safeDiv(awayPerf.goalsFor - awayPerf.goalsAgainst, ag) : null,
      format: "count2",
      higherIsBetter: true,
    },
    {
      key: "scorePerGame",
      label: "Team Score / Game",
      left: homeCovered > 0 ? safeDiv(homePerf.playerScore, homeCovered) : null,
      right: awayCovered > 0 ? safeDiv(awayPerf.playerScore, awayCovered) : null,
      format: "count2",
      higherIsBetter: true,
      note: "summed player score",
    },
    {
      key: "assistsPerGame",
      label: "Assists / Game",
      left: homeCovered > 0 ? safeDiv(homePerf.assists, homeCovered) : null,
      right: awayCovered > 0 ? safeDiv(awayPerf.assists, awayCovered) : null,
      format: "count2",
      higherIsBetter: true,
    },
    {
      key: "savesPerGame",
      label: "Saves / Game",
      left: homeCovered > 0 ? safeDiv(homePerf.saves, homeCovered) : null,
      right: awayCovered > 0 ? safeDiv(awayPerf.saves, awayCovered) : null,
      format: "count2",
      higherIsBetter: true,
    },
    {
      key: "shotsPerGame",
      label: "Shots / Game",
      left: homeCovered > 0 ? safeDiv(homePerf.shots, homeCovered) : null,
      right: awayCovered > 0 ? safeDiv(awayPerf.shots, awayCovered) : null,
      format: "count2",
      higherIsBetter: true,
    },
    {
      key: "shootingPct",
      label: "Shooting %",
      left: shootingPercentage(homePerf.playerGoals, homePerf.shots),
      right: shootingPercentage(awayPerf.playerGoals, awayPerf.shots),
      format: "pct1",
      higherIsBetter: true,
      note: "team goals / team shots",
    },
    {
      key: "demosInflictedPerGame",
      label: "Demos Inflicted / Game",
      left: homePerf.avgDemosInflicted,
      right: awayPerf.avgDemosInflicted,
      format: "count2",
      higherIsBetter: true,
      note: demoCoverageNote(
        homePerf.demosInflictedCoveredGames,
        homePerf.demosEligibleTeamGames,
        awayPerf.demosInflictedCoveredGames,
        awayPerf.demosEligibleTeamGames,
      ),
    },
    {
      key: "demosTakenPerGame",
      label: "Demos Taken / Game",
      left: homePerf.avgDemosTaken,
      right: awayPerf.avgDemosTaken,
      format: "count2",
      higherIsBetter: false,
      note: "recorded activity, not better play",
    },
    {
      key: "powerRank",
      label: "Power Rank",
      left: homePr.rank,
      right: awayPr.rank,
      format: "rank",
      higherIsBetter: false,
      note:
        homePr.isPreseason || awayPr.isPreseason
          ? "preseason baseline"
          : undefined,
    },
    {
      key: "powerScore",
      label: "Power Score",
      left: homePr.powerScore,
      right: awayPr.powerScore,
      format: "count2",
      higherIsBetter: true,
    },
  ];

  return {
    rows,
    homeSeasonTeamId: homeId,
    awaySeasonTeamId: awayId,
    homeGames: hg,
    awayGames: ag,
    homeSeries: homeSeason.seriesPlayed,
    awaySeries: awaySeason.seriesPlayed,
    scopeLabel: scopeLabel,
    homeForm: teamRecentForm(homeId, indexes, match.id),
    awayForm: teamRecentForm(awayId, indexes, match.id),
    homePowerRank: homePr.rank,
    awayPowerRank: awayPr.rank,
    homePowerScore: homePr.powerScore,
    awayPowerScore: awayPr.powerScore,
    powerRankingEditionLabel: homePr.editionLabel ?? awayPr.editionLabel,
    powerRankingIsPreseason: homePr.isPreseason || awayPr.isPreseason,
  };
}
