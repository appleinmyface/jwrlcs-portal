/**
 * Second Man QA selector — revised eligibility.
 *
 * Supersedes the former "second-highest-MMR starter only" restriction.
 *
 * For each season team:
 * 1. Identify its three starters using authoritative roster/MMR evidence.
 * 2. Exclude the highest-MMR starter (disambiguated by starterRank if tied).
 * 3. Consider the other two starters who satisfy standard statistical eligibility.
 * 4. Choose the player with the higher full-precision MVP score.
 * 5. Admit at most one representative from that team.
 *
 * Reuses the completed MVP evaluation. Does not create another scoring engine,
 * duplicate weights, or renormalize. Preserves the full MVP statistical
 * population, scores, and original ranks.
 *
 * QA-only. Not connected to live award selection or finalization.
 */
import type { MvpEvaluationResult } from "@/lib/league/mvpEvaluation";
import type { PlayoffOutlook } from "@/lib/league/playoffOutlook";

/** A single starter with authoritative MMR evidence. */
export interface StarterEvidence {
  playerId: string;
  seasonTeamId: string;
  mmr: number;
  /**
   * Optional authoritative starter ordering (1 = top). Used to disambiguate
   * an MMR tie for the highest-rated starter. If absent and the top MMR is
   * tied, the nomination is unresolved.
   */
  starterRank?: number;
}

/** Authoritative three-starter roster for one season team. */
export interface TeamRosterEvidence {
  seasonTeamId: string;
  starters: StarterEvidence[];
}

/** Playoff qualification for a nominee. */
export interface SecondManPlayoffEligibility {
  status: "clinched" | "contention" | "eliminated" | "unavailable";
  /** Eligible for a provisional projection (clinched or contention). */
  projectionEligible: boolean;
  /** Eligible for final award (clinched only). */
  finalEligible: boolean;
  reason: string | null;
}

/** A resolved team nomination. */
export interface SecondManNomination {
  kind: "nominated";
  seasonTeamId: string;
  playerId: string;
  mvpScore: number;
  mvpRank: number;
  playoff: SecondManPlayoffEligibility;
  projectionEligible: boolean;
  finalEligible: boolean;
}

/** An unresolved nomination (ambiguous highest-MMR tie or MVP-score tie). */
export interface SecondManUnresolvedNomination {
  kind: "unresolved";
  seasonTeamId: string;
  reason: string;
  tiedPlayerIds?: string[];
}

/** No nominee for this team. */
export interface SecondManNoNominee {
  kind: "noNominee";
  seasonTeamId: string;
  reason: string;
}

export type NominationResult =
  | SecondManNomination
  | SecondManUnresolvedNomination
  | SecondManNoNominee;

export type SecondManSelection =
  | { kind: "selected"; playerId: string; mvpScore: number }
  | { kind: "tie"; tiedPlayerIds: string[] }
  | { kind: "noEligible" }
  | { kind: "unavailable"; reason: string };

export interface SecondManSelectionResult {
  /** Per-team nomination outcomes. */
  nominations: NominationResult[];
  /** Successfully nominated players (projection-eligible). */
  nominees: SecondManNomination[];
  /** Count of resolved, statistically eligible team representatives. */
  nomineeCount: number;
  /** Whether ≥ 3 nominees exist (competitive race gate). */
  raceSufficient: boolean;
  /** Final selection among eligible nominees. */
  selection: SecondManSelection;
}

export interface SelectSecondManInput {
  mvpResult: MvpEvaluationResult;
  rosters: TeamRosterEvidence[];
  outlookByTeam: Map<string, PlayoffOutlook>;
  /** Resolves a player's season-team-id (single-team only; null = unresolved). */
  teamIdResolver: (playerId: string) => string | null;
}

function resolvePlayoff(
  teamId: string,
  outlookByTeam: Map<string, PlayoffOutlook>,
): SecondManPlayoffEligibility {
  const outlook = outlookByTeam.get(teamId);
  if (outlook === undefined || outlook === "unavailable") {
    return {
      status: "unavailable",
      projectionEligible: false,
      finalEligible: false,
      reason: "Playoff qualification evidence is unavailable for this team.",
    };
  }
  if (outlook === "clinched") {
    return {
      status: "clinched",
      projectionEligible: true,
      finalEligible: true,
      reason: null,
    };
  }
  if (outlook === "contention") {
    return {
      status: "contention",
      projectionEligible: true,
      finalEligible: false,
      reason: "Team is still in contention; projection is provisional.",
    };
  }
  // eliminated
  return {
    status: "eliminated",
    projectionEligible: false,
    finalEligible: false,
    reason: "Team is mathematically eliminated from playoff qualification.",
  };
}

/**
 * Identify the highest-MMR starter to exclude. If the top MMR is tied and no
 * starterRank is provided, return null (ambiguous).
 */
function findExcludedStarter(
  starters: StarterEvidence[],
): { excluded: StarterEvidence; remaining: StarterEvidence[] } | null {
  if (starters.length === 0) return null;
  const maxMmr = Math.max(...starters.map((s) => s.mmr));
  const top = starters.filter((s) => s.mmr === maxMmr);
  if (top.length === 1) {
    return {
      excluded: top[0],
      remaining: starters.filter((s) => s !== top[0]),
    };
  }
  // MMR tie at the top — disambiguate by starterRank.
  const ranked = top
    .filter((s) => s.starterRank !== undefined)
    .sort((a, b) => a.starterRank! - b.starterRank!);
  if (ranked.length > 0) {
    const excluded = ranked[0];
    return {
      excluded,
      remaining: starters.filter((s) => s !== excluded),
    };
  }
  // Ambiguous top tie.
  return null;
}

