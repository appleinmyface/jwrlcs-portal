/**
 * Exhaustive-completion helpers for the playoff-outlook clause soundness tests.
 *
 * These helpers enumerate every legal joint completion of a set of remaining
 * matches, compute each team's resulting group position for a completion, and
 * assert that a team's collapsed path clauses are sound and complete against
 * the exhaustive set.
 *
 * A "completion" is a Map<matchId, SeriesOutcome> describing one legal joint
 * outcome for every remaining match. A "clause" (CollapsedPath) is a set of
 * per-match outcome sets (Map<matchId, SeriesOutcome[]>); a completion is
 * accepted by a clause when, for every match in the clause, the completion's
 * outcome for that match is among the clause's observed outcomes for it.
 */
import {
  legalScorelines,
  type RemainingMatch,
  type SeriesOutcome,
} from "@/lib/league/playoffOutlook";
import type { GroupStanding } from "@/lib/supabase/playoffTypes";
import type { PubSeasonTeam } from "@/lib/supabase/publicSnapshotTypes";

/** Canonical key for an outcome (direction-independent): winnerId|scoreline. */
export function outcomeKeyOf(o: SeriesOutcome): string {
  return `${o.teamId}|${o.teamGames}-${o.opponentGames}`;
}

/** One legal joint completion: matchId → outcome (from winner's perspective). */
export type Completion = Map<string, SeriesOutcome>;

/**
 * Enumerate every legal joint completion of the remaining matches. Each match
 * contributes 2 × legalScorelines(bestOf) outcomes (both directions). For two
 * BO7 matches this is 8 × 8 = 64 completions.
 */
export function enumerateCompletions(
  remaining: RemainingMatch[],
): Completion[] {
  const out: Completion[] = [];
  const cur = new Map<string, SeriesOutcome>();
  function rec(i: number) {
    if (i >= remaining.length) {
      out.push(new Map(cur));
      return;
    }
    const m = remaining[i];
    for (const [winnerGames, loserGames] of legalScorelines(m.bestOf)) {
      for (const homeWins of [true, false]) {
        const wgId = homeWins ? m.homeId : m.awayId;
        const lgId = homeWins ? m.awayId : m.homeId;
        cur.set(m.matchId, {
          matchId: m.matchId,
          teamId: wgId,
          opponentId: lgId,
          won: true,
          teamGames: winnerGames,
          opponentGames: loserGames,
        });
        rec(i + 1);
        cur.delete(m.matchId);
      }
    }
  }
  rec(0);
  return out;
}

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

function buildStates(
  standings: GroupStanding[],
  seasonTeams: PubSeasonTeam[],
): Map<string, TeamState> {
  const seedBy = new Map<string, number | null>();
  for (const st of seasonTeams) seedBy.set(st.id, st.group_seed ?? null);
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
      groupSeed: seedBy.get(s.season_team_id) ?? null,
    });
  }
  return map;
}

function compareStates(a: TeamState, b: TeamState): number {
  const aPlayed = a.seriesWins + a.seriesLosses;
  const bPlayed = b.seriesWins + b.seriesLosses;
  const aSwp = aPlayed > 0 ? a.seriesWins / aPlayed : 0;
  const bSwp = bPlayed > 0 ? b.seriesWins / bPlayed : 0;
  if (aSwp !== bSwp) return bSwp - aSwp;
  if (a.seriesWins !== b.seriesWins) return b.seriesWins - a.seriesWins;
  const aGd = a.gamesWon - a.gamesLost;
  const bGd = b.gamesWon - b.gamesLost;
  if (aGd !== bGd) return bGd - aGd;
  const aGw = a.gamesWon + a.gamesLost;
  const bGw = b.gamesWon + b.gamesLost;
  const aGwp = aGw > 0 ? a.gamesWon / aGw : 0;
  const bGwp = bGw > 0 ? b.gamesWon / bGw : 0;
  if (aGwp !== bGwp) return bGwp - aGwp;
  const aGoalDiff = a.goalsFor - a.goalsAgainst;
  const bGoalDiff = b.goalsFor - b.goalsAgainst;
  if (aGoalDiff !== bGoalDiff) return bGoalDiff - aGoalDiff;
  if (a.goalsFor !== b.goalsFor) return b.goalsFor - a.goalsFor;
  const aSeed = a.groupSeed ?? Number.MAX_SAFE_INTEGER;
  const bSeed = b.groupSeed ?? Number.MAX_SAFE_INTEGER;
  if (aSeed !== bSeed) return aSeed - bSeed;
  if (a.seasonTeamId < b.seasonTeamId) return -1;
  if (a.seasonTeamId > b.seasonTeamId) return 1;
  return 0;
}

/**
 * Compute each team's 1-based group position for one completion, applying the
 * completion's outcomes to the base standings. Goals are not changed by
 * series outcomes (the engine does not model future goal totals), matching the
 * production engine's terminal-node computation for fixtures where goal totals
 * are already final.
 */
