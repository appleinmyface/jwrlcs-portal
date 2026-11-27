import fs from "node:fs/promises";
import { buildIndexes } from "./src/lib/supabase/publicSnapshotTypes.ts";
import { evaluateMvp } from "./src/lib/league/mvpEvaluation.ts";
import { evaluateOffensive } from "./src/lib/league/offensiveEvaluation.ts";
import { evaluateIronWall } from "./src/lib/league/ironWallEvaluation.ts";
import { evaluatePlaymaker } from "./src/lib/league/playmakerEvaluation.ts";
import { selectSecondMan } from "./src/lib/league/secondManSelection.ts";
import { evaluateSubstitute } from "./src/lib/league/substituteEvaluation.ts";
import { evaluateAllStar } from "./src/lib/league/allStarEvaluation.ts";
import { computeGroupOutlook } from "./src/lib/league/playoffOutlook.ts";
import { selectAllStar } from "./src/lib/league/allStarSelection.ts";

const raw = JSON.parse(await fs.readFile("/tmp/jwrlcs-qa-snapshot.json", "utf-8"));
const snap = raw;
const indexes = buildIndexes(snap);
const seasonId = snap.selectedSeasonId;

// Resolve group standings from completed matches (playoff outlook needs standings).
// Use the matches' computed standings from the snapshot's standings RPC equivalent.
// For the QA evaluation, we build standings from games/matches directly.
const teamsByGroup = {};
for (const st of snap.seasonTeams) {
  const g = st.group_code ?? "?";
  teamsByGroup[g] = teamsByGroup[g] ?? [];
  teamsByGroup[g].push(st);
}

// Build standings rows from matches for playoff outlook.
function buildStandings() {
  const standingsByGroup = { A: [], B: [] };
  for (const groupCode of ["A", "B"]) {
    const teamIds = (teamsByGroup[groupCode] ?? []).map(st => st.id);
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
      const homeWins = match.home_series_wins ?? 0;
      const awayWins = match.away_series_wins ?? 0;
      hr.series_wins += homeWins > awayWins ? 1 : 0;
      hr.series_losses += awayWins > homeWins ? 1 : 0;
      ar.series_wins += awayWins > homeWins ? 1 : 0;
      ar.series_losses += homeWins > awayWins ? 1 : 0;
    }
    for (const game of snap.games) {
      const match = snap.matches.find(m => m.id === game.match_id);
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
      if (r) standingsByGroup[groupCode].push({ ...r, season_team_id: st.id });
    }
  }
  return standingsByGroup;
}

const standings = buildStandings();

const outlookA = computeGroupOutlook("A", standings.A, snap.matches, indexes);
const outlookB = computeGroupOutlook("B", standings.B, snap.matches, indexes);

const outlookByTeam = new Map();
for (const t of outlookA.teams) outlookByTeam.set(t.seasonTeamId, t.outlook);
for (const t of outlookB.teams) outlookByTeam.set(t.seasonTeamId, t.outlook);

function teamIdResolver() {
  const byPlayer = new Map();
  for (const s of snap.stats) {
    if (!byPlayer.has(s.player_id)) byPlayer.set(s.player_id, new Set());
    byPlayer.get(s.player_id).add(s.season_team_id);
  }
  return (pid) => {
    const teams = byPlayer.get(pid);
    if (!teams || teams.size !== 1) return null;
    return [...teams][0];
  };
}
const resolveTeam = teamIdResolver();

function playerName(pid) {
  const p = snap.players.find(x => x.id === pid);
  return p ? p.display_name : pid;
}
function teamName(tid) {
  const st = snap.seasonTeams.find(x => x.id === tid);
  if (!st) return tid;
  const t = snap.teams.find(x => x.id === st.team_id);
  return t ? t.abbreviation : tid;
}

console.log("\n=== SEASON 8 SNAPSHOT ===");
console.log("Season:", snap.seasons[0]?.name, "| ID:", seasonId);
console.log("Matches:", snap.matches.length, "| Completed:", snap.matches.filter(m => m.status?.toLowerCase()==="completed").length);
console.log("Games:", snap.games.length, "| Stats:", snap.stats.length, "| Players:", snap.players.length);

