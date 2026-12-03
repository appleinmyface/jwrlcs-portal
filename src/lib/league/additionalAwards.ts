import { readPublishedHonors } from "./publishedHonors";
import { activeGroupMatch } from "./seasonReadiness";
import { regularAwardsFinal } from "./seasonHonors";
import { buildIndexes } from "../supabase/publicSnapshotTypes";
import { percentileQ25 } from "./seriesConsistency";
import type {
  PublicSnapshot,
  SnapshotIndexes,
} from "../supabase/publicSnapshotTypes";
import type {
  GroupStandingsResponse,
  ResolvedBracket,
} from "../supabase/playoffTypes";
import type { PowerRankingEditionWithEntries } from "../supabase/powerRankingTypes";
import type { SeasonAwards } from "./seasonAwards";
import {
  appearances,
  rates,
  rankAward,
  expectedAtRating,
  improvementWeights,
  clutchWeights,
  type Candidate,
  type Metric,
  type Ranked,
} from "./additionalScoring";

export interface AwardInputs {
  ratings: { player_id: string; mmr: number | null; drafted: boolean }[];
  leadership: { player_id: string; points: number; evaluations: number }[];
}
export const emptyInputs: AwardInputs = { ratings: [], leadership: [] };
export const awardNames = {
  mostImproved: "Most Improved Player",
  clutchPlayer: "Clutch Player of the Season",
  underdogTeam: "Underdog Team",
  bestTeamCaptain: "Best Team Captain",
  draftSteal: "Draft Steal of the Season",
  finalsMvp: "Finals MVP",
};
export type AdditionalKey = keyof typeof awardNames;
export const additionalKeys = Object.keys(awardNames) as AdditionalKey[];
export const additionalVersion = "additional-v1";
export interface Race {
  rows: Ranked[];
  pending: string | null;
  methodology: string;
}
export function preseasonEdition(
  editions: PowerRankingEditionWithEntries[],
  number: number | null,
) {
  return editions
    .filter(
      (e) =>
        e.status === "published" &&
        (e.ranking_type === "preseason" ||
          /preseason|pre-season/i.test(e.title ?? "")) &&
        (number !== 8 || e.ranking_date === "2026-09-15"),
    )
    .sort((a, b) =>
      (b.ranking_date ?? "").localeCompare(a.ranking_date ?? ""),
    )[0];
}
export function evaluateAdditional(
  s: PublicSnapshot,
  ix: SnapshotIndexes,
  a: SeasonAwards,
  standings: GroupStandingsResponse | null,
  bracket: ResolvedBracket | null,
  editions: PowerRankingEditionWithEntries[],
  inputs: AwardInputs = emptyInputs,
  prior?: PublicSnapshot | null,
) {
  const season = s.seasons.find((x) => x.id === s.selectedSeasonId)!;
  const edition = preseasonEdition(
    editions.filter((e) => e.season_id === season.id),
    season.season_number,
  );
  const standingsRows =
    standings?.season_id === season.id
      ? [...standings.group_a, ...standings.group_b]
      : [];
  const regular = appearances(a.readiness.completed, ix);
  const historical =
    (season.season_number ?? 0) > 8 &&
    season.award_settings?.improvement_period === "previous_season";
  let baseline: typeof regular | undefined;
  if (
    historical &&
    prior &&
    prior.seasons.find((x) => x.id === prior.selectedSeasonId)
      ?.season_number ===
      season.season_number! - 1 &&
    regularAwardsFinal(prior)
  ) {
    baseline = appearances(
      prior.matches.filter(
        (m) => m.season_id === prior.selectedSeasonId && activeGroupMatch(m),
      ),
      buildIndexes(prior),
    );
  }
  const comparable =
    !historical ||
    (baseline &&
      !baseline.missing.length &&
      !regular.missing.length &&
      a.final);
  const mvpRecord = readPublishedHonors(season.id)?.awards.find((r) =>
    /^(regular[- ]season mvp|mvp|most valuable player)$/i.test(r.name),
  );
  const mvpIds = mvpRecord
    ? mvpRecord.recipients.map((r) => r.id)
    : [a.projection.excludedPlayerId];
  const standard = a.mvp.ranking;
  const base = (id: string, exclusive = false): Candidate => {
    const m = standard.find((c) => c.playerId === id)!;
    const team = a.evidence.teamIds.get(id) ?? "";
    const outlook = a.readiness.outlook.get(team);
    let restriction =
      outlook === "clinched" || (!a.final && outlook === "contention")
        ? null
        : outlook === "eliminated" ? "Team eliminated from playoffs" : "Playoff qualification unverified";
    if (exclusive && !mvpRecord && a.projection.mvp.kind !== "selected")
      restriction = "MVP selection unresolved";
    else if (exclusive && mvpIds.includes(id)) restriction = "MVP exclusivity";
    return {
      id,
      team,
      games: m.raw.appearances,
      series: m.raw.seriesCount,
      restriction,
      values: {},
    };
  };
  const periods: Candidate[] = [],
    clutch: Candidate[] = [],
    captains: Candidate[] = [],
    draft: Candidate[] = [];
  const missingRatings: string[] = [];
  const directKeys = [
    "goalsPerGame",
    "assistsPerGame",
    "savesPerGame",
    "scorePerGame",
    "shotsPerGame",
    "adjustedShooting",
  ] as const;
  const directWeights = [20, 15, 15, 15, 7.5, 5];
  const gameWins = (id: string) =>
    standingsRows.find((r) => r.season_team_id === a.evidence.teamIds.get(id))
      ?.game_win_percentage ?? NaN;
  const winScores = rankAward(
    standard.map((m) => ({
      ...base(m.playerId),
      values: { wins: gameWins(m.playerId) },
    })),
    [["wins", 100]],
  );
  const training: { id: string; rating: number; performance: number }[] = [];
  const leadership = new Map(
    inputs.leadership.map((x) => [x.player_id, x.points]),
  );
  for (const m of standard) {
    const c = base(m.playerId),
      rows = regular.samples.filter((r) => r.player === c.id);
    const early = historical
        ? (baseline?.samples.filter((r) => r.player === c.id) ?? [])
        : rows.filter((r) => r.round === 1 || r.round === 2),
      late = historical
        ? rows
        : rows.filter((r) => r.round === 4 || r.round === 5);
    if (comparable && early.length >= 5 && late.length >= 5) {
      const pair = [rates(early), rates(late)];
      if (
        pair.every((v) =>
          improvementWeights.slice(0, 5).every(([k]) => Number.isFinite(v[k])),
        )
      ) {
        periods.push({ ...c, values: pair[0] }, { ...c, values: pair[1] });
      }
    }
    const high = rows.filter((r) => r.pressure != null && r.pressure > 0);
    if (high.length >= 4 && new Set(high.map((r) => r.match)).size >= 3)
      clutch.push({ ...base(c.id, true), values: rates(high, true) });
    const perf =
      directKeys.reduce(
        (sum, k, i) => sum + directWeights[i] * m.metrics[k]!.hybridScore,
        0,
      ) / 77.5;
    const st = standingsRows.find((r) => r.season_team_id === c.team),
      rank = edition?.entries.find((e) => e.season_team_id === c.team)?.rank;
    if (
      st &&
      rank &&
      s.memberships.some(
        (r) =>
          r.season_id === season.id &&
          r.player_id === c.id &&
          r.season_team_id === c.team &&
          r.is_captain &&
          !r.ended_at,
      )
    ) {
      const group = standingsRows.filter((r) => r.group_code === st.group_code);
      const ranks = group.map(
        (r) =>
          edition?.entries.find((e) => e.season_team_id === r.season_team_id)
            ?.rank,
      );
      if (ranks.every((x) => x != null) && new Set(ranks).size === group.length)
        captains.push({
          ...c,
          values: {
            "series wins": st.series_win_percentage,
            "game wins": st.game_win_percentage,
            "goal differential/game": st.goal_differential / st.games_played,
            "above preseason finish":
              1 + ranks.filter((x) => x! < rank).length - st.group_rank,
            "individual performance":
              perf * 0.775 +
              m.metrics.teamImpactShare!.hybridScore * 0.125 +
              (winScores.find((r) => r.id === c.id)?.score ?? NaN) * 0.1,
          },
        });
    }
    const rating = inputs.ratings.find((r) => r.player_id === c.id);
    if (!rating) {
      missingRatings.push(c.id);
      continue;
    }
    if (!rating.drafted || rating.mmr == null) continue;
    training.push({ id: c.id, rating: rating.mmr, performance: perf });
    const history = a.allStar.ranking.find(
      (r) => r.playerId === c.id,
    )?.consistency;
    const seriesScores =
      history?.kind === "ok"
        ? history.series.map((one) =>
            directKeys.reduce((sum, k, i) => {
              const normalized = one.breakdown.find(
                (line) => line.key === k,
              )?.normalization;
              return (
                sum +
                (directWeights[i] *
                  (normalized?.kind === "ok"
                    ? normalized.result.hybridScore
                    : NaN)) /
                  77.5
              );
            }, 0),
          )
        : [];
    const consistent = seriesScores.length
      ? percentileQ25(seriesScores.sort((x, y) => x - y))
      : null;
    if (consistent != null)
      draft.push({
        ...base(c.id, true),
        values: {
          "individual performance": perf,
          impact: m.raw.teamImpactShare!,
          consistency: consistent,
          "game wins": gameWins(c.id),
        },
      });
  }
  const periodMetrics = improvementWeights
    .slice(0, 5)
    .map(([k, w]) => [k, (w / 80) * 100] as Metric);
  const common = rankAward(
    periods.map((c, i) => ({ ...c, id: String(i) })),
    periodMetrics,
  );
  const improvement: Candidate[] = [];
  for (let i = 0; i < periods.length; i += 2) {
    const early = periods[i],
      late = periods[i + 1];
    const values = Object.fromEntries(
      periodMetrics.map(([k]) => [k, late.values[k] - early.values[k]]),
    );
    improvement.push({
      ...early,
      values: {
        ...values,
        "late performance":
          common.find((c) => c.id === String(i + 1))?.score ?? NaN,
      },
    });
  }
  const captainWeights: Metric[] = [
    ["above preseason finish", 20, "signed"],
    ["series wins", 20],
    ["game wins", 15],
    ["goal differential/game", 10, "signed"],
    ["individual performance", 10, "direct"],
  ];
  const objective = rankAward(captains, captainWeights);
  const eligibleCaptains = objective.filter((r) => !r.restriction);
  const evaluationsComplete =
    eligibleCaptains.length > 0 &&
    eligibleCaptains.every((r) => leadership.has(r.id));
  const captainRows = objective
    .map((r) => {
      const points = leadership.get(r.id);
      if (points == null || !evaluationsComplete) return r;
      return {
        ...r,
        score: r.score + points,
        lines: [
          ...r.lines,
          {
            metric: "leadership",
            weight: 25,
            value: points,
            populationMean: null,
            percentile: null,
            magnitude: null,
            points,
          },
        ],
      };
    })
    .sort(
      (x, y) =>
        y.score - x.score ||
        y.lines[0].points - x.lines[0].points ||
        y.lines[1].points - x.lines[1].points ||
        y.games - x.games ||
        y.series - x.series,
    );
  captainRows.forEach(
    (r, i) =>
      (r.rank =
        i && r.score === captainRows[i - 1].score
          ? captainRows[i - 1].rank
          : i + 1),
  );
  let error = 0,
    baselineError = 0,
    modeled = 0;
  for (const player of training) {
    const fit = expectedAtRating(
      training.filter((x) => x.id !== player.id),
      player.rating,
    );
    if (!fit) continue;
    modeled++;
    error += Math.abs(player.performance - fit.prediction);
    baselineError += Math.abs(player.performance - fit.baseline);
    const r = draft.find((c) => c.id === player.id);
    if (r) r.values["above expectation"] = player.performance - fit.prediction;
  }
  const draftRows = rankAward(draft, [
    ["above expectation", 45, "signed"],
    ["individual performance", 25, "direct"],
    ["impact", 15],
    ["consistency", 10, "direct"],
    ["game wins", 5],
  ]);
  const draftReady =
    modeled >= 3 &&
    modeled === training.length &&
    error < baselineError &&
    !missingRatings.length;
  const finalsIds = new Set([
    bracket?.grandFinal.gf1.match?.id,
    bracket?.grandFinal.gf2.match?.id,
  ]);
  const finalsMatches = s.matches.filter(
    (m) =>
      finalsIds.has(m.id) &&
      m.status === "completed" &&
      m.publication_state === "published",
  );
  const finals = appearances(finalsMatches, ix);
  const finalsIncomplete =
    finals.missing.length > 0 ||
    !bracket?.grandFinal.gf1.match ||
    finalsMatches.length !==
      (bracket?.grandFinal.gf2.match?.status === "completed" ? 2 : 1);
  const finalsGames = new Set(finals.samples.map((r) => r.game)).size;
  const allGoals = finals.samples.reduce((sum, r) => sum + r.stats.goals, 0),
    allShots = finals.samples.reduce((sum, r) => sum + r.stats.shots, 0);
  const championship: Candidate[] = [],
    pressurePool: Candidate[] = [];
  for (const id of new Set(finals.samples.map((r) => r.player))) {
    const rows = finals.samples.filter((r) => r.player === id),
      high = rows.filter((r) => (r.pressure ?? 0) > 0);
    if (
      !high.length ||
      rows.length < Math.ceil(finalsGames / 2) ||
      new Set(rows.map((r) => r.team)).size !== 1
    )
      continue;
    const values = rates(rows),
      team = rows[0].team;
    const c = {
      id,
      team,
      games: rows.length,
      series: new Set(rows.map((r) => r.match)).size,
      restriction:
        team === bracket?.championSeasonTeamId
          ? null
          : "Finalist did not win championship",
    };
    championship.push({
      ...c,
      values: {
        ...values,
        shooting:
          (values.goals * rows.length + (20 * allGoals) / allShots) /
          (values.shots * rows.length + 20),
      },
    });
    pressurePool.push({ ...c, values: rates(high, true) });
  }
  const pressureRanks = rankAward(pressurePool, clutchWeights, 1);
  for (const c of championship)
    c.values.clutch = pressureRanks.find((r) => r.id === c.id)?.score ?? NaN;
  const finalRows = rankAward(
    championship,
    [
      ["goals", 20],
      ["assists", 15],
      ["saves", 15],
      ["impact", 20],
      ["score", 10],
      ["shots", 5],
      ["shooting", 5],
      ["clutch", 10, "direct"],
    ],
    1,
  );
  const races: Record<Exclude<AdditionalKey, "underdogTeam">, Race> = {
    mostImproved: {
      rows: rankAward(improvement, improvementWeights),
      pending: comparable
        ? null
        : "Complete current and previous season statistics required.",
      methodology: historical
        ? "Previous full regular season versus current full regular season. Five games in each period and complete official records required."
        : "Rounds 1–2 versus 4–5. Five games in each period. Signed improvement plus late performance against the combined period baseline.",
    },
    clutchPlayer: {
      rows: rankAward(clutch, clutchWeights),
      pending: null,
      methodology:
        "Four pressure games across three series. Match-point games count 1×, 2× or 3× according to the score before kickoff.",
    },
    bestTeamCaptain: {
      rows: captainRows,
      pending: evaluationsComplete
        ? null
        : "Objective scores out of 75. Leadership evaluations pending.",
      methodology:
        "Preseason finish and team results plus MVP performance. Five documented leadership ratings contribute up to 25 points.",
    },
    draftSteal: {
      rows: draftRows,
      pending: draftReady
        ? null
        : "Draft evidence or Season 8 model validation pending.",
      methodology:
        "Leave-one-out median-slope regression predicts performance from verified preseason MMR. The draft model must improve on a median-only baseline.",
    },
    finalsMvp: {
      rows: bracket?.championSeasonTeamId && !finalsIncomplete ? finalRows : [],
      pending: !bracket?.championSeasonTeamId
        ? "Pending championship result"
        : finalsIncomplete
          ? "Incomplete Finals records"
          : null,
      methodology:
        "Both Grand Finals series count. At least half of Finals games and one pressure appearance. The champion supplies the recipient.",
    },
  };
  return {
    races,
    edition,
    standingsRows,
    missing: regular.missing,
    missingRatings,
    model: {
      modeled,
      mae: modeled ? error / modeled : null,
      baselineMAE: modeled ? baselineError / modeled : null,
    },
    final: a.final,
    mvpFinal: !!mvpRecord,
  };
}
