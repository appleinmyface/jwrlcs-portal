/**
 * All-Star recognition selector (consolidated JWRLCS awards revision plan).
 *
 * QA-only: NOT connected to any live award scorer, player rating, Stats
 * leaderboard, or finalization. This is a bounded, reusable primitive that
 * consumes the completed All-Star QA adapter's scored population and applies
 * the recognition structure + deterministic tiebreak ordering.
 *
 * Recognition structure (at most 20 players):
 *   Selection positions 1–5:  First Team All-JWRLCS
 *   Selection positions 6–10: Second Team All-JWRLCS
 *   Selection positions 11–20: All-Star recognition (no team designation)
 *
 * All selected players receive All-Star recognition.
 *
 * A separate sequential SELECTION POSITION assigns honors. The scorer's
 * shared statistical ranks are preserved — two players sharing statistical
 * rank 5 do not automatically both receive First Team honors.
 *
 * Deterministic tiebreak ordering:
 *   1. Full-precision All-Star score (higher first).
 *   2. Higher individual statistical component (sum of the six weighted
 *      statistical contributions totaling 65% of the model).
 *   3. Higher Team Impact Share component.
 *   4. More eligible regular-season games played.
 *   5. More distinct eligible regular-season series played.
 *   6. Stable player identifier (ascending) as the final deterministic ordering.
 *
 * Exhibition captains:
 *   The highest-ordered selected player from Group A is its captain; the
 *   highest-ordered selected player from Group B is its captain. If a group
 *   has no selected player, the captain position is unfilled with a reason.
 */

import type { AllStarEvaluationResult } from "./allStarEvaluation";
import type {
  AllStarCandidateResult,
  AllStarComponentScore,
} from "./allStarScoringCore";
import type { AwardEligibility } from "./awardEligibility";

/* ── types ───────────────────────────────────────────────────────────────── */

export type RecognitionTier = "firstTeam" | "secondTeam" | "allStar";

export type GroupCode = "A" | "B";

export interface AllStarSelection {
  playerId: string;
  /** 1-based sequential selection position (1–20). */
  selectionPosition: number;
  /** Recognition tier derived from selection position. */
  tier: RecognitionTier;
  /** Full-precision All-Star score from the scorer. */
  allStarScore: number;
  /** Shared statistical rank from the scorer (preserved, not reassigned). */
  statisticalRank: number | null;
  /** Sum of the six weighted statistical contributions (65% of model). */
  statisticalComponentSum: number;
  /** Team Impact Share weighted contribution. */
  teamImpactShareContribution: number;
  /** Eligible regular-season games played. */
  gamesPlayed: number;
  /** Distinct eligible regular-season series played. */
  seriesPlayed: number;
}

export interface CaptainResult {
  group: GroupCode;
  playerId: string | null;
  selectionPosition: number | null;
  reason?: string;
}

export interface BoundaryTiebreak {
  /** The selection boundary (5, 10, or 20) where a tie was resolved. */
  boundary: number;
  /** Which tiebreak criterion resolved the boundary. */
  resolvedBy:
    | "fullPrecisionScore"
    | "statistical component"
    | "teamImpactShare"
    | "gamesPlayed"
    | "seriesPlayed"
    | "playerId";
  /** The player IDs involved in the boundary tie. */
  tiedPlayerIds: string[];
}

export interface AllStarSelectionResult {
  /** Whether a valid competitive evaluation was available to select from. */
  available: boolean;
  /** Reason when unavailable. */
  unavailableReason?: string;
  /** All selections in selection order (1–N, N ≤ 20). */
  selections: AllStarSelection[];
  /** First Team selections (positions 1–5). */
  firstTeam: AllStarSelection[];
  /** Second Team selections (positions 6–10). */
  secondTeam: AllStarSelection[];
  /** Additional All-Star selections (positions 11–20). */
  additionalAllStars: AllStarSelection[];
  /** Number of unfilled positions (20 − selections.length). */
  unfilledPositions: number;
  /** Exhibition captains. */
  captains: CaptainResult[];
  /** Boundary tiebreak explanations (at 5th, 10th, 20th). */
  boundaryTiebreaks: BoundaryTiebreak[];
}

/* ── internal sort entry ─────────────────────────────────────────────────── */

/**
 * A sort entry bundles a scored result with its eligibility metadata for
 * deterministic tiebreak comparison. The `SortEntryLike` export allows tests
 * to construct comparable objects without a full evaluation.
 */
export interface SortEntryLike {
  playerId: string;
  allStarScore: number;
  components: AllStarComponentScore[];
  gamesPlayed: number;
  seriesPlayed: number;
}

function buildSortEntry(
  result: AllStarCandidateResult,
  eligibility: AwardEligibility | undefined,
): SortEntryLike {
  return {
    playerId: result.playerId,
    allStarScore: result.allStarScore,
    components: result.components,
    gamesPlayed: eligibility?.gameCount ?? 0,
    seriesPlayed: eligibility?.seriesCount ?? 0,
  };
}

