import type {
  PubStat,
  PublicSnapshot,
  SnapshotIndexes,
} from "../supabase/publicSnapshotTypes";
import {
  computeHybridNormalization,
  type HybridMemberResult,
} from "./hybridNormalization";
import { DEMOLITION_PRIOR, verifiedDemo } from "./adjustedDemolitions";
import { SHOOTING_PRIOR } from "./adjustedShooting";
import {
  computeTeamRatings as legacyRatings,
  type TeamRatingKindResult as LegacyResult,
} from "./teamRatingLegacy";
import {
  WEIGHTS_BY_KIND,
  TEAM_RATING_MIN_SERIES,
  TEAM_RATING_MIN_GAMES,
  TEAM_RATING_MIN_COVERAGE_PCT,
  type TeamRatingMetric,
  type TeamRatingKind,
  type TeamRatingWeight,
} from "./teamRatingConfig";
export * from "./teamRatingConfig";
export type TeamRatingStatus = "rated" | "developing";
export type MetricLine = HybridMemberResult &
  TeamRatingWeight & { points: number };
export interface TeamRatingKindResult
  extends Omit<
    LegacyResult,
    "weights" | "values" | "coveragePct" | "measuredGames"
  > {
  weights: readonly TeamRatingWeight[];
  values: Record<string, number | null>;
  coveragePct: Record<string, number>;
  measuredGames: Record<string, number>;
  expectedGames?: number;
  demolition?: {
    total: number | null;
    games: number;
    raw: number | null;
    baseline: number | null;
  };
  lines?: MetricLine[];
  issues?: string[];
}
export interface TeamRatingOutput {
  seasonTeamId: string;
  offensive: TeamRatingKindResult;
  defensive: TeamRatingKindResult;
}
const ratio = (n: number, d: number) => (d > 0 ? n / d : null);
const valid = (x: unknown): x is number =>
  typeof x === "number" && Number.isInteger(x) && x >= 0;
