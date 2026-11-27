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

const snap = JSON.parse(
  fs.readFileSync("/tmp/jwrlcs-qa-snapshot.json", "utf-8"),
) as PublicSnapshot;
const indexes = buildIndexes(snap);

const teamsByGroup: Record<string, any[]> = {};
for (const st of snap.seasonTeams) {
  const g = (st.group_code ?? "?").toUpperCase();
  (teamsByGroup[g] ??= []).push(st);
}
const out: Record<string, any[]> = { A: [], B: [] };
for (const groupCode of ["A", "B"]) {
  const teamIds = (teamsByGroup[groupCode] ?? []).map((st: any) => st.id);
  const rows = new Map<string, any>();
  for (const tid of teamIds)
    rows.set(tid, {
      season_team_id: tid,
      series_wins: 0,
      series_losses: 0,
      game_wins: 0,
      game_losses: 0,
      goals_for: 0,
      goals_against: 0,
    });
  for (const match of snap.matches) {
    if ((match.phase ?? "").toLowerCase() === "playoff") continue;
    if ((match.group_code ?? "").toUpperCase() !== groupCode) continue;
    if ((match.status ?? "").toLowerCase() !== "completed") continue;
    const home = match.home_season_team_id,
      away = match.away_season_team_id;
    if (!home || !away) continue;
    const hr = rows.get(home),
      ar = rows.get(away);
    if (!hr || !ar) continue;
    const hw = match.home_series_wins ?? 0,
      aw = match.away_series_wins ?? 0;
    if (hw > aw) {
      hr.series_wins += 1;
      ar.series_losses += 1;
    }
    if (aw > hw) {
      ar.series_wins += 1;
      hr.series_losses += 1;
    }
  }
  for (const g of snap.games) {
    const m = snap.matches.find((x: any) => x.id === g.match_id);
    if (!m) continue;
    if ((m.phase ?? "").toLowerCase() === "playoff") continue;
    if ((m.group_code ?? "").toUpperCase() !== groupCode) continue;
    if ((g.status ?? "").toLowerCase() !== "completed") continue;
    const blue = g.blue_season_team_id,
      orange = g.orange_season_team_id;
    const bs = g.blue_score ?? 0,
      os = g.orange_score ?? 0;
    const br = blue && rows.get(blue),
      orr = orange && rows.get(orange);
    if (br) {
      br.game_wins += bs > os ? 1 : 0;
      br.game_losses += os > bs ? 1 : 0;
      br.goals_for += bs;
      br.goals_against += os;
    }
    if (orr) {
      orr.game_wins += os > bs ? 1 : 0;
      orr.game_losses += bs > os ? 1 : 0;
      orr.goals_for += os;
      orr.goals_against += bs;
    }
  }
  for (const st of teamsByGroup[groupCode] ?? []) {
    const r = rows.get(st.id);
    if (r) out[groupCode].push({ ...r });
  }
}

const outlookByTeam = new Map<string, any>();
const oA = computeGroupOutlook("A", out.A, snap.matches as any, indexes);
const oB = computeGroupOutlook("B", out.B, snap.matches as any, indexes);
for (const t of oA.teams) outlookByTeam.set(t.seasonTeamId, t.outlook);
for (const t of oB.teams) outlookByTeam.set(t.seasonTeamId, t.outlook);

const pname = (pid: string) =>
  snap.players.find((p: any) => p.id === pid)?.display_name ?? pid.slice(0, 8);
const tabbr = (tid: string | null) => {
  if (!tid) return "?";
  const st = snap.seasonTeams.find((x: any) => x.id === tid);
  if (!st) return "?";
  const t = snap.teams.find((x: any) => x.id === st.team_id);
  return t ? t.abbreviation : "?";
};
const resolveTeam = (pid: string) => {
  const s = new Set<string>();
  for (const r of snap.stats)
    if (r.player_id === pid && r.season_team_id) s.add(r.season_team_id);
  return s.size === 1 ? [...s][0] : null;
};

const mvp = evaluateMvp(snap, indexes, undefined, undefined, outlookByTeam);
const off = evaluateOffensive(snap, indexes);
const iw = evaluateIronWall(snap, indexes);
const pm = evaluatePlaymaker(snap, indexes);

