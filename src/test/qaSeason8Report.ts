/**
 * QA Season 8 report-generation helper (consolidated JWRLCS awards revision).
 *
 * Pure, non-mutating report builder. Consumes ALREADY-COMPUTED QA evaluator
 * results, the shared selector projection, snapshot metadata, and the
 * verified demolition baseline. Does NOT refetch data, recalculate awards,
 * or run selectors. Produces a JSON-serializable report object.
 *
 * QA-only. Not connected to any live scorer, page, or finalization path.
 */

import type {
  PublicSnapshot,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";
import type { MvpEvaluationResult } from "@/lib/league/mvpEvaluation";
import type { OffensiveEvaluationResult } from "@/lib/league/offensiveEvaluation";
import type { IronWallEvaluationResult } from "@/lib/league/ironWallEvaluation";
import type { PlaymakerEvaluationResult } from "@/lib/league/playmakerEvaluation";
import type { AllStarEvaluationResult } from "@/lib/league/allStarEvaluation";
import type { AllStarSelectionResult } from "@/lib/league/allStarSelection";
import type { SecondManSelectionResult } from "@/lib/league/secondManSelection";
import type { SubstituteEvaluationResult } from "@/lib/league/substituteEvaluationTypes";
import type { MvpExclusivityProjection } from "@/lib/league/awardSelection";
import type { EligibilityState } from "@/lib/league/awardEligibility";
import type { DemolitionBaseline } from "@/lib/league/adjustedDemolitions";
import { isCompletedGame } from "@/lib/league/publicStatsHelpers";
import { isRegularSeasonMatch } from "@/lib/league/awardRaceHelpers";

export interface QaSeason8ReportInput {
  snap: PublicSnapshot;
  indexes: SnapshotIndexes;
  mvp: MvpEvaluationResult;
  offensive: OffensiveEvaluationResult;
  ironWall: IronWallEvaluationResult;
  playmaker: PlaymakerEvaluationResult;
  allStar: AllStarEvaluationResult;
  allStarSelection: AllStarSelectionResult;
  projection: MvpExclusivityProjection;
  secondMan: SecondManSelectionResult | null;
  substitute: SubstituteEvaluationResult | null;
  demolitionBaseline: DemolitionBaseline | null;
  demolitionProvenance: QaDemolitionProvenance | null;
  participationSize: number;
  /** Distinct players with applicable regular-season appearances. */
  distinctParticipants: number;
}

export interface QaDemolitionProvenance {
  provenanceCounts: Record<string, number>;
  /** Total applicable unique (deduplicated) observations. */
  applicableObservations: number;
  verifiedObservations: number;
  verifiedDemolitions: number;
  /** Verified player-game observations (one per stat row), NOT unique games. */
  verifiedPlayerGameObservations: number;
  /** Distinct verified game IDs (unique games with verified observations). */
  distinctVerifiedGames: number;
  /** Non-null demolition value with an unverified source (administrator_entered). */
  nonNullUnverified: number;
  /** Non-null demolition value with a missing/null source. */
  nonNullMissingSource: number;
  /** Null demolition value (source "unavailable" or value absent). */
  nullValueCount: number;
  excludedAdministratorEntered: number;
}

export interface QaSeason8Report {
  generatedAt: string;
  snapshotPath: string;
  season: {
    id: string;
    name?: string;
    number?: number;
  };
  dataset: {
    matches: number;
    completedMatches: number;
    regularMatches: number;
    regularCompleted: number;
    games: number;
    stats: number;
    statsWithDemos: number;
    players: number;
    seasonTeams: number;
    teams: number;
    memberships: number;
    transactions: number;
  };
  participation: {
    directoryPlayers: number;
    distinctParticipants: number;
  };
  demolition: {
    provenanceCounts: Record<string, number>;
    applicableObservations: number;
    verifiedObservations: number;
    verifiedDemolitions: number;
    /** Verified player-game observations (one per stat row). */
    verifiedPlayerGameObservations: number;
    /** Distinct verified game IDs. */
    distinctVerifiedGames: number;
    nonNullUnverified: number;
    nonNullMissingSource: number;
    nullValueCount: number;
    excludedAdministratorEntered: number;
    leagueBaseline: number | null;
    acceptedSources: string[];
  };
  projections: {
    mvp: MvpExclusivityProjection["mvp"];
    offensiveEngine: MvpExclusivityProjection["offensiveEngine"];
    ironWall: MvpExclusivityProjection["ironWall"];
    playmaker: MvpExclusivityProjection["playmaker"];
    mvpUnresolved: boolean;
    excludedPlayerId: string | null;
    limitations: string[];
  };
  awards: {
    mvp: QaAwardSummary;
    offensive: QaAwardSummary;
    ironWall: QaAwardSummary;
    playmaker: QaAwardSummary;
    allStar: QaAwardSummary;
  };
  allStarSelection: {
    available: boolean;
    unavailableReason?: string;
    firstTeam: { pos: number; player: string; playerId: string }[];
    secondTeam: { pos: number; player: string; playerId: string }[];
    additionalAllStars: { pos: number; player: string; playerId: string }[];
    captains: AllStarSelectionResult["captains"];
    unfilledPositions: number;
    boundaryTiebreaks: AllStarSelectionResult["boundaryTiebreaks"];
  };
  secondMan: {
    available: boolean;
    reason: string;
    nomineeCount: number;
    raceSufficient: boolean;
    selection: SecondManSelectionResult["selection"];
    nominations: number;
  } | null;
  substitute: {
    available: boolean;
    reason: string;
    kind: string;
    populationSize?: number;
    raceSufficient?: boolean;
    limitations?: unknown[];
  } | null;
  limitations: string[];
}

export interface QaAwardSummary {
  qualifiedCount: number;
  raceSufficient: boolean;
  eligibilityCounts: Record<EligibilityState, number>;
  top10: Array<{
    rank: number | null;
    player: string;
    playerId: string;
    team: string;
    score: number | null;
    playoffStatus?: string;
    winnerEligible?: boolean;
    components: Record<string, number | null>;
  }>;
}

/* ── helpers ─────────────────────────────────────────────────────────────── */

function playerName(snap: PublicSnapshot, pid: string): string {
  const p = (snap as any).players?.find((x: any) => x.id === pid);
  return p ? p.display_name : pid.slice(0, 8);
}

function teamAbbr(snap: PublicSnapshot, tid: string): string {
  const st = (snap as any).seasonTeams?.find((x: any) => x.id === tid);
  if (!st) return "?";
  const t = (snap as any).teams?.find((x: any) => x.id === st.team_id);
  return t ? t.abbreviation : "?";
}

function resolveTeam(snap: PublicSnapshot, pid: string): string | null {
  const teams = new Set<string>();
  for (const s of (snap as any).stats ?? []) {
    if (s.player_id === pid && s.season_team_id) teams.add(s.season_team_id);
  }
  return teams.size === 1 ? [...teams][0] : null;
}

function emptyEligibilityCounts(): Record<EligibilityState, number> {
  return { eligible: 0, notYetMet: 0, failed: 0, unavailable: 0 };
}

interface EligibleLike {
  playerId: string;
  eligibility?: { state?: EligibilityState };
}

function countEligibility<T extends EligibleLike>(
  candidates: T[],
): Record<EligibilityState, number> {
  const counts = emptyEligibilityCounts();
  for (const c of candidates) {
    const st = c.eligibility?.state ?? "unavailable";
    if (st in counts) counts[st] = (counts[st] as number) + 1;
  }
  return counts;
}

/* ── main builder ────────────────────────────────────────────────────────── */

export function buildQaSeason8Report(
  input: QaSeason8ReportInput,
  snapshotPath: string,
): QaSeason8Report {
  const {
    snap,
    mvp,
    offensive,
    ironWall,
    playmaker,
    allStar,
    allStarSelection,
    projection,
    secondMan,
    substitute,
    demolitionProvenance,
    demolitionBaseline,
    participationSize,
    distinctParticipants,
  } = input;

  const limitations: string[] = [];

  // ── MVP top-10 with component breakdown ──────────────────────────────
  const mvpTop10 = mvp.ranking.slice(0, 10).map((c) => ({
    rank: c.rank,
    player: playerName(snap, c.playerId),
    playerId: c.playerId,
    team: teamAbbr(snap, resolveTeam(snap, c.playerId) ?? ""),
    score: c.mvpScore,
    playoffStatus: c.winnerEligibility?.playoff?.status,
    winnerEligible: c.winnerEligibility?.winnerEligible,
    components: c.metrics
      ? Object.fromEntries(
          Object.entries(c.metrics).map(([k, v]) => [
            k,
            v ? (v as any).weightedContribution : null,
          ]),
        )
      : {},
  }));

  function specialistTop10(
    ranking: Array<{
      playerId: string;
      sharedRank?: number | null;
      rank?: number | null;
    }>,
    scoreField: (c: any) => number | null,
  ): QaAwardSummary["top10"] {
    return ranking.slice(0, 10).map((c) => ({
      rank: c.sharedRank ?? c.rank ?? null,
      player: playerName(snap, c.playerId),
      playerId: c.playerId,
      team: teamAbbr(snap, resolveTeam(snap, c.playerId) ?? ""),
      score: scoreField(c),
      components: {},
    }));
  }

  const mvpSummary: QaAwardSummary = {
    qualifiedCount: mvp.qualifiedCount,
    raceSufficient: mvp.raceSufficient,
    eligibilityCounts: countEligibility(mvp.candidates),
    top10: mvpTop10,
  };

  const offensiveSummary: QaAwardSummary = {
    qualifiedCount: (offensive as any).qualifiedCount,
    raceSufficient: (offensive as any).raceSufficient,
    eligibilityCounts: countEligibility((offensive as any).candidates ?? []),
    top10: specialistTop10(
      (offensive as any).ranking ?? [],
      (c: any) => c.offensiveScore ?? c.score ?? null,
    ),
  };

  const ironWallSummary: QaAwardSummary = {
    qualifiedCount: (ironWall as any).qualifiedCount,
    raceSufficient: (ironWall as any).raceSufficient,
    eligibilityCounts: countEligibility((ironWall as any).candidates ?? []),
    top10: specialistTop10(
      (ironWall as any).ranking ?? [],
      (c: any) => c.ironWallScore ?? c.score ?? null,
    ),
  };

  const playmakerSummary: QaAwardSummary = {
    qualifiedCount: (playmaker as any).qualifiedCount,
    raceSufficient: (playmaker as any).raceSufficient,
    eligibilityCounts: countEligibility((playmaker as any).candidates ?? []),
    top10: specialistTop10(
      (playmaker as any).ranking ?? [],
      (c: any) => c.playmakerScore ?? c.score ?? null,
    ),
  };

  const allStarSummary: QaAwardSummary = {
    qualifiedCount: allStar.qualifiedCount,
    raceSufficient: allStar.raceSufficient,
    eligibilityCounts: countEligibility(allStar.candidates ?? []),
    top10: specialistTop10(
      allStar.ranking ?? [],
      (c: any) => c.allStarScore ?? c.score ?? null,
    ),
  };

  // ── Second Man ───────────────────────────────────────────────────────
  let secondManReport: QaSeason8Report["secondMan"] = null;
  if (secondMan) {
    secondManReport = {
      available: secondMan.selection.kind !== "unavailable",
      reason:
        secondMan.selection.kind === "unavailable"
          ? (secondMan.selection as any).reason
          : "no historical roster/MMR evidence available in the published snapshot",
      nomineeCount: secondMan.nomineeCount,
      raceSufficient: secondMan.raceSufficient,
      selection: secondMan.selection,
      nominations: secondMan.nominations.length,
    };
  }

  // ── Substitute ──────────────────────────────────────────────────────
  let substituteReport: QaSeason8Report["substitute"] = null;
  if (substitute) {
    const kind = (substitute as any).kind;
    substituteReport = {
      available: kind !== "unavailable",
      reason:
        kind === "unavailable"
          ? (substitute as any).reason
          : "no historical substitute-role evidence available in the published snapshot",
      kind,
      ...(kind !== "unavailable"
        ? {
            populationSize: (substitute as any).populationSize,
            raceSufficient: (substitute as any).raceSufficient,
            limitations: (substitute as any).limitations,
          }
        : {}),
    };
  }

  limitations.push(...(mvp.limitations ?? []), ...(allStar.limitations ?? []));
  if (secondMan && secondMan.selection.kind === "unavailable") {
    limitations.push(`Second Man: ${(secondMan.selection as any).reason}`);
  }
  if (substitute && (substitute as any).kind === "unavailable") {
    limitations.push(`Substitute: ${(substitute as any).reason}`);
  }
  // Second Man and Substitute evidence is resolved from authoritative
  // membership records (role, status, effective dates). When those records
  // are insufficient for specific players/teams, the individual selectors
  // report those gaps explicitly.
  limitations.push(...(projection.limitations ?? []));

  const report: QaSeason8Report = {
    generatedAt: new Date().toISOString(),
    snapshotPath,
    season: {
      id: snap.seasons[0]?.id ?? (snap as any).selectedSeasonId ?? "unknown",
      name: snap.seasons[0]?.name,
      number: snap.seasons[0]?.season_number,
    },
    dataset: {
      matches: (snap as any).matches?.length ?? 0,
      completedMatches: ((snap as any).matches ?? []).filter(
        (m: any) => m.status?.toLowerCase() === "completed",
      ).length,
      regularMatches: ((snap as any).matches ?? []).filter(
        (m: any) => m.phase?.toLowerCase() !== "playoff",
      ).length,
      regularCompleted: ((snap as any).matches ?? []).filter(
        (m: any) =>
          m.phase?.toLowerCase() !== "playoff" &&
          m.status?.toLowerCase() === "completed",
      ).length,
      games: (snap as any).games?.length ?? 0,
      stats: (snap as any).stats?.length ?? 0,
      statsWithDemos: ((snap as any).stats ?? []).filter(
        (s: any) => s.demolitions_inflicted != null,
      ).length,
      players: (snap as any).players?.length ?? 0,
      seasonTeams: (snap as any).seasonTeams?.length ?? 0,
      teams: (snap as any).teams?.length ?? 0,
      memberships: (snap as any).memberships?.length ?? 0,
      transactions: (snap as any).transactions?.length ?? 0,
    },
    participation: {
      directoryPlayers: (snap as any).players?.length ?? 0,
      distinctParticipants,
    },
    demolition: {
      provenanceCounts: demolitionProvenance?.provenanceCounts ?? {},
      applicableObservations: demolitionProvenance?.applicableObservations ?? 0,
      verifiedObservations: demolitionProvenance?.verifiedObservations ?? 0,
      verifiedDemolitions: demolitionProvenance?.verifiedDemolitions ?? 0,
      verifiedPlayerGameObservations:
        demolitionProvenance?.verifiedPlayerGameObservations ?? 0,
      distinctVerifiedGames: demolitionProvenance?.distinctVerifiedGames ?? 0,
      nonNullUnverified: demolitionProvenance?.nonNullUnverified ?? 0,
      nonNullMissingSource: demolitionProvenance?.nonNullMissingSource ?? 0,
      nullValueCount: demolitionProvenance?.nullValueCount ?? 0,
      excludedAdministratorEntered:
        demolitionProvenance?.excludedAdministratorEntered ?? 0,
      leagueBaseline: demolitionBaseline?.leagueDemosPerGame ?? null,
      acceptedSources: ["parser_verified", "manual", "admin_corrected"],
    },
    projections: {
      mvp: projection.mvp,
      offensiveEngine: projection.offensiveEngine,
      ironWall: projection.ironWall,
      playmaker: projection.playmaker,
      mvpUnresolved: projection.mvpUnresolved,
      excludedPlayerId: projection.excludedPlayerId,
      limitations: projection.limitations,
    },
    awards: {
      mvp: mvpSummary,
      offensive: offensiveSummary,
      ironWall: ironWallSummary,
      playmaker: playmakerSummary,
      allStar: allStarSummary,
    },
    allStarSelection: {
      available: allStarSelection.available,
      unavailableReason: allStarSelection.unavailableReason,
      firstTeam: allStarSelection.firstTeam.map((s) => ({
        pos: s.selectionPosition,
        player: playerName(snap, s.playerId),
        playerId: s.playerId,
      })),
      secondTeam: allStarSelection.secondTeam.map((s) => ({
        pos: s.selectionPosition,
        player: playerName(snap, s.playerId),
        playerId: s.playerId,
      })),
      additionalAllStars: allStarSelection.additionalAllStars.map((s) => ({
        pos: s.selectionPosition,
        player: playerName(snap, s.playerId),
        playerId: s.playerId,
      })),
      captains: allStarSelection.captains,
      unfilledPositions: allStarSelection.unfilledPositions,
      boundaryTiebreaks: allStarSelection.boundaryTiebreaks,
    },
    secondMan: secondManReport,
    substitute: substituteReport,
    limitations,
  };

  return report;
}

/* ── demolition provenance analyzer ───────────────────────────────────────── */

const VERIFIED_SOURCES = new Set([
  "parser_verified",
  "manual",
  "admin_corrected",
]);

export function analyzeDemolitionProvenance(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): QaDemolitionProvenance {
  const provenanceCounts: Record<string, number> = {};
  let applicableObs = 0;
  let verifiedObs = 0;
  let verifiedDemos = 0;
  let verifiedPlayerGameObs = 0;
  const verifiedGameIds = new Set<string>();
  let nonNullUnverified = 0;
  let nonNullMissingSource = 0;
  let nullValueCount = 0;
  let excludedAdministratorEntered = 0;

  const seen = new Set<string>();
  for (const g of snap.games) {
    if (!isCompletedGame(g)) continue;
    const m = indexes.matchesById.get(g.match_id);
    if (!m || !isRegularSeasonMatch(m)) continue;
    if ((g.publication_state ?? "").toLowerCase() !== "published") continue;
    if ((m.publication_state ?? "").toLowerCase() !== "published") continue;
    const rows = indexes.statisticsByGameId.get(g.id) ?? [];
    for (const r of rows) {
      if (r.season_team_id == null) continue;
      const key = `${r.game_id}|${r.player_id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      applicableObs++;
      const src = r.demolitions_inflicted_source ?? "null";
      provenanceCounts[src] = (provenanceCounts[src] ?? 0) + 1;
      const v = r.demolitions_inflicted;
      const sourceKnown = r.demolitions_inflicted_source ?? "";
      if (v == null) {
        // Null demolition value (source "unavailable" or value absent).
        nullValueCount++;
      } else if (VERIFIED_SOURCES.has(sourceKnown)) {
        verifiedObs++;
        verifiedDemos += v;
        verifiedPlayerGameObs++;
        verifiedGameIds.add(r.game_id);
      } else if (sourceKnown === "administrator_entered") {
        excludedAdministratorEntered++;
        nonNullUnverified++;
      } else {
        // Non-null value with a missing/null source.
        nonNullMissingSource++;
      }
    }
  }

  return {
    provenanceCounts,
    applicableObservations: applicableObs,
    verifiedObservations: verifiedObs,
    verifiedDemolitions: verifiedDemos,
    verifiedPlayerGameObservations: verifiedPlayerGameObs,
    distinctVerifiedGames: verifiedGameIds.size,
    nonNullUnverified,
    nonNullMissingSource,
    nullValueCount,
    excludedAdministratorEntered,
  };
}