function newSample() {
  return {
    games: 0,
    series: new Set<string>(),
    goals: 0,
    shots: 0,
    support: 0,
  };
}
function newTeam() {
  return {
    expected: 0,
    unknownCount: false,
    demoGames: 0,
    demos: 0,
    issues: new Set<string>(),
    offensive: newSample(),
    defensive: newSample(),
  };
}
type Team = ReturnType<typeof newTeam>;
type Counts = "assists" | "saves" | "shots";
function completeSide(rows: PubStat[], team: string) {
  const side = rows.filter((r) => r.season_team_id === team);
  const byId = new Map<string, PubStat>();
  for (const r of side) {
    const previous = byId.get(r.player_id);
    if (
      rows.some(
        (o) => o.player_id === r.player_id && o.season_team_id !== team,
      ) ||
      (previous &&
        (
          [
            "assists",
            "saves",
            "shots",
            "demolitions_inflicted",
            "demolitions_inflicted_source",
          ] as const
        ).some((k) => r[k] !== previous[k]))
    )
      return [];
    byId.set(r.player_id, r);
  }
  return byId.size === 3 ? [...byId.values()] : [];
}
function sum(rows: PubStat[], key: Counts) {
  return rows.length === 3 && rows.every((r) => valid(r[key]))
    ? rows.reduce((a, r) => a + r[key], 0)
    : null;
}
function accumulate(s: PublicSnapshot, ix: SnapshotIndexes) {
  const teams = new Map(
    s.seasonTeams
      .filter((t) => t.season_id === s.selectedSeasonId)
      .map((t) => [t.id, newTeam()]),
  );
  for (const m of s.matches) {
    if (
      m.season_id !== s.selectedSeasonId ||
      m.publication_state !== "published" ||
      m.status !== "completed" ||
      !["regular", "group", "regular_season", "regular-season"].includes(
        m.phase.toLowerCase(),
      )
    )
      continue;
    const sides = [m.home_season_team_id, m.away_season_team_id];
    const games = [
      ...new Map(
        (ix.gamesByMatchId.get(m.id) ?? [])
          .filter(
            (g) =>
              g.status === "completed" && g.publication_state === "published",
          )
          .map((g) => [g.id, g]),
      ).values(),
    ];
    const expected =
      valid(m.home_series_wins) && valid(m.away_series_wins)
        ? m.home_series_wins + m.away_series_wins
        : null;
    for (const id of sides) {
      const team = id && teams.get(id);
      if (!team) continue;
      team.expected += Math.max(expected ?? 0, games.length);
      if (expected === null) team.unknownCount = true;
      if (expected !== games.length)
        team.issues.add(
          m.match_code + " · series total and recorded games require review",
        );
    }
    const slots = new Map<number, number>();
    for (const g of games)
      slots.set(g.game_number, (slots.get(g.game_number) ?? 0) + 1);
    for (const g of games) {
      const ids = [g.blue_season_team_id, g.orange_season_team_id];
      if (
        ids[0] === ids[1] ||
        ids.some((id) => !id || !sides.includes(id)) ||
        slots.get(g.game_number) !== 1
      ) {
        for (const id of sides)
          if (id)
            teams
              .get(id)
              ?.issues.add(m.match_code + " · conflicting game identity");
        continue;
      }
      const scores = [g.blue_score, g.orange_score];
      const stats = ix.statisticsByGameId.get(g.id) ?? [];
      const lineups = ids.map((id) => completeSide(stats, id!));
      ids.forEach((id, i) => {
        const team = teams.get(id!);
        if (!team) return;
        const side = lineups[i],
          shots = sum(side, "shots"),
          assists = sum(side, "assists"),
          saves = sum(side, "saves");
        const oppShots = sum(lineups[1 - i], "shots"),
          goals = scores[i],
          conceded = scores[1 - i];
        if (valid(goals) && shots !== null && assists !== null) {
          const o = team.offensive;
          o.games++;
          o.series.add(m.id);
          o.goals += goals;
          o.shots += shots;
          o.support += assists;
          if (goals > shots)
            team.issues.add(
              m.match_code + " · official goals exceed recorded shots",
            );
        } else
          team.issues.add(m.match_code + " · incomplete offensive statistics");
        if (valid(conceded) && oppShots !== null && saves !== null) {
          const d = team.defensive;
          d.games++;
          d.series.add(m.id);
          d.goals += conceded;
          d.shots += oppShots;
          d.support += saves;
        } else
          team.issues.add(m.match_code + " · incomplete defensive statistics");
        const demos = side.map((r) =>
          verifiedDemo(
            r.demolitions_inflicted,
            r.demolitions_inflicted_source === "administrator_entered"
              ? "manual"
              : r.demolitions_inflicted_source,
          ),
        );
        if (demos.length === 3 && demos.every((v): v is number => v !== null)) {
          team.demoGames++;
          team.demos += demos.reduce((a, b) => a + b, 0);
        }
      });
    }
  }
  return teams;
}
function derived(
  t: Team,
  kind: TeamRatingKind,
  shooting: number | null,
  demos: number | null,
): TeamRatingKindResult {
  const a = t[kind],
    weights = WEIGHTS_BY_KIND[kind];
  const values: Record<string, number | null> = {
    goalsScoredPerGame: ratio(t.offensive.goals, t.offensive.games),
    assistsPerGame: ratio(t.offensive.support, t.offensive.games),
    shotsPerGame: ratio(t.offensive.shots, t.offensive.games),
    shootingPct:
      shooting === null || !t.offensive.games
        ? null
        : (100 * (t.offensive.goals + SHOOTING_PRIOR * shooting)) /
          (t.offensive.shots + SHOOTING_PRIOR),
    goalsConcededPerGame: ratio(t.defensive.goals, t.defensive.games),
    opponentShotsPerGame: ratio(t.defensive.shots, t.defensive.games),
    savesPer100: ratio(100 * t.defensive.support, t.defensive.shots),
    opponentShootingPct: ratio(100 * t.defensive.goals, t.defensive.shots),
    adjustedDemos:
      demos === null
        ? null
        : (t.demos + DEMOLITION_PRIOR * demos) /
          (t.demoGames + DEMOLITION_PRIOR),
  };
  const measuredGames = Object.fromEntries(
    weights.map((w) => [
      w.metric,
      w.metric === "adjustedDemos" ? t.demoGames : a.games,
    ]),
  );
  const coveragePct = Object.fromEntries(
    weights.map((w) => [
      w.metric,
      t.expected ? (100 * measuredGames[w.metric]) / t.expected : 0,
    ]),
  );
  const unavailable = weights.find((w) => values[w.metric] === null);
  const reason =
    a.games < TEAM_RATING_MIN_GAMES
      ? "Fewer than 12 recorded games"
      : a.series.size < TEAM_RATING_MIN_SERIES
        ? "Fewer than 4 distinct recorded series"
        : t.unknownCount
          ? "Official series game count unavailable"
          : a.games * 100 < t.expected * TEAM_RATING_MIN_COVERAGE_PCT
            ? "Core statistical coverage below 80%"
            : demos === null
              ? "No verified league demolition baseline"
              : unavailable
                ? "Missing statistical input: " + unavailable.metric
                : null;
  return {
    kind,
    status: "developing",
    rank: null,
    rating: null,
    qualifiedPopulation: 0,
    gamesPlayed: a.games,
    seriesPlayed: a.series.size,
    expectedGames: t.expected,
    values,
    measuredGames,
    coveragePct,
    weights,
    reason,
    lines: [],
    issues: [...t.issues],
    demolition: {
      games: t.demoGames,
      total: t.demoGames ? t.demos : null,
      raw: ratio(t.demos, t.demoGames),
      baseline: demos,
    },
  };
}
export function computeTeamRatings(
  s: PublicSnapshot,
  ix: SnapshotIndexes,
): Map<string, TeamRatingOutput> {
  const season = s.seasons.find((x) => x.id === s.selectedSeasonId);
  if (season?.season_number != null && season.season_number < 8)
    return legacyRatings(s, ix);
  const teams = accumulate(s, ix);
  let goals = 0,
    shots = 0,
    demos = 0,
    demoGames = 0;
  for (const t of teams.values()) {
    goals += t.offensive.goals;
    shots += t.offensive.shots;
    demos += t.demos;
    demoGames += t.demoGames;
  }
  const out = new Map<string, TeamRatingOutput>();
  for (const [id, t] of teams) {
    const make = (k: TeamRatingKind) =>
      derived(t, k, ratio(goals, shots), ratio(demos, demoGames));
    out.set(id, {
      seasonTeamId: id,
      offensive: make("offensive"),
      defensive: make("defensive"),
    });
  }
  for (const kind of ["offensive", "defensive"] as const) {
    const all = [...out.values()].map((r) => r[kind]);
    const pool = all.filter((r) => !r.reason);
    all.forEach((r) => (r.qualifiedPopulation = pool.length));
    if (pool.length < 3) {
      pool.forEach(
        (r) => (r.reason = "At least three qualified teams required"),
      );
      continue;
    }
    for (const w of WEIGHTS_BY_KIND[kind]) {
      const normalized = computeHybridNormalization(
        pool.map((r) => r.values[w.metric]),
        w.direction === "high" ? "higher" : "lower",
      );
      if (normalized.kind !== "ok")
        throw Error("Invalid qualified metric: " + w.metric);
      pool.forEach((r, i) => {
        const member = normalized.members[i];
        r.lines!.push({
          ...w,
          ...member,
          points: (member.hybridScore * w.weight) / 100,
        });
      });
    }
    for (const r of pool) {
      r.status = "rated";
      r.rating = r.lines!.reduce((total, l) => total + l.points, 0);
    }
    pool.sort((a, b) => b.rating! - a.rating!);
    pool.forEach(
      (r, i) =>
        (r.rank =
          i && r.rating === pool[i - 1].rating ? pool[i - 1].rank : i + 1),
    );
  }
  return out;
}
