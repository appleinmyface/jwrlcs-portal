import { describe, it } from "vitest";
import { evaluateMvp } from "@/lib/league/mvpEvaluation";
import { buildMvpFixture, uniform } from "./mvpEvaluationFixtures";

describe("probe", () => {
  it("prints scores", () => {
    const st1 = [uniform("p1a",3,1,1,600,8), uniform("p2b",1,3,2,450,5), uniform("p3c",1,1,4,400,4)];
    const st2 = [uniform("o1a",3,1,1,600,8), uniform("o2b",1,3,2,450,5), uniform("o3c",1,1,4,400,4)];
    const games: any[] = [];
    const winners = ["blue","blue","orange","orange"];
    for (let s=0;s<4;s++){ for(let k=0;k<4;k++){ games.push({blue:{team:"st1",stats:st1},orange:{team:"st2",stats:st2},matchId:`m${s+1}`,winner:winners[s]}); } }
    const { snap, indexes } = buildMvpFixture({ games, players:["p1a","p2b","p3c","o1a","o2b","o3c"], teams:["st1","st2"] });
    const r = evaluateMvp(snap, indexes);
    for (const c of r.ranking) {
      console.log(c.playerId, "score=", c.mvpScore, "rank=", c.rank);
    }
    const a = r.ranking.find(x=>x.playerId==="p1a")!;
    console.log("\n--- A breakdown ---");
    for (const [k,m] of Object.entries(a.metrics)) {
      if(m) console.log(k, "hybrid=", m.hybridScore, "contrib=", m.weightedContribution, "weight=", m.weight);
    }
    console.log("sum=", Object.values(a.metrics).reduce((s,m)=>s+(m?m.weightedContribution:0),0));
  });
});
