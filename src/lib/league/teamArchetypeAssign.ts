/**
 * Team play-style assignment — the production path that classifies a team into
 * one primary playing style (and an optional secondary), plus an independent
 * contribution trait.
 *
 * Responsibilities:
 *  - Sample gate: ≥6 completed games across ≥2 series, else "Style developing"
 *    with the sample size. Below this no specialist identity is assigned.
 *  - Demolition Crew coverage gate: demolition metrics are only eligible when
 *    ≥6 complete-coverage team games exist AND coverage ≥80% of eligible team
 *    games. Missing demo data disables only demolition-dependent
 *    classification; non-demolition archetypes remain available on valid
 *    offensive/defensive statistics.
 *  - Primary playing style: evaluated from the metric-based catalog (Offensive
 *    Juggernaut, Clinical Attack, Lockdown, Shootout Squad, Demolition Crew,
 *    Searching for the Finish, …). Every qualifying style is evaluated before
 *    selecting the primary result; a balanced lineup never short-circuits
 *    this process.
 *  - Contribution trait (One Man Army / Three-Headed Attack): evaluated
 *    INDEPENDENTLY from per-player shared-game contributions. It describes how
 *    production is distributed across the lineup — a separate characteristic
 *    from the statistical playing profile. It never competes for the primary
 *    slot and surfaces as a separate, clearly labeled secondary badge. The two
 *    traits are mutually exclusive. Requires the full snapshot + indexes.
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
      contributionTrait: null,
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

  // Lineup-concentration traits (One Man Army, Three-Headed Attack) are
  // evaluated INDEPENDENTLY from the primary playing style. They describe how
  // production is distributed across the lineup — a separate characteristic
  // from the statistical playing profile. A balanced distribution must NOT
  // short-circuit the metric-based playing-style evaluation, and a
  // concentrated distribution must NOT override it. The trait surfaces as a
  // separate, clearly labeled secondary badge; it never competes for the
  // primary slot.
  //
  // These traits require the full snapshot + indexes to evaluate per-player
  // shared-game shares. When that context is absent, the traits are
  // explicitly unavailable — they are never silently impossible. The hook
  // always passes context for a real team, so this only affects direct
  // callers without it.
  const lineupContextAvailable = !!(ctx.snapshot && ctx.indexes);

  let contributionTrait: ContributionTrait | null = null;
  if (lineupContextAvailable) {
    const omaContext = evaluateOneManArmy(
      stats.seasonTeamId,
      stats.gamesPlayed,
      ctx.snapshot!,
      ctx.indexes!,
    );
    if (omaContext) {
      const traitDef = TEAM_PLAY_STYLES.find((a) => a.name === "One Man Army");
      if (traitDef) {
        const match = Math.round(
          Math.min(
            98,
            60 + omaContext.goalAssistShare * 50 + omaContext.leadMargin * 30,
          ),
        );
        contributionTrait = {
          trait: traitDef,
          match,
          oneManArmy: omaContext,
          threeHeadedAttack: null,
        };
      }
    } else {
      const thaContext = evaluateThreeHeadedAttack(
        stats.seasonTeamId,
        stats.gamesPlayed,
        ctx.snapshot!,
        ctx.indexes!,
      );
      if (thaContext) {
        const traitDef = TEAM_PLAY_STYLES.find(
          (a) => a.name === "Three-Headed Attack",
        );
        if (traitDef) {
          const match = Math.round(
            Math.min(95, 60 + (1 - thaContext.topShare) * 60),
          );
          contributionTrait = {
            trait: traitDef,
            match,
            oneManArmy: null,
            threeHeadedAttack: thaContext,
          };
        }
      }
    }
  }

  // Primary playing style — only the metric-based catalog entries compete.
  // Trait entries (One Man Army, Three-Headed Attack) are skipped here; they
  // are resolved above as an independent contribution trait. This ensures a
  // balanced lineup still evaluates every specialist style (Offensive
  // Juggernaut, Clinical Attack, Lockdown, Shootout Squad, Demolition Crew,
  // Searching for the Finish, …) before selecting the primary result.
  const qualifying: ArchetypeScore[] = [];
  for (const a of TEAM_PLAY_STYLES) {
    if (a.name === "One Man Army" || a.name === "Three-Headed Attack") continue;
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
      ? " Lineup-concentration traits (One Man Army, Three-Headed Attack) are unavailable without per-game lineup context."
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
      contributionTrait,
      fallbackReason: `${TEAM_FALLBACK_DESC}${lineupDisclosure}`,
    };
  }

  const primary = qualifying[0];
  let secondary: ArchetypeDef | null = null;
  let secondaryMatch: number | null = null;
  if (qualifying.length > 1 && primary.match - qualifying[1].match <= 5) {
    // The secondary is a metric-based playing style only — never a trait.
    secondary = qualifying[1].archetype;
    secondaryMatch = qualifying[1].match;
  }

  return {
    archetype: primary.archetype,
    match: primary.match,
    secondary,
    secondaryMatch,
    status: stats.gamesPlayed < PROVISIONAL_GAMES ? "provisional" : "assigned",
    components: primary.componentPercentiles,
    unavailableMetrics: unavail,
    contributionTrait,
  };
}
