/**
 * Estimated series-win-chance heuristic + matchup notes (pure, no network).
 *
 * Initial heuristic model (not calibrated betting odds): 70% published
 * regular-season power-score strength + 30% season game-win strength, both
 * placed on a comparable 0–1 league-relative scale via tie-aware percentiles,
 * then combined through a logistic function. Suppressed when evidence is
 * insufficient. Never uses this match's own results for an upcoming preview.
 *
 * Configuration is kept in one typed module with a model version so the
 * methodology disclosure can reference it. This module never mutates stored
 * data, power rankings, player Overall, awards, archetypes, or league results.
 */
import type {
  PublicSnapshot,
  SnapshotIndexes,
  PubMatch,
} from "@/lib/supabase/publicSnapshotTypes";
import { safeDiv } from "./publicStatsHelpers";
import { computeTeamSeasonStats, computeTeamPerformance } from "./teamStats";
import type {
  PowerRankingEditionWithEntries,
  PowerRankingEntryRaw,
} from "@/lib/supabase/powerRankingTypes";
import { rankingTypeOf } from "@/lib/supabase/powerRankings";
import type { TeamComparisonData } from "./matchComparison";

export const MATCH_PREDICTOR_CONFIG = {
  modelVersion: "match-predictor-v1",
  powerScoreWeight: 0.7,
  gameWinWeight: 0.3,
  logisticK: 2,
  minGamesPerTeam: 5,
  minPopulationTeams: 4,
  gameWinPriorGames: 5,
} as const;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Tie-aware percentile of a value in a population (ascending, 0–100).
 * Identical values receive identical percentiles. An empty population (a
 * non-discriminating metric) returns the neutral 50.
 */
export function tiePercentile(value: number, population: number[]): number {
  if (population.length === 0) return 50;
  let less = 0;
  let equal = 0;
  for (const v of population) {
    if (v < value) less++;
    else if (v === value) equal++;
  }
  if (equal === population.length) return 50;
  const rank = less + (equal - 1) / 2;
  return (rank / (population.length - 1)) * 100;
}

export interface WinChanceResult {
  homeChance: number;
  awayChance: number;
  homePct: number;
  awayPct: number;
  available: boolean;
  unavailableReason: string | null;
  homeStrength: number;
  awayStrength: number;
  populationSize: number;
  homeGames: number;
  awayGames: number;
  editionLabel: string | null;
  isPreseason: boolean;
}

function neutralResult(reason: string): WinChanceResult {
  return {
    homeChance: 0.5,
    awayChance: 0.5,
    homePct: 50,
    awayPct: 50,
    available: false,
    unavailableReason: reason,
    homeStrength: 0.5,
    awayStrength: 0.5,
    populationSize: 0,
    homeGames: 0,
    awayGames: 0,
    editionLabel: null,
    isPreseason: false,
  };
}

/**
 * Compute the estimated series win chance for an UPCOMING match. Uses the
 * latest eligible published regular-season power scores and season game-win
 * strength, both on a comparable 0–1 league-relative scale via tie-aware
 * percentiles. Suppressed when evidence is insufficient.
 *
 * Only call for upcoming matches. For completed matches the caller must not
 * present a prediction derived from results that include the match (no
 * historical snapshot infrastructure exists, so historical odds are omitted).
 */
