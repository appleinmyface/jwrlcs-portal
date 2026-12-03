import { writeFileSync } from "node:fs";
import {
  loadPublicSnapshot,
  loadPublicSnapshotForSeasons,
} from "../src/lib/supabase/publicSnapshot";
import { buildIndexes } from "../src/lib/supabase/publicSnapshotTypes";
import { computeTeamAwardRaces } from "../src/lib/league/teamAwardRace";
import { computeTeamRatings as legacy } from "../src/lib/league/teamRatingLegacy";
import { METRIC_LABELS } from "../src/lib/league/teamRatingConfig";
const season = (await loadPublicSnapshotForSeasons()).seasons.find(
  (s) => s.season_number === 8,
);
if (!season) throw Error("Season 8 unavailable");
const { snapshot: s, error } = await loadPublicSnapshot(season.id);
if (!s || error) throw Error(error ?? "Snapshot unavailable");
const ix = buildIndexes(s),
  old = legacy(s, ix);
const lines = [
  "# Season 8 team award recalculation",
  "",
  "Published regular-season data only. All season teams were evaluated for each award, including teams eliminated from playoffs. The original column uses the previous production formula on the same snapshot. Ratings and components below are rounded for display.",
  "",
  "Coverage uses official series game totals, including administrative series results with missing game-level records. No inferred player stats were added. A team game needs complete, matching core stats. A verified demo game needs a sourced count for each of the three players. An unknown official series total prevents qualification.",
  "",
];
const fmt = (v: number | null | undefined) => (v == null ? "—" : v.toFixed(2));
for (const race of computeTeamAwardRaces(s, ix).values()) {
  lines.push(
    "## " + race.award.name,
    "",
    "| Rank | Team | Original | Revised | Matched / official games | Series | Core coverage | Verified demo games | Demo coverage | Total demos | Raw demos/game | Adjusted demos/game | League demos/game |",
    "|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
  );
  for (const t of race.ranking)
    lines.push(
      `| ${t.rank} | ${t.name} | ${fmt(old.get(t.seasonTeamId)?.[race.award.kind].rating)} | ${fmt(t.rating)} | ${t.gamesPlayed}/${t.expectedGames} | ${t.seriesPlayed} | ${fmt(t.coveragePct[race.weights[0].metric])}% | ${t.demolition?.games} | ${fmt(t.coveragePct.adjustedDemos)}% | ${t.demolition?.total ?? "—"} | ${fmt(t.demolition?.raw)} | ${fmt(t.values.adjustedDemos)} | ${fmt(t.demolition?.baseline)} |`,
    );
  lines.push(
    "",
    "Excluded teams: " +
      (race.excluded
        .map(
          (t) =>
            t.name +
            " (" +
            t.reason +
            ", " +
            t.stats.gamesPlayed +
            "/" +
            t.stats.expectedGames +
            " games, " +
            t.stats.seriesPlayed +
            " series, " +
            fmt(t.stats.coveragePct[race.weights[0].metric]) +
            "% core, " +
            fmt(t.stats.coveragePct.adjustedDemos) +
            "% demo coverage)",
        )
        .join(", ") || "none") +
      ".",
    "",
    "| Team | Metric | Raw | Population mean | Percentile | Magnitude | Normalized | Weight % | Points |",
    "|---|---|---:|---:|---:|---:|---:|---:|---:|",
  );
  for (const t of race.ranking)
    for (const x of t.lines ?? [])
      lines.push(
        "| " +
          [
            t.name,
            METRIC_LABELS[x.metric],
            ...[
              x.value,
              x.populationMean,
              x.percentile,
              x.magnitude,
              x.hybridScore,
              x.weight,
              x.points,
            ].map(fmt),
          ].join(" | ") +
          " |",
      );
  lines.push(
    "",
    "Flags: " +
      ([
        ...new Set([
          ...race.ranking.flatMap((t) => t.issues ?? []),
          ...race.excluded.flatMap((t) => t.stats.issues ?? []),
        ]),
      ].join(", ") || "none") +
      ".",
    "",
  );
}
writeFileSync(process.argv[2], lines.join("\n") + "\n");
