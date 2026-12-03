import { computeHybridNormalization } from "./hybridNormalization";
import type {
  PubMatch,
  SnapshotIndexes,
  PubStat,
} from "../supabase/publicSnapshotTypes";

export type Numbers = Record<string, number>;
export interface Candidate {
  id: string;
  team: string;
  games: number;
  series: number;
  values: Numbers;
  restriction: string | null;
}
export type Metric = readonly [
  name: string,
  weight: number,
  mode?: "signed" | "direct",
];
export type Line = {
  metric: string;
  weight: number;
  value: number;
  populationMean: number | null;
  percentile: number | null;
  magnitude: number | null;
  points: number;
};
export interface Ranked extends Candidate {
  score: number;
  rank: number;
  lines: Line[];
}

export function rankAward(
  rows: Candidate[],
  metrics: readonly Metric[],
  minimum = 3,
): Ranked[] {
  const qualified = rows.filter((r) =>
    metrics.every(([key]) => Number.isFinite(r.values[key])),
  );
  if (qualified.length < minimum) return [];
  const ranked = qualified.map((r) => ({
    ...r,
    score: 0,
    rank: 0,
    lines: [] as Line[],
  }));
  for (const [metric, weight, mode] of metrics) {
    const values = qualified.map((r) => r.values[metric]);
    const normalized = computeHybridNormalization(
      values,
      "higher",
      mode === "signed",
    );
    if (mode !== "direct" && normalized.kind !== "ok") return [];
    ranked.forEach((row, i) => {
      const m =
        mode !== "direct" && normalized.kind === "ok"
          ? normalized.members[i]
          : null;
      const points = ((m?.hybridScore ?? values[i]) * weight) / 100;
      row.score += points;
      row.lines.push({
        metric,
        weight,
        value: values[i],
        populationMean: m?.populationMean ?? null,
        percentile: m?.percentile ?? null,
        magnitude: m?.magnitude ?? null,
        points,
      });
    });
  }
  ranked.sort((a, b) => b.score - a.score || competitiveTie(a, b));
  ranked.forEach(
    (r, i) =>
      (r.rank =
        i && r.score === ranked[i - 1].score ? ranked[i - 1].rank : i + 1),
  );
  return ranked;
}
export function competitiveTie(a: Ranked, b: Ranked) {
  return (
    b.lines[0].points - a.lines[0].points ||
    (b.lines[1]?.points ?? 0) - (a.lines[1]?.points ?? 0) ||
    b.games - a.games ||
    b.series - a.series
  );
}
export function leaders(rows: Ranked[]) {
  const eligible = rows.filter((r) => !r.restriction);
  return eligible.filter(
    (r) =>
      r.score === eligible[0].score && competitiveTie(r, eligible[0]) === 0,
  );
}

export function pressure(bestOf: number, home: number, away: number) {
  const target = Math.floor(bestOf / 2) + 1;
  if (bestOf < 1 || bestOf % 2 !== 1 || Math.max(home, away) !== target - 1)
    return 0;
  return Math.max(1, 3 - (target - 1 - Math.min(home, away)));
}