export function selectSecondMan(
  input: SelectSecondManInput,
): SecondManSelectionResult {
  const { mvpResult, rosters, outlookByTeam, teamIdResolver } = input;

  // Index MVP candidates by playerId for score/rank lookup.
  const mvpByPlayer = new Map<string, { score: number; rank: number }>();
  for (const c of mvpResult.ranking) {
    if (c.mvpScore !== null && c.rank !== null) {
      mvpByPlayer.set(c.playerId, {
        score: c.mvpScore,
        rank: c.rank,
      });
    }
  }

  const nominations: NominationResult[] = [];

  for (const roster of rosters) {
    const { seasonTeamId, starters } = roster;

    if (starters.length === 0) {
      nominations.push({
        kind: "noNominee",
        seasonTeamId,
        reason: "No authoritative starter roster evidence is available.",
      });
      continue;
    }
    if (starters.length !== 3) {
      nominations.push({
        kind: "unresolved",
        seasonTeamId,
        reason: `Expected exactly three starters; received ${starters.length}.`,
      });
      continue;
    }

    const exclusion = findExcludedStarter(starters);
    if (exclusion === null) {
      nominations.push({
        kind: "unresolved",
        seasonTeamId,
        reason:
          "Highest-MMR starter is ambiguous (MMR tie without authoritative starter ordering).",
        tiedPlayerIds: starters
          .filter((s) => s.mmr === Math.max(...starters.map((x) => x.mmr)))
          .map((s) => s.playerId),
      });
      continue;
    }

    const remaining = exclusion.remaining;
    if (
      remaining.some(
        (s) =>
          mvpByPlayer.has(s.playerId) &&
          (s.seasonTeamId !== seasonTeamId ||
            teamIdResolver(s.playerId) !== seasonTeamId),
      )
    ) {
      nominations.push({
        kind: "unresolved",
        seasonTeamId,
        reason:
          "The player's scoring team does not match the verified starter roster.",
      });
      continue;
    }

    // Filter to statistically eligible (present in MVP qualified ranking).
    const eligible = remaining
      .map((s) => ({
        starter: s,
        mvp: mvpByPlayer.get(s.playerId) ?? null,
      }))
      .filter((x) => x.mvp !== null) as {
      starter: StarterEvidence;
      mvp: { score: number; rank: number };
    }[];

    if (eligible.length === 0) {
      nominations.push({
        kind: "noNominee",
        seasonTeamId,
        reason:
          "No lower-rated starter satisfies standard statistical eligibility.",
      });
      continue;
    }

    if (eligible.length === 1) {
      const { starter, mvp } = eligible[0];
      const playoff = resolvePlayoff(seasonTeamId, outlookByTeam);
      nominations.push({
        kind: "nominated",
        seasonTeamId,
        playerId: starter.playerId,
        mvpScore: mvp.score,
        mvpRank: mvp.rank,
        playoff,
        projectionEligible: playoff.projectionEligible,
        finalEligible: playoff.finalEligible,
      });
      continue;
    }

    // Two eligible candidates — compare full-precision MVP scores.
    const [a, b] = eligible;
    const diff = a.mvp.score - b.mvp.score;
    if (diff === 0) {
      // Exact MVP-score tie → unresolved.
      nominations.push({
        kind: "unresolved",
        seasonTeamId,
        reason:
          "Exact MVP-score tie between the two eligible lower-rated starters.",
        tiedPlayerIds: [a.starter.playerId, b.starter.playerId].sort(),
      });
      continue;
    }

    const winner = diff > 0 ? a : b;
    const playoff = resolvePlayoff(seasonTeamId, outlookByTeam);
    nominations.push({
      kind: "nominated",
      seasonTeamId,
      playerId: winner.starter.playerId,
      mvpScore: winner.mvp.score,
      mvpRank: winner.mvp.rank,
      playoff,
      projectionEligible: playoff.projectionEligible,
      finalEligible: playoff.finalEligible,
    });
  }

  // Nominees = resolved nominations that are projection-eligible.
  const nominees = nominations.filter(
    (n): n is SecondManNomination =>
      n.kind === "nominated" && n.projectionEligible,
  );

  const nomineeCount = nominations.filter((n) => n.kind === "nominated").length;
  const raceSufficient = nomineeCount >= 3;

  // Selection among projection-eligible nominees.
  let selection: SecondManSelection;
  if (!raceSufficient) {
    selection = {
      kind: "unavailable",
      reason: `Insufficient race: ${nomineeCount} nominee${nomineeCount === 1 ? "" : "s"} (≥ 3 required).`,
    };
  } else if (nominees.length === 0) {
    selection = { kind: "noEligible" };
  } else {
    // Find the highest MVP score among eligible nominees.
    const sorted = [...nominees].sort((a, b) => {
      const diff = b.mvpScore - a.mvpScore;
      if (diff !== 0) return diff;
      return a.playerId.localeCompare(b.playerId);
    });
    const topScore = sorted[0].mvpScore;
    const tied = sorted.filter((n) => n.mvpScore === topScore);
    if (tied.length > 1) {
      selection = {
        kind: "tie",
        tiedPlayerIds: tied.map((n) => n.playerId).sort(),
      };
    } else {
      selection = {
        kind: "selected",
        playerId: sorted[0].playerId,
        mvpScore: sorted[0].mvpScore,
      };
    }
  }

  return {
    nominations,
    nominees,
    nomineeCount,
    raceSufficient,
    selection,
  };
}
