/**
 * Season 8 automatic group-schedule generator — core types and algorithm.
 *
 * Confirmed format: 12 teams, two groups of six, single round-robin within
 * each group, no cross-group regular-season matches, best-of-seven, five
 * rounds, five matches per team, 15 matches per group, 30 matches total.
 *
 * Deterministic circle-method round-robin (no randomness). Teams are sorted
 * by stable `season_team.id` before generating so the same setup always
 * produces the same schedule.
 */
import type { SeasonTeamOption } from "./schedule";

export type MatchStatus = "new" | "exists" | "conflict";

/** A single generated match (not yet saved). */
export interface GeneratedMatch {
  season_id: string;
  match_code: string;
  phase: "group";
  group_code: string;
  round_number: number;
  round_name: string;
  home_season_team_id: string;
  away_season_team_id: string;
  best_of: number;
  scheduled_at: null;
  completed_at: null;
  status: "scheduled";
  home_series_wins: 0;
  away_series_wins: 0;
  winner_season_team_id: null;
  notes: null;
  publication_state: "draft";
  published_at: null;
}

export interface GeneratedMatchWithStatus extends GeneratedMatch {
  /** Classification against existing matches: new / exists / conflict. */
  genStatus: MatchStatus;
  homeTeamName: string;
  awayTeamName: string;
}

export interface GroupTeam {
  seasonTeamId: string;
  teamId: string;
  teamName: string;
  groupCode: string;
}

export interface GroupSummary {
  code: string;
  count: number;
}

export interface ScheduleValidationResult {
  valid: boolean;
  groups: GroupSummary[];
  teams: number;
  rounds: number;
  matchesPerGroup: number;
  totalMatches: number;
  matchesPerTeam: number;
  missingGroupTeams: string[];
  problems: string[];
}

export interface GenerationPreview {
  validation: ScheduleValidationResult;
  matches: GeneratedMatchWithStatus[];
  newCount: number;
  existsCount: number;
  conflictCount: number;
  alreadyComplete: boolean;
  error: string | null;
}

export const ROUNDS = 5;
export const BEST_OF = 7;

/** Normalize a group code to uppercase. */
function normalizeGroup(code: string): string {
  return code.trim().toUpperCase();
}

/**
 * Group season-team assignments by group code and validate the Season 8
 * structure: exactly 12 assignments, two nonempty groups, six teams each.
 */
export function validateSeason8Groups(
  seasonTeams: SeasonTeamOption[],
): ScheduleValidationResult {
  const problems: string[] = [];
  const missingGroupTeams: string[] = [];
  const groupMap = new Map<string, GroupTeam[]>();

  for (const st of seasonTeams) {
    const name = st.team?.name ?? st.team?.abbreviation ?? st.team_id;
    if (!st.group_code || !st.group_code.trim()) {
      missingGroupTeams.push(name);
      continue;
    }
    const code = normalizeGroup(st.group_code);
    if (!groupMap.has(code)) groupMap.set(code, []);
    groupMap.get(code)!.push({
      seasonTeamId: st.id,
      teamId: st.team_id,
      teamName: name,
      groupCode: code,
    });
  }

  const groups: GroupSummary[] = [...groupMap.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([code, teams]) => ({ code, count: teams.length }));

  const teams = seasonTeams.length;

  if (teams !== 12)
    problems.push(`Expected 12 season-team assignments, found ${teams}.`);
  if (groups.length !== 2)
    problems.push(
      `Expected exactly 2 nonempty groups, found ${groups.length}.`,
    );
  for (const g of groups) {
    if (g.count !== 6)
      problems.push(
        `Group ${g.code} has ${g.count} team(s); each group must have exactly 6.`,
      );
  }
  if (missingGroupTeams.length > 0)
    problems.push(
      `${missingGroupTeams.length} team(s) missing a group assignment: ${missingGroupTeams.join(", ")}.`,
    );

  const seenTeamIds = new Set<string>();
  for (const st of seasonTeams) {
    if (seenTeamIds.has(st.team_id)) {
      problems.push("A team is assigned to the season more than once.");
      break;
    }
    seenTeamIds.add(st.team_id);
  }

  const valid =
    problems.length === 0 &&
    teams === 12 &&
    groups.length === 2 &&
    groups.every((g) => g.count === 6) &&
    missingGroupTeams.length === 0;

  return {
    valid,
    groups,
    teams,
    rounds: ROUNDS,
    matchesPerGroup: valid ? 15 : 0,
    totalMatches: valid ? 30 : 0,
    matchesPerTeam: valid ? 5 : 0,
    missingGroupTeams,
    problems,
  };
}