const statKeys = ["goals", "assists", "saves", "score", "shots"] as const;
export interface Appearance {
  game: string;
  match: string;
  round: number | null;
  team: string;
  player: string;
  stats: PubStat;
  totals: Numbers;
  pressure: number | null;
  win: number | null;
}
export function appearances(matches: PubMatch[], ix: SnapshotIndexes) {
  const samples: Appearance[] = [];
  const missing: string[] = [];
  for (const m of matches) {
    const games = (ix.gamesByMatchId.get(m.id) ?? [])
      .filter(
        (g) => g.status === "completed" && g.publication_state === "published",
      )
      .sort((a, b) => a.game_number - b.game_number);
    let home = 0,
      away = 0,
      sequence = true;
    const expected =
      m.home_series_wins == null || m.away_series_wins == null
        ? null
        : m.home_series_wins + m.away_series_wins;
    if (!games.length || games.length !== expected)
      missing.push(m.match_code + " · incomplete game records");
    for (const [i, g] of games.entries()) {
      sequence &&=
        g.game_number === i + 1 && games[i + 1]?.game_number !== g.game_number;
      if (!sequence) missing.push(m.match_code + " · game sequence unverified");
      const weight = sequence ? pressure(m.best_of, home, away) : null;
      const winner = g.winner_season_team_id;
      if (winner && winner === m.home_season_team_id) home++;
      else if (winner && winner === m.away_season_team_id) away++;
      else {
        sequence = false;
        missing.push(m.match_code + " · game winner unverified");
      }
      if (
        !g.blue_season_team_id ||
        !g.orange_season_team_id ||
        g.blue_season_team_id === g.orange_season_team_id ||
        ![g.blue_season_team_id, g.orange_season_team_id].every(
          (t) => t === m.home_season_team_id || t === m.away_season_team_id,
        )
      ) {
        missing.push(m.match_code + " · game teams unverified");
        continue;
      }
      const rows = ix.statisticsByGameId.get(g.id) ?? [];
      for (const team of [g.blue_season_team_id, g.orange_season_team_id]) {
        if (!team) continue;
        const side = rows.filter((r) => r.season_team_id === team);
        const unique = [...new Map(side.map((r) => [r.player_id, r])).values()];
        if (
          unique.length !== 3 ||
          unique.some((r) =>
            statKeys.some((k) => !Number.isFinite(r[k]) || r[k] < 0),
          ) ||
          side.some((r) =>
            unique.some(
              (u) =>
                u.player_id === r.player_id &&
                statKeys.some((k) => u[k] !== r[k]),
            ),
          ) ||
          unique.some((r) =>
            rows.some(
              (other) =>
                other.player_id === r.player_id &&
                other.season_team_id !== team,
            ),
          )
        ) {
          missing.push(
            m.match_code + " · game " + g.game_number + " incomplete lineup",
          );
          continue;
        }
        const totals = Object.fromEntries(
          statKeys.map((k) => [k, unique.reduce((s, r) => s + r[k], 0)]),
        );
        for (const stats of unique)
          samples.push({
            game: g.id,
            match: m.id,
            round: m.round_number,
            team,
            player: stats.player_id,
            stats,
            totals,
            pressure: weight,
            win: sequence && winner ? Number(winner === team) : null,
          });
      }
    }
    if (
      games.length &&
      (home !== m.home_series_wins || away !== m.away_series_wins)
    )
      missing.push(m.match_code + " · game winners differ from series result");
  }
  return { samples, missing: [...new Set(missing)] };
}
export function rates(rows: Appearance[], clutch = false): Numbers {
  const weight = (r: Appearance) => (clutch ? r.pressure! : 1);
  const n = rows.reduce((s, r) => s + weight(r), 0);
  const sums = (team: boolean) =>
    Object.fromEntries(
      statKeys.map((k) => [
        k,
        rows.reduce(
          (s, r) => s + weight(r) * (team ? r.totals[k] : r.stats[k]),
          0,
        ),
      ]),
    );
  const p = sums(false),
    t = sums(true);
  return {
    ...Object.fromEntries(statKeys.map((k) => [k, p[k] / n])),
    impact:
      (p.score / t.score +
        (p.goals + p.assists) / (t.goals + t.assists) +
        p.saves / t.saves +
        p.shots / t.shots) /
      4,
    win: rows.every((r) => r.win !== null)
      ? rows.reduce((s, r) => s + weight(r) * r.win!, 0) / n
      : NaN,
  };
}
export const clutchWeights: Metric[] = [
  ["goals", 25],
  ["saves", 20],
  ["impact", 20],
  ["win", 20],
  ["assists", 15],
];
export const improvementWeights: Metric[] = [
  ["goals", 15, "signed"],
  ["assists", 15, "signed"],
  ["saves", 15, "signed"],
  ["score", 15, "signed"],
  ["impact", 20, "signed"],
  ["late performance", 20, "direct"],
];

function median(sorted: number[]) {
  const i = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[i] : (sorted[i - 1] + sorted[i]) / 2;
}
const mid = (xs: number[]) => median(xs.sort((a, b) => a - b));
/** Leave-one-out Theil–Sen lines reduce sensitivity to influential draft picks. */
export function expectedAtRating(
  training: { rating: number; performance: number }[],
  rating: number,
) {
  const slopes: number[] = [];
  training.forEach((a, i) => {
    for (const b of training.slice(i + 1))
      if (a.rating !== b.rating)
        slopes.push((a.performance - b.performance) / (a.rating - b.rating));
  });
  if (!slopes.length) return null;
  const slope = mid(slopes);
  return {
    prediction:
      mid(training.map((p) => p.performance - slope * p.rating)) +
      slope * rating,
    baseline: mid(training.map((p) => p.performance)),
    slope,
  };
}