console.log("=== MVP qualified:", mvp.qualifiedCount, "raceSufficient:", mvp.raceSufficient);
console.log("MVP top 5:");
for (const c of mvp.ranking.slice(0, 5))
  console.log(
    `  ${c.rank}. ${pname(c.playerId)} [${tabbr(resolveTeam(c.playerId))}] score=${c.mvpScore?.toFixed(4)} playoff=${c.winnerEligibility?.playoff?.status} winnerEligible=${c.winnerEligibility?.winnerEligible}`,
  );

console.log("\n=== Offensive top 5:");
for (const c of (off.ranking as any[]).slice(0, 5))
  console.log(
    `  ${c.rank}. ${pname(c.playerId)} [${tabbr(resolveTeam(c.playerId))}] score=${c.offensiveScore?.toFixed(4)}`,
  );

console.log("\n=== Iron Wall top 5:");
for (const c of (iw.ranking as any[]).slice(0, 5))
  console.log(
    `  ${c.rank}. ${pname(c.playerId)} [${tabbr(resolveTeam(c.playerId))}] score=${c.ironWallScore?.toFixed(4)}`,
  );

console.log("\n=== Playmaker top 5:");
for (const c of (pm.ranking as any[]).slice(0, 5))
  console.log(
    `  ${c.rank}. ${pname(c.playerId)} [${tabbr(resolveTeam(c.playerId))}] score=${c.playmakerScore?.toFixed(4)}`,
  );

const proj = projectMvpExclusivityAwards({
  mvpResult: mvp,
  offensiveResult: off,
  ironWallResult: iw,
  playmakerResult: pm,
  outlookByTeam,
  offensiveTeamIdResolver: (pid) => resolveTeam(pid),
  ironWallTeamIdResolver: (pid) => resolveTeam(pid),
  playmakerTeamIdResolver: (pid) => resolveTeam(pid),
});
console.log("\n=== SELECTION PROJECTIONS ===");
console.log("MVP:", JSON.stringify(proj.mvp));
console.log("Offensive:", JSON.stringify(proj.offensiveEngine));
console.log("IronWall:", JSON.stringify(proj.ironWall));
console.log("Playmaker:", JSON.stringify(proj.playmaker));
console.log(
  "excludedPlayerId:",
  proj.excludedPlayerId,
  "(",
  pname(proj.excludedPlayerId ?? ""),
  ")",
);
console.log("limitations:", JSON.stringify(proj.limitations));

console.log("\n=== Iron Wall projection pool (after exclusions) ===");
const excluded = proj.excludedPlayerId;
for (const c of (iw.ranking as any[]).slice(0, 8)) {
  const teamId = resolveTeam(c.playerId);
  const q = outlookByTeam.get(teamId ?? "");
  const isExcl = c.playerId === excluded;
  console.log(
    `  ${c.rank}. ${pname(c.playerId)} [${tabbr(teamId)}] score=${c.ironWallScore?.toFixed(4)} outlook=${q} ${isExcl ? "<-- MVP excluded" : ""} ${q === "eliminated" ? "<-- eliminated" : ""}`,
  );
}

console.log("\n=== Offensive projection pool (after exclusions) ===");
for (const c of (off.ranking as any[]).slice(0, 8)) {
  const teamId = resolveTeam(c.playerId);
  const q = outlookByTeam.get(teamId ?? "");
  const isExcl = c.playerId === excluded;
  console.log(
    `  ${c.rank}. ${pname(c.playerId)} [${tabbr(teamId)}] score=${c.offensiveScore?.toFixed(4)} outlook=${q} ${isExcl ? "<-- MVP excluded" : ""} ${q === "eliminated" ? "<-- eliminated" : ""}`,
  );
}

console.log("\n=== Playmaker projection pool (after exclusions) ===");
for (const c of (pm.ranking as any[]).slice(0, 8)) {
  const teamId = resolveTeam(c.playerId);
  const q = outlookByTeam.get(teamId ?? "");
  const isExcl = c.playerId === excluded;
  console.log(
    `  ${c.rank}. ${pname(c.playerId)} [${tabbr(teamId)}] score=${c.playmakerScore?.toFixed(4)} outlook=${q} ${isExcl ? "<-- MVP excluded" : ""} ${q === "eliminated" ? "<-- eliminated" : ""}`,
  );
}
