import { teamNameForSeasonTeam } from "@/lib/league/matchAndDisplay";
import { useAdditionalAwards } from "@/lib/useAdditionalAwards";
import {
  additionalKeys,
  awardNames,
  isManualAward,
  type Race,
} from "@/lib/league/additionalAwards";
import { leaders } from "@/lib/league/additionalScoring";
import type {
  PublicSnapshot,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";

export function AdditionalRanking({
  race,
  indexes,
  archivedNames,
}: {
  archivedNames?: Record<string, string>;
  race: Race;
  indexes: SnapshotIndexes;
}) {
  const name = (id: string) =>
    archivedNames?.[id] ??
    indexes.playersById.get(id)?.display_name ??
    "Unknown player";
  const winners = leaders(race.rows);
  const eligible = race.rows.filter((r) => !r.restriction);
  return (
    <>
      {!archivedNames && (
        <p className="mt-2 text-sm text-secondary">
          {race.pending ??
            (winners.length
              ? "Projected recipient · " +
                winners.map((x) => name(x.id)).join(" / ")
              : "Insufficient eligible candidates")}
        </p>
      )}
      {eligible.length > 0 && (
        <ol className="mt-3 divide-y divide-border">
          {eligible.slice(0, 5).map((r) => (
            <li key={r.id} className="py-2">
              <span className="mr-2 text-muted">
                {eligible.findIndex((other) => other.score === r.score) + 1}
              </span>
              {name(r.id)}{" "}
              <strong className="float-right tabular-nums">
                {r.score.toFixed(2)}
              </strong>
              {r.values["Preseason MMR"] != null && (
                <small className="block text-muted">
                  {r.values["Preseason MMR"]} preseason MMR
                </small>
              )}
            </li>
          ))}
        </ol>
      )}
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-primary">
          Scoring &amp; eligibility
        </summary>
        <p className="my-2">{race.methodology}</p>
        {race.rows.map((r) => (
          <details key={r.id} className="py-1">
            <summary>
              {name(r.id)} · {r.score.toFixed(2)}
            </summary>
            <p>
              Statistical rank {r.rank} ·{" "}
              {r.values["Preseason MMR"] != null && (
                <>Preseason MMR {r.values["Preseason MMR"]} · </>
              )}
              {r.games} games · {r.series} series ·{" "}
              {r.restriction ?? "In contention"}
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr>
                    {[
                      "Metric",
                      "Raw",
                      "Mean",
                      "Percentile",
                      "Magnitude",
                      "Weight",
                      "Points",
                    ].map((h) => (
                      <th key={h} className="p-1">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {r.lines.map((l) => (
                    <tr key={l.metric}>
                      <td>{l.metric}</td>
                      {[
                        l.value,
                        l.populationMean,
                        l.percentile,
                        l.magnitude,
                        l.weight,
                        l.points,
                      ].map((n, i) => (
                        <td className="p-1" key={i}>
                          {n?.toFixed(2) ?? "—"}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        ))}
      </details>
    </>
  );
}
export function AdditionalAwardBoard({
  snapshot,
  indexes,
}: {
  snapshot: PublicSnapshot;
  indexes: SnapshotIndexes;
}) {
  const { report, decisions, error, loading } = useAdditionalAwards(
    snapshot,
    indexes,
  );
  const season = snapshot.seasons.find(
    (s) => s.id === snapshot.selectedSeasonId,
  );
  const legacy = season?.award_winners;
  return (
    <section
      aria-labelledby="additional-awards-title"
      className="additional-honors space-y-4"
    >
      <h2 id="additional-awards-title" className="text-display font-bold">
        Additional Season Awards
      </h2>
      {error && (
        <p role="status" className="text-sm text-warning">
          Published award records are unavailable.
        </p>
      )}
      <div className="grid gap-3 md:grid-cols-2">
        {additionalKeys.map((k) => {
          const decision = decisions.find(
            (d) => d.award === k && d.state === "published",
          );
          const archivedId =
            (season?.season_number ?? 0) < 8 ? legacy?.[k] : undefined;
          const archived =
            archivedId &&
            (k === "underdogTeam"
              ? teamNameForSeasonTeam(archivedId, indexes)
              : (indexes.playersById.get(archivedId)?.display_name ??
                archivedId));
          return (
            <article
              className="award-manual min-w-0 rounded-lg p-4"
              data-honor={k}
              key={k}
            >
              <h3 className="font-bold">{awardNames[k]}</h3>
              {decision ? (
                <>
                  <p className="text-primary">
                    Final · {decision.names.join(" / ")}
                  </p>
                  <p className="whitespace-pre-line">{decision.explanation}</p>
                  {k !== "underdogTeam" &&
                    Array.isArray(decision.snapshot.ranking) && (
                      <details className="mt-3">
                        <summary>Published rankings</summary>
                        <AdditionalRanking
                          indexes={indexes}
                          archivedNames={
                            (decision.snapshot.playerNames as Record<
                              string,
                              string
                            >) ?? {}
                          }
                          race={{
                            rows: decision.snapshot.ranking as Race["rows"],
                            methodology: decision.explanation,
                            pending: null,
                          }}
                        />
                      </details>
                    )}
                </>
              ) : archived ? (
                <p>Season recipient · {archived}</p>
              ) : isManualAward(k) ? (
                <p className="text-secondary">
                  {loading
                    ? "Loading selection…"
                    : error
                      ? "Selection unavailable"
                      : "Pending Selection"}
                </p>
              ) : (
                <AdditionalRanking race={report.races[k]} indexes={indexes} />
              )}
            </article>
          );
        })}
      </div>
      {legacy?.fortitude && (
        <p>
          Historical Fortitude Award ·{" "}
          {indexes.playersById.get(legacy.fortitude)?.display_name ??
            legacy.fortitude}
        </p>
      )}
      {report.missing.length > 0 && (
        <details>
          <summary>Incomplete official game records</summary>
          {report.missing.map((m) => (
            <p key={m}>{m}</p>
          ))}
        </details>
      )}
    </section>
  );
}
