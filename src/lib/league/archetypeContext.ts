/**
 * Archetype context builders — league benchmarks, shared-game teammate
 * context, and official-MMR context.
 *
 * Pure functions over the normalized snapshot. No network requests. All
 * relationships use stable UUIDs. These supplement the statistical
 * classification in archetypeEngine.ts; they never change which archetype is
 * assigned, only the explanatory context attached to it.
 *
 * League benchmarks compare each player against the full eligible
 * regular-season population (per-game rates so more games do not imply
 * stronger performance). Teammate context uses historical season_team_id +
 * shared-game lineups — a transferred player's old games are never compared
 * against their new teammates. MMR context uses the player record's official
 * JWRL rating relative to current-season teammates only when a reliable
 * baseline exists; it never dictates play style.
 */
import type {
  LeagueBenchmark,
  MmrContext,
  TeammateContext,
  Metric,
} from "./archetypes";
import { percentileRank } from "./archetypes";
import type {
  PublicSnapshot,
  SnapshotIndexes,
  PubPlayer,
} from "@/lib/supabase/publicSnapshotTypes";
import { isCompletedGame } from "./publicStatsHelpers";
import { shootingPercentage } from "./publicStatsHelpers";

/* ── league benchmarks ────────────────────────────────────────────────── */

export interface PlayerMetricSamples {
  /** Per-player per-game metric values for the eligible population. */
  byPlayer: Map<string, Record<string, number>>;
  /** Pooled per-metric populations (only players with that metric available). */
  populations: Record<string, number[]>;
  /** Pooled league per-game averages: summed values / summed samples. */
  averages: Record<string, number>;
}

/**
 * Build per-metric league benchmark context for one player against the full
 * eligible regular-season population. Per-game rates (G/A/S/H/D/T) and
 * shooting % (E) are computed per player; the league average is the POOLED
 * per-game baseline (summed values / summed samples), not an average of
 * player averages. Shooting % league average = summed goals / summed shots.
 *
 * A player is "qualified" for a metric when they have a non-null value for it
 * (demos) or enough samples (shooting % needs ≥20 shots). Rank is 1-based
 * among qualified players, tie-aware (tied players share the lower rank);
 * null when the player is unqualified for that metric.
 */
export function buildPlayerBenchmarks(
  playerId: string,
  statsList: PlayerSeasonStatsLike[],
  subjectStats: PlayerSeasonStatsLike,
): LeagueBenchmark[] {
  const out: LeagueBenchmark[] = [];
  const metricKeys: { key: string; metric: Metric }[] = [
    { key: "avgGoals", metric: "G" },
    { key: "avgAssists", metric: "A" },
    { key: "avgSaves", metric: "S" },
    { key: "avgShots", metric: "H" },
  ];
  for (const { key, metric } of metricKeys) {
    const pop: number[] = [];
    let valueSum = 0;
    let sampleCount = 0;
    for (const s of statsList) {
      if (s.gamesPlayed <= 0) continue;
      const v = (s as unknown as Record<string, number>)[key];
      if (typeof v !== "number" || !Number.isFinite(v)) continue;
      pop.push(v);
      valueSum += v;
      sampleCount++;
    }
    const subjectVal = (subjectStats as unknown as Record<string, number>)[key];
    if (typeof subjectVal !== "number" || !Number.isFinite(subjectVal))
      continue;
    const leagueAverage = sampleCount > 0 ? valueSum / sampleCount : 0;
    const pct = percentileRank(subjectVal, pop);
    const rank = rankDescending(subjectVal, pop);
    out.push({
      metric,
      value: subjectVal,
      leagueAverage,
      percentile: Math.round(pct * 10) / 10,
      rank,
      qualifiedCount: pop.length,
    });
  }

  // Shooting % (E): pooled goals / pooled shots. Qualified = ≥20 shots.
  let poolGoals = 0;
  let poolShots = 0;
  const ePop: number[] = [];
  for (const s of statsList) {
    if (s.gamesPlayed <= 0) continue;
    if (s.shots >= 20) {
      ePop.push(shootingPercentage(s.goals, s.shots));
    }
    poolGoals += s.goals;
    poolShots += s.shots;
  }
  const eLeagueAvg = poolShots > 0 ? (poolGoals / poolShots) * 100 : 0;
  const subjectE = shootingPercentage(subjectStats.goals, subjectStats.shots);
  if (subjectStats.shots >= 20) {
    out.push({
      metric: "E",
      value: subjectE,
      leagueAverage: eLeagueAvg,
      percentile: Math.round(percentileRank(subjectE, ePop) * 10) / 10,
      rank: rankDescending(subjectE, ePop),
      qualifiedCount: ePop.length,
    });
  }

  // Demos (D/T): per-player averages over verified samples; pooled average =
  // summed verified totals / summed verified sample counts.
  for (const { key, metric } of [
    { key: "avgDemosInflicted", metric: "D" as Metric },
    { key: "avgDemosTaken", metric: "T" as Metric },
  ]) {
    const pop: number[] = [];
    let totalSum = 0;
    let sampleCount = 0;
    for (const s of statsList) {
      const v = (s as unknown as Record<string, number | null>)[key];
      if (v == null || !Number.isFinite(v)) continue;
      pop.push(v);
      // Use the verified total + verified-game count for the pooled average.
      const totalKey =
        metric === "D" ? "demolitionsInflicted" : "demolitionsTaken";
      const verifiedKey = "demosGamesWithVerified";
      const total = (s as unknown as Record<string, number | null>)[totalKey];
      const verified = (s as unknown as Record<string, number>)[verifiedKey];
      if (typeof total === "number" && typeof verified === "number") {
        totalSum += total;
        sampleCount += verified;
      }
    }
    const subjectVal = (
      subjectStats as unknown as Record<string, number | null>
    )[key];
    if (subjectVal == null || !Number.isFinite(subjectVal)) continue;
    const leagueAverage = sampleCount > 0 ? totalSum / sampleCount : 0;
    out.push({
      metric,
      value: subjectVal,
      leagueAverage,
      percentile: Math.round(percentileRank(subjectVal, pop) * 10) / 10,
      rank: rankDescending(subjectVal, pop),
      qualifiedCount: pop.length,
    });
  }
  return out;
}

