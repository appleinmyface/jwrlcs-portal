/**
 * Award Race scoring selectors (pure, no network requests).
 *
 * Statistical award CANDIDATES — never official winners. Final winners are
 * selected by league administrators; these selectors only compute a live,
 * scoreboard-based race from published, completed regular-season games.
 *
 * Data scope:
 *  - Only published, completed regular-season games (phase is not playoff /
 *    exhibition / draft / spectator). The public snapshot already restricts
 *    to published matches + published games; these selectors further restrict
 *    to completed games on regular-phase matches.
 *  - Approved manual results and corrections are included automatically — they
 *    arrive through the same normalized `player_game_statistics` rows.
 *  - Historical team attribution follows the `season_team_id` on each stat row
 *    (a mid-season trade leaves prior stats with the original team).
 *  - Team-share metrics require a COMPLETE official team stat row set for the
 *    appearance (3 participant rows per team); incomplete appearances never
 *    inflate a share. Zero-denominator shares are unavailable (never 0).
 */
import type {
  PublicSnapshot,
  SnapshotIndexes,
  PubMatch,
  PubGame,
} from "@/lib/supabase/publicSnapshotTypes";
import { isCompletedGame } from "./publicStatsHelpers";
import { fmtNum, fmtPct } from "./publicStatsHelpers";
import {
  ACTIVE_AWARDS,
  INFORMATIONAL_AWARDS,
  AWARD_RACE_VERSION,
  type AwardId,
  type AwardMetricKey,
  type ActiveAwardDef,
  type InformationalAwardDef,
  type AwardDef,
} from "./awardRaceConfig";

/** Standard 3v3 — a team's stat rows are "complete" when all 3 are present. */
export const AWARD_TEAM_SIZE = 3;

/** Phases excluded from regular-season award races. */
const EXCLUDED_PHASES = new Set([
  "playoff",
  "playoffs",
  "exhibition",
  "exhibitions",
  "draft",
  "spectator",
  "spectators",
]);

/** Is this match a regular-season match (per the authoritative phase field)? */
export function isRegularSeasonMatch(m: PubMatch): boolean {
  const phase = (m.phase ?? "").trim().toLowerCase();
  if (!phase) return true; // existing convention: non-playoff = regular
  return !EXCLUDED_PHASES.has(phase);
}

/** Is a game's stat row set complete for one team (all 3 players present)? */
export function isCompleteTeamAppearance(
  rows: { season_team_id: string | null }[],
  teamId: string,
): boolean {
  return (
    rows.filter((r) => r.season_team_id === teamId).length === AWARD_TEAM_SIZE
  );
}

/** Completed regular-season games in the snapshot, keyed by id. */
export function collectEligibleGames(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): Map<string, PubGame> {
  const out = new Map<string, PubGame>();
  for (const g of snap.games) {
    if (!isCompletedGame(g)) continue;
    const m = indexes.matchesById.get(g.match_id);
    if (!m || !isRegularSeasonMatch(m)) continue;
    out.set(g.id, g);
  }
  return out;
}

export interface PlayerAwardMetrics {
  playerId: string;
  /** Eligible completed regular-season appearances. */
  appearances: number;
  seriesCount: number;
  goalsPerGame: number;
  assistsPerGame: number;
  savesPerGame: number;
  shotsPerGame: number;
  scorePerGame: number;
  totalShots: number;
  totalGoals: number;
  /** null when no recorded shots (unavailable, never 0). */
  shootingPct: number | null;
  /** null when no complete-team appearance with a nonzero denominator. */
  shareTeamGoalsAssists: number | null;
  shareTeamAssists: number | null;
  shareTeamSaves: number | null;
  teamWinPct: number;
  /** Lower is better. */
  teamGoalsConcededPerGame: number;
  teamGoalsPerGame: number;
  /** Appearances where the team had a complete (3-row) stat set. */
  completeShareAppearances: number;
}

