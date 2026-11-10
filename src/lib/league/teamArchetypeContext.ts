/**
 * Team archetype lineup-concentration evaluators — One Man Army and
 * Three-Headed Attack.
 *
 * Pure functions over the normalized snapshot. These evaluate whether a team's
 * production is concentrated in one established starter (One Man Army) or
 * distributed across three participating starters (Three-Headed Attack). They
 * supplement the metric-based catalog classification in archetypeEngine.ts and
 * never change a metric-based archetype's score — they only produce the
 * structured context used to (a) gate the synthetic One Man Army /
 * Three-Headed Attack entries and (b) render the explanation + player link.
 *
 * Scope rules (mirroring Star Player / team stats):
 *  - Only authoritative STARTERS on this season team are candidates. Captains
 *    who hold a starting spot are included; substitutes and coaches are
 *    excluded BEFORE evaluation, so a high-scoring short-term substitute can
 *    never become the named carry.
 *  - Only valid appearances for THIS team count (a stat row's season_team_id
 *    must equal this team's season_team_id). A traded player's previous-team
 *    rows never count here.
 *  - Regular-season games only (playoff/exhibition/draft/spectator excluded).
 *  - Distinct game IDs are counted; duplicate stat rows do not inflate
 *    appearances or totals.
 *  - Shares use complete denominators from the SAME shared games; a missing
 *    teammate denominator prevents an unsupported share calculation.
 *
 * One Man Army describes statistical concentration of production — it is NOT a
 * claim that teammates are incapable or that the team cannot win without that
 * player. Three-Headed Attack describes balanced distribution — it is NOT a
 * claim of intentional tactics.
 */
