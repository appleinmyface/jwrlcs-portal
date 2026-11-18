/**
 * Team play-style assignment — the production path that classifies a team into
 * one primary archetype (and an optional secondary).
 *
 * Responsibilities:
 *  - Sample gate: ≥6 completed games across ≥2 series, else "Style developing"
 *    with the sample size. Below this no specialist identity is assigned.
 *  - Demolition Crew coverage gate: demolition metrics are only eligible when
 *    ≥6 complete-coverage team games exist AND coverage ≥80% of eligible team
 *    games. Missing demo data disables only demolition-dependent
 *    classification; non-demolition archetypes remain available on valid
 *    offensive/defensive statistics.
 *  - Lineup-concentration archetypes (One Man Army, Three-Headed Attack) are
 *    evaluated from per-player shared-game contributions and require the full
 *    snapshot + indexes. They are mutually exclusive (never primary+secondary
 *    together).
 *  - Mixed Style: sufficient data but no specialist profile qualifies.
 *
 * The shared scoring primitives (scoreArchetype, archetypeQualifies,
 * teamMetricVector, unavailableTeam, TEAM_FALLBACK_DESC) come from
 * archetypeEngine so the catalog and gates stay in one place.
 */
import type {
  ArchetypeAssignment,
  ArchetypeDef,
  ArchetypeScore,
  ContributionTrait,
  Metric,
  OneManArmyContext,
  ThreeHeadedAttackContext,
} from "./archetypes";
import { TEAM_PLAY_STYLES } from "./archetypes";
import type { TeamSeasonStats, TeamPerformanceStats } from "./teamStats";
import type {
  PublicSnapshot,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";
import {
  scoreArchetype,
  archetypeQualifies,
  teamMetricVector,
  unavailableTeam,
  TEAM_FALLBACK_DESC,
  type AssignOptions,
} from "./archetypeEngine";
import {
  evaluateOneManArmy,
  evaluateThreeHeadedAttack,
} from "./teamArchetypeContext";

export interface TeamAssignContext {
  snapshot?: PublicSnapshot | null;
  indexes?: SnapshotIndexes | null;
}

export const TEAM_MIN_GAMES = 6;
export const TEAM_MIN_SERIES = 2;
export const DEMO_CREW_MIN_GAMES = 6;
export const DEMO_CREW_MIN_COVERAGE = 0.8;

const PROVISIONAL_GAMES = 10;

export function assignTeamPlayStyle(
  stats: TeamSeasonStats,
  perf: TeamPerformanceStats | null,
  distributions: {
    G: number[];
    C: number[];
    A: number[];
    S: number[];
    H: number[];
    E: number[];
    D: number[];
    T: number[];
    eligibleCount: number;
  },
  opts: AssignOptions = {},
  ctx: TeamAssignContext = {},
): ArchetypeAssignment {
  const minGames = opts.minGames ?? TEAM_MIN_GAMES;
  const minSeries = TEAM_MIN_SERIES;
  const vec = teamMetricVector(stats, perf);

  if (
    stats.gamesPlayed < minGames ||
    stats.seriesPlayed < minSeries ||
    distributions.eligibleCount < 4
  ) {
    return {
      archetype: null,
      match: 0,
      secondary: null,
      secondaryMatch: null,
      status: "developing",
      components: [],
      unavailableMetrics: unavailableTeam(stats, perf),
      oneManArmy: null,
      threeHeadedAttack: null,
      fallbackReason: `Style developing — ${stats.gamesPlayed}/${minGames} games played across ${stats.seriesPlayed}/${minSeries} series.`,
    };
  }

  // Demolition Crew coverage gate.
  const demoInfCovered =
    perf?.demosInflictedCoveredGames ??
    (perf?.avgDemosInflicted != null ? stats.gamesPlayed : 0);
  const demoEligibleGames = perf?.demosEligibleTeamGames ?? stats.gamesPlayed;
  const demoCoverage =
    demoEligibleGames > 0 ? demoInfCovered / demoEligibleGames : 0;
  const demoEligible =
    demoInfCovered >= DEMO_CREW_MIN_GAMES &&
    demoCoverage >= DEMO_CREW_MIN_COVERAGE;

  const unavail = unavailableTeam(stats, perf);
  if (!demoEligible && !unavail.includes("D")) unavail.push("D");

  // Lineup-concentration archetypes (One Man Army, Three-Headed Attack) require
  // the full snapshot + indexes to evaluate per-player shared-game shares. When
  // that context is absent, those two archetypes are explicitly unavailable —
  // they are never silently impossible. Other metric-based archetypes remain
  // selectable on valid offensive/defensive statistics. The hook always passes
  // context for a real team, so this only affects direct callers without it.
  const lineupContextAvailable = !!(ctx.snapshot && ctx.indexes);

  let omaContext: OneManArmyContext | null = null;
  let thaContext: ThreeHeadedAttackContext | null = null;
  if (lineupContextAvailable) {
    omaContext = evaluateOneManArmy(
      stats.seasonTeamId,
      stats.gamesPlayed,
      ctx.snapshot!,
      ctx.indexes!,
    );
    if (!omaContext) {
      thaContext = evaluateThreeHeadedAttack(
        stats.seasonTeamId,
        stats.gamesPlayed,
        ctx.snapshot!,
        ctx.indexes!,
      );
    }
  }

  const qualifying: ArchetypeScore[] = [];
  for (const a of TEAM_PLAY_STYLES) {
    if (a.name === "One Man Army") {
      if (omaContext) {
        const match = Math.round(
          Math.min(
            98,
            60 + omaContext.goalAssistShare * 50 + omaContext.leadMargin * 30,
          ),
        );
        qualifying.push({
          archetype: a,
          match,
          componentPercentiles: [
            {
              metric: "G",
              percentile: Math.round(omaContext.goalAssistShare * 100),
              weight: 50,
              direction: "high",
            },
            {
              metric: "A",
              percentile: Math.round(omaContext.scoreShare * 100),
              weight: 30,
              direction: "high",
            },
            {
              metric: "H",
              percentile: Math.round(omaContext.leadMargin * 100),
              weight: 20,
              direction: "high",
            },
          ],
        });
      }
      continue;
    }
    if (a.name === "Three-Headed Attack") {
      if (thaContext && !omaContext) {
        const match = Math.round(
          Math.min(95, 60 + (1 - thaContext.topShare) * 60),
        );
        qualifying.push({
          archetype: a,
          match,
          componentPercentiles: [
            {
              metric: "G",
              percentile: Math.round((1 - thaContext.topShare) * 100),
              weight: 40,
              direction: "high",
            },
            {
              metric: "A",
              percentile: Math.round(
                (thaContext.starterShares[1]?.share ?? 0.3) * 100,
              ),
              weight: 35,
              direction: "high",
            },
            {
              metric: "H",
              percentile: Math.round(
                (thaContext.starterShares[2]?.share ?? 0.25) * 100,
              ),
              weight: 25,
              direction: "high",
            },
          ],
        });
      }
      continue;
    }
    const availableSet = new Set<string>(vec.available);
    if (!demoEligible) availableSet.delete("D");
    const sc = scoreArchetype(a, vec.values, availableSet, distributions);
    if (sc && archetypeQualifies(sc, vec.values, distributions)) {
      qualifying.push(sc);
    }
  }
  qualifying.sort((a, b) => b.match - a.match);

  if (qualifying.length === 0) {
    const lineupDisclosure = !lineupContextAvailable
      ? " Lineup-concentration archetypes (One Man Army, Three-Headed Attack) are unavailable without per-game lineup context."
      : "";
    return {
      archetype: null,
      match: 0,
      secondary: null,
      secondaryMatch: null,
      status:
        stats.gamesPlayed < PROVISIONAL_GAMES ? "provisional" : "assigned",
      components: [],
      unavailableMetrics: unavail,
      oneManArmy: omaContext,
      threeHeadedAttack: thaContext,
      fallbackReason: `${TEAM_FALLBACK_DESC}${lineupDisclosure}`,
    };
  }

  const primary = qualifying[0];
  let secondary: ArchetypeDef | null = null;
  let secondaryMatch: number | null = null;
  if (qualifying.length > 1 && primary.match - qualifying[1].match <= 5) {
    const secCandidate = qualifying[1].archetype;
    const isContradiction =
      (primary.archetype.name === "One Man Army" &&
        secCandidate.name === "Three-Headed Attack") ||
      (primary.archetype.name === "Three-Headed Attack" &&
        secCandidate.name === "One Man Army");
    if (!isContradiction) {
      secondary = secCandidate;
      secondaryMatch = qualifying[1].match;
    }
  }

  return {
    archetype: primary.archetype,
    match: primary.match,
    secondary,
    secondaryMatch,
    status: stats.gamesPlayed < PROVISIONAL_GAMES ? "provisional" : "assigned",
    components: primary.componentPercentiles,
    unavailableMetrics: unavail,
    oneManArmy: omaContext,
    threeHeadedAttack: thaContext,
  };
}