/* ── component extraction ────────────────────────────────────────────────── */

const STATISTICAL_COMPONENT_KEYS = new Set<string>([
  "goalsPerGame",
  "assistsPerGame",
  "savesPerGame",
  "scorePerGame",
  "shotsPerGame",
  "adjustedShooting",
]);

/**
 * Sum of the six weighted statistical contributions (the 65% statistical
 * portion of the model). Used as the first tiebreak after full-precision score.
 */
function statisticalComponentSum(entry: SortEntryLike): number {
  let sum = 0;
  for (const c of entry.components) {
    if (STATISTICAL_COMPONENT_KEYS.has(c.key)) {
      sum += c.weightedContribution;
    }
  }
  return sum;
}

/** Team Impact Share weighted contribution. */
function teamImpactShareContribution(entry: SortEntryLike): number {
  const c = entry.components.find((x) => x.key === "teamImpactShare");
  return c ? c.weightedContribution : 0;
}

/* ── deterministic comparison ────────────────────────────────────────────── */

export type TiebreakCriterion =
  | "fullPrecisionScore"
  | "statistical component"
  | "teamImpactShare"
  | "gamesPlayed"
  | "seriesPlayed"
  | "playerId";

/**
 * Compare two sort entries by the full deterministic tiebreak ordering.
 *
 * Returns negative when `a` should come before `b`, positive when `b`
 * should come before `a`, and 0 only when the player IDs are identical.
 *
 * The criterion that first distinguishes the two entries is returned via
 * the second element of the tuple from `compareWithCriterion`.
 */
export function compareEntries(a: SortEntryLike, b: SortEntryLike): number {
  return compareWithCriterion(a, b)[0];
}

/**
 * Compare and also report which criterion first distinguished the entries.
 * Useful for boundary-tiebreak explanations.
 */
export function compareWithCriterion(
  a: SortEntryLike,
  b: SortEntryLike,
): [number, TiebreakCriterion] {
  // 1. Full-precision All-Star score (higher first).
  if (a.allStarScore !== b.allStarScore) {
    return [b.allStarScore - a.allStarScore, "fullPrecisionScore"];
  }

  // 2. Higher individual statistical component.
  const aStat = statisticalComponentSum(a);
  const bStat = statisticalComponentSum(b);
  if (aStat !== bStat) {
    return [bStat - aStat, "statistical component"];
  }

  // 3. Higher Team Impact Share component.
  const aTis = teamImpactShareContribution(a);
  const bTis = teamImpactShareContribution(b);
  if (aTis !== bTis) {
    return [bTis - aTis, "teamImpactShare"];
  }

  // 4. More eligible regular-season games played.
  if (a.gamesPlayed !== b.gamesPlayed) {
    return [b.gamesPlayed - a.gamesPlayed, "gamesPlayed"];
  }

  // 5. More distinct eligible regular-season series played.
  if (a.seriesPlayed !== b.seriesPlayed) {
    return [b.seriesPlayed - a.seriesPlayed, "seriesPlayed"];
  }

  // 6. Stable player identifier (ascending) as the final deterministic ordering.
  if (a.playerId < b.playerId) return [-1, "playerId"];
  if (a.playerId > b.playerId) return [1, "playerId"];
  return [0, "playerId"];
}

/* ── tier assignment ─────────────────────────────────────────────────────── */

function tierForPosition(pos: number): RecognitionTier {
  if (pos <= 5) return "firstTeam";
  if (pos <= 10) return "secondTeam";
  return "allStar";
}

/* ── boundary tiebreak detection ─────────────────────────────────────────── */

const SELECTION_BOUNDARIES = [5, 10, 20];

/**
 * Detect ties that cross a selection boundary (5th/6th, 10th/11th, 20th/21st).
 * A boundary tiebreak occurs when the player just inside the boundary and the
 * player just outside share the same full-precision score (i.e., the boundary
 * was resolved by a deeper tiebreak criterion).
 */
function detectBoundaryTiebreaks(sorted: SortEntryLike[]): BoundaryTiebreak[] {
  const results: BoundaryTiebreak[] = [];
  for (const boundary of SELECTION_BOUNDARIES) {
    // boundary is the last position inside a tier. The next position
    // (boundary + 1) is the first outside. We only care when both exist.
    const inside = sorted[boundary - 1];
    const outside = sorted[boundary];
    if (!inside || !outside) continue;
    // A boundary tiebreak exists when the two players share the same
    // full-precision score (so a deeper criterion decided the boundary).
    if (inside.allStarScore === outside.allStarScore) {
      const [, criterion] = compareWithCriterion(inside, outside);
      // Collect all players tied on score at this boundary.
      const tiedPlayerIds: string[] = [];
      const score = inside.allStarScore;
      for (const e of sorted) {
        if (e.allStarScore === score) tiedPlayerIds.push(e.playerId);
      }
      results.push({
        boundary,
        resolvedBy: criterion,
        tiedPlayerIds,
      });
    }
  }
  return results;
}

