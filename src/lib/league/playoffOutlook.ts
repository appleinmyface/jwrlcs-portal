import { isRegularSeasonMatch } from "./awardRaceHelpers";
/**
 * Playoff clinching / elimination engine — pure functions, no network.
 *
 * Determines, for each team in a group, whether it has MATHEMATICALLY:
 *  - Clinched a top-four (playoff) position under every legal remaining outcome.
 *  - Been eliminated (cannot reach top four under any legal outcome).
 *  - Remains in contention (neither proven).
 *
 * Uses the SAME ranking order as the backend `get_group_standings` /
 * `generate_playoff_bracket`:
 *   1. Series win percentage
 *   2. Series wins
 *   3. Game differential
 *   4. Game win percentage
 *   5. Goal differential
 *   6. Goals scored
 *   7. Original group seed
 *   8. Stable season-team id (deterministic fallback)
 *
 * Head-to-head is NOT in the current order and is intentionally absent.
 *
 * The engine enumerates every legal series scoreline for each remaining
 * (uncompleted, regular-season) match, updating both participating teams
 * together. When later tiebreakers depend on unknown future goal totals,
 * that uncertainty is preserved — the engine never assumes zero future goals
 * and never prematurely applies the original seed to break an unresolved tie.
 *
 * No simulated sampling is used to establish 0% or 100%.
 */
