import { useMemo, useState } from "react";
import { Trophy, Star, Target, Shield, Crosshair, Users, Repeat2, Medal } from "lucide-react";
import { TeamLogoMark } from "./TeamLogoMark";
import { Link } from "react-router-dom";
import type {
  PublicSnapshot,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";
import type { GroupStandingsResponse } from "@/lib/supabase/playoffTypes";
import LoadingSkeleton from "@/components/common/LoadingSkeleton";
import { usePlayoffs } from "@/lib/usePlayoffs";
import {
  evaluateSeasonAwards,
  type SeasonAwards,
} from "@/lib/league/seasonAwards";
import {
  presentAwardRaces,
  type RaceRow,
  type RaceView,
} from "@/lib/league/awardRacePresentation";
import {
  teamNameForSeasonTeam,
  playerSlug,
} from "@/lib/league/matchAndDisplay";
import { computeTeamImpactShare } from "@/lib/league/teamImpactShare";
import { computeAdjustedDemolitions } from "@/lib/league/adjustedDemolitions";
import { computeAdjustedShooting } from "@/lib/league/adjustedShooting";
import { AdditionalAwards } from "./AwardRaceSection";

type Context = {
  snapshot: PublicSnapshot;
  indexes: SnapshotIndexes;
  awards: SeasonAwards;
};
const label: Record<string, string> = {
  goalsPerGame: "Goals / game",
  assistsPerGame: "Assists / game",
  savesPerGame: "Saves / game",
  scorePerGame: "Score / game",
  shotsPerGame: "Shots / game",
  adjustedShooting: "Adjusted shooting",
  teamImpactShare: "Team Impact Share",
  teamGoalShare: "Team goal share",
  teamSaveShare: "Team save share",
  teamGoalsAssisted: "Team goals assisted",
  savesPer100OpponentShots: "Saves / 100 opponent shots",
  teamGoalsAgainstPerGame: "Team goals against / game",
  teamSeriesWinPct: "Team series wins",
  teamGameWinPct: "Team game wins",
  adjustedDemolitionsPerGame: "Adjusted demolitions / game",
  consistency: "Performance consistency",
  confidence: "Sample confidence",
  adjustedImpactShare: "Adjusted team impact",
  goals: "Goals",
  assists: "Assists",
  saves: "Saves",
  shots: "Shots",
  score: "Score",
  totalGoals: "Total goals",
  totalAssists: "Total assists",
  totalSaves: "Total saves",
  totalShots: "Total shots",
  totalScore: "Total score",
};
const pctKeys = new Set([
  "adjustedShooting",
  "teamImpactShare",
  "teamGoalShare",
  "teamSaveShare",
  "teamGoalsAssisted",
  "teamSeriesWinPct",
  "teamGameWinPct",
  "adjustedImpactShare",
]);
const num = (v?: number | null) =>
  v == null || !Number.isFinite(v)
    ? "—"
    : v.toLocaleString("en-US", { maximumFractionDigits: 2 });
const pct = (v?: number | null) => (v == null ? "—" : num(v * 100) + "%");
const panel = "min-w-0 rounded-xl border border-border bg-card-grad p-4 sm:p-5";
const action =
  "cursor-pointer py-2 font-semibold text-primary focus-visible:outline focus-visible:outline-2";
const statuses = {
  clinched: "Clinched playoffs",
  contention: "In playoff contention",
  eliminated: "Eliminated · cannot win",
  unavailable: "Playoff status unknown",
};

function Player({ id, ix }: { id: string; ix: SnapshotIndexes }) {
  return (
    <Link
      className="font-semibold text-foreground hover:text-primary hover:underline"
      to={`/players/${playerSlug(id, ix) ?? id}`}
    >
      {ix.playersById.get(id)?.display_name ?? "Unknown player"}
    </Link>
  );
}
function SupportingStats({
  row,
  race,
  ctx,
}: {
  row: RaceRow;
  race: RaceView;
  ctx: Context;
}) {
  const { snapshot: s, indexes: ix, awards: a } = ctx;
  const impact = ["mvp", "allStar", "secondMan", "substitute"].includes(
    race.key,
  )
    ? computeTeamImpactShare(
        s,
        ix,
        row.id,
        race.key === "substitute"
          ? a.evidence.roleEvidence.byPlayer.get(row.id)
          : undefined,
      )
    : null;
  const shooting = ["mvp", "allStar", "secondMan", "offensiveEngine"].includes(
    race.key,
  )
    ? computeAdjustedShooting(s, ix, row.id)
    : null;
  const demos = ["ironWall", "playmaker"].includes(race.key)
    ? computeAdjustedDemolitions(s, ix, row.id)
    : null;
  const cons = row.consistency;
  return (
    <div className="mt-2 space-y-2 text-sm text-secondary">
      {impact?.kind === "ok" && (
        <p>
          <b>Team Impact Share:</b>{" "}
          {(["score", "offensive", "save", "shot"] as const)
            .map((k) => `${k} ${impact[k].numerator}/${impact[k].denominator}`)
            .join(" · ")}
          . {impact.includedAppearances} complete appearances;{" "}
          {impact.excludedAppearances} excluded.
        </p>
      )}
      {shooting?.kind === "ok" && (
        <p>
          <b>Shooting:</b> {shooting.playerGoals} goals / {shooting.playerShots}{" "}
          shots; 20 prior shots at the league rate of{" "}
          {pct(shooting.baseline.leagueShootingRate)}.
        </p>
      )}
      {demos?.kind === "ok" && (
        <p>
          <b>Demolitions:</b> {demos.verifiedDemos} verified across{" "}
          {demos.verifiedGames}/{demos.applicableAppearances} appearances. Six
          prior appearances at {num(demos.baseline.leagueDemosPerGame)} per
          appearance.{" "}
          {demos.absentIndividualSample
            ? "No verified individual sample; league baseline used."
            : ""}
        </p>
      )}
      {cons?.kind === "ok" && (
        <p>
          <b>Series performance:</b>{" "}
          {cons.series
            .map(
              (x) =>
                `${ix.matchesById.get(x.seriesId)?.match_code ?? "Series"}: ${num(x.performanceScore)}`,
            )
            .join(" · ")}
          . 25th percentile: {num(cons.consistencyScore)}.
        </p>
      )}
      {race.key === "substitute" && a.sub.kind === "ok" && (
        <p>
          Performance{" "}
          {num(a.sub.ranking.find((r) => r.playerId === row.id)?.performance)} ·
          production{" "}
          {num(
            a.sub.ranking.find((r) => r.playerId === row.id)?.totalProduction,
          )}{" "}
          · confidence{" "}
          {num(a.sub.ranking.find((r) => r.playerId === row.id)?.confidence)}.
          Rates use six prior league appearances; shooting uses 20 prior shots;
          team impact uses six prior appearances at one third.
        </p>
      )}
    </div>
  );
}
function RowDetails({
  row,
  race,
  ctx,
}: {
  row: RaceRow;
  race: RaceView;
  ctx: Context;
}) {
  const e = row.eligibility;
  return (
    <div className="rounded-lg bg-card-2 p-3">
      <p className="mb-2 text-sm text-secondary">
        {row.games ?? e?.gameCount ?? "—"} games ·{" "}
        {row.series ?? e?.seriesCount ?? "—"} series
        {e
          ? ` · ${pct(e.participationFraction)} of applicable team games`
          : ""}{" "}
        · Statistical score: {num(row.score)}
      </p>
      <div
        className="overflow-x-auto"
        tabIndex={0}
        aria-label="Scoring breakdown"
      >
        <table className="w-full whitespace-nowrap text-left text-sm tabular-nums">
          <caption className="sr-only">
            Metric breakdown for this player
          </caption>
          <thead>
            <tr>
              {[
                "Metric",
                "Raw",
                "Population mean",
                "Percentile",
                "Magnitude",
                "Metric score",
                "Weight",
                "Points",
              ].map((l) => (
                <th scope="col" key={l} className="pr-4 py-2">
                  {l}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {row.metrics.map((m) => {
              const k = m.key.split(".").at(-1)!;
              const fmt = pctKeys.has(k) ? pct : num;
              const direct = k === "consistency" || k === "confidence";
              return (
                <tr key={m.key} className="border-t border-border">
                  {[
                    (m.key.startsWith("performance.")
                      ? "Performance: "
                      : m.key.startsWith("totalProduction.")
                        ? "Total: "
                        : "") + (label[k] ?? k),
                    fmt(m.rawValue),
                    direct ? "—" : fmt(m.populationMean),
                    direct ? "—" : num(m.percentile),
                    direct ? "—" : num(m.magnitude),
                    num(m.hybridScore),
                    num(m.weight) + "%",
                    num(m.weightedContribution),
                  ].map((v, i) => (
                    <td key={i} className="py-1.5 pr-4">
                      {v}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <SupportingStats row={row} race={race} ctx={ctx} />
    </div>
  );
}
const awardIcons = { mvp: Trophy, offensiveEngine: Target, ironWall: Shield, playmaker: Crosshair, secondMan: Users, substitute: Repeat2, allStar: Star };

function RaceCard({
  race,
  ctx,
  featured = false,
}: {
  race: RaceView;
  ctx: Context;
  featured?: boolean;
}) {
  const { awards: a, indexes: ix } = ctx;
  const [expanded, setExpanded] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const s = race.selection;
  const message =
    race.notice ??
    (s?.kind === "noEligible" && a.readiness.outlook.size === 0
      ? "Playoff qualification is not yet verified."
      : s?.kind === "noEligible"
        ? "No ranked candidate currently meets the playoff requirement."
        : s?.kind === "unavailable"
          ? s.reason
          : null);
  const Icon = awardIcons[race.key as keyof typeof awardIcons] ?? Medal;
  const recipientTeam = s?.kind === "selected" ? a.evidence.teamIds.get(s.playerId) : undefined;
  const cutoff = featured ? 5 : 3;
  return (
    <section
      aria-label={race.title}
      className={panel + " award-race" + (featured ? " award-feature" : "")}
      data-award={race.key}
    >
      <div className="award-identity">
        <h2 className="award-title text-display text-xl font-bold text-foreground">
          <Icon aria-hidden="true" />
          {race.title}
        </h2>
        {s && (
          <div className="mt-2 text-base">
            {message ? (
              <p className="text-secondary">{message}</p>
            ) : s.kind === "selected" ? (
              <p className="award-recipient">
                <span className="award-label">Projected recipient: </span>
                <Player id={s.playerId} ix={ix} />
                {s.rank != null && (
                  <span className="text-sm text-muted">
                    {" "}
                    · statistical rank {s.rank}
                  </span>
                )}
              </p>
            ) : s.kind === "tie" ? (
              <p>
                Projection tied:{" "}
                {s.tiedPlayerIds
                  .map((id) => ix.playersById.get(id)?.display_name ?? id)
                  .join(", ")}
                . No tiebreak applied.
              </p>
            ) : null}
          </div>
        )}
        {featured && recipientTeam && (
          <div className="award-club">
            <span aria-hidden="true"><TeamLogoMark seasonTeamId={recipientTeam} indexes={ix} className="h-9 w-9" /></span>
            {teamNameForSeasonTeam(recipientTeam, ix)}
          </div>
        )}
        {!s && message && <p className="mt-1 text-secondary">{message}</p>}
        <p className="mt-2 text-sm text-muted">
          {race.population}{" "}
          {race.key === "secondMan" ? "team nominees" : "statistically qualified"}
          {race.key === "allStar" ? " · League-wide" : ""}
        </p>
      </div>
      <div className="award-results">
        {race.rows.length > 0 && (
          <ol
            aria-label={race.title + " statistical ranking"}
            className="mt-3 divide-y divide-border"
          >
            {(expanded ? race.rows : race.rows.slice(0, cutoff)).map((r) => {
              const team = a.evidence.teamIds.get(r.id);
              const excluded =
                ["offensiveEngine", "ironWall", "playmaker"].includes(race.key) &&
                r.id === a.projection.excludedPlayerId;
              const status =
                race.key === "allStar"
                  ? null
                  : excluded
                    ? "Projected MVP · cannot win this award"
                    : statuses[
                        (team && a.readiness.outlook.get(team)) || "unavailable"
                      ];
              return (
                <li key={r.id} className="award-row py-2" data-recipient={s?.kind === "selected" && s.playerId === r.id || undefined}>
                  <div className="flex items-baseline gap-2">
                    <span className="award-rank min-w-6 tabular-nums text-muted">
                      {r.rank ?? "—"}
                    </span>
                    <div className="min-w-0 flex-1 break-words">
                      <Player id={r.id} ix={ix} />
                      <p className="text-sm text-muted">
                        {teamNameForSeasonTeam(team, ix)}
                        {status ? " · " + status : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="award-score shrink-0 rounded px-2 py-1 text-sm font-semibold tabular-nums text-primary underline underline-offset-4"
                      aria-label={`Score breakdown for ${ix.playersById.get(r.id)?.display_name ?? r.id}`}
                      aria-expanded={selected === r.id}
                      onClick={() => setSelected(selected === r.id ? null : r.id)}
                    >
                      {num(r.score)}
                    </button>
                  </div>
                  {selected === r.id && (
                    <RowDetails row={r} race={race} ctx={ctx} />
                  )}
                </li>
              );
            })}
          </ol>
        )}
        {race.rows.length > cutoff && (
          <button
            type="button"
            aria-expanded={expanded}
            className={action}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded
              ? "Show fewer players"
              : `Show all ${race.rows.length} ranked players`}
          </button>
        )}
        <details className="mt-2 border-t border-border text-sm">
          <summary className={action}>Scoring &amp; eligibility</summary>
          <p>{race.explanation}</p>
          {race.key === "substitute" && a.unknownSubGames > 0 && (
            <p className="mt-2">
              {a.unknownSubGames} appearances have unverified roles.
            </p>
          )}
          {race.key === "secondMan" && (
            <ul className="mt-2 space-y-1">
              {a.evidence.rosterGaps.map((t) => (
                <li key={t}>
                  {teamNameForSeasonTeam(t, ix)}: historical lineup or rating
                  unavailable.
                </li>
              ))}
              {a.second.nominations.map((n) => (
                <li key={n.seasonTeamId}>
                  {teamNameForSeasonTeam(n.seasonTeamId, ix)}:{" "}
                  {n.kind === "nominated" ? (
                    <Player id={n.playerId} ix={ix} />
                  ) : (
                    n.reason
                  )}
                </li>
              ))}
            </ul>
          )}
          {race.exclusions.length > 0 && (
            <details className="my-2">
              <summary className={action}>
                Participation and missing inputs ({race.exclusions.length})
              </summary>
              <ul className="space-y-2">
                {race.exclusions.map((e) => (
                  <li key={e.id}>
                    <Player id={e.id} ix={ix} /> · {e.reason}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </details>
      </div>
    </section>
  );
}
export function SeasonAwardBoard({
  snapshot,
  indexes,
}: {
  snapshot: PublicSnapshot;
  indexes: SnapshotIndexes;
}) {
  const { standings, standingsError, isLoading } = usePlayoffs(
    snapshot.selectedSeasonId,
  );
  if (isLoading && !standings) return <LoadingSkeleton rows={6} />;
  return (
    <EvaluatedBoard
      snapshot={snapshot}
      indexes={indexes}
      standings={standings}
      standingsError={standingsError}
    />
  );
}
function EvaluatedBoard({
  snapshot,
  indexes,
  standings,
  standingsError,
}: {
  snapshot: PublicSnapshot;
  indexes: SnapshotIndexes;
  standings: GroupStandingsResponse | null;
  standingsError: string | null;
}) {
  const awards = useMemo(
    () =>
      evaluateSeasonAwards(
        snapshot,
        indexes,
        standingsError ? null : standings,
      ),
    [snapshot, indexes, standings, standingsError],
  );
  const races = useMemo(() => presentAwardRaces(awards), [awards]);
  const ctx = { snapshot, indexes, awards };
  const { readiness: r, honors: h } = awards;
  return (
    <div className="space-y-5">
      <section className={panel + " award-coverage"} aria-label="Season coverage">
        <p className="font-semibold text-foreground">
          Provisional award races · {r.completed.length} of {r.matches.length}{" "}
          published group series complete
        </p>
        {r.matches.length > 0 && <progress aria-label="Completed group series" value={r.completed.length} max={r.matches.length} />}
        {r.coinFlips.map((m) => (
          <p key={m.id} className="mt-2 text-sm text-muted">
            <Link to={`/matches/${m.id}`} className="underline">
              {teamNameForSeasonTeam(m.home_season_team_id, indexes)} vs{" "}
              {teamNameForSeasonTeam(m.away_season_team_id, indexes)}
            </Link>{" "}
            was decided by coin flip. The series counts in the standings. No
            player appearances were recorded.
          </p>
        ))}
        {r.coverage.map((c) => (
          <p key={c.match.id} className="mt-2 text-sm text-warning">
            <Link to={`/matches/${c.match.id}`} className="underline">
              {teamNameForSeasonTeam(c.match.home_season_team_id, indexes)} vs{" "}
              {teamNameForSeasonTeam(c.match.away_season_team_id, indexes)}
            </Link>
            : {c.recorded} of {c.expected ?? "unknown"} games have published
            results{c.incomplete ? `; ${c.incomplete} lack full lineups` : ""}.
            Player rankings may change after review.
          </p>
        ))}
        {standingsError && (
          <p className="mt-2 text-warning">
            Playoff standings unavailable. Statistical rankings are still shown.
          </p>
        )}
        <details className="mt-1 text-sm">
          <summary className={action}>How to read the races</summary>
          <p>
            Standard races require 12 games, four of five series, and 60% of
            applicable team games. Three qualified players are required to rank
            a race; substitutes have separate requirements. Statistical metrics
            combine 25% percentile and 75% magnitude. Consistency uses the 25th
            percentile of series performance. Click a score for its breakdown.
          </p>
          <p className="mt-2">
            Players on eliminated teams keep their statistical rank. Individual
            winners must qualify for playoffs; contenders can be projected
            provisionally. The projected MVP cannot also win Offensive Engine,
            Iron Wall or Playmaker. All-Star honors have neither restriction.
          </p>
        </details>
      </section>
      <RaceCard race={races.mvp} ctx={ctx} featured />
      <section aria-label="All-Star honors" className={panel + " award-stars"}>
        <h2 className="text-display text-xl font-bold">
          <Star aria-hidden="true" /> JWRLCS All-Star Class
        </h2>
        <p className="mt-2 text-sm text-secondary">
          All 20 places come from one league ranking. Exhibition captains draft
          from the same pool regardless of regular-season group.
        </p>
        {!h.available && (
          <p className="mt-2 text-secondary">{h.unavailableReason}</p>
        )}
        <div className="award-tiers">
          {(
            [
              ["First Team All-JWRLCS", h.firstTeam],
              ["Second Team All-JWRLCS", h.secondTeam],
              ["Additional All-Stars", h.additionalAllStars],
            ] as const
          ).map(([title, group]) => (
            <div className="award-tier" key={title}>
              <h3 className="font-bold">{title}</h3>
              <ol className="mt-2 space-y-1">
                {group.map((p) => (
                  <li key={p.playerId}>
                    <span className="award-position">{p.selectionPosition}</span>{" "}
                    <Player id={p.playerId} ix={indexes} />
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
        {h.available && (
          <>
            <p className="award-captains mt-4 text-sm">
              Exhibition captains:{" "}
              {h.captains
                .map(
                  (c) =>
                    `Group ${c.group} — ${c.playerId ? (indexes.playersById.get(c.playerId)?.display_name ?? "Unknown player") : "Unfilled"}`,
                )
                .join(" · ")}
            </p>
            {h.unfilledPositions > 0 && (
              <p>{h.unfilledPositions} unfilled places.</p>
            )}
            {h.boundaryTiebreaks.map((t) => (
              <p key={t.boundary} className="text-sm text-muted">
                Selection boundary {t.boundary}: {t.resolvedBy}.
              </p>
            ))}
          </>
        )}
        <details className="mt-3">
          <summary className={action}>All-Star scores and eligibility</summary>
          <RaceCard race={races.allStar} ctx={ctx} />
        </details>
      </section>
      <h2 className="award-section-title">Individual award races</h2>
      <div className="award-specialists">
        {races.specialists.map((r) => (
          <RaceCard key={r.key} race={r} ctx={ctx} />
        ))}
      </div>
      <AdditionalAwards />
    </div>
  );
}
