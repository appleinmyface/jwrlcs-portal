import type { SeasonAwards } from "./seasonAwards";
import type { AwardSelectionResult } from "./awardSelection";
import type { AwardEligibility } from "./awardEligibility";
import type { ConsistencyOutput } from "./seriesConsistency";

export interface MetricLine {
  key: string;
  rawValue: number;
  weight: number;
  weightedContribution: number;
  hybridScore: number | null;
  populationMean?: number;
  percentile?: number;
  magnitude?: number;
}
export interface RaceRow {
  id: string;
  rank: number | null;
  score: number;
  metrics: MetricLine[];
  eligibility?: AwardEligibility;
  games?: number;
  series?: number;
  consistency?: ConsistencyOutput;
}
export interface RaceView {
  key: string;
  title: string;
  explanation: string;
  selection?: AwardSelectionResult;
  rows: RaceRow[];
  population: number;
  exclusions: { id: string; reason: string }[];
  notice?: string;
}

/** Public race positions use the remaining field. Staff exports keep the full statistical ranking. */
export function publicAwardLeaderboard(race: RaceView, awards: SeasonAwards) {
  const allStar = race.key === "allStar";
  const mvpExclusive = ["offensiveEngine", "ironWall", "playmaker"].includes(race.key);
  const visible = (id: string) => {
    if (allStar) return true;
    if (mvpExclusive && awards.projection.excludedPlayerId === id) return false;
    const team = awards.evidence.teamIds.get(id);
    return team === undefined || awards.readiness.outlook.get(team) !== "eliminated";
  };
  const contenders = race.rows.filter((row) => visible(row.id));
  let position = 0;
  const rows = contenders.map((row, index) => {
    if (index === 0 || row.score !== contenders[index - 1].score) position = index + 1;
    return { ...row, position: allStar ? row.rank : position };
  });
  return {
    rows,
    exclusions: race.exclusions.filter((entry) => visible(entry.id)),
    nominations: race.key === "secondMan"
      ? awards.second.nominations.filter((entry) =>
          awards.readiness.outlook.get(entry.seasonTeamId) !== "eliminated")
      : [],
  };
}

