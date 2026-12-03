import { readPublishedHonors } from "./publishedHonors";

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
export function isManualAward(award: AdditionalKey): award is "underdogTeam" | "mostImproved" {
  return award === "underdogTeam" || award === "mostImproved";
}
export function seasonCaptainIds(s: PublicSnapshot) {
  return new Set(s.memberships.filter((m) => m.season_id === s.selectedSeasonId && m.is_captain).map((m) => m.player_id));
}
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
        : outlook === "eliminated"
          ? "Team eliminated from playoffs"
          : "Playoff qualification unverified";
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
  const clutch: Candidate[] = [],
    captains: Candidate[] = [],
    draft: Candidate[] = [];
  const captainIds = seasonCaptainIds(s);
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
  const leadership = new Map(
    inputs.leadership.map((x) => [x.player_id, x.points]),
  );
  for (const m of standard) {
    const c = base(m.playerId),
      rows = regular.samples.filter((r) => r.player === c.id);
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
    if (captainIds.has(c.id)) continue;
    const rating = inputs.ratings.find((r) => r.player_id === c.id);
    const preseason =
      edition?.entries
        .flatMap((e) => e.preseasonStarters ?? [])
        .filter((p) => p.playerId === c.id) ?? [];
    const mmr = rating
      ? rating.mmr
      : preseason.length === 1
        ? preseason[0].mmr
        : null;
    if (rating?.drafted === false || (mmr != null && mmr >= 1600)) continue;
    if (!rating) missingRatings.push(c.id);
    if (mmr == null || mmr <= 0 || !Number.isFinite(mmr) || m.mvpScore == null)
      continue;
    draft.push({
      ...base(c.id, true),
      values: { "MVP score": m.mvpScore, "Preseason MMR": mmr },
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
  const draftRows = rankAward(draft, [["MVP score", 100, "direct"]]);
  const draftReady =
    draftRows.length > 0 &&
    !missingRatings.some((id) => !base(id, true).restriction);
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
  const races: Record<Exclude<AdditionalKey, "underdogTeam" | "mostImproved">, Race> = {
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
        : "Pending draft verification. Preseason starter rankings below 1600 MMR are provisional.",
      methodology:
        "Highest league-wide MVP score among officially drafted starters with verified preseason MMR below 1600. Season captains are ineligible. Playoff qualification and MVP exclusivity apply.",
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
  const qualifiers = new Set(standingsRows.filter((r) => r.qualified_for_playoffs).map((r) => r.season_team_id));
  const played = new Map<string, Set<string>>();
  for (const m of a.readiness.completed) {
    for (const g of ix.gamesByMatchId.get(m.id) ?? []) {
      if (g.status !== "completed" || g.publication_state !== "published") continue;
      for (const stat of ix.statisticsByGameId.get(g.id) ?? []) {
        if (!stat.season_team_id) continue;
        const players = played.get(stat.season_team_id) ?? new Set<string>();
        players.add(stat.player_id);
        played.set(stat.season_team_id, players);
      }
    }
  }
  const improvedPlayerIds = new Set(s.memberships.filter((m) =>
    m.season_id === season.id && m.membership_status === "active" && !m.ended_at &&
    qualifiers.has(m.season_team_id) && played.get(m.season_team_id)?.has(m.player_id)
  ).map((m) => m.player_id));
  const improvedPlayers = s.players.filter((p) => improvedPlayerIds.has(p.id))
    .sort((a, b) => a.display_name.localeCompare(b.display_name) || a.id.localeCompare(b.id));
  return {
    improvedPlayers,
    races,
    edition,
    standingsRows,
    missing: regular.missing,
    missingRatings,
    final: a.final,
    mvpFinal: !!mvpRecord,
  };
}
