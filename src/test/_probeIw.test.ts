import { describe, it } from "vitest";
import { buildMvpFixture, uniform } from "./mvpEvaluationFixtures";
import { evaluateIronWall } from "@/lib/league/ironWallEvaluation";
const ST1 = [
  uniform("p1a", 3, 1, 1, 600, 8, 1, "manual"),
  uniform("p2b", 1, 3, 2, 450, 5, 2, "manual"),
  uniform("p3c", 1, 1, 4, 400, 4, 3, "manual"),
];
const ST2 = [
  uniform("o1a", 3, 1, 1, 600, 8, 1, "manual"),
  uniform("o2b", 1, 3, 2, 450, 5, 2, "manual"),
  uniform("o3c", 1, 1, 4, 400, 4, 3, "manual"),
];
const games: any[] = [];
for (let s = 0; s < 4; s++) {
  for (let k = 0; k < 4; k++) {
    const gi = s * 4 + k;
    const st1IsBlue = gi % 2 === 0;
    const w = gi % 4 < 2 ? "blue" : "orange";
    const bs = w === "blue" ? 6 : 5;
    const os = w === "blue" ? 5 : 6;
    if (st1IsBlue) {
      games.push({
        blue: { team: "st1", stats: ST1 },
        orange: { team: "st2", stats: ST2 },
        matchId: `m${s + 1}`,
        winner: w,
        blueScore: bs,
        orangeScore: os,
      });
    } else {
      games.push({
        blue: { team: "st2", stats: ST2 },
        orange: { team: "st1", stats: ST1 },
        matchId: `m${s + 1}`,
        winner: w,
        blueScore: bs,
        orangeScore: os,
      });
    }
  }
}
const { snap, indexes } = buildMvpFixture({
  games,
  players: ["p1a", "p2b", "p3c", "o1a", "o2b", "o3c"],
  teams: ["st1", "st2"],
});
const r = evaluateIronWall(snap, indexes);
describe("probe", () => {
  it("logs", () => {
    console.log("qualifiedCount", r.qualifiedCount);
    console.log("limitations", JSON.stringify(r.limitations));
    console.log(
      "candidates",
      JSON.stringify(
        r.candidates.map((c) => ({
          id: c.playerId,
          state: c.eligibility.state,
          reason: c.eligibility.reason,
          missing: c.eligibility.missingMetrics,
        })),
      ),
    );
  });
});