export function estimateSeriesWinChance(
  match: PubMatch,
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
  editions: PowerRankingEditionWithEntries[],
): WinChanceResult {
  const homeId = match.home_season_team_id ?? "";
  const awayId = match.away_season_team_id ?? "";
  const cfg = MATCH_PREDICTOR_CONFIG;

  const teamRows = snap.seasonTeams.map((st) => {
    const perf = computeTeamPerformance(st.id, snap, indexes);
    const season = computeTeamSeasonStats(st.id, snap, indexes);
    return {
      id: st.id,
      games: season.gamesPlayed,
      gameWins: season.gameWins,
      perf,
    };
  });
  const eligible = teamRows.filter((t) => t.games >= cfg.minGamesPerTeam);

  if (eligible.length < cfg.minPopulationTeams) {
    return neutralResult(
      "Not enough comparable data (fewer than 4 eligible teams)",
    );
  }

  const homeRow = teamRows.find((t) => t.id === homeId);
  const awayRow = teamRows.find((t) => t.id === awayId);
  if (!homeRow || !awayRow) return neutralResult("Not enough comparable data");
  if (
    homeRow.games < cfg.minGamesPerTeam ||
    awayRow.games < cfg.minGamesPerTeam
  ) {
    return neutralResult("One or both teams have fewer than 5 completed games");
  }

  const regular = editions.filter((e) => rankingTypeOf(e) === "regular_season");
  if (regular.length === 0) {
    return neutralResult("No published regular-season power ranking");
  }
  const edition = [...regular].sort((a, b) => {
    const rd = (b.ranking_date ?? "").localeCompare(a.ranking_date ?? "");
    if (rd !== 0) return rd;
    return (b.edition_number ?? 0) - (a.edition_number ?? 0);
  })[0];

  const entryByTeam = new Map<string, PowerRankingEntryRaw>();
  for (const e of edition.entries) {
    if (e.season_team_id) entryByTeam.set(e.season_team_id, e);
  }
  const homeEntry = entryByTeam.get(homeId);
  const awayEntry = entryByTeam.get(awayId);
  if (
    !homeEntry ||
    !awayEntry ||
    homeEntry.power_score == null ||
    awayEntry.power_score == null
  ) {
    return neutralResult(
      "Both teams need a published power score from the same edition",
    );
  }

  const powerPop: number[] = [];
  for (const t of eligible) {
    const e = entryByTeam.get(t.id);
    if (e?.power_score != null) powerPop.push(e.power_score);
  }
  if (powerPop.length < cfg.minPopulationTeams) {
    return neutralResult("Not enough comparable power-score data");
  }

  const totalGameWins = eligible.reduce((s, t) => s + t.gameWins, 0);
  const totalGames = eligible.reduce((s, t) => s + t.games, 0);
  const leagueGwr = safeDiv(totalGameWins, totalGames);

  const adjustedGwr = (wins: number, games: number) =>
    (wins + cfg.gameWinPriorGames * leagueGwr) /
    (games + cfg.gameWinPriorGames);

  const homeAdjGwr = adjustedGwr(homeRow.gameWins, homeRow.games);
  const awayAdjGwr = adjustedGwr(awayRow.gameWins, awayRow.games);
  const gwrPop = eligible.map((t) => adjustedGwr(t.gameWins, t.games));

  const homePowerP = tiePercentile(homeEntry.power_score, powerPop) / 100;
  const awayPowerP = tiePercentile(awayEntry.power_score, powerPop) / 100;
  const homeGwrP = tiePercentile(homeAdjGwr, gwrPop) / 100;
  const awayGwrP = tiePercentile(awayAdjGwr, gwrPop) / 100;

  const homeStrength =
    cfg.powerScoreWeight * homePowerP + cfg.gameWinWeight * homeGwrP;
  const awayStrength =
    cfg.powerScoreWeight * awayPowerP + cfg.gameWinWeight * awayGwrP;

  const homeChance =
    1 / (1 + Math.exp(-cfg.logisticK * (homeStrength - awayStrength)));
  const awayChance = 1 - homeChance;

  const homePct = Math.round(homeChance * 100);
  if (homePct === 0 || homePct === 100)
    return neutralResult("Not enough comparable data");
  let awayPct = 100 - homePct;
  if (awayPct === 0) awayPct = 1;

  const editionLabel =
    edition.title ??
    (edition.ranking_date
      ? new Date(edition.ranking_date).toLocaleDateString()
      : null);

  return {
    homeChance: clamp(homeChance, 0.001, 0.999),
    awayChance: clamp(awayChance, 0.001, 0.999),
    homePct,
    awayPct,
    available: true,
    unavailableReason: null,
    homeStrength,
    awayStrength,
    populationSize: eligible.length,
    homeGames: homeRow.games,
    awayGames: awayRow.games,
    editionLabel,
    isPreseason: false,
  };
}

/**
 * Derive up to three factual matchup observations from the comparison. Uses
 * actual values and sample sizes. Never invents tactical conclusions.
 */
export interface MatchupNote {
  /** Short leading label, e.g. "Scoring edge". */
  lead: string;
  /** Factual sentence using actual team names and sample sizes. */
  text: string;
}

/**
 * Derive up to three factual matchup observations from the comparison. Uses
 * actual team names and sample sizes. Never invents tactical conclusions
 * about positioning, possession, passing sequences, or rotations.
 */
export function buildMatchupNotes(comp: TeamComparisonData): MatchupNote[] {
  const notes: MatchupNote[] = [];
  const get = (key: string) => comp.rows.find((r) => r.key === key);
  const home = comp.homeName;
  const away = comp.awayName;

  const goals = get("goalsPerGame");
  if (goals && goals.left != null && goals.right != null) {
    const diff = goals.left - goals.right;
    if (Math.abs(diff) >= 0.1) {
      const leader = diff > 0 ? home : away;
      notes.push({
        lead: "Scoring edge",
        text: `${leader} averages ${Math.max(goals.left, goals.right).toFixed(2)} goals per game compared with ${Math.min(goals.left, goals.right).toFixed(2)} for ${diff > 0 ? away : home}.`,
      });
    }
  }

  const conceded = get("goalsAgainstPerGame");
  if (conceded && conceded.left != null && conceded.right != null) {
    if (Math.abs(conceded.left - conceded.right) >= 0.1) {
      const lower = conceded.left < conceded.right ? home : away;
      const val = Math.min(conceded.left, conceded.right);
      const games =
        conceded.left < conceded.right ? comp.homeGames : comp.awayGames;
      notes.push({
        lead: "Defensive record",
        text: `${lower} has conceded ${val.toFixed(2)} goals per game across ${games} games.`,
      });
    }
  }

  const demos = get("demosInflictedPerGame");
  if (demos && demos.left != null && demos.right != null) {
    if (Math.abs(demos.left - demos.right) >= 0.1) {
      const higher = demos.left > demos.right ? home : away;
      const val = Math.max(demos.left, demos.right);
      const covered =
        demos.left > demos.right ? comp.homeGames : comp.awayGames;
      notes.push({
        lead: "Physical activity",
        text: `${higher}'s verified demolition average is higher, at ${val.toFixed(2)} per game (data available across ${covered} games).`,
      });
    }
  }

  if (notes.length === 0) {
    if (comp.homePowerRank != null && comp.awayPowerRank != null) {
      notes.push({
        lead: "Power rankings",
        text: `Power rankings place ${home} #${comp.homePowerRank} and ${away} #${comp.awayPowerRank}.`,
      });
    } else {
      notes.push({
        lead: "Even matchup",
        text: "No statistically meaningful separation between these teams in published season statistics.",
      });
    }
  }
  return notes.slice(0, 3);
}