/** Resolve a metric value for a key; null means unavailable. */
export function getMetricValue(
  m: PlayerAwardMetrics,
  key: AwardMetricKey,
): number | null {
  switch (key) {
    case "goalsPerGame":
      return m.goalsPerGame;
    case "assistsPerGame":
      return m.assistsPerGame;
    case "savesPerGame":
      return m.savesPerGame;
    case "shotsPerGame":
      return m.shotsPerGame;
    case "scorePerGame":
      return m.scorePerGame;
    case "shootingPct":
      return m.shootingPct;
    case "shareTeamGoalsAssists":
      return m.shareTeamGoalsAssists;
    case "shareTeamAssists":
      return m.shareTeamAssists;
    case "shareTeamSaves":
      return m.shareTeamSaves;
    case "teamWinPct":
      return m.teamWinPct;
    case "teamGoalsConcededPerGame":
      return m.teamGoalsConcededPerGame;
    case "teamGoalsPerGame":
      return m.teamGoalsPerGame;
    default:
      return null;
  }
}

/** Sample count for a metric's `minSamples` gate. */
function metricSampleCount(m: PlayerAwardMetrics, key: AwardMetricKey): number {
  switch (key) {
    case "shootingPct":
      return m.totalShots;
    case "shareTeamGoalsAssists":
    case "shareTeamAssists":
    case "shareTeamSaves":
      return m.completeShareAppearances;
    default:
      return m.appearances;
  }
}

/** Compute per-player raw award metrics over eligible regular-season games. */
export function computePlayerAwardMetrics(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): Map<string, PlayerAwardMetrics> {
  const eligibleGames = collectEligibleGames(snap, indexes);
  const statsByGame = indexes.statisticsByGameId;

  // Accumulators held separately to keep PlayerAwardMetrics flat. The map
  // stores Acc objects during accumulation; a clean PlayerAwardMetrics map is
  // returned at the end.
  interface Acc {
    m: PlayerAwardMetrics;
    seriesSet: Set<string>;
    playerGA: number;
    teamGA: number;
    playerA: number;
    teamA: number;
    playerSv: number;
    teamSv: number;
  }
  const byPlayer = new Map<string, Acc>();

  const ensure = (playerId: string): Acc => {
    let acc = byPlayer.get(playerId);
    if (!acc) {
      acc = {
        m: {
          playerId,
          appearances: 0,
          seriesCount: 0,
          goalsPerGame: 0,
          assistsPerGame: 0,
          savesPerGame: 0,
          shotsPerGame: 0,
          scorePerGame: 0,
          totalShots: 0,
          totalGoals: 0,
          shootingPct: null,
          shareTeamGoalsAssists: null,
          shareTeamAssists: null,
          shareTeamSaves: null,
          teamWinPct: 0,
          teamGoalsConcededPerGame: 0,
          teamGoalsPerGame: 0,
          completeShareAppearances: 0,
        },
        seriesSet: new Set<string>(),
        playerGA: 0,
        teamGA: 0,
        playerA: 0,
        teamA: 0,
        playerSv: 0,
        teamSv: 0,
      };
      byPlayer.set(playerId, acc);
    }
    return acc;
  };

  for (const [, game] of eligibleGames) {
    const rows = statsByGame.get(game.id) ?? [];
    const teamRowCount = new Map<string, number>();
    for (const s of rows) {
      if (s.season_team_id == null) continue;
      teamRowCount.set(
        s.season_team_id,
        (teamRowCount.get(s.season_team_id) ?? 0) + 1,
      );
    }

    const seenPlayer = new Set<string>();
    for (const s of rows) {
      if (seenPlayer.has(s.player_id)) continue;
      seenPlayer.add(s.player_id);
      const teamId = s.season_team_id;
      if (teamId == null) continue;
      const isBlue = teamId === game.blue_season_team_id;
      const isOrange = teamId === game.orange_season_team_id;
      if (!isBlue && !isOrange) continue;

      const acc = ensure(s.player_id);
      acc.m.appearances++;
      acc.seriesSet.add(game.match_id);

      const teamScore = isBlue
        ? (game.blue_score ?? 0)
        : (game.orange_score ?? 0);
      const oppScore = isBlue
        ? (game.orange_score ?? 0)
        : (game.blue_score ?? 0);
      acc.m.teamGoalsConcededPerGame += oppScore;
      acc.m.teamGoalsPerGame += teamScore;
      if (game.winner_season_team_id === teamId) acc.m.teamWinPct += 1;

      acc.m.goalsPerGame += s.goals;
      acc.m.assistsPerGame += s.assists;
      acc.m.savesPerGame += s.saves;
      acc.m.shotsPerGame += s.shots;
      acc.m.scorePerGame += s.score;
      acc.m.totalShots += s.shots;
      acc.m.totalGoals += s.goals;

      if (isCompleteTeamAppearance(rows, teamId)) {
        acc.m.completeShareAppearances++;
        let tGA = 0;
        let tA = 0;
        let tSv = 0;
        for (const r of rows) {
          if (r.season_team_id !== teamId) continue;
          tGA += r.goals + r.assists;
          tA += r.assists;
          tSv += r.saves;
        }
        acc.playerGA += s.goals + s.assists;
        acc.teamGA += tGA;
        acc.playerA += s.assists;
        acc.teamA += tA;
        acc.playerSv += s.saves;
        acc.teamSv += tSv;
      }
    }
  }

  const out = new Map<string, PlayerAwardMetrics>();
  for (const acc of byPlayer.values()) {
    const m = acc.m;
    const ap = m.appearances;
    m.seriesCount = acc.seriesSet.size;
    if (ap > 0) {
      m.goalsPerGame = m.goalsPerGame / ap;
      m.assistsPerGame = m.assistsPerGame / ap;
      m.savesPerGame = m.savesPerGame / ap;
      m.shotsPerGame = m.shotsPerGame / ap;
      m.scorePerGame = m.scorePerGame / ap;
      m.teamGoalsConcededPerGame = m.teamGoalsConcededPerGame / ap;
      m.teamGoalsPerGame = m.teamGoalsPerGame / ap;
      m.teamWinPct = (m.teamWinPct / ap) * 100;
    }
    m.shootingPct =
      m.totalShots > 0 ? (m.totalGoals / m.totalShots) * 100 : null;
    m.shareTeamGoalsAssists =
      acc.teamGA > 0 ? (acc.playerGA / acc.teamGA) * 100 : null;
    m.shareTeamAssists = acc.teamA > 0 ? (acc.playerA / acc.teamA) * 100 : null;
    m.shareTeamSaves =
      acc.teamSv > 0 ? (acc.playerSv / acc.teamSv) * 100 : null;
    out.set(m.playerId, m);
  }

  return out;
}

