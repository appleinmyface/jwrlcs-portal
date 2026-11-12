/**
 * Best Second Man race — fixed funnel.
 *
 * The prior implementation in awardRace.ts only considered the MVP race's TOP
 * THREE candidates, so any below-highest-MMR player outside that top three was
 * never counted (root cause of "1 qualified candidate so far"). This module
 * recomputes the MVP-style score for EVERY MVP-qualified player against the
 * full qualified population, then applies the Second Man MMR filter.
 *
 * Second Man is NOT restricted to the player ranked exactly second by MMR —
 * any eligible player below their team's highest official MMR qualifies.
 * Players tied for the highest official MMR on their roster are excluded.
 *
 * Missing MMR (no baseline) is distinguished from missing performance
 * statistics: a distinct `eligibility-required` status, not a zero score.
 */
import type {
  PublicSnapshot,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";
import type { ActiveAwardDef } from "@/lib/league/awardRaceConfig";
import { AWARD_DISPLAY_LIMIT } from "@/lib/league/awardRaceConfig";
import type {
  AwardCandidate,
  AwardMetricKey,
  PlayerAwardMetrics,
  ActiveRaceResult,
} from "@/lib/league/awardRace";
import { getMetricValue } from "@/lib/league/awardRace";

/** Highest non-null official MMR per season team (active roster only). */
function highestMmrBySeasonTeam(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): Map<string, number> {
  const out = new Map<string, number>();
  for (const mem of snap.memberships) {
    if ((mem.membership_status ?? "").toLowerCase() !== "active") continue;
    if (mem.ended_at !== null || !mem.season_team_id) continue;
    const rating =
      indexes.playersById.get(mem.player_id)?.official_jwrl_rating ?? null;
    if (rating == null || !Number.isFinite(rating)) continue;
    const cur = out.get(mem.season_team_id);
    if (cur == null || rating > cur) out.set(mem.season_team_id, rating);
  }
  return out;
}

function tieAwarePercentile(values: number[], v: number): number {
  const n = values.length;
  if (n <= 1) return 50;
  let below = 0;
  let equal = 0;
  for (const x of values) {
    if (x < v) below++;
    else if (x === v) equal++;
  }
  return (100 * (below + (equal - 1) / 2)) / (n - 1);
}

export function computeSecondManRace(
  award: ActiveAwardDef,
  mvpAward: ActiveAwardDef,
  metricsByPlayer: Map<string, PlayerAwardMetrics>,
  mvpPopulationSize: number,
  qualifiesForAward: (m: PlayerAwardMetrics, a: ActiveAwardDef) => boolean,
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): ActiveRaceResult {
  const highest = highestMmrBySeasonTeam(snap, indexes);
  if (highest.size === 0) {
    return {
      kind: "active",
      award,
      status: "eligibility-required",
      candidates: [],
      qualifiedCount: 0,
      populationSize: mvpPopulationSize,
      tiedAtCutoff: 0,
      missingData:
        "No official MMR baseline is available in this season snapshot. A genuine season roster / MMR snapshot is required — statistical rank, current Rocket League rank, or guessed historical MMR are not substitutes.",
      raceMetrics: award.metrics,
      includesDemos: false,
    };
  }

  const mvpQualified: PlayerAwardMetrics[] = [];
  for (const m of metricsByPlayer.values()) {
    if (qualifiesForAward(m, mvpAward)) mvpQualified.push(m);
  }
  if (mvpQualified.length === 0) {
    return {
      kind: "active",
      award,
      status: "developing",
      candidates: [],
      qualifiedCount: 0,
      populationSize: mvpPopulationSize,
      tiedAtCutoff: 0,
      missingData: null,
      raceMetrics: award.metrics,
      includesDemos: false,
    };
  }

  const popValues = new Map<AwardMetricKey, number[]>();
  for (const metric of mvpAward.metrics) {
    popValues.set(
      metric.key,
      mvpQualified.map((m) => getMetricValue(m, metric.key) ?? 0),
    );
  }

  const teamByPlayer = new Map<string, string | null>();
  for (const p of snap.players) {
    const mems = indexes.membershipsByPlayerId.get(p.id) ?? [];
    const active = mems
      .filter((m) => (m.membership_status ?? "").toLowerCase() === "active")
      .filter((m) => m.ended_at === null)
      .sort((a, b) => (b.joined_at ?? "").localeCompare(a.joined_at ?? ""));
    teamByPlayer.set(p.id, active[0]?.season_team_id ?? null);
  }

  let withMmr = 0;
  let withTeam = 0;
  let belowHighest = 0;
  const eligible: (AwardCandidate & { raceScore: number })[] = [];

  for (const m of mvpQualified) {
    const rating =
      indexes.playersById.get(m.playerId)?.official_jwrl_rating ?? null;
    if (rating == null || !Number.isFinite(rating)) continue;
    withMmr++;
    const teamId = teamByPlayer.get(m.playerId) ?? null;
    if (!teamId) continue;
    withTeam++;
    const top = highest.get(teamId);
    if (top == null) continue;
    if (rating >= top) continue;
    belowHighest++;

    let raceScore = 0;
    const contributors: {
      label: string;
      weight: number;
      value: number;
      pct: number;
    }[] = mvpAward.metrics.map((metric) => {
      const v = getMetricValue(m, metric.key) ?? 0;
      let pct = tieAwarePercentile(popValues.get(metric.key)!, v);
      if (metric.direction === "lower") pct = 100 - pct;
      raceScore += (pct * metric.weight) / 100;
      return { label: metric.label, weight: metric.weight, value: v, pct };
    });
    contributors.sort((a, b) => {
      const ca = (b.pct * b.weight) / 100;
      const cb = (a.pct * a.weight) / 100;
      if (ca !== cb) return ca - cb;
      return a.label.localeCompare(b.label);
    });
    eligible.push({
      playerId: m.playerId,
      rank: 0,
      raceScore,
      topContributors: contributors.slice(0, 2),
      games: m.appearances,
      series: m.seriesCount,
    });
  }

  eligible.sort((a, b) => {
    if (Math.abs(b.raceScore - a.raceScore) > 1e-12)
      return b.raceScore - a.raceScore;
    return a.playerId.localeCompare(b.playerId);
  });

  if (eligible.length === 0) {
    return {
      kind: "active",
      award,
      status: "developing",
      candidates: [],
      qualifiedCount: 0,
      populationSize: mvpPopulationSize,
      tiedAtCutoff: 0,
      missingData:
        mvpQualified.length > 0
          ? `No MVP-qualified player is ranked below their team's highest official MMR (${mvpQualified.length} MVP-qualified · ${withMmr} with MMR · ${withTeam} on a rated roster).`
          : null,
      raceMetrics: award.metrics,
      includesDemos: false,
    };
  }

  const ranked = assignRanks(eligible);
  const top = ranked.slice(0, AWARD_DISPLAY_LIMIT);
  const cutoffScore =
    top.length === AWARD_DISPLAY_LIMIT
      ? top[AWARD_DISPLAY_LIMIT - 1].raceScore
      : null;
  const tiedAtCutoff =
    cutoffScore == null
      ? 0
      : ranked
          .slice(AWARD_DISPLAY_LIMIT)
          .filter((r) => Math.abs(r.raceScore - cutoffScore) < 1e-12).length;

  return {
    kind: "active",
    award,
    status: eligible.length >= 3 ? "active" : "developing",
    candidates: top,
    qualifiedCount: eligible.length,
    populationSize: mvpPopulationSize,
    tiedAtCutoff,
    missingData:
      eligible.length < 3
        ? `Limited field — ${eligible.length} eligible candidate${eligible.length === 1 ? "" : "s"} so far (${mvpQualified.length} MVP-qualified · ${belowHighest} below highest MMR). At least three are needed for a full competitive ranking.`
        : null,
    raceMetrics: award.metrics,
    includesDemos: false,
  };
}

function assignRanks<T extends { raceScore: number; playerId: string }>(
  sorted: T[],
): (T & { rank: number })[] {
  let prevScore: number | null = null;
  let prevRank = 0;
  return sorted.map((row, i) => {
    if (prevScore === null || Math.abs(row.raceScore - prevScore) > 1e-12) {
      prevRank = i + 1;
      prevScore = row.raceScore;
    }
    return { ...row, rank: prevRank };
  });
}
