import { buildCoverageFixture } from "./src/test/awardRaceCoverageFixtures.ts";
import { buildIndexes } from "./src/lib/supabase/publicSnapshotTypes.ts";
import { computePlayerAwardMetrics, computeAwardRaces } from "./src/lib/league/awardRace.ts";

const snap = buildCoverageFixture({
  games: 20, series: 20,
  qualified: [
    { id: "Q1", demoGames: 20, demosPerGame: 10 },
    { id: "Q2", demoGames: 20, demosPerGame: 2 },
    { id: "Q3", demoGames: 20, demosPerGame: 2 },
  ],
});
const idx = buildIndexes(snap);
const m = computePlayerAwardMetrics(snap, idx);
const q1 = m.get("Q1");
console.log("Q1 saves100:", q1?.savesPer100OpponentShots, "saves100Games:", q1?.savesPer100OpponentShotsGames, "savesPG:", q1?.savesPerGame, "ap:", q1?.appearances);
const { byId } = computeAwardRaces(snap, idx);
const dp = byId.get("defensivePlayer");
console.log("dp:", dp?.kind, dp?.kind === "active" && dp.status, dp?.kind === "active" && dp.includesDemos, "qcount:", dp?.kind === "active" && dp.qualifiedCount);
if (dp?.kind === "active") {
  console.log("candidates:", dp.candidates.map(c => c.playerId + ":" + c.raceScore.toFixed(2)));
}