/**
 * Tie-aware percentile within a population.
 *
 * For N > 1: 100 × (countStrictlyBelow + (countEqual − 1) / 2) / (N − 1).
 * An identical-value population is neutral at 50. N ≤ 1 → 50.
 */
export function tieAwarePercentile(values: number[], v: number): number {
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

export interface AwardCandidate {
  playerId: string;
  /** Shared-rank number (1, 2, 2, 4…). */
  rank: number;
  /** Unrounded race score (0–100). */
  raceScore: number;
  /** Strongest weighted components for the deterministic explanation. */
  topContributors: {
    label: string;
    weight: number;
    value: number;
    pct: number;
  }[];
  games: number;
  series: number;
}

export type ActiveRaceStatus = "active" | "developing" | "eligibility-required";

export interface ActiveRaceResult {
  kind: "active";
  award: ActiveAwardDef;
  status: ActiveRaceStatus;
  candidates: AwardCandidate[];
  qualifiedCount: number;
  populationSize: number;
  tiedAtCutoff: number;
  missingData: string | null;
}

export interface InformationalRaceResult {
  kind: "informational";
  award: InformationalAwardDef;
}

export type AwardRaceResult = ActiveRaceResult | InformationalRaceResult;

/** Does a player's metrics satisfy an active award's eligibility gates? */
export function qualifiesForAward(
  metrics: PlayerAwardMetrics,
  award: ActiveAwardDef,
): boolean {
  if (metrics.appearances < award.minGames) return false;
  if (metrics.seriesCount < award.minSeries) return false;
  for (const metric of award.metrics) {
    const v = getMetricValue(metrics, metric.key);
    if (v == null) return false;
    const samples = metricSampleCount(metrics, metric.key);
    if (metric.minSamples && samples < metric.minSamples) return false;
  }
  return true;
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

/** Compute one active (non-Second-Man) award race. */
function computeActiveRace(
  award: ActiveAwardDef,
  metricsByPlayer: Map<string, PlayerAwardMetrics>,
): ActiveRaceResult {
  const qualified: PlayerAwardMetrics[] = [];
  for (const m of metricsByPlayer.values()) {
    if (qualifiesForAward(m, award)) qualified.push(m);
  }

  if (qualified.length < 3) {
    return {
      kind: "active",
      award,
      status: "developing",
      candidates: [],
      qualifiedCount: qualified.length,
      populationSize: qualified.length,
      tiedAtCutoff: 0,
      missingData: null,
    };
  }

  const popValues = new Map<AwardMetricKey, number[]>();
  for (const metric of award.metrics) {
    popValues.set(
      metric.key,
      qualified.map((m) => getMetricValue(m, metric.key) ?? 0),
    );
  }

  const scored = qualified.map((m) => {
    let raceScore = 0;
    const contributors: {
      label: string;
      weight: number;
      value: number;
      pct: number;
    }[] = [];
    for (const metric of award.metrics) {
      const v = getMetricValue(m, metric.key) ?? 0;
      let pct = tieAwarePercentile(popValues.get(metric.key)!, v);
      if (metric.direction === "lower") pct = 100 - pct;
      raceScore += (pct * metric.weight) / 100;
      contributors.push({
        label: metric.label,
        weight: metric.weight,
        value: v,
        pct,
      });
    }
    contributors.sort((a, b) => {
      const ca = (b.pct * b.weight) / 100;
      const cb = (a.pct * a.weight) / 100;
      if (ca !== cb) return ca - cb;
      return a.label.localeCompare(b.label);
    });
    return {
      playerId: m.playerId,
      raceScore,
      games: m.appearances,
      series: m.seriesCount,
      topContributors: contributors.slice(0, 2),
    };
  });

  scored.sort((a, b) => {
    if (Math.abs(b.raceScore - a.raceScore) > 1e-12)
      return b.raceScore - a.raceScore;
    return a.playerId.localeCompare(b.playerId);
  });

  const ranked = assignRanks(scored);
  const top3 = ranked.slice(0, 3);
  const cutoffScore = top3.length === 3 ? top3[2].raceScore : null;
  const tiedAtCutoff =
    cutoffScore == null
      ? 0
      : ranked
          .slice(3)
          .filter((r) => Math.abs(r.raceScore - cutoffScore) < 1e-12).length;

  return {
    kind: "active",
    award,
    status: "active",
    candidates: top3,
    qualifiedCount: qualified.length,
    populationSize: qualified.length,
    tiedAtCutoff,
    missingData: null,
  };
}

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

/** Compute the Best Second Man race from an MVP race result + MMR baseline. */
function computeSecondManRace(
  award: ActiveAwardDef,
  mvpResult: ActiveRaceResult,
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
      populationSize: mvpResult.populationSize,
      tiedAtCutoff: 0,
      missingData:
        "No official MMR baseline is available in this season snapshot. A genuine season roster / MMR snapshot is required — statistical rank, current Rocket League rank, or guessed historical MMR are not substitutes.",
    };
  }

  // Current active membership → the player's season team.
  const teamByPlayer = new Map<string, string | null>();
  for (const p of snap.players) {
    const mems = indexes.membershipsByPlayerId.get(p.id) ?? [];
    const active = mems
      .filter((m) => (m.membership_status ?? "").toLowerCase() === "active")
      .filter((m) => m.ended_at === null)
      .sort((a, b) => (b.joined_at ?? "").localeCompare(a.joined_at ?? ""));
    teamByPlayer.set(p.id, active[0]?.season_team_id ?? null);
  }

  const eligible: AwardCandidate[] = [];
  for (const c of mvpResult.candidates) {
    const rating =
      indexes.playersById.get(c.playerId)?.official_jwrl_rating ?? null;
    if (rating == null || !Number.isFinite(rating)) continue;
    const teamId = teamByPlayer.get(c.playerId) ?? null;
    if (!teamId) continue;
    const top = highest.get(teamId);
    if (top == null) continue;
    if (rating >= top) continue; // tied for highest → excluded
    eligible.push({ ...c, rank: 0 });
  }
  eligible.sort((a, b) => {
    if (Math.abs(b.raceScore - a.raceScore) > 1e-12)
      return b.raceScore - a.raceScore;
    return a.playerId.localeCompare(b.playerId);
  });

  if (eligible.length < 3) {
    return {
      kind: "active",
      award,
      status: mvpResult.status === "active" ? "developing" : mvpResult.status,
      candidates: [],
      qualifiedCount: eligible.length,
      populationSize: mvpResult.populationSize,
      tiedAtCutoff: 0,
      missingData:
        mvpResult.status === "developing"
          ? "Race developing — fewer than three MVP-qualified players are ranked below their team's highest official MMR."
          : null,
    };
  }

  const ranked = assignRanks(eligible);
  const top3 = ranked.slice(0, 3);
  const cutoffScore = top3[2].raceScore;
  const tiedAtCutoff = ranked
    .slice(3)
    .filter((r) => Math.abs(r.raceScore - cutoffScore) < 1e-12).length;

  return {
    kind: "active",
    award,
    status: "active",
    candidates: top3,
    qualifiedCount: eligible.length,
    populationSize: mvpResult.populationSize,
    tiedAtCutoff,
    missingData: null,
  };
}

