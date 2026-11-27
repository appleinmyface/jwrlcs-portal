import fs from "node:fs";
import {
  buildIndexes,
  type PublicSnapshot,
} from "@/lib/supabase/publicSnapshotTypes";
import { evaluateMvp } from "@/lib/league/mvpEvaluation";
import { evaluateOffensive } from "@/lib/league/offensiveEvaluation";
import { evaluateIronWall } from "@/lib/league/ironWallEvaluation";
import { evaluatePlaymaker } from "@/lib/league/playmakerEvaluation";
import { projectMvpExclusivityAwards } from "@/lib/league/awardSelection";
import { computeGroupOutlook } from "@/lib/league/playoffOutlook";
import { collectParticipation } from "@/lib/league/awardEligibility";
import { isCompletedGame } from "@/lib/league/publicStatsHelpers";
import { isRegularSeasonMatch } from "@/lib/league/awardRaceHelpers";

const raw = JSON.parse(fs.readFileSync("/tmp/jwrlcs-qa-snapshot.json", "utf-8"));
const snap = raw as PublicSnapshot;
const indexes = buildIndexes(snap);

// Standings
function buildStandings(s: PublicSnapshot): Record<string, any[]> {
  const teamsByGroup: Record<string, any[]> = {};
  for (const st of (s as any).seasonTeams) {
    const g = (st.group_code ?? "?").toUpperCase();
    (teamsByGroup[g] ??= []).push(st);
  }
  const out: Record<string, any[]> = { A: [], B: [] };
  for (const gc of ["A", "B"]) {
    const teamIds = (teamsByGroup[gc] ?? []).map((st: any) => st.id);
    const rows = new Map<string, any>();
    for (const tid of teamIds) rows.set(tid, { season_team_id: tid, series_wins: 0, series_losses: 0, game_wins: 0, game_losses: 0, goals_for: 0, goals_against: 0 });
    for (const m of (s as any).matches) {
      if ((m.phase ?? "").toLowerCase() === "playoff") continue;
      if ((m.group_code ?? "").toUpperCase() !== gc) continue;
      if ((m.status ?? "").toLowerCase() !== "completed") continue;
      const h = m.home_season_team_id, a = m.away_season_team_id;
      const hr = h && rows.get(h), ar = a && rows.get(a);
      const hw = m.home_series_wins ?? 0, aw = m.away_series_wins ?? 0;
      if (hr && ar) { if (hw > aw) { hr.series_wins++; ar.series_losses++; } if (aw > hw) { ar.series_wins++; hr.series_losses++; } }
    }
    for (const g of (s as any).games) {
      const m = (s as any).matches.find((x: any) => x.id === g.match_id);
      if (!m || (m.phase ?? "").toLowerCase() === "playoff" || (m.group_code ?? "").toUpperCase() !== gc) continue;
      if ((g.status ?? "").toLowerCase() !== "completed") continue;
      const b = g.blue_season_team_id, o = g.orange_season_team_id;
      const bs = g.blue_score ?? 0, os = g.orange_score ?? 0;
      const br = b && rows.get(b), orr = o && rows.get(o);
      if (br) { br.game_wins += bs > os ? 1 : 0; br.game_losses += os > bs ? 1 : 0; br.goals_for += bs; br.goals_against += os; }
      if (orr) { orr.game_wins += os > bs ? 1 : 0; orr.game_losses += bs > os ? 1 : 0; orr.goals_for += os; orr.goals_against += bs; }
    }
    for (const st of teamsByGroup[gc] ?? []) { const r = rows.get(st.id); if (r) out[gc].push({ ...r }); }
  }
  return out;
}

const standings = buildStandings(snap);
const outlookByTeam = new Map<string, any>();
for (const g of ["A", "B"] as const) {
  const o = computeGroupOutlook(g, standings[g], (snap as any).matches, indexes);
  for (const t of o.teams) outlookByTeam.set(t.seasonTeamId, t.outlook);
}

const pname = (pid: string) => (snap as any).players.find((x: any) => x.id === pid)?.display_name ?? pid.slice(0, 8);
const tabbr = (tid: string) => { const st = (snap as any).seasonTeams.find((x: any) => x.id === tid); if (!st) return "?"; const t = (snap as any).teams.find((x: any) => x.id === st.team_id); return t?.abbreviation ?? "?"; };
const resolveTeam = (pid: string) => { const ts = new Set<string>(); for (const s of (snap as any).stats) { if (s.player_id === pid && s.season_team_id) ts.add(s.season_team_id); } return ts.size === 1 ? [...ts][0] : null; };