/**
 * Deterministic single round-robin using the circle method for one group.
 * Returns rounds; each round is an array of [home, away] pairs. Teams are
 * sorted by stable season_team.id before generating.
 *
 * Home/away is assigned greedily per match so each team's home count stays
 * within one of its away count (balance differs by no more than one).
 */
export function roundRobin(
  teams: GroupTeam[],
): Array<Array<[GroupTeam, GroupTeam]>> {
  const sorted = [...teams].sort((a, b) =>
    a.seasonTeamId.localeCompare(b.seasonTeamId),
  );
  const n = sorted.length;
  if (n < 2) return [];

  const rotation = [...sorted];
  const rounds: Array<Array<[GroupTeam, GroupTeam]>> = [];
  const homeCount = new Map<string, number>();
  const awayCount = new Map<string, number>();
  for (const t of sorted) {
    homeCount.set(t.seasonTeamId, 0);
    awayCount.set(t.seasonTeamId, 0);
  }

  for (let r = 0; r < n - 1; r++) {
    const round: Array<[GroupTeam, GroupTeam]> = [];
    for (let i = 0; i < n / 2; i++) {
      const a = rotation[i];
      const b = rotation[n - 1 - i];
      // Assign home to whichever team has fewer home games so far; on a tie
      // keep a as home for determinism.
      const ha = homeCount.get(a.seasonTeamId) ?? 0;
      const hb = homeCount.get(b.seasonTeamId) ?? 0;
      const home = ha <= hb ? a : b;
      const away = home === a ? b : a;
      homeCount.set(
        home.seasonTeamId,
        (homeCount.get(home.seasonTeamId) ?? 0) + 1,
      );
      awayCount.set(
        away.seasonTeamId,
        (awayCount.get(away.seasonTeamId) ?? 0) + 1,
      );
      round.push([home, away]);
    }
    rounds.push(round);
    rotation.splice(1, 0, rotation.pop()!);
  }

  return rounds;
}

/** Build the full set of generated matches for all groups. */
export function buildGeneratedMatches(
  seasonId: string,
  seasonTeams: SeasonTeamOption[],
): GeneratedMatchWithStatus[] {
  const validation = validateSeason8Groups(seasonTeams);
  if (!validation.valid) return [];

  const groupMap = new Map<string, GroupTeam[]>();
  for (const st of seasonTeams) {
    if (!st.group_code) continue;
    const code = normalizeGroup(st.group_code);
    if (!groupMap.has(code)) groupMap.set(code, []);
    groupMap.get(code)!.push({
      seasonTeamId: st.id,
      teamId: st.team_id,
      teamName: st.team?.name ?? st.team?.abbreviation ?? st.team_id,
      groupCode: code,
    });
  }

  const all: GeneratedMatchWithStatus[] = [];
  for (const [code, teams] of [...groupMap.entries()].sort((a, b) =>
    a[0].localeCompare(b[0]),
  )) {
    const rounds = roundRobin(teams);
    rounds.forEach((round, roundIdx) => {
      const roundNumber = roundIdx + 1;
      round.forEach((pair, matchIdx) => {
        const [home, away] = pair;
        all.push({
          season_id: seasonId,
          match_code: `S8-${code}-R${roundNumber}-M${matchIdx + 1}`,
          phase: "group",
          group_code: code,
          round_number: roundNumber,
          round_name: `Week ${roundNumber}`,
          home_season_team_id: home.seasonTeamId,
          away_season_team_id: away.seasonTeamId,
          best_of: BEST_OF,
          scheduled_at: null,
          completed_at: null,
          status: "scheduled",
          home_series_wins: 0,
          away_series_wins: 0,
          winner_season_team_id: null,
          notes: null,
          publication_state: "draft",
          published_at: null,
          genStatus: "new",
          homeTeamName: home.teamName,
          awayTeamName: away.teamName,
        } as GeneratedMatchWithStatus);
      });
    });
  }

  return all;
}