/** 1-based rank among qualified players, descending (highest = rank 1). */
function rankDescending(value: number, population: number[]): number | null {
  if (population.length === 0) return null;
  let strictlyGreater = 0;
  for (const v of population) if (v > value) strictlyGreater++;
  return strictlyGreater + 1;
}

/* ── teammate context ─────────────────────────────────────────────────── */

/**
 * Compute shared-game teammate context for one player. A "shared game" is a
 * completed game where the player and at least one other teammate (same
 * season_team_id on that game's stat rows) both have stat rows. Shares are
 * computed from summed values across shared games; a zero team denominator
 * means unavailable (null), not zero. leadsOffense/leadsPhysical compare the
 * player's summed totals against teammates in the same shared games.
 *
 * A transferred player's old games use the season_team_id on those stat rows,
 * so they are only compared against teammates on that same team in those
 * games — never against a new team's roster.
 */
export function buildTeammateContext(
  playerId: string,
  snapshot: PublicSnapshot,
  indexes: SnapshotIndexes,
): TeammateContext | null {
  const playerStats = indexes.statisticsByPlayerId.get(playerId) ?? [];
  const gameById = indexes.gamesById;

  // Group the player's completed-game stat rows by game_id → season_team_id.
  const playerGameTeam = new Map<string, string | null>();
  for (const s of playerStats) {
    const g = gameById.get(s.game_id);
    if (!g || !isCompletedGame(g)) continue;
    playerGameTeam.set(s.game_id, s.season_team_id ?? null);
  }

  // For each shared game, gather all teammates' summed stats.
  let sharedGames = 0;
  let pGoals = 0;
  let pAssists = 0;
  let pShots = 0;
  let pSaves = 0;
  let pDemosInf = 0;
  let pDemosTaken = 0;
  let pDemosInfGames = 0;
  let tGoals = 0;
  let tAssists = 0;
  let tShots = 0;
  let tSaves = 0;
  let tDemosInf = 0;
  let tDemosTaken = 0;
  let tDemosInfGames = 0;
  let tDemosTakenGames = 0;
  // Track per-teammate totals for lead checks.
  const teammateGoalTotals = new Map<string, number>();
  const teammateSaveTotals = new Map<string, number>();
  const teammateDemoInfTotals = new Map<string, number>();

  for (const [gameId, teamId] of playerGameTeam) {
    if (!teamId) continue;
    const gameRows = indexes.statisticsByGameId.get(gameId) ?? [];
    const teammates = gameRows.filter((r) => {
      if (r.player_id === playerId) return false;
      if (r.season_team_id !== teamId) return false;
      const game = gameById.get(r.game_id);
      return game != null && isCompletedGame(game);
    });
    if (teammates.length === 0) continue;
    sharedGames++;

    const pRow = playerStats.find(
      (r) => r.game_id === gameId && r.season_team_id === teamId,
    );
    if (pRow) {
      pGoals += pRow.goals;
      pAssists += pRow.assists;
      pShots += pRow.shots;
      pSaves += pRow.saves;
      const inf = verifiedDemo(pRow.demolitions_inflicted);
      const taken = verifiedDemo(pRow.demolitions_taken);
      if (inf != null) {
        pDemosInf += inf;
        pDemosInfGames++;
      }
      if (taken != null) pDemosTaken += taken;
    }
    for (const r of teammates) {
      tGoals += r.goals;
      tAssists += r.assists;
      tShots += r.shots;
      tSaves += r.saves;
      const inf = verifiedDemo(r.demolitions_inflicted);
      const taken = verifiedDemo(r.demolitions_taken);
      if (inf != null) {
        tDemosInf += inf;
        tDemosInfGames++;
        teammateDemoInfTotals.set(
          r.player_id,
          (teammateDemoInfTotals.get(r.player_id) ?? 0) + inf,
        );
      }
      if (taken != null) {
        tDemosTaken += taken;
        tDemosTakenGames++;
      }
      teammateGoalTotals.set(
        r.player_id,
        (teammateGoalTotals.get(r.player_id) ?? 0) + r.goals,
      );
      teammateSaveTotals.set(
        r.player_id,
        (teammateSaveTotals.get(r.player_id) ?? 0) + r.saves,
      );
    }
  }

  if (sharedGames === 0) return null;

  const teamGoals = pGoals + tGoals;
  const teamAssists = pAssists + tAssists;
  const teamShots = pShots + tShots;
  const teamSaves = pSaves + tSaves;

  const maxTeammateGoals =
    teammateGoalTotals.size > 0 ? Math.max(...teammateGoalTotals.values()) : -1;
  const maxTeammateSaves =
    teammateSaveTotals.size > 0 ? Math.max(...teammateSaveTotals.values()) : -1;
  const maxTeammateDemoInf =
    teammateDemoInfTotals.size > 0
      ? Math.max(...teammateDemoInfTotals.values())
      : -1;

  return {
    sharedGames,
    goalShare: teamGoals > 0 ? pGoals / teamGoals : null,
    assistShare: teamAssists > 0 ? pAssists / teamAssists : null,
    shotShare: teamShots > 0 ? pShots / teamShots : null,
    saveShare: teamSaves > 0 ? pSaves / teamSaves : null,
    goalInvolvement: teamGoals > 0 ? (pGoals + pAssists) / teamGoals : null,
    leadsOffense: pGoals > 0 && pGoals > maxTeammateGoals,
    leadsDefense: pSaves > 0 && pSaves > maxTeammateSaves,
    leadsPhysical:
      pDemosInfGames > 0 &&
      pDemosInf > maxTeammateDemoInf &&
      maxTeammateDemoInf >= 0,
  };
}

