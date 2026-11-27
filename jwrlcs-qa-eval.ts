import fs from "node:fs";
import { buildIndexes } from "@/lib/supabase/publicSnapshotTypes";
import { evaluateMvp } from "@/lib/league/mvpEvaluation";
import { evaluateOffensive } from "@/lib/league/offensiveEvaluation";
import { evaluateIronWall } from "@/lib/league/ironWallEvaluation";
import { evaluatePlaymaker } from "@/lib/league/playmakerEvaluation";
import { evaluateAllStar } from "@/lib/league/allStarEvaluation";
import { computeGroupOutlook } from "@/lib/league/playoffOutlook";

const snap = JSON.parse(fs.readFileSync("/tmp/jwrlcs-qa-snapshot.json", "utf-8"));
const indexes = buildIndexes(snap);
const seasonId = snap.selectedSeasonId;

const teamsByGroup = {};
for (const st of snap.seasonTeams) {
  const g = st.group_code ?? "?";
  teamsByGroup[g] = teamsByGroup[g] ?? [];
  teamsByGroup[g].push(st);
}

function buildStandings() {
  const out = { A: [], B: [] };
  for (const groupCode of ["A", "B"]) {
    const teamIds = (teamsByGroup[groupCode] ?? []).map((st) => st.id);
    const rows = new Map();
    for (const tid of teamIds) {
      rows.set(tid, { season_team_id: tid, series_wins: 0, series_losses: 0, game_wins: 0, game_losses: 0, goals_for: 0, goals_against: 0 });
    }
    for (const match of snap.matches) {
      if (match.phase?.toLowerCase() === "playoff") continue;
      if ((match.group_code ?? "").toUpperCase() !== groupCode) continue;
      if (match.status?.toLowerCase() !== "completed") continue;
      const home = match.home_season_team_id;
      const away = match.away_season_team_id;
      if (!home || !away) continue;
      const hr = rows.get(home);
      const ar = rows.get(away);
      if (!hr || !ar) continue;
      const hw = match.home_series_wins ?? 0;
      const aw = match.away_series_wins ?? 0;
      if (hw > aw) { hr.series_wins += 1; ar.series_losses += 1; }
      if (aw > hw) { ar.series_wins += 1; hr.series_losses += 1; }
    }
    for (const game of snap.games) {
      const match = snap.matches.find((m) => m.id === game.match_id);
      if (!match) continue;
      if (match.phase?.toLowerCase() === "playoff") continue;
      if ((match.group_code ?? "").toUpperCase() !== groupCode) continue;
      if (game.status?.toLowerCase() !== "completed") continue;
      const blue = game.blue_season_team_id;
      const orange = game.orange_season_team_id;
      const bs = game.blue_score ?? 0;
      const os = game.orange_score ?? 0;
      const br = blue && rows.get(blue);
      const or_ = orange && rows.get(orange);
      if (br) { br.game_wins += bs > os ? 1 : 0; br.game_losses += os > bs ? 1 : 0; br.goals_for += bs; br.goals_against += os; }
      if (or_) { or_.game_wins += os > bs ? 1 : 0; or_.game_losses += bs > os ? 1 : 0; or_.goals_for += os; or_.goals_against += bs; }
    }
    for (const st of (teamsByGroup[groupCode] ?? [])) {
      const r = rows.get(st.id);
      if (r) out[groupCode].push({ ...r });
    }
  }
  return out;
}

const standings = buildStandings();
const outlookA = computeGroupOutlook("A", standings.A, snap.matches, indexes);
const outlookB = computeGroupOutlook("B", standings.B, snap.matches, indexes);
const outlookByTeam = new Map();
for (const t of outlookA.teams) outlookByTeam.set(t.seasonTeamId, t.outlook);
for (const t of outlookB.teams) outlookByTeam.set(t.seasonTeamId, t.outlook);

const byPlayer = new Map();
for (const s of snap.stats) {
  if (!byPlayer.has(s.player_id)) byPlayer.set(s.player_id, new Set());
  byPlayer.get(s.player_id).add(s.season_team_id);
}
function resolveTeam(pid) {
  const teams = byPlayer.get(pid);
  if (!teams || teams.size !== 1) return null;
  return [...teams][0];
}
function pn(pid) { const p = snap.players.find((x) => x.id === pid); return p ? p.display_name : pid.slice(0, 8); }
function tn(tid) { const st = snap.seasonTeams.find((x) => x.id === tid); if (!st) return "?"; const t = snap.teams.find((x) => x.id === st.team_id); return t ? t.abbreviation : "?"; }

console.log("\n=== SEASON 8 SNAPSHOT ===");
console.log("Season:", snap.seasons[0]?.name, "| ID:", seasonId.slice(0, 8));
console.log("Matches:", snap.matches.length, "completed:", snap.matches.filter((m) => m.status?.toLowerCase() === "completed").length);
console.log("Games:", snap.games.length, "Stats:", snap.stats.length, "Players:", snap.players.length);
console.log("Stats with demo data:", snap.stats.filter((s) => s.demolitions_inflicted != null).length);