import type {
  PublicSnapshot,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";
import { isCompletedGame } from "./publicStatsHelpers";
import { playerDisplayName, playerSlug } from "./matchAndDisplay";
import { teamStarterPlayerIds } from "./starPlayer";
import type { OneManArmyContext, ThreeHeadedAttackContext } from "./archetypes";

/* ── configuration (transparent, tunable, disclosed in the UI) ──────────── */

/**
 * One Man Army classification thresholds. These are classification thresholds,
 * not factual claims about any current team.
 *  - minGames: ≥4 valid appearances for this team.
 *  - minSeries: appearances spanning ≥2 distinct series.
 *  - minGameFraction: participation in ≥ half of the team's eligible games.
 *  - minGoalAssistShare: ≥45% of team goals-plus-assists in shared games.
 *  - minScoreShare: ≥40% of team scoreboard points in shared games.
 *  - minLeadMargin: ≥15 percentage-point lead over the next teammate in
 *    goals-plus-assists share.
 *  - minSeriesEvidence: concentration evidence present across ≥2 series.
 *  - seriesEvidenceShare: per-series goals-plus-assists share counted as
 *    evidence when ≥ this fraction.
 */
export const ONE_MAN_ARMY = {
  minGames: 4,
  minSeries: 2,
  minGameFraction: 0.5,
  minGoalAssistShare: 0.45,
  minScoreShare: 0.4,
  minLeadMargin: 0.15,
  minSeriesEvidence: 2,
  seriesEvidenceShare: 0.4,
} as const;

/**
 * Three-Headed Attack classification thresholds.
 *  - minStarters: ≥3 established starters.
 *  - minGames / minSeries: each starter ≥4 appearances across ≥2 series.
 *  - maxTopShare: top starter's goals-plus-assists share ≤38% (no carry).
 *  - minTopThreeShare: each of the top 3 starters ≥20% of team goals-plus-assists.
 */
export const THREE_HEADED_ATTACK = {
  minStarters: 3,
  minGames: 4,
  minSeries: 2,
  maxTopShare: 0.38,
  minTopThreeShare: 0.2,
} as const;

/* ── shared helpers ────────────────────────────────────────────────────── */

const EXCLUDED_PHASES = new Set([
  "playoff",
  "playoffs",
  "exhibition",
  "exhibitions",
  "draft",
  "spectator",
  "spectators",
]);

/**
 * Completed regular-season games involving this team. Excludes
 * playoff/exhibition/draft/spectator phases and games with no resolved match.
 */
export function teamRegularSeasonGames(
  seasonTeamId: string,
  snapshot: PublicSnapshot,
  indexes: SnapshotIndexes,
): { id: string; match_id: string }[] {
  const out: { id: string; match_id: string }[] = [];
  for (const g of snapshot.games) {
    if (!isCompletedGame(g)) continue;
    if (
      g.blue_season_team_id !== seasonTeamId &&
      g.orange_season_team_id !== seasonTeamId
    )
      continue;
    const m = indexes.matchesById.get(g.match_id);
    if (!m) continue;
    const phase = (m.phase ?? "").trim().toLowerCase();
    if (EXCLUDED_PHASES.has(phase)) continue;
    out.push({ id: g.id, match_id: g.match_id });
  }
  return out;
}

/**
 * Provenance rank for resolving conflicting duplicate stat rows. Higher rank
 * wins. The provenance field (migration 20261021173607) records the source of a
 * stat value: "parser_verified" (replay-parsed, most trustworthy) > "manual"
 * (admin-entered scoreboard) > "admin_corrected" (post-hoc correction) >
 * "import" (legacy import) > "unknown"/absent (least trustworthy). When two
 * rows disagree, the higher-provenance row is authoritative; array order
 * never decides a player's contribution.
 */
const PROVENANCE_RANK: Record<string, number> = {
  parser_verified: 5,
  manual: 4,
  admin_corrected: 3,
  import: 2,
  unknown: 1,
};

function statProvenanceRank(r: { id: string }): number {
  // PubStat carries optional provenance fields; read defensively without
  // importing the type's optional members here (the helper is structural).
  const row = r as unknown as {
    demolitions_inflicted_source?: string | null;
    demolitions_taken_source?: string | null;
  };
  // Use the inflicted-source as the row's overall provenance proxy (the two
  // provenance fields are set together by the import pipeline).
  const src = (row.demolitions_inflicted_source ?? "").trim().toLowerCase();
  return PROVENANCE_RANK[src] ?? 0;
}

/**
 * Resolve the rows for one (game, team) into a single row per player.
 *
 *  - Genuinely equivalent duplicate records (identical goals/assists/score/
 *    shots/saves) collapse to one — they never inflate appearances or totals.
 *  - Conflicting records (same player, different values) resolve to the
 *    highest-provenance row; provenance ties break deterministically by the
 *    lowest stat-row id so array order never decides the contribution.
 *  - When provenance cannot distinguish conflicting records (same rank, no
 *    authoritative signal), the ambiguous observation is EXCLUDED from the
 *    affected contribution calculation and the usable sample shrinks — we
 *    never silently pick one or replace unknown statistics with zero.
 *
 * Returns the resolved rows (one per player) plus the set of player ids whose
 * records were ambiguous and therefore excluded.
 */
function resolveTeamRows(
  rows: { id: string }[],
  seasonTeamId: string,
): {
  rows: { id: string }[];
  excludedPlayers: Set<string>;
} {
  type Row = (typeof rows)[number] & {
    player_id: string;
    season_team_id: string | null;
    goals: number;
    assists: number;
    score: number;
    saves: number;
    shots: number;
  };
  const teamRows = (rows as Row[]).filter(
    (r) => r.season_team_id === seasonTeamId,
  );
  // Group by player.
  const byPlayer = new Map<string, Row[]>();
  for (const r of teamRows) {
    const list = byPlayer.get(r.player_id) ?? [];
    list.push(r);
    byPlayer.set(r.player_id, list);
  }
  const resolved: Row[] = [];
  const excludedPlayers = new Set<string>();
  for (const [pid, list] of byPlayer) {
    if (list.length === 1) {
      resolved.push(list[0]);
      continue;
    }
    // Collapse genuinely equivalent duplicates (identical contribution fields).
    const equivalent = list.every((r) =>
      r.goals === list[0].goals &&
      r.assists === list[0].assists &&
      r.score === list[0].score &&
      r.shots === list[0].shots &&
      r.saves === list[0].saves,
    );
    if (equivalent) {
      // Keep the lowest-id row as the canonical representative.
      resolved.push([...list].sort((a, b) => (a.id ?? "").localeCompare(b.id ?? ""))[0]);
      continue;
    }
    // Conflicting records: resolve by provenance, then lowest id.
    const ranked = [...list].sort((a, b) => {
      const pa = statProvenanceRank(a);
      const pb = statProvenanceRank(b);
      if (pa !== pb) return pb - pa; // higher provenance first
      return (a.id ?? "").localeCompare(b.id ?? ""); // deterministic tie-break
    });
    const best = ranked[0];
    const bestRank = statProvenanceRank(best);
    // If the top two share the same provenance rank AND disagree, the
    // observation is ambiguous — exclude it rather than guess.
    const second = ranked[1];
    if (
      second &&
      statProvenanceRank(second) === bestRank &&
      (second.goals !== best.goals ||
        second.assists !== best.assists ||
        second.score !== best.score)
    ) {
      excludedPlayers.add(pid);
      continue;
    }
    resolved.push(best);
  }
  return { rows: resolved, excludedPlayers };
}

/* ── One Man Army ──────────────────────────────────────────────────────── */

interface CandidateAcc {
  playerId: string;
  games: number;
  seriesSet: Set<string>;
  candGoals: number;
  candAssists: number;
  candScore: number;
  teamGoals: number;
  teamAssists: number;
  teamScore: number;
  perSeries: Map<string, { candGA: number; teamGA: number }>;
  teammateGATotals: Map<string, number>;
}

/**
 * Evaluate whether this team qualifies as One Man Army. Returns the
 * qualifying candidate's structured context (best by goals-plus-assists
 * share), or null when no eligible established starter meets the
 * concentration thresholds.
 *
 * A high-scoring two-game substitute is excluded because only authoritative
 * starters are candidates, and the candidate must clear the appearance,
 * series, and game-fraction gates. Matched appearances are used so missed
 * games, substitutions, transfers, or unequal season participation do not
 * manufacture a carry relationship. Complete denominators are required.
 */
export function evaluateOneManArmy(
  seasonTeamId: string,
  totalTeamGames: number,
  snapshot: PublicSnapshot,
  indexes: SnapshotIndexes,
): OneManArmyContext | null {
  if (!snapshot || !indexes || totalTeamGames < 6) return null;

  const starters = teamStarterPlayerIds(seasonTeamId, snapshot, indexes);
  if (starters.size === 0) return null;

  const games = teamRegularSeasonGames(seasonTeamId, snapshot, indexes);
  if (games.length < 6) return null;

  const statsByGame = indexes.statisticsByGameId;
  const candidateMap = new Map<string, CandidateAcc>();

  for (const pid of starters) {
    const acc: CandidateAcc = {
      playerId: pid,
      games: 0,
      seriesSet: new Set<string>(),
      candGoals: 0,
      candAssists: 0,
      candScore: 0,
      teamGoals: 0,
      teamAssists: 0,
      teamScore: 0,
      perSeries: new Map(),
      teammateGATotals: new Map(),
    };

    for (const g of games) {
      const rows = statsByGame.get(g.id) ?? [];
      // Resolve duplicate/conflicting records per player: equivalent
      // duplicates collapse to one; conflicting records resolve to the
      // highest-provenance row (deterministic tie-break by lowest id); an
      // ambiguous conflict with no authoritative signal is excluded. This
      // replaces an arbitrary id sort — array order never determines a
      // player's contribution or the resulting archetype.
      const { rows: resolvedRows, excludedPlayers } = resolveTeamRows(
        rows,
        seasonTeamId,
      );
      // Require complete teammate statistics in this game: every participating
      // row must carry usable goals+assists+score. A partial teammate row
      // (missing score) would make the denominator incomplete and could
      // manufacture an unsupported share — skip the whole game instead. An
      // ambiguous (excluded) candidate row also skips this game for that
      // candidate.
      const hasCompleteRows = resolvedRows.every(
        (r) =>
          Number.isFinite(r.goals) &&
          Number.isInteger(r.goals) &&
          Number.isFinite(r.assists) &&
          Number.isInteger(r.assists) &&
          Number.isFinite(r.score),
      );
      if (resolvedRows.length === 0 || !hasCompleteRows) continue;
      if (excludedPlayers.has(pid)) continue; // ambiguous candidate row
      const candRow = resolvedRows.find((r) => r.player_id === pid);
      if (!candRow) continue; // candidate did not play in this game

      acc.games++;
      acc.seriesSet.add(g.match_id);
      acc.candGoals += candRow.goals;
      acc.candAssists += candRow.assists;
      acc.candScore += candRow.score;

      let gTeamGoals = 0;
      let gTeamAssists = 0;
      let gTeamScore = 0;
      for (const r of resolvedRows) {
        if (excludedPlayers.has(r.player_id)) continue; // ambiguous teammate
        gTeamGoals += r.goals;
        gTeamAssists += r.assists;
        gTeamScore += r.score;
        if (r.player_id !== pid && starters.has(r.player_id)) {
          acc.teammateGATotals.set(
            r.player_id,
            (acc.teammateGATotals.get(r.player_id) ?? 0) + r.goals + r.assists,
          );
        }
      }
      acc.teamGoals += gTeamGoals;
      acc.teamAssists += gTeamAssists;
      acc.teamScore += gTeamScore;

      let sEntry = acc.perSeries.get(g.match_id);
      if (!sEntry) {
        sEntry = { candGA: 0, teamGA: 0 };
        acc.perSeries.set(g.match_id, sEntry);
      }
      sEntry.candGA += candRow.goals + candRow.assists;
      sEntry.teamGA += gTeamGoals + gTeamAssists;
    }

    if (acc.games > 0) candidateMap.set(pid, acc);
  }

  const qualifying: {
    playerId: string;
    goalAssistShare: number;
    scoreShare: number;
    leadMargin: number;
    nextPlayerId: string | null;
    nextGoalAssistShare: number;
    seriesCount: number;
    gamesPlayed: number;
  }[] = [];

  for (const [, acc] of candidateMap) {
    if (acc.games < ONE_MAN_ARMY.minGames) continue;
    if (acc.seriesSet.size < ONE_MAN_ARMY.minSeries) continue;
    if (acc.games < games.length * ONE_MAN_ARMY.minGameFraction) continue;

    const candGA = acc.candGoals + acc.candAssists;
    const teamGA = acc.teamGoals + acc.teamAssists;
    if (teamGA <= 0 || acc.teamScore <= 0) continue; // require complete denominators

    const gaShare = candGA / teamGA;
    const scoreShare = acc.candScore / acc.teamScore;

    let maxTeammateGA = 0;
    let nextTeammateId: string | null = null;
    for (const [tId, tGA] of acc.teammateGATotals) {
      if (tGA > maxTeammateGA) {
        maxTeammateGA = tGA;
        nextTeammateId = tId;
      }
    }
    const nextShare = teamGA > 0 ? maxTeammateGA / teamGA : 0;
    const leadMargin = gaShare - nextShare;

    let seriesEvidenceCount = 0;
    for (const sData of acc.perSeries.values()) {
      if (
        sData.teamGA > 0 &&
        sData.candGA / sData.teamGA >= ONE_MAN_ARMY.seriesEvidenceShare
      ) {
        seriesEvidenceCount++;
      }
    }

    if (
      gaShare >= ONE_MAN_ARMY.minGoalAssistShare &&
      scoreShare >= ONE_MAN_ARMY.minScoreShare &&
      leadMargin >= ONE_MAN_ARMY.minLeadMargin &&
      seriesEvidenceCount >= ONE_MAN_ARMY.minSeriesEvidence
    ) {
      qualifying.push({
        playerId: acc.playerId,
        goalAssistShare: gaShare,
        scoreShare,
        leadMargin,
        nextPlayerId: nextTeammateId,
        nextGoalAssistShare: nextShare,
        seriesCount: acc.seriesSet.size,
        gamesPlayed: acc.games,
      });
    }
  }

  if (qualifying.length === 0) return null;
  qualifying.sort((a, b) => b.goalAssistShare - a.goalAssistShare);
  const best = qualifying[0];

  return {
    playerId: best.playerId,
    playerSlug: playerSlug(best.playerId, indexes),
    playerName: playerDisplayName(best.playerId, indexes),
    goalAssistShare: best.goalAssistShare,
    scoreShare: best.scoreShare,
    leadMargin: best.leadMargin,
    nextPlayerName: best.nextPlayerId
      ? playerDisplayName(best.nextPlayerId, indexes)
      : null,
    nextGoalAssistShare: best.nextGoalAssistShare,
    seriesCount: best.seriesCount,
    gamesPlayed: best.gamesPlayed,
  };
}

/* ── Three-Headed Attack ──────────────────────────────────────────────── */

interface StarterAcc {
  games: number;
  seriesSet: Set<string>;
  ga: number;
  score: number;
}

/**
 * Evaluate whether this team qualifies as Three-Headed Attack. Requires ≥3
 * established starters each with ≥4 appearances across ≥2 series, no single
 * starter exceeding maxTopShare of team goals-plus-assists, and each of the
 * top 3 starters accounting for ≥ minTopThreeShare. Returns structured context
 * or null. Never qualifies when One Man Army would (the caller gates this).
 */
export function evaluateThreeHeadedAttack(
  seasonTeamId: string,
  totalTeamGames: number,
  snapshot: PublicSnapshot,
  indexes: SnapshotIndexes,
): ThreeHeadedAttackContext | null {
  if (!snapshot || !indexes || totalTeamGames < 6) return null;

  const starters = teamStarterPlayerIds(seasonTeamId, snapshot, indexes);
  if (starters.size < THREE_HEADED_ATTACK.minStarters) return null;

  const games = teamRegularSeasonGames(seasonTeamId, snapshot, indexes);
  if (games.length < 6) return null;

  const statsByGame = indexes.statisticsByGameId;
  const starterStats = new Map<string, StarterAcc>();
  let totalTeamGA = 0;

  for (const pid of starters) {
    const acc: StarterAcc = {
      games: 0,
      seriesSet: new Set<string>(),
      ga: 0,
      score: 0,
    };
    for (const g of games) {
      const rows = statsByGame.get(g.id) ?? [];
      // Resolve duplicate/conflicting records per player (provenance-aware).
      const { rows: resolvedRows, excludedPlayers } = resolveTeamRows(
        rows,
        seasonTeamId,
      );
      if (excludedPlayers.has(pid)) continue; // ambiguous starter row
      const row = resolvedRows.find((r) => r.player_id === pid);
      // Skip games where the starter's row is missing or incomplete — a partial
      // row must not contribute to a starter's totals.
      if (
        !row ||
        !Number.isFinite(row.goals) ||
        !Number.isInteger(row.goals) ||
        !Number.isFinite(row.assists) ||
        !Number.isInteger(row.assists)
      )
        continue;
      acc.games++;
      acc.seriesSet.add(g.match_id);
      acc.ga += row.goals + row.assists;
      acc.score += row.score;
    }
    if (
      acc.games >= THREE_HEADED_ATTACK.minGames &&
      acc.seriesSet.size >= THREE_HEADED_ATTACK.minSeries
    ) {
      starterStats.set(pid, acc);
    }
  }

  if (starterStats.size < THREE_HEADED_ATTACK.minStarters) return null;

  for (const g of games) {
    const rows = statsByGame.get(g.id) ?? [];
    // Resolve duplicate/conflicting records per player (provenance-aware).
    // Equivalent duplicates collapse; ambiguous conflicts are excluded so they
    // never inflate team totals. Array order never decides a contribution.
    const { rows: resolvedRows, excludedPlayers } = resolveTeamRows(
      rows,
      seasonTeamId,
    );
    for (const r of resolvedRows) {
      if (excludedPlayers.has(r.player_id)) continue;
      totalTeamGA += r.goals + r.assists;
    }
  }
  if (totalTeamGA <= 0) return null;

  const shares: { playerId: string; playerName: string; share: number }[] = [];
  for (const [pid, acc] of starterStats) {
    shares.push({
      playerId: pid,
      playerName: playerDisplayName(pid, indexes),
      share: acc.ga / totalTeamGA,
    });
  }
  shares.sort((a, b) => b.share - a.share);

  if (
    shares[0].share <= THREE_HEADED_ATTACK.maxTopShare &&
    shares.length >= 3 &&
    shares[2].share >= THREE_HEADED_ATTACK.minTopThreeShare
  ) {
    return {
      starterCount: starterStats.size,
      topShare: shares[0].share,
      starterShares: shares.slice(0, 3),
      gamesPlayed: games.length,
    };
  }
  return null;
}