function verifiedDemo(v: number | null | undefined): number | null {
  if (
    typeof v === "number" &&
    Number.isFinite(v) &&
    Number.isInteger(v) &&
    v >= 0
  )
    return v;
  return null;
}

/* ── MMR context ─────────────────────────────────────────────────────── */

/**
 * Compute official-MMR context for a player relative to their current-season
 * teammates. Uses each player record's official_jwrl_rating. Position is
 * among rated teammates (including the player); ties are "joint-highest".
 * Returns null when the player has no rating or no rated teammates.
 *
 * MMR is explanatory only — it never changes the assigned archetype.
 */
export function buildMmrContext(
  playerId: string,
  snapshot: PublicSnapshot,
  indexes: SnapshotIndexes,
): MmrContext | null {
  const player = indexes.playersById.get(playerId);
  if (!player) return null;
  const rating = player.official_jwrl_rating;
  if (rating == null || !Number.isFinite(rating)) return null;

  // Resolve current-season team membership.
  const mems = indexes.membershipsByPlayerId.get(playerId) ?? [];
  const active = mems
    .filter(
      (m) =>
        (m.membership_status ?? "").toLowerCase() === "active" &&
        m.ended_at === null,
    )
    .sort((a, b) => (b.joined_at ?? "").localeCompare(a.joined_at ?? ""));
  const seasonTeamId = active[0]?.season_team_id ?? null;
  if (!seasonTeamId) return null;

  // Gather rated teammates on the same season team.
  const teamMems = indexes.membershipsBySeasonTeamId.get(seasonTeamId) ?? [];
  const teammateIds = teamMems
    .filter(
      (m) =>
        (m.membership_status ?? "").toLowerCase() === "active" &&
        m.ended_at === null &&
        m.player_id !== playerId,
    )
    .map((m) => m.player_id);

  const ratings: number[] = [rating];
  for (const tid of teammateIds) {
    const tp = indexes.playersById.get(tid) as PubPlayer | undefined;
    const r = tp?.official_jwrl_rating;
    if (r != null && Number.isFinite(r)) ratings.push(r);
  }
  if (ratings.length < 2) return null; // no rated teammates to compare

  const maxRating = Math.max(...ratings);
  const minRating = Math.min(...ratings);
  let position: MmrContext["position"];
  if (rating === maxRating && rating === minRating) {
    position = "joint-highest"; // everyone tied
  } else if (rating === maxRating) {
    const tiedAtMax = ratings.filter((r) => r === maxRating).length;
    position = tiedAtMax > 1 ? "joint-highest" : "highest";
  } else if (rating === minRating) {
    position = "lowest";
  } else {
    position = "middle";
  }
  return { rating, position, ratedTeammates: ratings.length };
}

/* ── shared shape used by the benchmark builder ────────────────────────── */

/**
 * Minimal shape the benchmark builder reads from a PlayerSeasonStats-like
 * object. Kept structural (not importing PlayerSeasonStats) so the builder
 * works with both real stats and test fixtures.
 */
export interface PlayerSeasonStatsLike {
  playerId: string;
  gamesPlayed: number;
  goals: number;
  assists: number;
  saves: number;
  shots: number;
  avgGoals: number;
  avgAssists: number;
  avgSaves: number;
  avgShots: number;
  avgDemosInflicted: number | null;
  avgDemosTaken: number | null;
  demolitionsInflicted: number | null;
  demolitionsTaken: number | null;
  demosGamesWithVerified: number;
}