console.log("\n=== PLAYOFF OUTLOOK ===");
for (const g of ["A", "B"]) {
  const o = g === "A" ? outlookA : outlookB;
  console.log(`Group ${g}:`);
  for (const t of o.teams) console.log(`  ${tn(t.seasonTeamId)}: outlook=${t.outlook} best=${t.bestFinish} worst=${t.worstFinish} locked=${t.positionLocked}`);
}

console.log("\n=== MVP ===");
const mvp = evaluateMvp(snap, indexes, undefined, undefined, outlookByTeam);
if (mvp.kind === "ok") {
  console.log("Qualified population:", mvp.populationSize, "| raceSufficient:", mvp.raceSufficient);
  console.log("Top 5 statistical ranking:");
  for (const c of mvp.ranking.slice(0, 5)) {
    console.log(`  ${c.rank}. ${pn(c.playerId)} [${tn(resolveTeam(c.playerId) ?? "")}] score=${c.mvpScore?.toFixed(3)} games=${c.eligibility?.gamesPlayed ?? c.gamesPlayed ?? "?"}`);
  }
  console.log("Winner-eligible:", (mvp.winnerEligibleRanking ?? []).map((c) => `${pn(c.playerId)}(${c.mvpScore?.toFixed(3)})`).join(", "));
  const top = mvp.ranking[0];
  if (top) {
    console.log("\nTop candidate breakdown:");
    const bk = top.componentBreakdown ?? top.contributions ?? top.metricsBreakdown;
    if (bk) for (const [k, v] of Object.entries(bk)) console.log(`  ${k}: ${typeof v === "object" ? JSON.stringify(v) : v}`);
  }
} else {
  console.log("MVP:", mvp.kind, mvp.reason ?? JSON.stringify(mvp).slice(0, 300));
}

console.log("\n=== OFFENSIVE ENGINE ===");
const off = evaluateOffensive(snap, indexes, outlookByTeam);
if (off.kind === "ok") {
  console.log("Qualified:", off.populationSize, "| raceSufficient:", off.raceSufficient);
  for (const c of off.ranking.slice(0, 5)) console.log(`  ${c.sharedRank ?? c.rank}. ${pn(c.playerId)} [${tn(resolveTeam(c.playerId) ?? "")}] score=${(c.offensiveScore ?? c.score ?? 0).toFixed(3)}`);
} else {
  console.log("Offensive:", off.kind, off.reason ?? JSON.stringify(off).slice(0, 300));
}

console.log("\n=== IRON WALL ===");
const iw = evaluateIronWall(snap, indexes, outlookByTeam);
if (iw.kind === "ok") {
  console.log("Qualified:", iw.populationSize, "| raceSufficient:", iw.raceSufficient);
  for (const c of iw.ranking.slice(0, 5)) console.log(`  ${c.sharedRank ?? c.rank}. ${pn(c.playerId)} [${tn(resolveTeam(c.playerId) ?? "")}] score=${(c.ironWallScore ?? c.score ?? 0).toFixed(3)}`);
} else {
  console.log("Iron Wall:", iw.kind, iw.reason ?? JSON.stringify(iw).slice(0, 300));
}

console.log("\n=== PLAYMAKER ===");
const pm = evaluatePlaymaker(snap, indexes, outlookByTeam);
if (pm.kind === "ok") {
  console.log("Qualified:", pm.populationSize, "| raceSufficient:", pm.raceSufficient);
  for (const c of pm.ranking.slice(0, 5)) console.log(`  ${c.sharedRank ?? c.rank}. ${pn(c.playerId)} [${tn(resolveTeam(c.playerId) ?? "")}] score=${(c.playmakerScore ?? c.score ?? 0).toFixed(3)}`);
} else {
  console.log("Playmaker:", pm.kind, pm.reason ?? JSON.stringify(pm).slice(0, 300));
}

console.log("\n=== ALL-STAR ===");
const asr = evaluateAllStar(snap, indexes, outlookByTeam);
if (asr.kind === "ok") {
  console.log("Qualified:", asr.populationSize, "| raceSufficient:", asr.raceSufficient);
  console.log("Top 20:");
  for (const c of asr.ranking.slice(0, 20)) console.log(`  ${(c.selectionPosition ?? c.sharedRank ?? c.rank)}. ${pn(c.playerId)} [${tn(resolveTeam(c.playerId) ?? "")}] score=${(c.allStarScore ?? c.score ?? 0).toFixed(3)}`);
} else {
  console.log("All-Star:", asr.kind, asr.reason ?? JSON.stringify(asr).slice(0, 300));
}

console.log("\n=== DONE ===");