console.log("\n=== PLAYOFF OUTLOOK (by group) ===");
for (const g of ["A", "B"]) {
  const o = g === "A" ? outlookA : outlookB;
  console.log(`Group ${g}:`);
  for (const t of o.teams) {
    console.log(`  ${t.seasonTeamId.slice(0,8)} outlook=${t.outlook} best=${t.bestFinish} worst=${t.worstFinish} locked=${t.positionLocked}`);
  }
}

console.log("\n=== MVP ===");
const mvp = evaluateMvp(snap, indexes, undefined, undefined, outlookByTeam);
if (mvp.kind === "ok") {
  console.log("Qualified population:", mvp.populationSize, "| raceSufficient:", mvp.raceSufficient);
  console.log("Top 5 statistical ranking:");
  for (const c of mvp.ranking.slice(0, 5)) {
    console.log(`  ${c.rank}. ${playerName(c.playerId)} (${teamName(resolveTeam(c.playerId) ?? "?")}) score=${c.mvpScore?.toFixed(3)} games=${c.eligibility?.gamesPlayed ?? "?"}`);
  }
  console.log("Winner-eligible ranking:", mvp.winnerEligibleRanking?.map(c => `${playerName(c.playerId)} (${c.mvpScore?.toFixed(3)})`).join(", "));
  if (mvp.ranking[0]) {
    const top = mvp.ranking[0];
    console.log("\nTop candidate component breakdown:");
    const contribs = top.componentBreakdown ?? top.contributions ?? top.components;
    if (contribs) {
      for (const [k, v] of Object.entries(contribs)) {
        console.log(`  ${k}: ${typeof v === "object" ? JSON.stringify(v) : v}`);
      }
    }
  }
} else {
  console.log("MVP result:", mvp.kind, mvp.reason ?? "");
}

console.log("\n=== OFFENSIVE ENGINE ===");
const off = evaluateOffensive(snap, indexes, outlookByTeam);
if (off.kind === "ok") {
  console.log("Qualified population:", off.populationSize, "| raceSufficient:", off.raceSufficient);
  for (const c of off.ranking.slice(0, 5)) {
    console.log(`  ${c.rank ?? c.sharedRank}. ${playerName(c.playerId)} score=${c.offensiveScore?.toFixed(3) ?? c.score?.toFixed(3)}`);
  }
} else {
  console.log("Offensive result:", off.kind, off.reason ?? "");
}

console.log("\n=== IRON WALL ===");
const iw = evaluateIronWall(snap, indexes, outlookByTeam);
if (iw.kind === "ok") {
  console.log("Qualified population:", iw.populationSize, "| raceSufficient:", iw.raceSufficient);
  for (const c of iw.ranking.slice(0, 5)) {
    console.log(`  ${c.rank ?? c.sharedRank}. ${playerName(c.playerId)} score=${c.ironWallScore?.toFixed(3) ?? c.score?.toFixed(3)}`);
  }
} else {
  console.log("Iron Wall result:", iw.kind, iw.reason ?? "");
}

console.log("\n=== PLAYMAKER ===");
const pm = evaluatePlaymaker(snap, indexes, outlookByTeam);
if (pm.kind === "ok") {
  console.log("Qualified population:", pm.populationSize, "| raceSufficient:", pm.raceSufficient);
  for (const c of pm.ranking.slice(0, 5)) {
    console.log(`  ${c.rank ?? c.sharedRank}. ${playerName(c.playerId)} score=${c.playmakerScore?.toFixed(3) ?? c.score?.toFixed(3)}`);
  }
} else {
  console.log("Playmaker result:", pm.kind, pm.reason ?? "");
}

console.log("\n=== ALL-STAR ===");
const as = evaluateAllStar(snap, indexes, outlookByTeam);
if (as.kind === "ok") {
  console.log("Qualified population:", as.populationSize, "| raceSufficient:", as.raceSufficient);
  console.log("Top 10:");
  for (const c of as.ranking.slice(0, 10)) {
    console.log(`  ${c.rank ?? c.sharedRank}. ${playerName(c.playerId)} score=${c.allStarScore?.toFixed(3) ?? c.score?.toFixed(3)}`);
  }
  const sel = selectAllStar(as);
  console.log("Selection:", sel?.kind);
} else {
  console.log("All-Star result:", as.kind, as.reason ?? "");
}