export function positionsForCompletion(
  comp: Completion,
  remaining: RemainingMatch[],
  standings: GroupStanding[],
  seasonTeams: PubSeasonTeam[],
): Map<string, number> {
  const states = buildStates(standings, seasonTeams);
  for (const m of remaining) {
    const o = comp.get(m.matchId);
    if (!o) continue;
    const winner = states.get(o.teamId);
    const loser = states.get(o.opponentId);
    if (!winner || !loser) continue;
    winner.seriesWins += 1;
    winner.gamesWon += o.teamGames;
    winner.gamesLost += o.opponentGames;
    loser.seriesLosses += 1;
    loser.gamesWon += o.opponentGames;
    loser.gamesLost += o.teamGames;
  }
  const ids = [...states.keys()];
  const positions = new Map<string, number>();
  for (const id of ids) {
    const target = states.get(id)!;
    let ahead = 0;
    for (const otherId of ids) {
      if (otherId === id) continue;
      if (compareStates(states.get(otherId)!, target) < 0) ahead++;
    }
    positions.set(id, ahead + 1);
  }
  return positions;
}

/** Whether a completion is accepted by a clause (every kept match matches). */
export function completionAcceptedByClause(
  comp: Completion,
  clauseConditions: Map<string, SeriesOutcome[]>,
): boolean {
  for (const [matchId, outs] of clauseConditions) {
    const o = comp.get(matchId);
    if (!o) return false;
    if (!outs.some((x) => outcomeKeyOf(x) === outcomeKeyOf(o))) return false;
  }
  return true;
}

import type { CollapsedPath } from "@/lib/league/playoffOutlook";

/**
 * Exhaustively assert that a team's collapsed-path clauses are sound and
 * complete for every reachable position:
 *  - Soundness: every completion accepted by a clause for position P produces
 *    position P.
 *  - Completeness: every completion producing position P is accepted by at
 *    least one clause for P.
 *  - Each clause matches at least one legal completion.
 *  - Irrelevant matches are omitted only when safe (a match omitted from a
 *    clause means every outcome of that match, combined with the clause's
 *    kept conditions, still produces P).
 */
export function assertClausesSoundAndComplete(
  teamId: string,
  reachablePositions: number[] | null,
  collapsedPaths: CollapsedPath[] | null,
  remaining: RemainingMatch[],
  standings: GroupStanding[],
  seasonTeams: PubSeasonTeam[],
  completions: Completion[],
): void {
  expect(reachablePositions).not.toBeNull();
  expect(collapsedPaths).not.toBeNull();
  const positions = reachablePositions!;
  const clauses = collapsedPaths!;

  // Every reachable position must be covered by at least one clause.
  // (Multiple clauses per position are valid when they represent OR
  // alternatives that cannot be safely merged — e.g. dependent matches.)
  expect(new Set(clauses.map((c) => c.position))).toEqual(new Set(positions));

  const clausesByPos = new Map<number, CollapsedPath[]>();
  for (const c of clauses) {
    if (!clausesByPos.has(c.position)) clausesByPos.set(c.position, []);
    clausesByPos.get(c.position)!.push(c);
  }

  for (const pos of positions) {
    const posClauses = clausesByPos.get(pos) ?? [];

    // Each clause matches at least one legal completion.
    for (const c of posClauses) {
      const matched = completions.some((comp) =>
        completionAcceptedByClause(comp, c.conditions),
      );
      expect(matched).toBe(true);
    }

    // Soundness: every completion accepted by any clause for pos produces pos.
    for (const comp of completions) {
      const accepted = posClauses.some((c) =>
        completionAcceptedByClause(comp, c.conditions),
      );
      if (!accepted) continue;
      const result = positionsForCompletion(
        comp,
        remaining,
        standings,
        seasonTeams,
      );
      expect(result.get(teamId)).toBe(pos);
    }

    // Completeness: every completion producing pos is accepted by some clause.
    for (const comp of completions) {
      const result = positionsForCompletion(
        comp,
        remaining,
        standings,
        seasonTeams,
      );
      if (result.get(teamId) !== pos) continue;
      const accepted = posClauses.some((c) =>
        completionAcceptedByClause(comp, c.conditions),
      );
      expect(accepted).toBe(true);
    }

    // Irrelevant-match safety: for each match omitted from ALL clauses for pos,
    // verify that fixing the kept matches and varying the omitted match still
    // produces pos. (A match omitted from a clause is safe only if, given the
    // clause's kept conditions, every outcome of the omitted match yields pos.)
    for (const c of posClauses) {
      const omitted = remaining.filter((m) => !c.conditions.has(m.matchId));
      if (omitted.length === 0) continue;
      // Find completions consistent with the kept conditions, then vary the
      // omitted matches across all their outcomes and check pos holds.
      const keptMatchIds = [...c.conditions.keys()];
      for (const comp of completions) {
        if (!completionAcceptedByClause(comp, c.conditions)) continue;
        for (const om of omitted) {
          for (const [winnerGames, loserGames] of legalScorelines(om.bestOf)) {
            for (const homeWins of [true, false]) {
              const varied = new Map(comp);
              const wgId = homeWins ? om.homeId : om.awayId;
              const lgId = homeWins ? om.awayId : om.homeId;
              varied.set(om.matchId, {
                matchId: om.matchId,
                teamId: wgId,
                opponentId: lgId,
                won: true,
                teamGames: winnerGames,
                opponentGames: loserGames,
              });
              const result = positionsForCompletion(
                varied,
                remaining,
                standings,
                seasonTeams,
              );
              expect(result.get(teamId)).toBe(pos);
            }
          }
        }
      }
    }
  }
}