/** Compute every award race result for a snapshot (one pass). */
export function computeAwardRaces(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): {
  version: string;
  byId: Map<AwardId, AwardRaceResult>;
} {
  const metricsByPlayer = computePlayerAwardMetrics(snap, indexes);
  const byId = new Map<AwardId, AwardRaceResult>();

  for (const award of INFORMATIONAL_AWARDS) {
    byId.set(award.id, { kind: "informational", award });
  }

  const mvpAward = ACTIVE_AWARDS.find((a) => a.id === "regularSeasonMvp")!;
  const mvpResult = computeActiveRace(mvpAward, metricsByPlayer);
  byId.set(mvpAward.id, mvpResult);

  for (const award of ACTIVE_AWARDS) {
    if (award.id === "regularSeasonMvp") continue;
    if (award.id === "bestSecondMan") {
      byId.set(
        award.id,
        computeSecondManRace(
          award,
          mvpAward,
          metricsByPlayer,
          mvpResult.populationSize,
          qualifiesForAward,
          snap,
          indexes,
        ),
      );
      continue;
    }
    byId.set(award.id, computeActiveRace(award, metricsByPlayer));
  }

  return { version: AWARD_RACE_VERSION, byId };
}

/* ── display helpers ── */

/** Format a metric value for display. */
export function formatMetricValue(
  key: AwardMetricKey,
  value: number | null,
): string {
  if (value == null || !Number.isFinite(value)) return "—";
  switch (key) {
    case "shootingPct":
    case "shareTeamGoalsAssists":
    case "shareTeamAssists":
    case "shareTeamSaves":
    case "teamWinPct":
      return fmtPct(value);
    case "goalsPerGame":
    case "assistsPerGame":
    case "savesPerGame":
    case "shotsPerGame":
    case "scorePerGame":
    case "teamGoalsConcededPerGame":
    case "teamGoalsPerGame":
      return fmtNum(value, 2);
    default:
      return fmtNum(value, 2);
  }
}

/** The three highest-weight metrics for an award card's stat row. */
export function displayMetricsForAward(
  award: ActiveAwardDef,
): { key: AwardMetricKey; label: string; weight: number }[] {
  return [...award.metrics]
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 3)
    .map((m) => ({ key: m.key, label: m.label, weight: m.weight }));
}

/** Format a race score for display (one decimal). */
export function formatRaceScore(score: number): string {
  if (!Number.isFinite(score)) return "—";
  return fmtNum(score, 1);
}

/** All award definitions in display order (active, then informational). */
export function allAwardDefs(): AwardDef[] {
  return [...ACTIVE_AWARDS, ...INFORMATIONAL_AWARDS];
}

export type { AwardId, AwardMetricKey, ActiveAwardDef, InformationalAwardDef };
export { AWARD_RACE_VERSION };
