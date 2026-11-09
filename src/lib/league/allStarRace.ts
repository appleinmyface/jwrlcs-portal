/**
 * All-Star race — top five eligible players per group.
 *
 * Reuses the MVP performance model and shared eligibility rules. Scores are
 * computed against the FULL eligible league population (so a small group does
 * not inflate a player's percentile), then candidates are divided by their
 * authoritative season group and the top five in each group are selected.
 *
 * Group attribution uses the player's CURRENT valid season roster
 * (active membership → season_team → season_team.group_code). Historical team
 * attribution in the underlying statistics is preserved — the group filter is
 * applied only to select which panel a player belongs to, never to recompute
 * their statistics.
 *
 * Each player occupies only one All-Star slot (a player can only be in one
 * group). Missing or conflicting group membership is reported, not guessed.
 *
 * Fewer than five qualifiers are shown honestly with "Awaiting eligible
 * player" slots; eligibility is never lowered to fill the panel. A tie at the
 * fifth slot is broken deterministically by full-precision score, then sample
 * size (games), then a stable id order, and an exact tie is disclosed.
 */
import type {
  PublicSnapshot,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";
import type { ActiveAwardDef } from "@/lib/league/awardRaceConfig";
import {
  ALL_STAR_SLOTS,
  AWARD_DISPLAY_LIMIT,
} from "@/lib/league/awardRaceConfig";
import type {
  AwardCandidate,
  AwardMetricKey,
  PlayerAwardMetrics,
  ActiveRaceResult,
} from "@/lib/league/awardRace";
import { getMetricValue, tieAwarePercentile } from "@/lib/league/awardRace";

/** Resolve a player's authoritative group code ("A" | "B" | null). */
export function playerGroupCode(
  playerId: string,
  indexes: SnapshotIndexes,
): string | null {
  const mems = indexes.membershipsByPlayerId.get(playerId) ?? [];
  const active = mems
    .filter((m) => (m.membership_status ?? "").toLowerCase() === "active")
    .filter((m) => m.ended_at === null)
    .sort((a, b) => (b.joined_at ?? "").localeCompare(a.joined_at ?? ""));
  const seasonTeamId = active[0]?.season_team_id ?? null;
  if (!seasonTeamId) return null;
  const st = indexes.seasonTeamsById.get(seasonTeamId);
  const code = (st?.group_code ?? "").trim().toUpperCase();
  return code === "A" || code === "B" ? code : null;
}

/**
 * Resolve a player's authoritative league team id (the global `teams.id`
 * behind their current active season team, NOT the season_team_id). Used for
 * the All-Star "maximum one player per league team" representation rule.
 * Returns null when the player has no active roster membership or the season
 * team's underlying team cannot be resolved.
 */
export function playerLeagueTeamId(
  playerId: string,
  indexes: SnapshotIndexes,
): string | null {
  const mems = indexes.membershipsByPlayerId.get(playerId) ?? [];
  const active = mems
    .filter((m) => (m.membership_status ?? "").toLowerCase() === "active")
    .filter((m) => m.ended_at === null)
    .sort((a, b) => (b.joined_at ?? "").localeCompare(a.joined_at ?? ""));
  const seasonTeamId = active[0]?.season_team_id ?? null;
  if (!seasonTeamId) return null;
  const st = indexes.seasonTeamsById.get(seasonTeamId);
  return st?.team_id ?? null;
}

/** Assign shared ranks (1, 2, 2, 4…) by descending score. */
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

/**
 * Compute one All-Star group race.
 *
 * @param award          The All-Star award definition (variant "allStar").
 * @param mvpAward       The MVP award definition (the shared performance model).
 * @param metricsByPlayer Per-player metrics over eligible regular-season games.
 * @param mvpPopulationSize The MVP-qualified population size (for context).
 * @param qualifiesForAward The shared eligibility gate (min games/series/shots).
 * @param snap           The public snapshot (unused here but kept for symmetry).
 * @param indexes        Snapshot indexes (for group resolution).
 */
export function computeAllStarRace(
  award: ActiveAwardDef,
  mvpAward: ActiveAwardDef,
  metricsByPlayer: Map<string, PlayerAwardMetrics>,
  mvpPopulationSize: number,
  qualifiesForAward: (m: PlayerAwardMetrics, a: ActiveAwardDef) => boolean,
  _snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): ActiveRaceResult {
  const groupCode = award.groupCode ?? null;

  // 1. MVP-qualified players (shared eligibility: min games/series/shots).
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
    };
  }

  // 2. Score every MVP-qualified player against the FULL qualified population
  //    (group filter is applied AFTER scoring, so a small group never inflates
  //    a player's percentile). This mirrors the MVP race exactly.
  const popValues = new Map<AwardMetricKey, number[]>();
  for (const metric of mvpAward.metrics) {
    popValues.set(
      metric.key,
      mvpQualified.map((m) => getMetricValue(m, metric.key) ?? 0),
    );
  }

  const scored: (AwardCandidate & { raceScore: number })[] = [];
  for (const m of mvpQualified) {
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
    scored.push({
      playerId: m.playerId,
      rank: 0,
      raceScore,
      topContributors: contributors.slice(0, 2),
      games: m.appearances,
      series: m.seriesCount,
    });
  }

  // Deterministic full-precision ordering: score desc, then games desc (sample
  // size), then stable id asc. Games is the documented sample-size tiebreaker.
  scored.sort((a, b) => {
    if (Math.abs(b.raceScore - a.raceScore) > 1e-12)
      return b.raceScore - a.raceScore;
    if (b.games !== a.games) return b.games - a.games;
    return a.playerId.localeCompare(b.playerId);
  });

  // 3. Filter to this group, preserving the league-wide ordering. Each player
  //    belongs to exactly one group, so there is no double-selection risk.
  const inGroup = scored.filter(
    (c) => playerGroupCode(c.playerId, indexes) === groupCode,
  );

  if (inGroup.length === 0) {
    return {
      kind: "active",
      award,
      status: "developing",
      candidates: [],
      qualifiedCount: 0,
      populationSize: mvpPopulationSize,
      tiedAtCutoff: 0,
      missingData: `No MVP-qualified player is currently assigned to Group ${groupCode}. Group membership follows the selected season's authoritative roster.`,
    };
  }

  const ranked = assignRanks(inGroup);

  // 4. Representation walk: walk the full ranked Group list IN ORDER and select
  //    a player ONLY when their league team (teams.id) is not already
  //    represented in this group's panel. Continue until ALL_STAR_SLOTS
  //    distinct league teams are represented OR eligible candidates are
  //    exhausted. We do NOT take the top five by score and then remove
  //    duplicate teams — that would leave avoidable empty slots. Each selected
  //    player appears exactly once; a player can only belong to one group.
  const representedTeams = new Set<string>();
  const selected: typeof ranked = [];
  for (const cand of ranked) {
    if (selected.length >= ALL_STAR_SLOTS) break;
    const teamId = playerLeagueTeamId(cand.playerId, indexes);
    if (teamId == null) continue; // unresolved team membership — not selected
    if (representedTeams.has(teamId)) continue;
    representedTeams.add(teamId);
    selected.push(cand);
  }

  // The cutoff score is the score of the last selected slot. A tie at the
  // cutoff is any unselected group candidate sharing that score (the
  // representation walk may have skipped a higher-scoring player from an
  // already-represented team, so this is informational about the fifth
  // SELECTED slot, not about the raw score ranking).
  const cutoffScore =
    selected.length === ALL_STAR_SLOTS
      ? selected[ALL_STAR_SLOTS - 1].raceScore
      : null;
  const tiedAtCutoff =
    cutoffScore == null
      ? 0
      : ranked
          .filter((r) => !selected.includes(r))
          .filter((r) => Math.abs(r.raceScore - cutoffScore) < 1e-12).length;

  // Distinct league teams with ≥1 eligible candidate in this group.
  const eligibleTeamCount = new Set(
    inGroup
      .map((c) => playerLeagueTeamId(c.playerId, indexes))
      .filter((id): id is string => id != null),
  ).size;

  const status: ActiveRaceResult["status"] =
    selected.length >= ALL_STAR_SLOTS ? "active" : "developing";

  const missingData =
    selected.length < ALL_STAR_SLOTS
      ? `Limited field — ${selected.length} selection${
          selected.length === 1 ? "" : "s"
        } from ${eligibleTeamCount} eligible league team${
          eligibleTeamCount === 1 ? "" : "s"
        } in Group ${groupCode}. ${ALL_STAR_SLOTS - selected.length} slot${
          ALL_STAR_SLOTS - selected.length === 1 ? "" : "s"
        } remain awaiting an eligible player from an unrepresented league team.`
      : tiedAtCutoff > 0
        ? `Exact tie at the fifth slot — ${tiedAtCutoff} more candidate${
            tiedAtCutoff === 1 ? "" : "s"
          } share the cutoff score. Sample size (games) is the deterministic tiebreaker.`
        : null;

  return {
    kind: "active",
    award,
    status,
    candidates: selected,
    qualifiedCount: inGroup.length,
    populationSize: mvpPopulationSize,
    tiedAtCutoff,
    missingData,
  };
}
