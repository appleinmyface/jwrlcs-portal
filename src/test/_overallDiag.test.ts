/**
 * Opt-in Overall rating diagnostic against the published league snapshot.
 * Run with RUN_OVERALL_DIAGNOSTIC=1 npm test -- src/test/_overallDiag.test.ts.
 */
import { describe, it } from "vitest";
import { loadPublicSnapshot } from "@/lib/supabase/publicSnapshot";
import { isCompletedGame } from "@/lib/league/publicStatsHelpers";
import { buildIndexes } from "@/lib/supabase/publicSnapshotTypes";
import {
  buildOverallLeagueContext,
  computeOverallRating,
} from "@/lib/league/overallRating";
import { buildContributionContext } from "@/lib/league/overallContribution";

describe.skipIf(process.env.RUN_OVERALL_DIAGNOSTIC !== "1")("OVERALL DIAGNOSIS", () => {
  it("dumps Monk/Wolf/Gamerbye + distribution", async () => {
    const { snapshot, error } = await loadPublicSnapshot();
    if (!snapshot || error) throw new Error(error ?? "Public season unavailable.");
    const indexes = buildIndexes(snapshot);
    const ctx = buildOverallLeagueContext(snapshot, indexes);
    console.log("\nELIGIBLE PLAYERS:", ctx.eligibleCount);

    const name = (id: string) =>
      snapshot.players.find((p) => p.id === id)?.display_name ?? id;
    const dump = (id: string) => {
      const r = computeOverallRating(id, ctx, snapshot, indexes);
      if (!r) return;
      const inp = ctx.inputsByPlayer.get(id);
      const c = buildContributionContext(id, snapshot, indexes);
      console.log(`\n=== ${name(id)} (${id}) ===`);
      console.log(
        "  status:",
        r.status,
        "gamesPlayed:",
        r.gamesPlayed,
        "seriesPlayed:",
        inp?.seriesPlayed,
      );
      console.log(
        "  RAW: goals",
        inp?.goals,
        "assists",
        inp?.assists,
        "saves",
        inp?.saves,
        "shots",
        inp?.shots,
        "mmr",
        inp?.mmr,
      );
      console.log(
        "  RAW: gWins",
        inp?.gameWins,
        "gLosses",
        inp?.gameLosses,
        "sWins",
        inp?.seriesWins,
        "sLosses",
        inp?.seriesLosses,
      );
      console.log(
        "  RAW: demosInf",
        inp?.demosInflicted,
        "demoInfKnownGames",
        inp?.demosInfKnownGames,
        "demosTaken",
        inp?.demosTaken,
        "demoTakenKnownGames",
        inp?.demosTakenKnownGames,
      );
      console.log("  CONTRIBUTION:", JSON.stringify(c));
      console.log("  CATEGORIES:");
      for (const cat of r.categories)
        console.log(
          `    ${cat.label}: score=${cat.score} weight=${cat.weight}% avail=${cat.available} note=${cat.note}`,
        );
      console.log(
        "  composite(unrounded):",
        r.composite,
        "=> overall:",
        r.overall,
      );
      console.log(
        "  METRICS:",
        JSON.stringify(
          r.metricComparisons.map((m) => ({
            l: m.label,
            v: m.value,
            avg: m.leagueAverage,
            pct: m.percentile,
            n: m.qualifiedCount,
            a: m.available,
          })),
          null,
          0,
        ),
      );
    };

    const monk = snapshot.players.find(
      (p) => p.display_name?.toLowerCase() === "monk",
    )?.id;
    const wolf = snapshot.players.find(
      (p) => p.display_name?.toLowerCase() === "wolf",
    )?.id;
    const gamerbye = snapshot.players.find(
      (p) => p.display_name?.toLowerCase() === "gamerbye",
    )?.id;
    if (monk) dump(monk);
    if (wolf) dump(wolf);
    if (gamerbye) dump(gamerbye);

    // Distribution of all eligible players sorted by composite.
    const ranked = snapshot.players
      .map((p) => computeOverallRating(p.id, ctx, snapshot, indexes))
      .filter((r) => r && r.status !== "unrated")
      .sort((a, b) => b.composite - a.composite);
    console.log("\n=== FULL ELIGIBLE DISTRIBUTION (sorted by composite) ===");
    for (const r of ranked) {
      console.log(
        `  ${r.overall} OVR  composite=${r.composite.toFixed(3)}  ${name(r.playerId)}  [ind=${r.categories[0].score} con=${r.categories[1].score} mmr=${r.categories[2].score}]  g=${r.gamesPlayed}`,
      );
    }
    console.log(
      "\n=== Monk's shared games: teammate goals (verify admin claim) ===",
    );
    if (monk) {
      const playerStats = indexes.statisticsByPlayerId.get(monk) ?? [];
      let pGoals = 0,
        pAssists = 0,
        tGoals = 0,
        shared = 0;
      for (const s of playerStats) {
        const g = indexes.gamesById.get(s.game_id);
        if (!g || !isCompletedGame(g)) continue;
        const teamId = s.season_team_id;
        if (!teamId) continue;
        const rows = (indexes.statisticsByGameId.get(s.game_id) ?? []).filter(
          (r) => r.player_id !== monk && r.season_team_id === teamId,
        );
        if (rows.length === 0) continue;
        shared++;
        pGoals += s.goals;
        pAssists += s.assists;
        tGoals += rows.reduce((a, r) => a + r.goals, 0);
      }
      console.log(
        `  shared games=${shared} playerGoals=${pGoals} playerAssists=${pAssists} teammateGoals=${tGoals} teamGoals=${pGoals + tGoals}`,
      );
    }
  }, 60000);
});