/**
 * Run a complete validation pass over a generated schedule and return any
 * structural problems. Returns [] when everything is correct.
 */
export function validateGeneratedSchedule(
  matches: GeneratedMatchWithStatus[],
): string[] {
  const problems: string[] = [];
  if (matches.length !== 30)
    problems.push(`Expected 30 matches, generated ${matches.length}.`);

  const byGroup = new Map<string, number>();
  for (const m of matches)
    byGroup.set(m.group_code, (byGroup.get(m.group_code) ?? 0) + 1);
  for (const [code, count] of byGroup) {
    if (count !== 15)
      problems.push(`Group ${code} has ${count} matches; expected 15.`);
  }

  const byRound = new Map<number, number>();
  for (const m of matches)
    byRound.set(m.round_number, (byRound.get(m.round_number) ?? 0) + 1);
  for (const [r, count] of byRound) {
    if (count !== 6)
      problems.push(`Round ${r} has ${count} matches; expected 6.`);
  }

  const appearances = new Map<string, number>();
  const homeCount = new Map<string, number>();
  const awayCount = new Map<string, number>();
  const seenPairings = new Set<string>();
  const teamGroups = new Map<string, string>();
  const roundTeams = new Map<number, Set<string>>();

  for (const m of matches) {
    teamGroups.set(m.home_season_team_id, m.group_code);
    teamGroups.set(m.away_season_team_id, m.group_code);
    if (m.home_season_team_id === m.away_season_team_id)
      problems.push(`Self-match in ${m.match_code}.`);
    appearances.set(
      m.home_season_team_id,
      (appearances.get(m.home_season_team_id) ?? 0) + 1,
    );
    appearances.set(
      m.away_season_team_id,
      (appearances.get(m.away_season_team_id) ?? 0) + 1,
    );
    homeCount.set(
      m.home_season_team_id,
      (homeCount.get(m.home_season_team_id) ?? 0) + 1,
    );
    awayCount.set(
      m.away_season_team_id,
      (awayCount.get(m.away_season_team_id) ?? 0) + 1,
    );
    const key = [m.home_season_team_id, m.away_season_team_id].sort().join("|");
    if (seenPairings.has(key))
      problems.push(`Duplicate pairing in ${m.match_code}.`);
    seenPairings.add(key);

    if (!roundTeams.has(m.round_number))
      roundTeams.set(m.round_number, new Set());
    const set = roundTeams.get(m.round_number)!;
    if (set.has(m.home_season_team_id) || set.has(m.away_season_team_id)) {
      problems.push(
        `Team appears twice in round ${m.round_number} (${m.match_code}).`,
      );
    }
    set.add(m.home_season_team_id);
    set.add(m.away_season_team_id);
  }

  for (const [id, count] of appearances) {
    if (count !== 5)
      problems.push(`Team ${id} appears ${count} times; expected 5.`);
  }
  for (const id of appearances.keys()) {
    const h = homeCount.get(id) ?? 0;
    const a = awayCount.get(id) ?? 0;
    if (Math.abs(h - a) > 1)
      problems.push(`Team ${id} home/away imbalance: ${h} home, ${a} away.`);
  }

  for (const m of matches) {
    const hg = teamGroups.get(m.home_season_team_id);
    const ag = teamGroups.get(m.away_season_team_id);
    if (hg && ag && hg !== ag)
      problems.push(`Cross-group match in ${m.match_code}.`);
  }

  return problems;
}

/** Unordered pairing key for two season-team UUIDs. */
export function pairKey(a: string, b: string): string {
  return [a, b].sort().join("|");
}