/* ── captain selection ───────────────────────────────────────────────────── */

function selectCaptains(
  selections: AllStarSelection[],
  groupByPlayer: Map<string, GroupCode>,
): CaptainResult[] {
  const captains: CaptainResult[] = [];
  for (const group of ["A", "B"] as GroupCode[]) {
    // Find the highest-ordered selected player in this group.
    const groupSelections = selections.filter(
      (s) => groupByPlayer.get(s.playerId) === group,
    );
    if (groupSelections.length === 0) {
      captains.push({
        group,
        playerId: null,
        selectionPosition: null,
        reason: `Group ${group} has no selected All-Star`,
      });
    } else {
      // selections are already in selection order (ascending position), so
      // the first group member is the highest-ordered.
      const cap = groupSelections[0];
      captains.push({
        group,
        playerId: cap.playerId,
        selectionPosition: cap.selectionPosition,
      });
    }
  }
  return captains;
}

/* ── main entry point ────────────────────────────────────────────────────── */

/**
 * Select All-Star recognition from a completed All-Star evaluation.
 *
 * @param evaluation   The adapter's full evaluation result.
 * @param groupByPlayer  A map from player ID to group code ("A" or "B") for
 *                       captain selection. Players not in the map are not
 *                       considered for captaincy.
 */
export function selectAllStarRecognition(
  evaluation: AllStarEvaluationResult,
  groupByPlayer: Map<string, GroupCode>,
): AllStarSelectionResult {
  // Return explicit unavailable results when the underlying evaluation is
  // invalid or the competitive population is insufficient.
  if (!evaluation.inputValid) {
    return {
      available: false,
      unavailableReason: "evaluation input is invalid (conflicting records)",
      selections: [],
      firstTeam: [],
      secondTeam: [],
      additionalAllStars: [],
      unfilledPositions: 20,
      captains: [
        {
          group: "A",
          playerId: null,
          selectionPosition: null,
          reason: "evaluation unavailable",
        },
        {
          group: "B",
          playerId: null,
          selectionPosition: null,
          reason: "evaluation unavailable",
        },
      ],
      boundaryTiebreaks: [],
    };
  }

  if (!evaluation.raceSufficient || evaluation.ranking.length < 3) {
    return {
      available: false,
      unavailableReason:
        "insufficient qualified candidates (need >= 3 for competitive scoring)",
      selections: [],
      firstTeam: [],
      secondTeam: [],
      additionalAllStars: [],
      unfilledPositions: 20,
      captains: [
        {
          group: "A",
          playerId: null,
          selectionPosition: null,
          reason: "evaluation unavailable",
        },
        {
          group: "B",
          playerId: null,
          selectionPosition: null,
          reason: "evaluation unavailable",
        },
      ],
      boundaryTiebreaks: [],
    };
  }

  // Build sort entries from the scored ranking + eligibility metadata.
  const eligibilityByPlayer = new Map<string, AwardEligibility>();
  for (const c of evaluation.candidates) {
    eligibilityByPlayer.set(c.playerId, c.eligibility);
  }

  const entries: SortEntryLike[] = evaluation.ranking.map((r) =>
    buildSortEntry(r, eligibilityByPlayer.get(r.playerId)),
  );

  // Deterministic sort (stable, input-order independent).
  const sorted = [...entries].sort(compareEntries);

  // Detect boundary tiebreaks before truncating to 20.
  const boundaryTiebreaks = detectBoundaryTiebreaks(sorted);

  // Select at most 20 players.
  const maxSelections = Math.min(20, sorted.length);
  const selections: AllStarSelection[] = [];
  for (let i = 0; i < maxSelections; i++) {
    const entry = sorted[i];
    const selectionPosition = i + 1;
    selections.push({
      playerId: entry.playerId,
      selectionPosition,
      tier: tierForPosition(selectionPosition),
      allStarScore: entry.allStarScore,
      statisticalRank:
        evaluation.ranking.find((r) => r.playerId === entry.playerId)?.rank ??
        null,
      statisticalComponentSum: statisticalComponentSum(entry),
      teamImpactShareContribution: teamImpactShareContribution(entry),
      gamesPlayed: entry.gamesPlayed,
      seriesPlayed: entry.seriesPlayed,
    });
  }

  const firstTeam = selections.filter((s) => s.tier === "firstTeam");
  const secondTeam = selections.filter((s) => s.tier === "secondTeam");
  const additionalAllStars = selections.filter((s) => s.tier === "allStar");

  const captains = selectCaptains(selections, groupByPlayer);

  return {
    available: true,
    selections,
    firstTeam,
    secondTeam,
    additionalAllStars,
    unfilledPositions: 20 - selections.length,
    captains,
    boundaryTiebreaks,
  };
}
