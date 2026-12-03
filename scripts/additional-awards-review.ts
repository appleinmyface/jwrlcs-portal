import { getSupabaseClient } from "../src/lib/supabase/client";
import { writeFile } from "node:fs/promises";
import {
  loadPublicSnapshot,
  loadPublicSnapshotForSeasons,
} from "../src/lib/supabase/publicSnapshot";
import { buildIndexes } from "../src/lib/supabase/publicSnapshotTypes";
import {
  loadGroupStandings,
  loadPlayoffMatches,
} from "../src/lib/supabase/playoffs";
import { loadPowerRankings } from "../src/lib/supabase/powerRankings";
import { resolveBracket } from "../src/lib/league/playoffSelectors";
import { evaluateSeasonAwards } from "../src/lib/league/seasonAwards";
import {
  evaluateAdditional,
  additionalVersion,
} from "../src/lib/league/additionalAwards";
import { leaders } from "../src/lib/league/additionalScoring";

async function main() {
  const season = (await loadPublicSnapshotForSeasons()).seasons.find(
    (s) => s.season_number === 8,
  );
  if (!season) throw Error("Season 8 unavailable");
  const [data, groups, playoffs, power] = await Promise.all([
    loadPublicSnapshot(season.id),
    loadGroupStandings(season.id),
    loadPlayoffMatches(season.id),
    loadPowerRankings(season.id),
  ]);
  if (!data.snapshot || !groups.standings || playoffs.error || power.error)
    throw Error(
      "Incomplete data: " +
        [data.error, groups.error, playoffs.error, power.error]
          .filter(Boolean)
          .join(", "),
    );
  const s = data.snapshot,
    ix = buildIndexes(s),
    primary = evaluateSeasonAwards(s, ix, groups.standings);
  const evidence = await getSupabaseClient()!.rpc("additional_award_inputs", {
    sid: season.id,
  });
  if (evidence.error && evidence.error.code !== "PGRST202")
    throw Error(evidence.error.message);
  const report = evaluateAdditional(
    s,
    ix,
    primary,
    groups.standings,
    resolveBracket(playoffs.matches, groups.standings),
    power.editions,
    evidence.data ?? undefined,
  );
  const name = (id: string) => ix.playersById.get(id)?.display_name ?? id;
  const races = Object.fromEntries(
    Object.entries(report.races).map(([key, r]) => [
      key,
      {
        methodology: r.methodology,
        pending: r.pending,
        qualified: r.rows.length,
        projected: r.pending ? [] : leaders(r.rows).map((c) => name(c.id)),
        topEligible: r.rows
          .filter((c) => !c.restriction)
          .slice(0, 5)
          .map((c) => name(c.id)),
        ranking: r.rows.map((c) => ({ ...c, name: name(c.id) })),
      },
    ]),
  );
  const team = s.teams.find((t) => t.name === "Catalyst"),
    st = s.seasonTeams.find((t) => t.team_id === team?.id);
  const summary = {
    version: additionalVersion,
    evidenceSource: evidence.error
      ? "Evidence workflow has not been deployed to this environment."
      : "Verified season inputs",
    date: new Date().toISOString(),
    season: season.name,
    completed: primary.readiness.completed.length,
    scheduled: primary.readiness.matches.length,
    races,
    underdog: {
      status: "Pending Selection",
      requestedDraft: "Catalyst",
      reference: report.standingsRows.find((r) => r.season_team_id === st?.id),
    },
    preseason: report.edition?.title ?? null,
    missing: report.missing,
    missingDraftEvidence: report.missingRatings.map(name),
    draftValidation: report.model,
  };
  await writeFile(process.argv[2], JSON.stringify(summary, null, 2) + "\n");
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