import type { GroupStanding } from "@/lib/supabase/playoffTypes";
import type {
  PubMatch,
  PubSeasonTeam,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";
import { buildCollapsedPaths } from "@/lib/league/playoffOutlookCollapse";
import { isUnplayedCoinFlip } from "./matchRulings";

/** Playoff qualification status for a single team. */
export type PlayoffOutlook =
  | "clinched"
  | "eliminated"
  | "contention"
  | "unavailable";

/** One remaining series outcome, from a team's perspective. */
export interface SeriesOutcome {
  /** The match id. */
  matchId: string;
  /** Season-team id of the team whose perspective this is. */
  teamId: string;
  /** Opponent season-team id. */
  opponentId: string;
  /** Whether this team won the series. */
  won: boolean;
  /** Games this team won in the series. */
  teamGames: number;
  /** Games the opponent won in the series. */
  opponentGames: number;
}

/**
 * A path to a specific group finish: the set of remaining-series outcomes
 * (across all remaining matches in the group) that produced this position.
 * Used to explain "how your position can change".
 */
export interface PositionPath {
  /** The group finish (1-based position) this path leads to. */
  position: number;
  /** One complete set of series outcomes producing this position. */
  outcomes: SeriesOutcome[];
}

/**
 * A collapsed, relevance-filtered path to a specific group finish. Each
 * remaining match is reduced to the SET of outcomes observed across every
 * terminal node that produced this finish. A match is omitted entirely when
 * its observed set equals the full legal outcome set (every outcome of that
 * match still yields the same position — the match is irrelevant). Conditions
 * are keyed by match id so the generator can format them from the named
 * team's perspective, expanding each match's outcome set into an OR-list.
 */
export interface CollapsedPath {
  /** The group finish (1-based position) this path leads to. */
  position: number;
  /** matchId → the observed outcome set (from the winner's perspective). */
  conditions: Map<string, SeriesOutcome[]>;
}

export interface TeamOutlook {
  seasonTeamId: string;
  outlook: PlayoffOutlook;
  /** Best (highest) finishing position achievable, 1-based. */
  bestFinish: number | null;
  /** Worst (lowest) finishing position achievable, 1-based. */
  worstFinish: number | null;
  /**
   * Exact reachable group positions across all enumerated outcomes, sorted
   * ascending. Null when the final position depends on goal-based tiebreakers
   * (future goal totals are unknown) or when enumeration did not complete —
   * in those cases only best/worst conservative bounds are meaningful.
   */
  reachablePositions: number[] | null;
  /**
   * True only when every legal remaining outcome leaves the team in the same
   * group position AND that position is proven (no goal-tiebreak uncertainty).
   */
  positionLocked: boolean;
  /** Why exact positions are unavailable, when applicable. */
  positionUncertainty: string | null;
  /** Remaining regular-season opponents (season-team ids). */
  remainingOpponents: string[];
  /** Concise human explanation. */
  explanation: string;
  /**
   * Paths to each reachable group finish. Null when exact positions are
   * unavailable (goal-tiebreak uncertainty or computation limit). Each entry
   * pairs a finish with one representative outcome set; the generator
   * collapses these into scoreline conditions.
   */
  positionPaths: PositionPath[] | null;
  /**
   * Collapsed, relevance-filtered paths to each reachable group finish. Null
   * when exact positions are unavailable. Each entry pairs a finish with the
   * minimum necessary match conditions (matches whose result is irrelevant to
   * that finish are omitted). Used by the "how your position can change"
   * generator so it never lists a match that does not affect the finish.
   */
  collapsedPaths: CollapsedPath[] | null;
}

export interface GroupOutlookResult {
  groupCode: "A" | "B";
  teams: TeamOutlook[];
}

/** Internal mutable team-state used during enumeration. */
interface TeamState {
  seasonTeamId: string;
  seriesWins: number;
  seriesLosses: number;
  gamesWon: number;
  gamesLost: number;
  goalsFor: number;
  goalsAgainst: number;
  groupSeed: number | null;
}

/**
 * Legal series scorelines for a best-of-N match. The winner must reach the
 * majority (winsNeeded) and the series ends once it does — so the winner has
 * at most winsNeeded+1..bestOf wins and the loser has 0..winsNeeded-1 losses.
 *
 * Returns [winnerGames, loserGames] pairs where winnerGames >= loserGames
 * and winnerGames >= winsNeeded. Both home-win and away-win directions are
 * handled by the caller, which assigns winner/loser to home/away as needed.
 */
export function legalScorelines(bestOf: number): Array<[number, number]> {
  if (bestOf < 1) return []; // Invalid format → no legal outcomes.
  const winsNeeded = Math.floor(bestOf / 2) + 1;
  const out: Array<[number, number]> = [];
  for (let losingWins = 0; losingWins < winsNeeded; losingWins++) {
    out.push([winsNeeded, losingWins]);
  }
  return out;
}

/** Build the initial team-state map from completed standings. */
function buildTeamStates(
  standings: GroupStanding[],
  seasonTeams: PubSeasonTeam[],
): Map<string, TeamState> {
  const seedBySeasonTeam = new Map<string, number | null>();
  for (const st of seasonTeams) {
    seedBySeasonTeam.set(st.id, st.group_seed ?? null);
  }
  const map = new Map<string, TeamState>();
  for (const s of standings) {
    map.set(s.season_team_id, {
      seasonTeamId: s.season_team_id,
      seriesWins: s.series_wins,
      seriesLosses: s.series_losses,
      gamesWon: s.game_wins,
      gamesLost: s.game_losses,
      goalsFor: s.goals_for,
      goalsAgainst: s.goals_against,
      groupSeed: seedBySeasonTeam.get(s.season_team_id) ?? null,
    });
  }
  return map;
}

/** A remaining regular-season match to enumerate. */
export interface RemainingMatch {
  matchId: string;
  homeId: string;
  awayId: string;
  bestOf: number;
}

/**
 * Enumerate all remaining regular-season matches recursively, tracking the
 * best/worst rank for each team. When goal-dependent tiebreakers are
 * unresolved (compareStates returns 0 through goal-differential/goals), the
 * rank is treated as uncertain — we conservatively take the most favorable
 * rank for "best" and least favorable for "worst" among tied teams.
 *
 * A computation limit guards against combinatorial explosion: if the number
 * of terminal nodes exceeds the limit, enumeration aborts and the caller
 * reports an "unavailable" outlook.
 */
const MAX_TERMINAL_NODES = 200_000;

/**
 * One terminal node's observed ordering. Positions are recorded per team; when
 * a team's position within a node depends on goal-based tiebreakers (future
 * goal totals are unknown), that team's position in this node is uncertain.
 */
export interface TerminalNode {
  /** seasonTeamId → observed 1-based position at this node. */
  positions: Map<string, number>;
  /** Team ids whose position at this node is goal-tiebreak uncertain. */
  uncertain: Set<string>;
  bounds?: Map<string, [number, number]>;
  /** matchId → the series outcome at this node. */
  outcomes: Map<string, SeriesOutcome>;
}

/**
 * Compare two team-states using the backend ranking order, reporting whether
 * the comparison was decided only by goal-dependent criteria (5/6) that future
 * matches could still change. Returns negative if a ranks ahead of b.
 */
function compareStatesDetailed(
  a: TeamState,
  b: TeamState,
): { cmp: number; goalDecided: boolean } {
  // 1. Series win percentage
  const aPlayed = a.seriesWins + a.seriesLosses;
  const bPlayed = b.seriesWins + b.seriesLosses;
  const aSwp = aPlayed > 0 ? a.seriesWins / aPlayed : 0;
  const bSwp = bPlayed > 0 ? b.seriesWins / bPlayed : 0;
  if (aSwp !== bSwp) return { cmp: bSwp - aSwp, goalDecided: false };

  // 2. Series wins
  if (a.seriesWins !== b.seriesWins)
    return { cmp: b.seriesWins - a.seriesWins, goalDecided: false };

  // 3. Game differential
  const aGd = a.gamesWon - a.gamesLost;
  const bGd = b.gamesWon - b.gamesLost;
  if (aGd !== bGd) return { cmp: bGd - aGd, goalDecided: false };

  // 4. Game win percentage
  const aGw = a.gamesWon + a.gamesLost;
  const bGw = b.gamesWon + b.gamesLost;
  const aGwp = aGw > 0 ? a.gamesWon / aGw : 0;
  const bGwp = bGw > 0 ? b.gamesWon / bGw : 0;
  if (aGwp !== bGwp) return { cmp: bGwp - aGwp, goalDecided: false };

  // 5. Goal differential — future goals unknown, so this is provisional.
  const aGoalDiff = a.goalsFor - a.goalsAgainst;
  const bGoalDiff = b.goalsFor - b.goalsAgainst;
  if (aGoalDiff !== bGoalDiff)
    return { cmp: bGoalDiff - aGoalDiff, goalDecided: true };

  // 6. Goals scored — also goal-dependent.
  if (a.goalsFor !== b.goalsFor)
    return { cmp: b.goalsFor - a.goalsFor, goalDecided: true };

  // 7. Original group seed (lower seed number = higher rank)
  const aSeed = a.groupSeed ?? Number.MAX_SAFE_INTEGER;
  const bSeed = b.groupSeed ?? Number.MAX_SAFE_INTEGER;
  if (aSeed !== bSeed) return { cmp: aSeed - bSeed, goalDecided: true };

  // 8. Stable season-team id fallback
  if (a.seasonTeamId < b.seasonTeamId) return { cmp: -1, goalDecided: true };
  if (a.seasonTeamId > b.seasonTeamId) return { cmp: 1, goalDecided: true };
  return { cmp: 0, goalDecided: false };
}

function compareStates(a: TeamState, b: TeamState): number {
  return compareStatesDetailed(a, b).cmp;
}

/**
 * Compute a team's rank (1-based) within a set of states. Rank = number of
 * teams strictly ahead + 1. Ties share the same rank.
 */
function rankOf(states: Map<string, TeamState>, targetId: string): number {
  const target = states.get(targetId);
  if (!target) return states.size;
  let ahead = 0;
  for (const [id, st] of states) {
    if (id === targetId) continue;
    if (compareStates(st, target) < 0) ahead++;
  }
  return ahead + 1;
}

/**
 * Compute each team's position at one terminal node, flagging teams whose
 * position relative to another team was decided only by goal-dependent
 * tiebreakers (future goal totals unknown → position uncertain).
 */
/**
 * Compute each team's position at one terminal node. A team's position is
 * flagged uncertain when it was decided by goal-dependent tiebreakers
 * (criteria 5/6) AND there are remaining matches whose unknown goal totals
 * could change that ordering. When the group schedule is complete, goals are
 * final and goal-decided positions are exact.
 */
function positionsAtNode(
  states: Map<string, TeamState>,
  teamsWithRemainingMatches: Set<string>,
  outcomes: Map<string, SeriesOutcome>,
): TerminalNode {
  const ids = [...states.keys()];
  const positions = new Map<string, number>();
  const uncertain = new Set<string>();
  const bounds = new Map<string, [number, number]>();
  for (const id of ids) {
    const target = states.get(id)!;
    let ahead = 0,
      definitelyAhead = 0,
      possiblyAhead = 0;
    for (const otherId of ids) {
      if (otherId === id) continue;
      const { cmp, goalDecided } = compareStatesDetailed(
        states.get(otherId)!,
        target,
      );
      if (cmp < 0) ahead++;
      const mayFlip =
        goalDecided &&
        (teamsWithRemainingMatches.has(id) ||
          teamsWithRemainingMatches.has(otherId));
      if (mayFlip) uncertain.add(id);
      if (!mayFlip && cmp < 0) definitelyAhead++;
      if (mayFlip || cmp < 0) possiblyAhead++;
    }
    if (uncertain.has(id))
      bounds.set(id, [definitelyAhead + 1, possiblyAhead + 1]);
    positions.set(id, ahead + 1);
  }
  return { positions, uncertain, outcomes, bounds };
}

function enumerate(
  matches: RemainingMatch[],
  idx: number,
  states: Map<string, TeamState>,
  nodes: TerminalNode[],
  counter: { count: number },
  teamsWithRemainingMatches: Set<string>,
  outcomes: Map<string, SeriesOutcome>,
): boolean {
  if (counter.count > MAX_TERMINAL_NODES) return false;
  if (idx >= matches.length) {
    counter.count++;
    nodes.push(
      positionsAtNode(states, teamsWithRemainingMatches, new Map(outcomes)),
    );
    return true;
  }

  const m = matches[idx];
  const home = states.get(m.homeId);
  const away = states.get(m.awayId);
  if (!home || !away) {
    // A team not in standings — skip (shouldn't happen for valid data).
    return enumerate(
      matches,
      idx + 1,
      states,
      nodes,
      counter,
      teamsWithRemainingMatches,
      outcomes,
    );
  }

  // Each legal scoreline [winnerGames, loserGames] is applied in both
  // directions: home wins and away wins. This enumerates every legal outcome.
  for (const [winnerGames, loserGames] of legalScorelines(m.bestOf)) {
    for (const homeWins of [true, false]) {
      const wg = homeWins ? home : away;
      const lg = homeWins ? away : home;
      const wgId = homeWins ? m.homeId : m.awayId;
      const lgId = homeWins ? m.awayId : m.homeId;

      // Snapshot fields we mutate.
      const wgGamesWon = wg.gamesWon;
      const wgGamesLost = wg.gamesLost;
      const wgSeriesWins = wg.seriesWins;
      const wgSeriesLosses = wg.seriesLosses;
      const lgGamesWon = lg.gamesWon;
      const lgGamesLost = lg.gamesLost;
      const lgSeriesWins = lg.seriesWins;
      const lgSeriesLosses = lg.seriesLosses;

      wg.gamesWon += winnerGames;
      wg.gamesLost += loserGames;
      wg.seriesWins += 1;
      lg.gamesWon += loserGames;
      lg.gamesLost += winnerGames;
      lg.seriesLosses += 1;

      // Record this match's outcome from both participants' perspectives.
      outcomes.set(m.matchId, {
        matchId: m.matchId,
        teamId: wgId,
        opponentId: lgId,
        won: true,
        teamGames: winnerGames,
        opponentGames: loserGames,
      });

      const ok = enumerate(
        matches,
        idx + 1,
        states,
        nodes,
        counter,
        teamsWithRemainingMatches,
        outcomes,
      );
      if (!ok) {
        // Restore before aborting.
        outcomes.delete(m.matchId);
        wg.gamesWon = wgGamesWon;
        wg.gamesLost = wgGamesLost;
        wg.seriesWins = wgSeriesWins;
        wg.seriesLosses = wgSeriesLosses;
        lg.gamesWon = lgGamesWon;
        lg.gamesLost = lgGamesLost;
        lg.seriesWins = lgSeriesWins;
        lg.seriesLosses = lgSeriesLosses;
        return false;
      }

      // Restore.
      outcomes.delete(m.matchId);
      wg.gamesWon = wgGamesWon;
      wg.gamesLost = wgGamesLost;
      wg.seriesWins = wgSeriesWins;
      wg.seriesLosses = wgSeriesLosses;
      lg.gamesWon = lgGamesWon;
      lg.gamesLost = lgGamesLost;
      lg.seriesWins = lgSeriesWins;
      lg.seriesLosses = lgSeriesLosses;
    }
  }
  return true;
}

/** Identify remaining uncompleted regular-season matches for a group. */
function remainingMatchesForGroup(
  groupCode: "A" | "B",
  matches: PubMatch[],
  groupTeamIds: Set<string>,
): RemainingMatch[] {
  const out: RemainingMatch[] = [];
  for (const m of matches) {
    if (
      [
        "completed",
        "cancelled",
        "canceled",
        "void",
        "overturned",
        "invalidated",
      ].includes((m.status ?? "").toLowerCase())
    )
      continue;
    if (m.publication_state !== "published") continue;
    if (!isRegularSeasonMatch(m)) continue;
    const home = m.home_season_team_id;
    const away = m.away_season_team_id;
    if (!home || !away) continue;
    if (!groupTeamIds.has(home) || !groupTeamIds.has(away)) continue;
    if (m.group_code && m.group_code.toUpperCase() !== groupCode) continue;
    out.push({
      matchId: m.id,
      homeId: home,
      awayId: away,
      bestOf: m.best_of || 7,
    });
  }
  return out;
}

/**
 * Compute playoff outlook for all teams in a group.
 *
 * @param groupCode "A" or "B"
 * @param standings Backend standings rows for this group (already ranked)
 * @param allMatches All season matches (completed + remaining)
 * @param indexes Snapshot indexes (for group_seed resolution)
 */
export function computeGroupOutlook(
  groupCode: "A" | "B",
  standings: GroupStanding[],
  allMatches: PubMatch[],
  indexes: SnapshotIndexes,
  qualifyCount: number = 4,
  includePaths = true,
): GroupOutlookResult {
  const teamIds = new Set(standings.map((s) => s.season_team_id));

  // Resolve group seeds from season teams.
  const seasonTeams: PubSeasonTeam[] = [];
  for (const s of standings) {
    const st = indexes.seasonTeamsById.get(s.season_team_id);
    if (st) seasonTeams.push(st);
  }

  const states = buildTeamStates(standings, seasonTeams);
  const remaining = remainingMatchesForGroup(groupCode, allMatches, teamIds);

  // Teams that still have at least one remaining match — their goal totals
  // could still change, making goal-dependent tiebreakers uncertain.
  const teamsWithRemainingMatches = new Set<string>();
  for (const m of remaining) {
    teamsWithRemainingMatches.add(m.homeId);
    teamsWithRemainingMatches.add(m.awayId);
  }

  // An official series result settles games won/lost, not its missing goal
  // differential. The same uncertainty rules apply if a past scoreboard is missing.
  const missingGoalTeams = new Set<string>();
  for (const m of allMatches) {
    if (
      m.group_code !== groupCode ||
      m.status !== "completed" ||
      m.publication_state !== "published" ||
      isUnplayedCoinFlip(m, indexes) ||
      !isRegularSeasonMatch(m)
    )
      continue;
    const games = (indexes.gamesByMatchId.get(m.id) ?? []).filter(
      (g) => g.status === "completed" && g.publication_state === "published",
    );
    const expected =
      m.home_series_wins != null && m.away_series_wins != null
        ? m.home_series_wins + m.away_series_wins
        : null;
    if (
      !games.length ||
      (expected != null && games.length !== expected) ||
      games.some((g) => g.blue_score == null || g.orange_score == null)
    ) {
      for (const id of [m.home_season_team_id, m.away_season_team_id])
        if (id) {
          teamsWithRemainingMatches.add(id);
          missingGoalTeams.add(id);
        }
    }
  }
  const nodes: TerminalNode[] = [];
  const counter = { count: 0 };
  const initialOutcomes = new Map<string, SeriesOutcome>();
  // Early-season trees can be much larger than the budget; do not allocate
  // hundreds of thousands of terminal maps just to report unavailability.
  const size = remaining.reduce(
    (n, m) => n * 2 * (Math.floor(m.bestOf / 2) + 1),
    1,
  );
  const completed =
    size <= MAX_TERMINAL_NODES &&
    enumerate(
      remaining,
      0,
      states,
      nodes,
      counter,
      teamsWithRemainingMatches,
      initialOutcomes,
    );

  // Derive per-team reachable positions / bounds from the terminal nodes.
  const best = new Map<string, number>();
  const worst = new Map<string, number>();
  const reachable = new Map<string, Set<number>>();
  const uncertainTeams = new Set<string>();
  // position → one representative outcome set (for path explanations)
  const pathsByTeam = new Map<string, Map<number, SeriesOutcome[]>>();
  for (const id of teamIds) {
    best.set(id, teamIds.size);
    worst.set(id, 1);
    reachable.set(id, new Set());
    pathsByTeam.set(id, new Map());
  }
  for (const node of nodes) {
    for (const [id, pos] of node.positions) {
      const b = best.get(id);
      const w = worst.get(id);
      const [lo, hi] = node.bounds?.get(id) ?? [pos, pos];
      if (b == null || lo < b) best.set(id, lo);
      if (w == null || hi > w) worst.set(id, hi);
      reachable.get(id)?.add(pos);
      if (node.uncertain.has(id)) uncertainTeams.add(id);
      // Record one representative path per (team, position). Later nodes
      // overwrite, but any representative is sufficient for explanation.
      const teamPaths = pathsByTeam.get(id);
      if (includePaths && teamPaths && !teamPaths.has(pos)) {
        teamPaths.set(pos, [...node.outcomes.values()]);
      }
    }
  }

  const teams: TeamOutlook[] = standings.map((s) => {
    const id = s.season_team_id;
    const bestFinish = completed ? (best.get(id) ?? null) : null;
    const worstFinish = completed ? (worst.get(id) ?? null) : null;
    const posSet = reachable.get(id);
    const isUncertain = uncertainTeams.has(id);
    // Exact reachable positions are published only when enumeration completed
    // AND no observed position depended on unknown future goal totals.
    const reachablePositions =
      completed && posSet && posSet.size > 0 && !isUncertain
        ? [...posSet].sort((a, b) => a - b)
        : null;
    const positionUncertainty = !completed
      ? "Too many remaining scenarios to evaluate every outcome."
      : isUncertain
        ? missingGoalTeams.size
          ? "Final position depends on goal totals that are not yet confirmed."
          : "Final position may depend on goal-based tiebreakers in remaining games."
        : null;
    const positionLocked =
      reachablePositions != null &&
      reachablePositions.length === 1 &&
      bestFinish === worstFinish &&
      reachablePositions[0] === bestFinish;
    // Build position paths from the collected representative outcomes. Null
    // when exact positions are unavailable (uncertainty / computation limit).
    const teamPaths = pathsByTeam.get(id);
    const positionPaths: PositionPath[] | null =
      completed &&
      !isUncertain &&
      includePaths &&
      reachablePositions &&
      teamPaths
        ? reachablePositions.map((pos) => ({
            position: pos,
            outcomes: teamPaths.get(pos) ?? [],
          }))
        : null;
    // Collapsed, relevance-filtered paths: only matches that are necessary
    // for each finish. Null when exact positions are unavailable.
    const collapsedPaths = includePaths
      ? buildCollapsedPaths(
          id,
          reachablePositions,
          nodes,
          remaining,
          completed,
          isUncertain,
        )
      : null;
    const opponents: string[] = [];
    for (const m of remaining) {
      if (m.homeId === id) opponents.push(m.awayId);
      else if (m.awayId === id) opponents.push(m.homeId);
    }

    let outlook: PlayoffOutlook;
    let explanation: string;

    if (!completed) {
      // Enumeration hit the computation limit — cannot make a reliable claim.
      outlook = "unavailable";
      explanation =
        "Playoff outlook unavailable — too many remaining scenarios to evaluate.";
    } else if (bestFinish == null || worstFinish == null) {
      outlook = "unavailable";
      explanation = "Insufficient data to determine playoff outlook.";
    } else if (worstFinish <= qualifyCount) {
      // Even in the worst case, the team finishes in a qualifying position.
      outlook = "clinched";
      explanation =
        remaining.length === 0
          ? "Clinched playoffs — group stage complete."
          : isUncertain
            ? "Clinched playoffs — qualifies under every remaining outcome."
            : "Clinched playoffs — qualifies under every remaining outcome.";
    } else if (bestFinish > qualifyCount) {
      // Even in the best case, the team cannot reach a qualifying position.
      outlook = "eliminated";
      explanation =
        remaining.length === 0
          ? "Eliminated — group stage complete."
          : "Eliminated — cannot reach a qualifying position under any remaining outcome.";
    } else {
      outlook = "contention";
      explanation =
        remaining.length === 0
          ? "In contention — final position depends on tiebreakers."
          : "In contention — qualification depends on remaining results.";
    }

    return {
      seasonTeamId: id,
      outlook,
      bestFinish,
      worstFinish,
      reachablePositions,
      positionLocked,
      positionUncertainty,
      remainingOpponents: opponents,
      explanation,
      positionPaths,
      collapsedPaths,
    };
  });

  return { groupCode, teams };
}

/** Convenience: outlook label for display. */
export function outlookLabel(o: PlayoffOutlook): string {
  switch (o) {
    case "clinched":
      return "100% · Clinched playoffs";
    case "eliminated":
      return "0% · Eliminated";
    case "contention":
      return "In contention";
    case "unavailable":
      return "Unavailable";
  }
}

/** Convenience: tone for the badge component. */
export function outlookTone(
  o: PlayoffOutlook,
): "qualified" | "eliminated" | "position" | "neutral" {
  if (o === "clinched") return "qualified";
  if (o === "eliminated") return "eliminated";
  if (o === "unavailable") return "neutral";
  return "position";
}