const mvp = evaluateMvp(snap, indexes, undefined, undefined, outlookByTeam);
const off = evaluateOffensive(snap, indexes);
const iw = evaluateIronWall(snap, indexes);
const pm = evaluatePlaymaker(snap, indexes);

const proj = projectMvpExclusivityAwards({
  mvpResult: mvp, offensiveResult: off, ironWallResult: iw, playmakerResult: pm,
  outlookByTeam,
  offensiveTeamIdResolver: resolveTeam, ironWallTeamIdResolver: resolveTeam, playmakerTeamIdResolver: resolveTeam,
});

console.log("\n=== SELECTOR PROJECTIONS ===");
console.log("MVP:", JSON.stringify(proj.mvp));
console.log("Offensive:", JSON.stringify(proj.offensiveEngine));
console.log("Iron Wall:", JSON.stringify(proj.ironWall));
console.log("Playmaker:", JSON.stringify(proj.playmaker));
console.log("excludedPlayerId:", proj.excludedPlayerId, pname(proj.excludedPlayerId ?? ""));

console.log("\n=== MVP top 5 (statistical) ===");
for (const c of mvp.ranking.slice(0, 5)) console.log(`  ${c.rank}. ${pname(c.playerId)} (${tabbr(resolveTeam(c.playerId) ?? "")}) ${c.mvpScore} playoff=${c.winnerEligibility?.playoff?.status}`);

console.log("\n=== Iron Wall top 5 (statistical) ===");
for (const c of iw.ranking.slice(0, 5)) console.log(`  ${c.rank}. ${pname(c.playerId)} (${tabbr(resolveTeam(c.playerId) ?? "")}) ${c.ironWallScore} playoff=${outlookByTeam.get(resolveTeam(c.playerId) ?? "")}`);

// Demolition provenance breakdown
const VERIFIED = new Set(["parser_verified", "manual", "admin_corrected"]);
const provCounts: Record<string, number> = {};
let verifiedObs = 0, verifiedDemos = 0, verifiedGames = 0, nonNullUnverified = 0, nullCount = 0;
const seen = new Set<string>();
for (const g of snap.games) {
  if (!isCompletedGame(g)) continue;
  const m = indexes.matchesById.get(g.match_id);
  if (!m || !isRegularSeasonMatch(m)) continue;
  if ((g.publication_state ?? "").toLowerCase() !== "published") continue;
  if ((m.publication_state ?? "").toLowerCase() !== "published") continue;
  const rows = indexes.statisticsByGameId.get(g.id) ?? [];
  for (const r of rows) {
    if (r.season_team_id == null) continue;
    const key = `${r.game_id}|${r.player_id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const src = r.demolitions_inflicted_source ?? "null";
    provCounts[src] = (provCounts[src] ?? 0) + 1;
    const v = r.demolitions_inflicted;
    if (v == null) nullCount++;
    else if (VERIFIED.has(r.demolitions_inflicted_source ?? "")) { verifiedObs++; verifiedDemos += v; verifiedGames++; }
    else nonNullUnverified++;
  }
}
console.log("\n=== DEMOLITION PROVENANCE ===");
console.log("Provenance counts by source:", JSON.stringify(provCounts));
console.log("Verified observations:", verifiedObs, "verified demolitions:", verifiedDemos, "verified games:", verifiedGames);
console.log("Non-null unverified:", nonNullUnverified, "null:", nullCount);
console.log("League baseline:", verifiedGames > 0 ? verifiedDemos / verifiedGames : null);

// Participation counts
const part = collectParticipation(snap, indexes);
console.log("\n=== PARTICIPATION ===");
console.log("Distinct players with applicable appearances:", part.size);
const states: Record<string, number> = {};
for (const [pid, p] of part) {
  // MVP eligibility state
  const c = mvp.candidates.find((x: any) => x.playerId === pid);
  if (c) states[c.eligibility?.state ?? "unknown"] = (states[c.eligibility?.state ?? "unknown"] ?? 0) + 1;
  else states["notInCandidates"] = (states["notInCandidates"] ?? 0) + 1;
}
console.log("MVP eligibility states:", JSON.stringify(states));
console.log("MVP qualifiedCount:", mvp.qualifiedCount);

// Per-award qualified counts from candidates
for (const [name, res] of [["Offensive", off], ["IronWall", iw], ["Playmaker", pm]] as any) {
  const qs = (res as any).qualifiedCount;
  console.log(`${name} qualifiedCount:`, qs);
}