export function presentAwardRaces(a: SeasonAwards) {
  type Entry = {
    playerId: string;
    eligibility: AwardEligibility;
    finalEligibility?: { state: string; reason: string };
  };
  const outside = (entries: Entry[]) =>
    entries
      .filter((e) => (e.finalEligibility ?? e.eligibility).state !== "eligible")
      .map((e) => ({
        id: e.playerId,
        reason: (e.finalEligibility ?? e.eligibility).reason,
      }));
  const unavailable = (r: {
    inputValid: boolean;
    raceSufficient: boolean;
    qualifiedCount: number;
    ranking: unknown[];
    limitations: string[];
  }) =>
    !r.inputValid
      ? "Conflicting official records require review."
      : !r.raceSufficient
        ? `Race developing: ${r.qualifiedCount} qualified; three needed.`
        : !r.ranking.length
          ? r.limitations.join(" · ") || "Required scoring data is unavailable."
          : undefined;
  const mvpRow = (r: (typeof a.mvp.ranking)[number]): RaceRow => ({
    id: r.playerId,
    rank: r.rank,
    score: r.mvpScore!,
    eligibility: r.eligibility,
    metrics: Object.entries(r.metrics).flatMap(([key, m]) =>
      m ? [{ key, ...m, weight: 100 * m.weight }] : [],
    ),
  });
  const mvp: RaceView = {
    key: "mvp",
    title: "Regular Season MVP",
    explanation:
      "Goals 20%, assists 15%, saves 15%, score 20% and shots 7.5% (all per game), adjusted shooting 5%, and Team Impact Share 17.5%. Team wins add no points.",
    selection: a.projection.mvp,
    rows: a.mvp.ranking.map(mvpRow),
    population: a.mvp.qualifiedCount,
    exclusions: outside(a.mvp.candidates),
    notice: unavailable(a.mvp),
  };
  const lookup = (entries: Entry[]) =>
    new Map(entries.map((e) => [e.playerId, e.eligibility]));
  const specialist = <
    T extends {
      playerId: string;
      rank: number | null;
      components: MetricLine[];
      consistency?: ConsistencyOutput;
    },
  >(
    key: string,
    title: string,
    explanation: string,
    r: {
      ranking: T[];
      candidates: Entry[];
      qualifiedCount: number;
      inputValid: boolean;
      raceSufficient: boolean;
      limitations: string[];
    },
    score: (p: T) => number,
    selection?: AwardSelectionResult,
  ): RaceView => {
    const meta = lookup(r.candidates);
    return {
      key,
      title,
      explanation,
      selection,
      rows: r.ranking.map((p) => ({
        id: p.playerId,
        rank: p.rank,
        score: score(p),
        eligibility: meta.get(p.playerId),
        metrics: p.components,
        consistency: p.consistency,
      })),
      population: r.qualifiedCount,
      exclusions: outside(r.candidates),
      notice: unavailable(r),
    };
  };
  const offensive = specialist(
    "offensiveEngine",
    "Offensive Engine",
    "Goals per game 35%, share of official team goals 25%, assists per game 15%, shots per game 10%, consistency 10%, adjusted shooting 5%.",
    a.offensive,
    (p) => p.offensiveScore,
    a.projection.offensiveEngine,
  );
  const iron = specialist(
    "ironWall",
    "Iron Wall",
    "Saves per game 30%, saves per 100 opponent shots 30%, team save share 20%, consistency 10%, goals against per game 5% (lower is better), adjusted demolitions 5%.",
    a.iron,
    (p) => p.ironWallScore,
    a.projection.ironWall,
  );
  const play = specialist(
    "playmaker",
    "Playmaker",
    "Assists per game 50%, share of official team goals assisted 30%, consistency 10%, adjusted demolitions 10%.",
    {
      ...a.playmaker,
      ranking: a.playmaker.ranking.map((r) => ({
        ...r,
        components: r.components.map((c) => ({
          ...c.member,
          key: c.key,
          rawValue: c.value,
          weight: c.weight,
          hybridScore: c.hybridScore,
          weightedContribution: c.weightedContribution,
        })),
      })),
    },
    (p) => p.playmakerScore,
    a.projection.playmaker,
  );
  const allStar = specialist(
    "allStar",
    "All-Star statistical ranking",
    "Goals 20%, assists 17.5%, saves 15%, score 5% and shots 5% (per game), adjusted shooting 2.5%, team impact 15%, consistency 10%, team series wins 5% and game wins 5%. Playoff qualification and MVP exclusivity do not apply.",
    a.allStar,
    (p) => p.allStarScore,
  );
  const byId = new Map(a.mvp.ranking.map((r) => [r.playerId, r]));
  const secondRows = a.second.nominations
    .flatMap((n) =>
      n.kind === "nominated" && byId.has(n.playerId)
        ? [mvpRow(byId.get(n.playerId)!)]
        : [],
    )
    .sort((x, y) => y.score - x.score);
  const ss = a.second.selection;
  const second: RaceView = {
    key: "secondMan",
    title: "Second Man of the Season",
    explanation:
      "One nominee per team: exclude the highest-rated starter at roster lock, then compare the other two eligible starters by full-precision MVP score. Each nominee’s score breakdown includes their league MVP rank. The MVP can also win.",
    rows: secondRows,
    population: a.second.nomineeCount,
    exclusions: [],
    notice: a.evidence.rosterGaps.length
      ? "Roster or MMR evidence is incomplete for one or more teams."
      : !a.second.raceSufficient
        ? "Three resolved team nominees are required."
        : undefined,
    selection:
      ss.kind === "selected"
        ? {
            kind: "selected",
            playerId: ss.playerId,
            score: ss.mvpScore,
            rank: byId.get(ss.playerId)?.rank ?? null,
          }
        : ss.kind === "tie"
          ? {
              kind: "tie",
              score:
                secondRows.find((r) => ss.tiedPlayerIds.includes(r.id))
                  ?.score ?? 0,
              tiedPlayerIds: ss.tiedPlayerIds,
              reason: "Nominees tied for the lead.",
            }
          : {
              kind: "unavailable",
              reason:
                ss.kind === "unavailable"
                  ? ss.reason
                  : "No playoff-eligible nominee.",
            },
  };
  if (a.second.nominations.some((n) => n.kind === "unresolved"))
    second.notice =
      "A team nomination is unresolved. The league projection is pending.";
  const sub = a.sub;
  const diag = new Map(
    sub.kind !== "unavailable"
      ? sub.diagnostics.map((d) => [d.playerId, d])
      : [],
  );
  const substitute: RaceView = {
    key: "substitute",
    title: "Sub of the Season",
    explanation:
      "At least two verified substitute games and two qualified substitutes. Score: 65% adjusted performance, 25% total production and 10% sample confidence. Starter appearances are excluded. The MVP can also win.",
    rows:
      sub.kind === "ok"
        ? sub.ranking.map((r) => ({
            id: r.playerId,
            score: r.substituteScore,
            rank: r.rank,
            games: r.raw.subGames,
            series: diag.get(r.playerId)?.eligibility.series,
            metrics: r.components.map((c) => ({
              ...c.member,
              key: c.key,
              weight: c.outerWeight * c.innerWeight * 100,
              rawValue: c.value,
              hybridScore: c.hybridScore,
              weightedContribution: c.weightedContribution,
            })),
          }))
        : [],
    population: sub.kind === "unavailable" ? 0 : sub.populationSize,
    selection: a.subProjection,
    exclusions: [...diag.values()]
      .filter((d) => !d.eligibility.eligible)
      .map((d) => ({
        id: d.playerId,
        reason: d.eligibility.reasons.join("; "),
      })),
  };
  return {
    mvp,
    allStar,
    specialists: [offensive, iron, play, second, substitute],
  };
}
